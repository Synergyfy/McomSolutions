import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AffiliateCampaignStatus,
  AffiliateIntegrationLevel,
  AffiliateOfferStatus,
  AffiliateOfferType,
  AffiliatePurchaseRewardSource,
  AffiliateQualifyingEvent,
  AffiliateRewardUnit,
  Prisma,
  Role,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AffiliateRewardService } from './affiliate-reward.service';
import {
  AFFILIATE_PROMOTER_ROLES,
  CREATABLE_REWARD_RULE_EVENTS,
} from './local-affiliate.constants';
import {
  buildReferralDestinationPath,
  isHttpUrl,
  nextAffiliateCode,
  normalizeReferralRoles,
  titleFromUrl,
  uniqueSlug,
} from './local-affiliate.util';
import {
  AdminPageQueryDto,
  ConversionQueryDto,
  CreateCampaignDto,
  CreateOfferDto,
  CreateRewardRuleDto,
  ReconciliationQueryDto,
  UpdateOfferDto,
} from './dto/affiliate-admin.dto';

@Injectable()
export class AffiliateAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rewards: AffiliateRewardService,
  ) {}

  // ── Reward rules ───────────────────────────────────────────────────────

  async listRewardRules() {
    const rules = await this.prisma.affiliateRewardRule.findMany({
      orderBy: { version: 'desc' },
    });
    return { success: true, data: rules };
  }

  /**
   * Publishes a new immutable rule version. Existing conversions keep pointing
   * at the version that was current when they happened.
   *
   * Only link-click point rules can be created today. Older rule versions
   * (purchase/redemption-based) remain readable so history is never rewritten,
   * but no new ones can be published.
   */
  async createRewardRule(dto: CreateRewardRuleDto, adminUserId: string) {
    if (!CREATABLE_REWARD_RULE_EVENTS.includes(dto.qualifyingEvent)) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'UNSUPPORTED_REWARD_EVENT',
        errors: [
          'Reward rules can only be created for link clicks, business onboarding completion, or purchases right now. Existing rules for other events remain available for history.',
        ],
      });
    }
    if (dto.rewardType !== 'POINTS') {
      throw new BadRequestException({
        statusCode: 400,
        message: 'ONLY_POINTS_REWARDS_SUPPORTED',
        errors: ['Affiliate rewards can only pay points — not discounts, vouchers or credit.'],
      });
    }
    if (dto.calculation && dto.calculation !== 'FIXED') {
      throw new BadRequestException({
        statusCode: 400,
        message: 'ONLY_FIXED_POINTS_SUPPORTED',
        errors: ['Affiliate rewards must use a fixed number of points.'],
      });
    }
    if (dto.unit && dto.unit !== 'POINTS') {
      throw new BadRequestException({
        statusCode: 400,
        message: 'ONLY_POINTS_UNIT_SUPPORTED',
        errors: ['Affiliate rewards can only be denominated in points.'],
      });
    }
    if (dto.fixedUnits === undefined || dto.fixedUnits <= 0) {
      throw new BadRequestException('fixedUnits must be greater than zero');
    }

    const latest = await this.prisma.affiliateRewardRule.findFirst({
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const version = (latest?.version ?? 0) + 1;

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.affiliateRewardRule.updateMany({
        where: { isCurrent: true },
        data: { isCurrent: false },
      });
      return tx.affiliateRewardRule.create({
        data: {
          version,
          isCurrent: true,
          name: dto.name,
          qualifyingEvent: dto.qualifyingEvent,
          rewardType: 'POINTS',
          calculation: 'FIXED',
          unit: 'POINTS',
          fixedUnits: new Prisma.Decimal(dto.fixedUnits),
          percentage: null,
          pointsPerCurrencyUnit: null,
          tiers: null,
          maxRewardUnits: null,
          minPurchaseMinor: null,
          // These events are observed by the platform, so they verify immediately.
          approvalMode: 'AUTOMATIC',
          reversalPolicy: dto.reversalPolicy ?? 'NO_REVERSAL',
          expiryDays: dto.expiryDays ?? null,
          capPerAffiliateUnits:
            dto.capPerAffiliateUnits !== undefined
              ? new Prisma.Decimal(dto.capPerAffiliateUnits)
              : null,
          capPerCampaignUnits:
            dto.capPerCampaignUnits !== undefined
              ? new Prisma.Decimal(dto.capPerCampaignUnits)
              : null,
          createdByUserId: adminUserId,
        },
      });
    });

    return { success: true, data: created };
  }

  /** Preview a rule against a basket amount — used by the admin editor. */
  async previewRule(ruleId: string, amountMinor: number) {
    const rule = await this.prisma.affiliateRewardRule.findUnique({
      where: { id: ruleId },
    });
    if (!rule) throw new NotFoundException('Reward rule not found');
    const result = this.rewards.calculate(rule, amountMinor);
    return {
      success: true,
      data: {
        units: Number(result.units),
        unit: rule.unit,
        meta: result.meta,
      },
    };
  }

  // ── Offers ─────────────────────────────────────────────────────────────

  async listOffersAdmin(query: AdminPageQueryDto) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const where: Prisma.AffiliateOfferWhereInput = {
      ...(query.status ? { status: query.status as AffiliateOfferStatus } : {}),
      ...(query.search
        ? { title: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.affiliateOffer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          category: { select: { slug: true, name: true } },
          _count: { select: { trackingLinks: true } },
        },
      }),
      this.prisma.affiliateOffer.count({ where }),
    ]);
    return {
      success: true,
      data: items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getOfferAdmin(id: string) {
    const offer = await this.prisma.affiliateOffer.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, slug: true, name: true } },
        _count: { select: { trackingLinks: true, campaignLinks: true } },
      },
    });
    if (!offer) throw new NotFoundException('Offer not found');
    return { success: true, data: offer };
  }

  async createOffer(dto: CreateOfferDto, adminUserId: string) {
    const type = dto.type ?? AffiliateOfferType.EXTERNAL;
    if (type === AffiliateOfferType.INTERNAL) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'INTERNAL_OFFERS_NOT_SUPPORTED',
        errors: ['Internal offers are not available yet. Create an external offer from a link.'],
      });
    }

    const isReferralOffer = dto.isReferralOffer === true;
    let destinationUrl: string;
    if (isReferralOffer) {
      destinationUrl = buildReferralDestinationPath(dto.referralRoles);
    } else {
      if (!dto.destinationUrl || !isHttpUrl(dto.destinationUrl)) {
        throw new BadRequestException({
          statusCode: 400,
          message: 'INVALID_DESTINATION_URL',
          errors: ['destinationUrl must be an absolute http(s) URL'],
        });
      }
      destinationUrl = dto.destinationUrl;
    }

    const referralRoles = isReferralOffer
      ? this.normalizeOfferReferralRoles(dto.referralRoles)
      : [];
    const onboardingRewardRuleId = isReferralOffer
      ? dto.onboardingRewardRuleId || null
      : null;
    const purchaseRewardSource = isReferralOffer
      ? (dto.purchaseRewardSource ?? AffiliatePurchaseRewardSource.NONE)
      : AffiliatePurchaseRewardSource.NONE;
    const purchaseRewardRuleId =
      isReferralOffer && purchaseRewardSource === AffiliatePurchaseRewardSource.AFFILIATE_RULE
        ? dto.purchaseRewardRuleId || null
        : null;
    const integrationLevel = isReferralOffer
      ? AffiliateIntegrationLevel.MANUAL_CONFIRMATION
      : AffiliateIntegrationLevel.LINK_ONLY;
    const rewardRuleId = dto.rewardRuleId || null;

    await this.validateOfferRewardConfig({
      isReferralOffer,
      integrationLevel,
      rewardRuleId,
      onboardingRewardRuleId,
      purchaseRewardSource,
      purchaseRewardRuleId,
    });

    const title =
      dto.title?.trim() ||
      (isReferralOffer ? 'Referral offer' : titleFromUrl(destinationUrl));
    const promoterRoles = this.normalizePromoterRoles(dto.promoterRoles);
    const status = dto.status ?? AffiliateOfferStatus.DRAFT;
    const publishNow = status === AffiliateOfferStatus.ACTIVE;

    const created = await this.prisma.affiliateOffer.create({
      data: {
        slug: uniqueSlug(title),
        type,
        businessId: dto.businessId ?? null,
        categoryId: dto.categoryId ?? null,
        title,
        subtitle: dto.subtitle ?? null,
        description: dto.description ?? null,
        imageUrl: dto.imageUrl ?? null,
        destinationUrl,
        integrationLevel,
        trackingMethod: dto.trackingMethod ?? 'INTERNAL_REDIRECT',
        eligibilityScope: dto.eligibilityScope ?? 'GLOBAL',
        eligibility: (dto.eligibility ?? null) as Prisma.InputJsonValue | null,
        promoterRoles,
        customerBenefit: (dto.customerBenefit ?? null) as Prisma.InputJsonValue | null,
        rewardRuleId,
        isReferralOffer,
        referralRoles,
        onboardingRewardRuleId,
        purchaseRewardSource,
        purchaseRewardRuleId,
        holdDays: dto.holdDays ?? 0,
        status,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
        allowOwnerPromotion: dto.allowOwnerPromotion ?? false,
        identityUnverifiable: !isReferralOffer,
        createdByUserId: adminUserId,
        approvedByUserId: publishNow ? adminUserId : null,
        approvedAt: publishNow ? new Date() : null,
      },
    });

    return { success: true, data: created };
  }

  async updateOffer(id: string, dto: UpdateOfferDto, adminUserId?: string) {
    const offer = await this.requireOffer(id);
    const isReferralOffer =
      dto.isReferralOffer !== undefined
        ? dto.isReferralOffer
        : Boolean(offer.isReferralOffer);

    if (!isReferralOffer && dto.destinationUrl !== undefined && !isHttpUrl(dto.destinationUrl)) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'INVALID_DESTINATION_URL',
        errors: ['destinationUrl must be an absolute http(s) URL'],
      });
    }

    const referralRoles = isReferralOffer
      ? dto.referralRoles !== undefined
        ? this.normalizeOfferReferralRoles(dto.referralRoles)
        : (offer.referralRoles ?? [])
      : [];
    const destinationUrl = isReferralOffer
      ? buildReferralDestinationPath(referralRoles)
      : (dto.destinationUrl ?? offer.destinationUrl);
    const integrationLevel = isReferralOffer
      ? AffiliateIntegrationLevel.MANUAL_CONFIRMATION
      : (offer.integrationLevel ?? AffiliateIntegrationLevel.LINK_ONLY);
    const rewardRuleId =
      dto.rewardRuleId !== undefined ? dto.rewardRuleId || null : offer.rewardRuleId;
    const onboardingRewardRuleId = isReferralOffer
      ? dto.onboardingRewardRuleId !== undefined
        ? dto.onboardingRewardRuleId || null
        : offer.onboardingRewardRuleId
      : null;
    const purchaseRewardSource = isReferralOffer
      ? (dto.purchaseRewardSource ??
        offer.purchaseRewardSource ??
        AffiliatePurchaseRewardSource.NONE)
      : AffiliatePurchaseRewardSource.NONE;
    const purchaseRewardRuleId =
      isReferralOffer && purchaseRewardSource === AffiliatePurchaseRewardSource.AFFILIATE_RULE
        ? dto.purchaseRewardRuleId !== undefined
          ? dto.purchaseRewardRuleId || null
          : offer.purchaseRewardRuleId
        : null;

    await this.validateOfferRewardConfig({
      isReferralOffer,
      integrationLevel,
      rewardRuleId,
      onboardingRewardRuleId,
      purchaseRewardSource,
      purchaseRewardRuleId,
    });

    const nextStatus = dto.status as AffiliateOfferStatus | undefined;
    const publishNow =
      nextStatus === AffiliateOfferStatus.ACTIVE &&
      offer.status !== AffiliateOfferStatus.ACTIVE;

    const updated = await this.prisma.affiliateOffer.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.subtitle !== undefined ? { subtitle: dto.subtitle } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl } : {}),
        destinationUrl,
        integrationLevel,
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.eligibilityScope !== undefined
          ? { eligibilityScope: dto.eligibilityScope }
          : {}),
        ...(dto.eligibility !== undefined
          ? { eligibility: dto.eligibility as Prisma.InputJsonValue }
          : {}),
        ...(dto.promoterRoles !== undefined
          ? { promoterRoles: this.normalizePromoterRoles(dto.promoterRoles) }
          : {}),
        ...(dto.customerBenefit !== undefined
          ? { customerBenefit: dto.customerBenefit as Prisma.InputJsonValue }
          : {}),
        rewardRuleId,
        isReferralOffer,
        referralRoles,
        onboardingRewardRuleId,
        purchaseRewardSource,
        purchaseRewardRuleId,
        identityUnverifiable: !isReferralOffer,
        ...(dto.holdDays !== undefined ? { holdDays: dto.holdDays } : {}),
        ...(dto.startsAt !== undefined
          ? { startsAt: dto.startsAt ? new Date(dto.startsAt) : null }
          : {}),
        ...(dto.endsAt !== undefined
          ? { endsAt: dto.endsAt ? new Date(dto.endsAt) : null }
          : {}),
        ...(dto.allowOwnerPromotion !== undefined
          ? { allowOwnerPromotion: dto.allowOwnerPromotion }
          : {}),
        ...(nextStatus !== undefined ? { status: nextStatus } : {}),
        ...(publishNow
          ? {
              approvedByUserId: adminUserId ?? null,
              approvedAt: new Date(),
            }
          : {}),
      },
    });

    return { success: true, data: updated };
  }

  async approveOffer(id: string, adminUserId: string) {
    const offer = await this.requireOffer(id);
    if (!offer.isReferralOffer && !isHttpUrl(offer.destinationUrl)) {
      throw new BadRequestException('Offer destination URL is not valid');
    }
    if (offer.rewardRuleId) {
      const rule = await this.prisma.affiliateRewardRule.findUnique({
        where: { id: offer.rewardRuleId },
      });
      if (rule) {
        this.rewards.assertVerifiable(offer.integrationLevel, rule.qualifyingEvent);
      }
    }

    const updated = await this.prisma.affiliateOffer.update({
      where: { id },
      data: {
        status: AffiliateOfferStatus.ACTIVE,
        approvedByUserId: adminUserId,
        approvedAt: new Date(),
      },
    });
    return { success: true, data: updated };
  }

  async setOfferStatus(id: string, status: AffiliateOfferStatus) {
    await this.requireOffer(id);
    const updated = await this.prisma.affiliateOffer.update({
      where: { id },
      data: { status },
    });
    return { success: true, data: updated };
  }

  // ── Campaigns ──────────────────────────────────────────────────────────

  async listCampaigns() {
    const campaigns = await this.prisma.affiliateCampaign.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { offers: true } } },
    });
    return { success: true, data: campaigns };
  }

  async createCampaign(dto: CreateCampaignDto, adminUserId: string) {
    const code = await this.allocateCampaignCode();

    const campaign = await this.prisma.affiliateCampaign.create({
      data: {
        code,
        name: dto.name,
        description: dto.description ?? null,
        status: dto.status ?? AffiliateCampaignStatus.DRAFT,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
        eligibilityScope: dto.eligibilityScope ?? 'GLOBAL',
        eligibility: (dto.eligibility ?? null) as Prisma.InputJsonValue | null,
        rewardCapUnits:
          dto.rewardCapUnits !== undefined
            ? new Prisma.Decimal(dto.rewardCapUnits)
            : null,
        rewardCapUnit: dto.rewardCapUnit ?? AffiliateRewardUnit.POINTS,
        defaultRewardRuleId: dto.defaultRewardRuleId ?? null,
        defaultAttributionWindowDays: dto.defaultAttributionWindowDays ?? null,
        createdByUserId: adminUserId,
      },
    });

    if (dto.offerIds?.length) {
      await this.prisma.affiliateCampaignOffer.createMany({
        data: dto.offerIds.map((offerId) => ({
          campaignId: campaign.id,
          offerId,
        })),
        skipDuplicates: true,
      });
    }

    return { success: true, data: campaign };
  }

  async updateCampaignStatus(id: string, status: AffiliateCampaignStatus) {
    const campaign = await this.prisma.affiliateCampaign.findUnique({
      where: { id },
    });
    if (!campaign) throw new NotFoundException('Campaign not found');
    const updated = await this.prisma.affiliateCampaign.update({
      where: { id },
      data: { status },
    });
    return { success: true, data: updated };
  }

  private async allocateCampaignCode(): Promise<string> {
    const last = await this.prisma.affiliateCampaign.findFirst({
      orderBy: { createdAt: 'desc' },
      select: { code: true },
    });
    let next = 1;
    const match = last?.code?.match(/^CAM-(\d+)$/);
    if (match) next = Number(match[1]) + 1;
    for (let attempt = 0; attempt < 50; attempt++) {
      const candidate = `CAM-${String(next + attempt).padStart(5, '0')}`;
      const clash = await this.prisma.affiliateCampaign.findUnique({
        where: { code: candidate },
        select: { id: true },
      });
      if (!clash) return candidate;
    }
    throw new Error('Could not allocate a campaign code');
  }

  // ── Conversions ────────────────────────────────────────────────────────

  async listConversions(query: ConversionQueryDto) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const where: Prisma.AffiliateConversionWhereInput = {
      ...(query.conversionStatus
        ? { status: query.conversionStatus as any }
        : {}),
      ...(query.offerId ? { offerId: query.offerId } : {}),
      ...(query.from || query.to
        ? {
            occurredAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.affiliateConversion.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          attribution: true,
          ledger: true,
        },
      }),
      this.prisma.affiliateConversion.count({ where }),
    ]);
    return {
      success: true,
      data: items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  // ── Reconciliation ─────────────────────────────────────────────────────

  async reconciliation(query: ReconciliationQueryDto) {
    const queues = [
      'unmatched_conversions',
      'duplicate_transactions',
      'negative_balances',
      'over_budget_campaigns',
      'identity_unverifiable',
    ] as const;

    if (query.queue && !queues.includes(query.queue as any)) {
      throw new BadRequestException(`Unknown reconciliation queue: ${query.queue}`);
    }

    const wanted = query.queue ? [query.queue] : [...queues];
    const result: Record<string, unknown> = {};

    for (const queue of wanted) {
      switch (queue) {
        case 'unmatched_conversions': {
          const items = await this.prisma.affiliateConversion.findMany({
            where: { status: 'UNMATCHED' },
            orderBy: { occurredAt: 'desc' },
            take: 50,
          });
          result[queue] = { count: items.length, items };
          break;
        }
        case 'duplicate_transactions': {
          const items = await this.prisma.affiliateConversion.findMany({
            where: { status: 'DUPLICATE' },
            take: 50,
          });
          result[queue] = { count: items.length, items };
          break;
        }
        case 'negative_balances': {
          const reversalRows = await this.prisma.affiliateRewardLedger.groupBy({
            by: ['localAffiliateId'],
            where: { entryType: 'REVERSAL' },
          });
          const items: Array<{ localAffiliateId: string; available: number }> = [];
          for (const row of reversalRows) {
            const balances = await this.rewards.getBalances(row.localAffiliateId);
            if (balances.available < 0) {
              items.push({
                localAffiliateId: row.localAffiliateId,
                available: balances.available,
              });
            }
          }
          result[queue] = { count: items.length, items };
          break;
        }
        case 'over_budget_campaigns': {
          const campaigns = await this.prisma.affiliateCampaign.findMany({
            where: { rewardCapUnits: { not: null } },
            select: {
              id: true,
              code: true,
              name: true,
              rewardCapUnits: true,
              budgetUnitsIssued: true,
              status: true,
            },
          });
          const items = campaigns.filter(
            (c) =>
              c.rewardCapUnits &&
              new Prisma.Decimal(c.budgetUnitsIssued).greaterThanOrEqualTo(
                c.rewardCapUnits,
              ),
          );
          result[queue] = { count: items.length, items };
          break;
        }
        case 'identity_unverifiable': {
          const items = await this.prisma.affiliateOffer.findMany({
            where: { identityUnverifiable: true, status: 'ACTIVE' },
            select: { id: true, slug: true, title: true, type: true },
            take: 50,
          });
          result[queue] = { count: items.length, items };
          break;
        }
      }
    }

    return { success: true, data: result };
  }

  // ── Reports ────────────────────────────────────────────────────────────

  async reportOverview() {
    const [
      affiliates,
      activeOffers,
      activeCampaigns,
      conversions,
      bySource,
      byStatus,
      ledgers,
    ] = await Promise.all([
      this.prisma.localAffiliateProfile.count(),
      this.prisma.affiliateOffer.count({ where: { status: 'ACTIVE' } }),
      this.prisma.affiliateCampaign.count({
        where: { status: { in: ['ACTIVE', 'SCHEDULED'] } },
      }),
      this.prisma.affiliateConversion.count(),
      this.prisma.affiliateConversion.groupBy({
        by: ['source'],
        _count: { _all: true },
        _sum: { amountMinor: true },
      }),
      this.prisma.affiliateConversion.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.affiliateRewardLedger.groupBy({
        by: ['status'],
        _sum: { units: true },
      }),
    ]);

    return {
      success: true,
      data: {
        totals: { affiliates, activeOffers, activeCampaigns, conversions },
        bySource: bySource.map((row) => ({
          source: row.source,
          count: row._count._all,
          amountMinor: row._sum.amountMinor ?? 0,
        })),
        conversionsByStatus: Object.fromEntries(
          byStatus.map((row) => [row.status, row._count._all]),
        ),
        rewardsByStatus: Object.fromEntries(
          ledgers.map((row) => [row.status, Number(row._sum.units ?? 0)]),
        ),
      },
    };
  }

  // ── Guards ─────────────────────────────────────────────────────────────

  private async requireOffer(id: string) {
    const offer = await this.prisma.affiliateOffer.findUnique({ where: { id } });
    if (!offer) throw new NotFoundException('Offer not found');
    return offer;
  }

  /**
   * Validates the reward rule(s) attached to an offer. Standard offers are
   * link-only, so only LINK_CLICK rules are accepted. Referral offers can wire
   * one rule per stage: click, onboarding completion and purchase.
   */
  private async validateOfferRewardConfig(input: {
    isReferralOffer: boolean;
    integrationLevel: AffiliateIntegrationLevel;
    rewardRuleId?: string | null;
    onboardingRewardRuleId?: string | null;
    purchaseRewardSource?: AffiliatePurchaseRewardSource;
    purchaseRewardRuleId?: string | null;
  }) {
    const checkRule = async (
      ruleId: string,
      expectedEvent: AffiliateQualifyingEvent | null,
      errorCode: string,
      message: string,
    ) => {
      const rule = await this.prisma.affiliateRewardRule.findUnique({
        where: { id: ruleId },
      });
      if (!rule) throw new NotFoundException('Reward rule not found');
      if (expectedEvent && rule.qualifyingEvent !== expectedEvent) {
        throw new BadRequestException({
          statusCode: 400,
          message: errorCode,
          errors: [message],
        });
      }
      this.rewards.assertVerifiable(input.integrationLevel, rule.qualifyingEvent);
      return rule;
    };

    if (!input.isReferralOffer) {
      if (input.rewardRuleId) {
        await checkRule(input.rewardRuleId, null, 'INVALID_REWARD_RULE', 'Invalid reward rule');
      }
      return;
    }

    if (input.rewardRuleId) {
      await checkRule(
        input.rewardRuleId,
        AffiliateQualifyingEvent.LINK_CLICK,
        'INVALID_CLICK_REWARD_RULE',
        'Click rewards must use a LINK_CLICK reward rule.',
      );
    }
    if (input.onboardingRewardRuleId) {
      await checkRule(
        input.onboardingRewardRuleId,
        AffiliateQualifyingEvent.ONBOARDING_COMPLETED,
        'INVALID_ONBOARDING_REWARD_RULE',
        'Onboarding rewards must use an ONBOARDING_COMPLETED reward rule.',
      );
    }
    if (input.purchaseRewardSource === AffiliatePurchaseRewardSource.AFFILIATE_RULE) {
      if (!input.purchaseRewardRuleId) {
        throw new BadRequestException({
          statusCode: 400,
          message: 'PURCHASE_REWARD_RULE_REQUIRED',
          errors: ['Choose a purchase reward rule or switch the purchase reward source.'],
        });
      }
      await checkRule(
        input.purchaseRewardRuleId,
        AffiliateQualifyingEvent.APPROVED_PURCHASE,
        'INVALID_PURCHASE_REWARD_RULE',
        'Purchase rewards must use an APPROVED_PURCHASE reward rule.',
      );
    }
  }

  private normalizeOfferReferralRoles(roles?: Role[] | string[] | null): string[] {
    const normalized = normalizeReferralRoles(roles as string[] | null);
    const requested = new Set(
      (roles ?? []).map((role) => String(role).trim().toUpperCase()).filter(Boolean),
    );
    if (requested.size !== normalized.length) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'INVALID_REFERRAL_ROLES',
        errors: [
          `Referral roles must be one of: ${['BUSINESS', 'CUSTOMER', 'PARTNER', 'AGENT', 'CONSULTANT', 'ACCOUNT_MANAGER'].join(', ')}.`,
        ],
      });
    }
    return normalized;
  }

  /**
   * Validates and de-duplicates the account types allowed to promote an offer.
   * Admin accounts can never earn from the programme, so they are rejected.
   */
  private normalizePromoterRoles(roles?: Role[] | null): Role[] {
    if (!roles || roles.length === 0) return [];
    const unique = [...new Set(roles)];
    const invalid = unique.filter((role) => !AFFILIATE_PROMOTER_ROLES.includes(role));
    if (invalid.length > 0) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'INVALID_PROMOTER_ROLES',
        errors: [
          `${invalid.join(', ')} cannot promote offers. Choose from ${AFFILIATE_PROMOTER_ROLES.join(', ')}.`,
        ],
      });
    }
    return unique;
  }

  /** Exposed for the seed script and tests. */
  async seedDefaults() {
    return nextAffiliateCode(this.prisma as any);
  }
}
