import { Injectable, Logger } from '@nestjs/common';
import { AffiliateTaskStatus, MembershipTier, PlanTier } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type DelegationQuotaSource = 'MEMBERSHIP' | 'ACCESS_PASS' | 'NONE';

export interface DelegationAllowance {
  source: DelegationQuotaSource;
  planId: string | null;
  planName: string | null;
  /** Membership variant (raw `MembershipTier`) when source is MEMBERSHIP. */
  planTier: string | null;
  freeLimit: number;
  unlimited: boolean;
  used: number;
  /** null when unlimited. */
  remaining: number | null;
  /** True when this delegation should not charge the business wallet. */
  isFree: boolean;
  periodStart: Date | null;
  periodEnd: Date | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const FALLBACK_DAYS = 90;

/**
 * Resolves a business's free delegated-task allowance for its current
 * membership or access pass.
 *
 * Usage is counted from non-cancelled *assigned* tasks created inside the
 * entitlement period. Counting rows (not assignment events) means reassigning a
 * declined task never consumes two slots, while cancelling a task frees its
 * slot for a future delegation.
 */
@Injectable()
export class AffiliateTaskQuotaService {
  private readonly logger = new Logger(AffiliateTaskQuotaService.name);

  constructor(private readonly prisma: PrismaService) {}

  async resolve(
    businessId: string,
    opts: { excludeTaskId?: string } = {},
  ): Promise<DelegationAllowance> {
    const now = new Date();
    const business = await this.prisma.businessProfile.findFirst({
      where: { id: businessId, deletedAt: null },
      select: {
        id: true,
        membershipLevel: true,
        membershipStatus: true,
        membershipPlanName: true,
        membershipExpiresAt: true,
        membershipTier: true,
      },
    });

    if (!business) {
      return this.none();
    }

    // Older business rows only carry the membership level (e.g. "Gold") and
    // not the plan name. Treat that level as the plan identifier so their
    // delegated-task allowance still resolves.
    const planName =
      business.membershipPlanName ||
      (business.membershipLevel &&
      business.membershipLevel.toLowerCase() !== 'bronze'
        ? business.membershipLevel
        : null);

    const membershipActive =
      business.membershipStatus === 'active' &&
      !!planName &&
      (!business.membershipExpiresAt || business.membershipExpiresAt > now);

    if (membershipActive) {
      const plan = await this.prisma.membershipPlan.findFirst({
        where: { name: planName!, deletedAt: null },
        select: {
          id: true,
          name: true,
          freeDelegatedTasks: true,
          unlimitedFreeDelegatedTasks: true,
          tiers: {
            where: { tier: this.mapTier(business.membershipTier) },
            select: {
              durationDays: true,
              freeDelegatedTasks: true,
              unlimitedFreeDelegatedTasks: true,
            },
            take: 1,
          },
        },
      });

      const period = await this.membershipPeriod(business.id, business.membershipExpiresAt, plan);
      const tierConfig = plan?.tiers?.[0];
      return this.build(
        'MEMBERSHIP',
        plan?.id ?? null,
        plan?.name ?? planName,
        business.membershipTier ?? null,
        // The purchased variant carries its own allowance. Plan-level values
        // remain a fallback for plans created before per-variant quotas.
        tierConfig?.freeDelegatedTasks ?? plan?.freeDelegatedTasks ?? 0,
        // A paid membership whose plan row no longer exists keeps the legacy
        // "included" behaviour instead of silently charging the business.
        tierConfig?.unlimitedFreeDelegatedTasks ??
          plan?.unlimitedFreeDelegatedTasks ??
          true,
        businessId,
        period,
        opts.excludeTaskId,
      );
    }

    const purchase = await this.prisma.accessPurchase.findFirst({
      where: {
        businessId,
        status: 'ACTIVE',
        startsAt: { lte: now },
        expiresAt: { gt: now },
      },
      orderBy: { expiresAt: 'desc' },
      include: {
        accessPlan: {
          select: {
            id: true,
            name: true,
            freeDelegatedTasks: true,
            unlimitedFreeDelegatedTasks: true,
          },
        },
      },
    });

    if (purchase) {
      return this.build(
        'ACCESS_PASS',
        purchase.accessPlan.id,
        purchase.accessPlan.name,
        null,
        purchase.accessPlan.freeDelegatedTasks,
        purchase.accessPlan.unlimitedFreeDelegatedTasks,
        businessId,
        { start: purchase.startsAt, end: purchase.expiresAt },
        opts.excludeTaskId,
      );
    }

    return this.none();
  }

  /** Flattened snapshot persisted on the task for audit + fast UI display. */
  async snapshotForTask(businessId: string, excludeTaskId?: string) {
    const allowance = await this.resolve(businessId, { excludeTaskId });
    return {
      freeDelegation: allowance.isFree,
      delegationQuotaSource: allowance.source,
      delegationQuotaLimit: allowance.unlimited ? null : allowance.freeLimit,
      delegationQuotaUsed: allowance.used,
      delegationQuotaUnlimited: allowance.unlimited,
      delegationQuotaPeriodStart: allowance.periodStart,
    };
  }

  private async membershipPeriod(
    businessId: string,
    membershipExpiresAt: Date | null,
    plan: { tiers: Array<{ durationDays: number }> } | null,
  ): Promise<{ start: Date; end: Date }> {
    const now = new Date();
    const activeSubscription = await this.prisma.ecosystemSubscription.findFirst({
      where: {
        businessId,
        type: 'Membership',
        status: 'Active',
        startDate: { lte: now },
        endDate: { gte: now },
      },
      orderBy: { endDate: 'desc' },
      select: { startDate: true, endDate: true },
    });
    if (activeSubscription) {
      return { start: activeSubscription.startDate, end: activeSubscription.endDate };
    }

    const durationDays = plan?.tiers?.[0]?.durationDays ?? FALLBACK_DAYS;
    const end =
      membershipExpiresAt && membershipExpiresAt > now ? membershipExpiresAt : now;
    const start = new Date(Math.min(end.getTime() - durationDays * DAY_MS, now.getTime()));
    return { start, end };
  }

  private async build(
    source: DelegationQuotaSource,
    planId: string | null,
    planName: string | null,
    planTier: string | null,
    freeLimit: number,
    unlimited: boolean,
    businessId: string,
    period: { start: Date; end: Date },
    excludeTaskId?: string,
  ): Promise<DelegationAllowance> {
    const used = await this.prisma.affiliateTask.count({
      where: {
        businessId,
        createdAt: { gte: period.start, lte: period.end },
        assigneeId: { not: null },
        status: { not: AffiliateTaskStatus.CANCELLED },
        ...(excludeTaskId ? { id: { not: excludeTaskId } } : {}),
      },
    });

    if (unlimited) {
      return {
        source,
        planId,
        planName,
        planTier,
        freeLimit: 0,
        unlimited: true,
        used,
        remaining: null,
        isFree: true,
        periodStart: period.start,
        periodEnd: period.end,
      };
    }

    const remaining = Math.max(0, freeLimit - used);
    return {
      source,
      planId,
      planName,
      planTier,
      freeLimit,
      unlimited: false,
      used,
      remaining,
      isFree: used < freeLimit,
      periodStart: period.start,
      periodEnd: period.end,
    };
  }

  private none(): DelegationAllowance {
    return {
      source: 'NONE',
      planId: null,
      planName: null,
      planTier: null,
      freeLimit: 0,
      unlimited: false,
      used: 0,
      remaining: 0,
      isFree: false,
      periodStart: null,
      periodEnd: null,
    };
  }

  private mapTier(tier: MembershipTier): PlanTier {
    if (tier === MembershipTier.Pro) return PlanTier.Pro;
    if (tier === MembershipTier.ProPlus) return PlanTier.ProPlus;
    return PlanTier.Standard;
  }
}
