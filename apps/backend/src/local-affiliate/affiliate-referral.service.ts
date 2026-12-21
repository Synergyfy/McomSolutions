import { Injectable, Logger } from '@nestjs/common';
import {
  AffiliateConversionStatus,
  AffiliatePurchaseRewardSource,
  AffiliateQualifyingEvent,
  Prisma,
  ReferralCommissionSourceType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AffiliateRewardService } from './affiliate-reward.service';

/**
 * Points credited per £1 of a ReferralConfig reward when a referral offer
 * delegates its purchase-stage reward to Admin → Referrals.
 */
export const REFERRAL_CONFIG_GBP_TO_POINTS = 100;

const CONVERSION_SOURCE = 'local_affiliate_referral';

interface PurchaseRewardInput {
  businessId: string;
  sourceType: ReferralCommissionSourceType;
  sourceId: string;
  planId?: string | null;
  amountGbp: number;
  occurredAt?: Date;
}

/**
 * Handles the referral-offer lifecycle after attribution:
 *   • links a newly registered CHS identity to the local-affiliate tracking link
 *   • awards the stage-2 ONBOARDING_COMPLETED reward
 *   • awards the stage-3 APPROVED_PURCHASE reward (ReferralConfig or rule)
 */
@Injectable()
export class AffiliateReferralService {
  private readonly logger = new Logger(AffiliateReferralService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rewards: AffiliateRewardService,
  ) {}

  /** Resolves a `laf` tracking code for a registration of `expectedRole`. */
  async resolveTrackingCode(code: string, expectedRole?: string) {
    const trimmed = code?.trim();
    if (!trimmed) return null;
    const link = await this.prisma.affiliateTrackingLink.findUnique({
      where: { code: trimmed },
      include: {
        offer: true,
        localAffiliate: {
          select: { id: true, userId: true, status: true },
        },
      },
    });
    if (!link || !link.isActive) return null;
    if (!link.localAffiliate || link.localAffiliate.status !== 'ACTIVE') return null;
    if (!link.offer?.isReferralOffer || link.offer.status !== 'ACTIVE') return null;
    const roles = (link.offer.referralRoles ?? []).map((role) => role.toUpperCase());
    if (
      expectedRole &&
      roles.length > 0 &&
      !roles.includes(expectedRole.toUpperCase())
    ) {
      return null;
    }
    return link;
  }

  /** Creates the one-per-user referral attribution row (idempotent). */
  async linkReferredUser(input: {
    referredUserId: string;
    trackingLinkId: string;
    offerId: string;
    localAffiliateId: string;
  }) {
    try {
      await this.prisma.affiliateReferral.upsert({
        where: { referredUserId: input.referredUserId },
        create: {
          referredUserId: input.referredUserId,
          trackingLinkId: input.trackingLinkId,
          offerId: input.offerId,
          localAffiliateId: input.localAffiliateId,
        },
        update: {},
      });
    } catch (error) {
      this.logger.warn(
        `Could not record affiliate referral for user ${input.referredUserId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  // ── Stage 2: onboarding complete ───────────────────────────────────────

  async awardOnboardingForBusiness(businessId: string) {
    const business = await this.prisma.businessProfile.findFirst({
      where: { id: businessId, deletedAt: null },
      select: { userId: true },
    });
    if (!business?.userId) return null;
    return this.awardOnboardingForUser(business.userId);
  }

  async awardOnboardingForUser(userId: string) {
    const referral = await this.prisma.affiliateReferral.findUnique({
      where: { referredUserId: userId },
      include: { offer: true },
    });
    if (!referral || referral.onboardingCompletedAt) return null;

    const now = new Date();
    await this.prisma.affiliateReferral.update({
      where: { id: referral.id },
      data: { onboardingCompletedAt: now },
    });

    const offer = referral.offer;
    if (
      !offer?.isReferralOffer ||
      offer.status !== 'ACTIVE' ||
      !offer.onboardingRewardRuleId
    ) {
      return null;
    }

    const rule = await this.prisma.affiliateRewardRule.findUnique({
      where: { id: offer.onboardingRewardRuleId },
    });
    if (
      !rule ||
      rule.qualifyingEvent !== AffiliateQualifyingEvent.ONBOARDING_COMPLETED
    ) {
      return null;
    }

    try {
      const conversion = await this.ensureConversion({
        externalTransactionId: `onboarding:${userId}`,
        eventType: AffiliateQualifyingEvent.ONBOARDING_COMPLETED,
        occurredAt: now,
        localAffiliateId: referral.localAffiliateId,
        offerId: referral.offerId,
        trackingLinkId: referral.trackingLinkId,
        customerUserId: userId,
      });
      return this.rewards.applyToConversion(conversion.id, rule);
    } catch (error) {
      this.logger.warn(
        `Onboarding reward failed for referral ${referral.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  // ── Stage 3: membership / access-pass purchase ─────────────────────────

  async handlePurchase(input: PurchaseRewardInput): Promise<{ handled: boolean }> {
    try {
      const business = await this.prisma.businessProfile.findFirst({
        where: { id: input.businessId, deletedAt: null },
        select: { userId: true },
      });
      if (!business?.userId) return { handled: false };

      const referral = await this.prisma.affiliateReferral.findUnique({
        where: { referredUserId: business.userId },
        include: {
          offer: true,
          localAffiliate: {
            select: { id: true, user: { select: { role: true } } },
          },
        },
      });
      if (!referral?.offer?.isReferralOffer) return { handled: false };

      const source = referral.offer.purchaseRewardSource;
      if (!source || source === AffiliatePurchaseRewardSource.NONE) {
        return { handled: false };
      }
      if (referral.offer.status !== 'ACTIVE') {
        return { handled: true };
      }

      const occurredAt = input.occurredAt ?? new Date();
      const amountMinor = Math.round(Number(input.amountGbp) * 100);

      if (source === AffiliatePurchaseRewardSource.REFERRAL_CONFIG) {
        await this.awardFromReferralConfig(referral, input, amountMinor, occurredAt);
      } else if (source === AffiliatePurchaseRewardSource.AFFILIATE_RULE) {
        await this.awardFromPurchaseRule(referral, input, amountMinor, occurredAt);
      }

      if (!referral.purchaseCompletedAt) {
        await this.prisma.affiliateReferral.update({
          where: { id: referral.id },
          data: { purchaseCompletedAt: occurredAt },
        });
      }
      return { handled: true };
    } catch (error) {
      this.logger.warn(
        `Local affiliate referral purchase reward failed for ${input.sourceType}:${input.sourceId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return { handled: false };
    }
  }

  private async awardFromPurchaseRule(
    referral: {
      offerId: string;
      localAffiliateId: string;
      trackingLinkId: string;
      offer: { purchaseRewardRuleId: string | null };
    },
    input: PurchaseRewardInput,
    amountMinor: number,
    occurredAt: Date,
  ) {
    const ruleId = referral.offer.purchaseRewardRuleId;
    if (!ruleId) return;
    const rule = await this.prisma.affiliateRewardRule.findUnique({
      where: { id: ruleId },
    });
    if (
      !rule ||
      rule.qualifyingEvent !== AffiliateQualifyingEvent.APPROVED_PURCHASE
    ) {
      return;
    }
    const conversion = await this.ensureConversion({
      externalTransactionId: `purchase:${input.sourceType}:${input.sourceId}`,
      eventType: AffiliateQualifyingEvent.APPROVED_PURCHASE,
      occurredAt,
      amountMinor,
      currency: 'GBP',
      localAffiliateId: referral.localAffiliateId,
      offerId: referral.offerId,
      trackingLinkId: referral.trackingLinkId,
    });
    await this.rewards.applyToConversion(conversion.id, rule);
  }

  private async awardFromReferralConfig(
    referral: {
      id: string;
      offerId: string;
      localAffiliateId: string;
      trackingLinkId: string;
      localAffiliate: { user?: { role: string | null } | null };
    },
    input: PurchaseRewardInput,
    amountMinor: number,
    occurredAt: Date,
  ) {
    const config =
      (await this.prisma.referralConfig.findFirst({
        where: { isCurrent: true },
        orderBy: { version: 'desc' },
      })) ??
      (await this.prisma.referralConfig.findFirst({
        orderBy: { version: 'desc' },
      }));
    if (!config || !config.isActive) return;

    const referrerRole = String(
      referral.localAffiliate.user?.role ?? '',
    ).toUpperCase();
    if (!referrerRole || !(config.eligibleRoles ?? []).includes(referrerRole)) {
      return;
    }
    if (!this.qualifiesPlan(config, input.sourceType, input.planId)) return;

    const reward = this.resolveConfigReward(config, referrerRole);
    const rewardGbp =
      reward.rewardType === 'PERCENTAGE'
        ? (Number(input.amountGbp) * reward.value) / 100
        : reward.value;
    const points = Math.round(rewardGbp * REFERRAL_CONFIG_GBP_TO_POINTS);
    if (!Number.isFinite(points) || points <= 0) return;

    const conversion = await this.ensureConversion({
      externalTransactionId: `purchase:${input.sourceType}:${input.sourceId}`,
      eventType: AffiliateQualifyingEvent.APPROVED_PURCHASE,
      occurredAt,
      amountMinor,
      currency: 'GBP',
      localAffiliateId: referral.localAffiliateId,
      offerId: referral.offerId,
      trackingLinkId: referral.trackingLinkId,
    });
    await this.rewards.creditConversionDirect(conversion.id, {
      units: points,
      description: `Reward: ${points} points for referred purchase (ReferralConfig v${config.version})`,
      metadata: {
        source: AffiliatePurchaseRewardSource.REFERRAL_CONFIG,
        configVersion: config.version,
        rewardType: reward.rewardType,
        rewardValue: reward.value,
        rewardGbp,
        gbpToPoints: REFERRAL_CONFIG_GBP_TO_POINTS,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
      },
    });
  }

  private qualifiesPlan(
    config: {
      qualifyAllMemberships: boolean;
      qualifyAllAccessPasses: boolean;
      qualifiedMembershipPlanIds: string[];
      qualifiedAccessPlanIds: string[];
    },
    sourceType: ReferralCommissionSourceType,
    planId?: string | null,
  ) {
    if (sourceType === ReferralCommissionSourceType.MEMBERSHIP) {
      if (config.qualifyAllMemberships) return true;
      return Boolean(
        planId && (config.qualifiedMembershipPlanIds ?? []).includes(planId),
      );
    }
    if (config.qualifyAllAccessPasses) return true;
    return Boolean(planId && (config.qualifiedAccessPlanIds ?? []).includes(planId));
  }

  private resolveConfigReward(
    config: {
      rewardMode: string;
      rewardType: string;
      percentage: Prisma.Decimal | null;
      fixedAmountGbp: Prisma.Decimal | null;
      roleRewards: Prisma.JsonValue | null;
    },
    role: string,
  ): { rewardType: string; value: number } {
    const roleRewards = (config.roleRewards ?? {}) as Record<
      string,
      {
        rewardType?: string;
        percentage?: number | null;
        fixedAmountGbp?: number | null;
      }
    >;
    const perRole = config.rewardMode === 'PER_ROLE' ? roleRewards[role] : undefined;
    const rewardType = perRole?.rewardType ?? config.rewardType;
    const value =
      rewardType === 'PERCENTAGE'
        ? Number(perRole?.percentage ?? config.percentage ?? 0)
        : Number(perRole?.fixedAmountGbp ?? config.fixedAmountGbp ?? 0);
    return { rewardType, value: Number.isFinite(value) ? value : 0 };
  }

  private async ensureConversion(input: {
    externalTransactionId: string;
    eventType: AffiliateQualifyingEvent;
    occurredAt: Date;
    amountMinor?: number;
    currency?: string;
    localAffiliateId: string;
    offerId: string;
    trackingLinkId: string;
    customerUserId?: string;
  }) {
    const existing = await this.prisma.affiliateConversion.findUnique({
      where: {
        source_externalTransactionId_eventType: {
          source: CONVERSION_SOURCE,
          externalTransactionId: input.externalTransactionId,
          eventType: input.eventType,
        },
      },
    });
    if (existing) return existing;

    try {
      return await this.prisma.affiliateConversion.create({
        data: {
          source: CONVERSION_SOURCE,
          externalTransactionId: input.externalTransactionId,
          externalOrderRef: input.externalTransactionId,
          eventType: input.eventType,
          amountMinor: input.amountMinor ?? null,
          currency: input.currency ?? 'GBP',
          occurredAt: input.occurredAt,
          status: AffiliateConversionStatus.ATTRIBUTED,
          trackingLinkId: input.trackingLinkId,
          localAffiliateId: input.localAffiliateId,
          offerId: input.offerId,
          attributionMethod: 'INTERNAL_LAST_CLICK',
          attributionWindowDays: 0,
          customerUserId: input.customerUserId ?? null,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return this.prisma.affiliateConversion.findUniqueOrThrow({
          where: {
            source_externalTransactionId_eventType: {
              source: CONVERSION_SOURCE,
              externalTransactionId: input.externalTransactionId,
              eventType: input.eventType,
            },
          },
        });
      }
      throw error;
    }
  }
}
