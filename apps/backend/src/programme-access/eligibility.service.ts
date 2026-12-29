import { Injectable } from '@nestjs/common';
import {
  MembershipTier,
  OnboardingRoute,
  PlanTier,
  Role,
  TaskAssignmentTargetKind,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FOUNDATIONAL_ACTIVE_STATUSES } from '../foundational-programme/foundational.constants';

export interface ProgrammeAccessSettings {
  trialFree: boolean;
  trialDays: number;
  trialFreeSince: Date | null;
}

export interface BusinessProfileAccessShape {
  id?: string;
  membershipStatus: string;
  membershipPlanName: string | null;
  membershipExpiresAt: Date | null;
  hasPaidVerificationFee: boolean;
  verificationFeePaidAt: Date | null;
  trialAccessDays: number;
  trialAccessExpiresAt: Date | null;
  createdAt: Date;
  selectedRoute?: OnboardingRoute | null;
  profileSetupCompletedAt?: Date | null;
}

export interface UserAccessShape {
  role: Role;
  businessProfile: BusinessProfileAccessShape | null;
  customerProfile: { membershipStatus: string } | null;
}

export interface BaseAccess {
  isPaid: boolean;
  isTrial: boolean;
}

export interface TargetSnapshot extends BaseAccess {
  userId: string;
  role: Role;
  businessId: string | null;
  membershipPlanId: string | null;
  membershipTier: PlanTier | null;
  activeAccessPlanIds: string[];
  activeFoundationalProgrammeIds: string[];
}

export interface TaskTargetShape {
  kind: TaskAssignmentTargetKind;
  targetKey?: string;
  membershipPlanId?: string | null;
  membershipPlanTier?: PlanTier | null;
  accessPlanId?: string | null;
  foundationalProgrammeId?: string | null;
}

/** Profile `MembershipTier` uses `Normal` for the plan `Standard` tier. */
export function mapProfileTierToPlanTier(
  tier: MembershipTier | null | undefined,
): PlanTier | null {
  switch (tier) {
    case MembershipTier.Normal:
      return PlanTier.Standard;
    case MembershipTier.Pro:
      return PlanTier.Pro;
    case MembershipTier.ProPlus:
      return PlanTier.ProPlus;
    default:
      return null;
  }
}

function parseMandateTier(raw: string | null | undefined): PlanTier | null {
  if (!raw) return null;
  const normalised = raw.trim().toLowerCase();
  if (normalised === 'standard' || normalised === 'normal') return PlanTier.Standard;
  if (normalised === 'pro') return PlanTier.Pro;
  if (normalised === 'pro+' || normalised === 'proplus' || normalised === 'pro_plus') {
    return PlanTier.ProPlus;
  }
  return null;
}

/**
 * Shared programme eligibility + task-target resolver.
 *
 * `resolveUserAccess` is a pure function carrying the exact legacy paid/trial
 * semantics used by the task engine, plus one account-first guard: when the
 * trial is made free, automatic trials only apply to legacy backfilled
 * profiles or account-first profiles that explicitly chose the trial route
 * (never to abandoned shell accounts).
 */
@Injectable()
export class ProgrammeAccessEligibilityService {
  constructor(private readonly prisma: PrismaService) {}

  async getProgrammeAccessSettings(): Promise<ProgrammeAccessSettings> {
    const rows = await this.prisma.programmeSetting.findMany({
      where: { key: { in: ['trial_free', 'trial_access_days'] } },
      select: { key: true, value: true, updatedAt: true },
    });
    const map = new Map(rows.map((row) => [row.key, row]));
    const trialFreeSetting = map.get('trial_free');
    const trialSetting = map.get('trial_access_days');
    const configuredTrialDays = trialSetting ? parseInt(trialSetting.value, 10) : 14;
    const trialFree = trialFreeSetting ? trialFreeSetting.value === 'true' : false;

    return {
      trialFree,
      trialDays: Number.isNaN(configuredTrialDays) ? 14 : configuredTrialDays,
      trialFreeSince: trialFree ? trialFreeSetting?.updatedAt ?? null : null,
    };
  }

  resolveUserAccess(
    user: UserAccessShape,
    settings: ProgrammeAccessSettings,
    now: Date = new Date(),
  ): BaseAccess {
    const businessProfile = user.businessProfile;

    const membershipStatus = (businessProfile?.membershipStatus ?? '').toLowerCase();
    const membershipExpiresAt = businessProfile?.membershipExpiresAt
      ? new Date(businessProfile.membershipExpiresAt)
      : null;
    const hasActiveMembership =
      Boolean(businessProfile?.membershipPlanName) &&
      ['active', 'trial', 'past_due'].includes(membershipStatus) &&
      (!membershipExpiresAt || membershipExpiresAt.getTime() > now.getTime());

    if (hasActiveMembership) {
      return { isPaid: true, isTrial: false };
    }

    if (user.role === Role.CUSTOMER) {
      const customerStatus = (user.customerProfile?.membershipStatus ?? '').toLowerCase();
      return {
        isPaid: customerStatus === 'active' || customerStatus === 'past_due',
        isTrial: false,
      };
    }

    if (!businessProfile) {
      return { isPaid: false, isTrial: false };
    }

    const hasTrialEntitlement =
      Boolean(businessProfile.hasPaidVerificationFee) ||
      Boolean(businessProfile.trialAccessExpiresAt) ||
      settings.trialFree;

    let trialExpiresAt = businessProfile.trialAccessExpiresAt
      ? new Date(businessProfile.trialAccessExpiresAt)
      : null;

    if (
      !trialExpiresAt &&
      businessProfile.hasPaidVerificationFee &&
      businessProfile.verificationFeePaidAt
    ) {
      const paidAt = new Date(businessProfile.verificationFeePaidAt);
      const days = businessProfile.trialAccessDays || settings.trialDays;
      trialExpiresAt = new Date(paidAt.getTime() + days * 24 * 60 * 60 * 1000);
    }

    if (!trialExpiresAt && settings.trialFree) {
      // Account-first guard: a shell profile is created before route selection.
      // Never grant an automatic trial unless the profile is a legacy
      // backfilled account or explicitly selected FREE_TRIAL.
      const selectedRoute = businessProfile.selectedRoute ?? null;
      // Strict `!== null` is intentional so older fixtures/selects that omit
      // `profileSetupCompletedAt` (`undefined`) retain legacy trial parity,
      // while DB shell profiles (explicit `null`) do not get auto-trials.
      const isLegacyProfile =
        selectedRoute === null && businessProfile.profileSetupCompletedAt !== null;
      const explicitFreeTrial = selectedRoute === OnboardingRoute.FREE_TRIAL;
      if (isLegacyProfile || explicitFreeTrial) {
        const profileCreatedAt = businessProfile.createdAt
          ? new Date(businessProfile.createdAt)
          : null;
        const trialFreeSince = settings.trialFreeSince;
        const trialStartedAt = !profileCreatedAt
          ? trialFreeSince
          : trialFreeSince && trialFreeSince.getTime() > profileCreatedAt.getTime()
            ? trialFreeSince
            : profileCreatedAt;
        if (trialStartedAt && !Number.isNaN(trialStartedAt.getTime())) {
          trialExpiresAt = new Date(
            trialStartedAt.getTime() + settings.trialDays * 24 * 60 * 60 * 1000,
          );
        }
      }
    }

    const isTrial =
      hasTrialEntitlement &&
      Boolean(trialExpiresAt && trialExpiresAt.getTime() > now.getTime());

    return { isPaid: false, isTrial };
  }

  /**
   * Resolve the full target snapshot for one user (paid/trial + matched
   * membership plan id/tier + active access plan ids).
   */
  async resolveTargetSnapshot(
    userId: string,
    now: Date = new Date(),
  ): Promise<TargetSnapshot | null> {
    const snapshots = await this.resolveTargetSnapshots(userId ? [userId] : [], now);
    return snapshots.get(userId) ?? null;
  }

  /** Batch-resolve target snapshots without N+1 queries. */
  async resolveTargetSnapshots(
    userIds: string[],
    now: Date = new Date(),
  ): Promise<Map<string, TargetSnapshot>> {
    const uniqueIds = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
    if (uniqueIds.length === 0) return new Map();

    const [settings, users] = await Promise.all([
      this.getProgrammeAccessSettings(),
      this.prisma.user.findMany({
        where: { id: { in: uniqueIds } },
        select: {
          id: true,
          role: true,
          businessProfile: {
            select: {
              id: true,
              membershipStatus: true,
              membershipPlanName: true,
              membershipTier: true,
              membershipExpiresAt: true,
              hasPaidVerificationFee: true,
              verificationFeePaidAt: true,
              trialAccessDays: true,
              trialAccessExpiresAt: true,
              createdAt: true,
              selectedRoute: true,
              profileSetupCompletedAt: true,
            },
          },
          customerProfile: { select: { membershipStatus: true } },
        },
      }),
    ]);

    const businessIds = users
      .map((u) => u.businessProfile?.id)
      .filter((id): id is string => Boolean(id));

    const [accessPurchases, plans, mandates, installmentRows, foundationalEnrolments] = await Promise.all([
      businessIds.length
        ? this.prisma.accessPurchase.findMany({
            where: { businessId: { in: businessIds }, status: 'ACTIVE', expiresAt: { gt: now } },
            select: { businessId: true, accessPlanId: true },
          })
        : Promise.resolve([] as Array<{ businessId: string; accessPlanId: string }>),
      this.prisma.membershipPlan.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true },
      }),
      this.prisma.recurringSubscription.findMany({
        where: {
          OR: [
            { userId: { in: uniqueIds } },
            ...(businessIds.length ? [{ businessId: { in: businessIds } }] : []),
          ],
          scope: 'MEMBERSHIP',
          status: { in: ['ACTIVE', 'PAST_DUE'] },
          membershipPlanId: { not: null },
        },
        orderBy: { createdAt: 'desc' },
        select: { userId: true, businessId: true, membershipPlanId: true, membershipTier: true },
      }),
      businessIds.length
        ? this.prisma.membershipInstallmentSubscription.findMany({
            where: { status: 'active', businessId: { in: businessIds } },
            select: { businessId: true, tierId: true },
          })
        : Promise.resolve([] as Array<{ businessId: string; tierId: string }>),
      businessIds.length && this.prisma.foundationalEnrolment?.findMany
        ? this.prisma.foundationalEnrolment.findMany({
            where: {
              businessId: { in: businessIds },
              status: { in: FOUNDATIONAL_ACTIVE_STATUSES },
            },
            select: { businessId: true, programmeId: true },
          })
        : Promise.resolve([] as Array<{ businessId: string; programmeId: string }>),
    ]);
    const tierIds = [...new Set(installmentRows.map((row) => row.tierId).filter(Boolean))];
    const planTiers = tierIds.length
      ? await this.prisma.membershipPlanTier.findMany({
          where: { id: { in: tierIds } },
          select: { id: true, planId: true, tier: true },
        })
      : [];
    const planTierById = new Map(planTiers.map((tier) => [tier.id, tier]));
    const installments = installmentRows.flatMap((row) => {
      const tier = planTierById.get(row.tierId);
      return tier
        ? [{ businessId: row.businessId, tier: { planId: tier.planId, tier: tier.tier } }]
        : [];
    });

    const plansByName = new Map<string, string>();
    for (const plan of plans) {
      const key = plan.name.trim().toLowerCase();
      if (!plansByName.has(key)) plansByName.set(key, plan.id);
    }

    const accessPlansByBusiness = new Map<string, Set<string>>();
    for (const purchase of accessPurchases) {
      const set = accessPlansByBusiness.get(purchase.businessId) ?? new Set<string>();
      set.add(purchase.accessPlanId);
      accessPlansByBusiness.set(purchase.businessId, set);
    }

    const foundationalProgrammesByBusiness = new Map<string, Set<string>>();
    for (const enrolment of foundationalEnrolments) {
      const set =
        foundationalProgrammesByBusiness.get(enrolment.businessId) ?? new Set<string>();
      set.add(enrolment.programmeId);
      foundationalProgrammesByBusiness.set(enrolment.businessId, set);
    }

    const mandateByUser = new Map<string, (typeof mandates)[number]>();
    const mandateByBusiness = new Map<string, (typeof mandates)[number]>();
    for (const mandate of mandates) {
      if (mandate.userId && !mandateByUser.has(mandate.userId)) {
        mandateByUser.set(mandate.userId, mandate);
      }
      if (mandate.businessId && !mandateByBusiness.has(mandate.businessId)) {
        mandateByBusiness.set(mandate.businessId, mandate);
      }
    }
    const installmentByBusiness = new Map<string, (typeof installments)[number]>();
    for (const installment of installments) {
      if (!installmentByBusiness.has(installment.businessId)) {
        installmentByBusiness.set(installment.businessId, installment);
      }
    }

    const snapshots = new Map<string, TargetSnapshot>();
    for (const user of users) {
      const profile = user.businessProfile;
      const base = this.resolveUserAccess(
        {
          role: user.role,
          businessProfile: profile,
          customerProfile: user.customerProfile,
        },
        settings,
        now,
      );

      const businessId = profile?.id ?? null;
      const activeAccessPlanIds = businessId
        ? [...(accessPlansByBusiness.get(businessId) ?? new Set<string>())]
        : [];
      const activeFoundationalProgrammeIds = businessId
        ? [...(foundationalProgrammesByBusiness.get(businessId) ?? new Set<string>())]
        : [];

      let membershipPlanId: string | null = null;
      let membershipTier: PlanTier | null = mapProfileTierToPlanTier(profile?.membershipTier);

      if (base.isPaid && profile?.membershipPlanName) {
        membershipPlanId =
          plansByName.get(profile.membershipPlanName.trim().toLowerCase()) ?? null;
      }

      const mandate =
        (businessId ? mandateByBusiness.get(businessId) : undefined) ??
        mandateByUser.get(user.id);
      const installment = businessId ? installmentByBusiness.get(businessId) : undefined;

      // Fallback to an active mandate/installment only when profile-level
      // fields do not resolve the plan (never alters legacy isPaid).
      if (base.isPaid && !membershipPlanId && mandate?.membershipPlanId) {
        membershipPlanId = mandate.membershipPlanId;
      }
      if (base.isPaid && !membershipPlanId && installment?.tier) {
        membershipPlanId = installment.tier.planId;
      }
      if (!membershipTier && base.isPaid) {
        membershipTier = parseMandateTier(mandate?.membershipTier);
      }
      if (!membershipTier && base.isPaid && installment?.tier) {
        membershipTier = installment.tier.tier;
      }

      snapshots.set(user.id, {
        userId: user.id,
        role: user.role,
        businessId,
        ...base,
        membershipPlanId,
        membershipTier,
        activeAccessPlanIds,
        activeFoundationalProgrammeIds,
      });
    }

    return snapshots;
  }

  /** Does one enriched user snapshot satisfy a single task target? */
  matchesTaskTarget(snapshot: TargetSnapshot, target: TaskTargetShape): boolean {
    switch (target.kind) {
      case TaskAssignmentTargetKind.TRIAL:
        return snapshot.isTrial;
      case TaskAssignmentTargetKind.ACCESS_PLAN:
        if (!target.accessPlanId) {
          return snapshot.activeAccessPlanIds.length > 0;
        }
        return snapshot.activeAccessPlanIds.includes(target.accessPlanId);
      case TaskAssignmentTargetKind.MEMBERSHIP_PLAN: {
        if (!snapshot.isPaid) return false;
        if (!target.membershipPlanId) return true;
        if (snapshot.membershipPlanId !== target.membershipPlanId) return false;
        if (target.membershipPlanTier && snapshot.membershipTier !== target.membershipPlanTier) {
          return false;
        }
        return true;
      }
      case TaskAssignmentTargetKind.FOUNDATIONAL_PROGRAMME: {
        const activeIds = snapshot.activeFoundationalProgrammeIds ?? [];
        if (!target.foundationalProgrammeId) {
          return activeIds.length > 0;
        }
        return activeIds.includes(target.foundationalProgrammeId);
      }
      default:
        return false;
    }
  }

  /** First matching target (caller controls target ordering / priority). */
  firstMatchingTarget<T extends TaskTargetShape>(
    snapshot: TargetSnapshot,
    targets: T[],
  ): T | null {
    for (const target of targets) {
      if (this.matchesTaskTarget(snapshot, target)) return target;
    }
    return null;
  }

  matchesAnyTarget(snapshot: TargetSnapshot, targets: TaskTargetShape[]): boolean {
    return targets.some((target) => this.matchesTaskTarget(snapshot, target));
  }

  /** Deterministic target key used by the DB unique constraint + analytics. */
  buildTargetKey(target: {
    kind: TaskAssignmentTargetKind;
    membershipPlanId?: string | null;
    membershipPlanTier?: PlanTier | null;
    accessPlanId?: string | null;
    foundationalProgrammeId?: string | null;
  }): string {
    switch (target.kind) {
      case TaskAssignmentTargetKind.TRIAL:
        return 'TRIAL';
      case TaskAssignmentTargetKind.MEMBERSHIP_PLAN:
        if (!target.membershipPlanId) return 'MEMBERSHIP:ALL';
        return `MEMBERSHIP:${target.membershipPlanId}${
          target.membershipPlanTier ? `:${target.membershipPlanTier}` : ''
        }`;
      case TaskAssignmentTargetKind.ACCESS_PLAN:
        return target.accessPlanId ? `ACCESS:${target.accessPlanId}` : 'ACCESS:ALL';
      case TaskAssignmentTargetKind.FOUNDATIONAL_PROGRAMME:
        return target.foundationalProgrammeId
          ? `FOUNDATIONAL:${target.foundationalProgrammeId}`
          : 'FOUNDATIONAL:ALL';
      default:
        return `UNKNOWN:${target.kind}`;
    }
  }

  /**
   * Order targets by matching priority: explicit membership plans, then access
   * passes, then foundational programmes, then trial. Within a kind the
   * original (createdAt) order is kept.
   */
  orderTargetsByPriority<T extends TaskTargetShape>(targets: T[]): T[] {
    const weight: Record<TaskAssignmentTargetKind, number> = {
      [TaskAssignmentTargetKind.MEMBERSHIP_PLAN]: 0,
      [TaskAssignmentTargetKind.ACCESS_PLAN]: 1,
      [TaskAssignmentTargetKind.FOUNDATIONAL_PROGRAMME]: 2,
      [TaskAssignmentTargetKind.TRIAL]: 3,
    };
    return [...targets].sort((a, b) => weight[a.kind] - weight[b.kind]);
  }
}
