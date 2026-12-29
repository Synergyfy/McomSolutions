import {
  MembershipTier,
  OnboardingRoute,
  PlanTier,
  Role,
  TaskAssignmentTargetKind,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ProgrammeAccessEligibilityService,
  ProgrammeAccessSettings,
  UserAccessShape,
  mapProfileTierToPlanTier,
} from './eligibility.service';

const baseSettings: ProgrammeAccessSettings = {
  trialFree: false,
  trialDays: 14,
  trialFreeSince: null,
};

const NOW = new Date('2026-12-26T12:00:00.000Z');
const daysFromNow = (days: number) =>
  new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);

function makeUser(overrides: Partial<UserAccessShape> = {}): UserAccessShape {
  return {
    role: Role.BUSINESS,
    customerProfile: null,
    businessProfile: {
      id: 'biz-1',
      membershipStatus: 'inactive',
      membershipPlanName: null,
      membershipExpiresAt: null,
      hasPaidVerificationFee: false,
      verificationFeePaidAt: null,
      trialAccessDays: 14,
      trialAccessExpiresAt: null,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      selectedRoute: null,
      profileSetupCompletedAt: new Date('2026-12-01T00:00:00.000Z'),
    },
    ...overrides,
  };
}

describe('ProgrammeAccessEligibilityService', () => {
  let service: ProgrammeAccessEligibilityService;

  beforeEach(() => {
    service = new ProgrammeAccessEligibilityService({} as PrismaService);
  });

  describe('mapProfileTierToPlanTier', () => {
    it('maps Normal → Standard and keeps Pro variants', () => {
      expect(mapProfileTierToPlanTier(MembershipTier.Normal)).toBe(PlanTier.Standard);
      expect(mapProfileTierToPlanTier(MembershipTier.Pro)).toBe(PlanTier.Pro);
      expect(mapProfileTierToPlanTier(MembershipTier.ProPlus)).toBe(PlanTier.ProPlus);
      expect(mapProfileTierToPlanTier(MembershipTier.Free)).toBeNull();
      expect(mapProfileTierToPlanTier(null)).toBeNull();
    });
  });

  describe('resolveUserAccess (legacy parity)', () => {
    it('marks an active, unexpired membership as paid', () => {
      const user = makeUser({
        businessProfile: {
          ...makeUser().businessProfile!,
          membershipStatus: 'active',
          membershipPlanName: 'Gold',
          membershipExpiresAt: daysFromNow(10),
        },
      });
      expect(service.resolveUserAccess(user, baseSettings, NOW)).toEqual({
        isPaid: true,
        isTrial: false,
      });
    });

    it('does not treat an expired membership as paid', () => {
      const user = makeUser({
        businessProfile: {
          ...makeUser().businessProfile!,
          membershipStatus: 'active',
          membershipPlanName: 'Gold',
          membershipExpiresAt: daysFromNow(-1),
        },
      });
      expect(service.resolveUserAccess(user, baseSettings, NOW)).toEqual({
        isPaid: false,
        isTrial: false,
      });
    });

    it('resolves paid customers from customerProfile status', () => {
      const user = makeUser({
        role: Role.CUSTOMER,
        businessProfile: null,
        customerProfile: { membershipStatus: 'past_due' },
      });
      expect(service.resolveUserAccess(user, baseSettings, NOW)).toEqual({
        isPaid: true,
        isTrial: false,
      });
    });

    it('grants a trial when the verification fee was paid and not expired', () => {
      const user = makeUser({
        businessProfile: {
          ...makeUser().businessProfile!,
          hasPaidVerificationFee: true,
          verificationFeePaidAt: daysFromNow(-3),
          trialAccessDays: 14,
        },
      });
      expect(service.resolveUserAccess(user, baseSettings, NOW)).toEqual({
        isPaid: false,
        isTrial: true,
      });
    });

    it('ends trial access once the configured trial window has expired', () => {
      const paidExpired = makeUser({
        businessProfile: {
          ...makeUser().businessProfile!,
          hasPaidVerificationFee: true,
          verificationFeePaidAt: daysFromNow(-20),
          trialAccessDays: 14,
        },
      });
      expect(service.resolveUserAccess(paidExpired, baseSettings, NOW).isTrial).toBe(false);

      const persistedExpired = makeUser({
        businessProfile: {
          ...makeUser().businessProfile!,
          trialAccessDays: 14,
          trialAccessExpiresAt: daysFromNow(-1),
          selectedRoute: OnboardingRoute.FREE_TRIAL,
        },
      });
      expect(
        service.resolveUserAccess(persistedExpired, { ...baseSettings, trialFree: true }, NOW)
          .isTrial,
      ).toBe(false);
    });

    it('uses the admin-configured trial duration for free trial access', () => {
      const settings = { ...baseSettings, trialFree: true, trialDays: 7 };
      const withinWindow = makeUser({
        businessProfile: {
          ...makeUser().businessProfile!,
          createdAt: daysFromNow(-5),
          selectedRoute: OnboardingRoute.FREE_TRIAL,
          profileSetupCompletedAt: null,
        },
      });
      expect(service.resolveUserAccess(withinWindow, settings, NOW).isTrial).toBe(true);

      const pastWindow = makeUser({
        businessProfile: {
          ...withinWindow.businessProfile!,
          createdAt: daysFromNow(-8),
        },
      });
      expect(service.resolveUserAccess(pastWindow, settings, NOW).isTrial).toBe(false);
    });

    it('grants an automatic trial to legacy backfilled profiles when the trial is free', () => {
      const settings = { ...baseSettings, trialFree: true };
      const user = makeUser({
        businessProfile: {
          ...makeUser().businessProfile!,
          createdAt: daysFromNow(-3),
          selectedRoute: null,
          profileSetupCompletedAt: daysFromNow(-3),
        },
      });
      expect(service.resolveUserAccess(user, settings, NOW).isTrial).toBe(true);
    });

    it('never grants an automatic trial to an account-first shell profile', () => {
      const settings = { ...baseSettings, trialFree: true };
      const shell = makeUser({
        businessProfile: {
          ...makeUser().businessProfile!,
          createdAt: daysFromNow(-3),
          selectedRoute: null,
          profileSetupCompletedAt: null,
        },
      });
      expect(service.resolveUserAccess(shell, settings, NOW).isTrial).toBe(false);

      const abandonedPass = makeUser({
        businessProfile: {
          ...shell.businessProfile!,
          selectedRoute: OnboardingRoute.PRODUCT_ACCESS_PASS,
        },
      });
      expect(service.resolveUserAccess(abandonedPass, settings, NOW).isTrial).toBe(false);
    });

    it('grants an automatic trial when an account-first user explicitly chose FREE_TRIAL', () => {
      const settings = { ...baseSettings, trialFree: true };
      const user = makeUser({
        businessProfile: {
          ...makeUser().businessProfile!,
          createdAt: daysFromNow(-3),
          selectedRoute: OnboardingRoute.FREE_TRIAL,
          profileSetupCompletedAt: null,
        },
      });
      expect(service.resolveUserAccess(user, settings, NOW).isTrial).toBe(true);
    });

    it('treats profiles from older fixtures (undefined new fields) as legacy', () => {
      const settings = { ...baseSettings, trialFree: true };
      const legacy = {
        role: Role.BUSINESS,
        customerProfile: null,
        businessProfile: {
          membershipStatus: 'inactive',
          membershipPlanName: null,
          membershipExpiresAt: null,
          hasPaidVerificationFee: false,
          verificationFeePaidAt: null,
          trialAccessDays: 14,
          trialAccessExpiresAt: null,
          createdAt: daysFromNow(-3),
        },
      };
      expect(service.resolveUserAccess(legacy, settings, NOW).isTrial).toBe(true);
    });
  });

  describe('task target helpers', () => {
    it('builds deterministic target keys', () => {
      expect(service.buildTargetKey({ kind: TaskAssignmentTargetKind.TRIAL })).toBe('TRIAL');
      expect(
        service.buildTargetKey({
          kind: TaskAssignmentTargetKind.MEMBERSHIP_PLAN,
          membershipPlanId: 'plan-1',
        }),
      ).toBe('MEMBERSHIP:plan-1');
      expect(
        service.buildTargetKey({
          kind: TaskAssignmentTargetKind.MEMBERSHIP_PLAN,
          membershipPlanId: 'plan-1',
          membershipPlanTier: PlanTier.ProPlus,
        }),
      ).toBe('MEMBERSHIP:plan-1:ProPlus');
      expect(
        service.buildTargetKey({
          kind: TaskAssignmentTargetKind.ACCESS_PLAN,
          accessPlanId: 'access-1',
        }),
      ).toBe('ACCESS:access-1');
      expect(
        service.buildTargetKey({
          kind: TaskAssignmentTargetKind.ACCESS_PLAN,
        }),
      ).toBe('ACCESS:ALL');
      expect(
        service.buildTargetKey({
          kind: TaskAssignmentTargetKind.MEMBERSHIP_PLAN,
        }),
      ).toBe('MEMBERSHIP:ALL');
      expect(
        service.buildTargetKey({
          kind: TaskAssignmentTargetKind.FOUNDATIONAL_PROGRAMME,
        }),
      ).toBe('FOUNDATIONAL:ALL');
      expect(
        service.buildTargetKey({
          kind: TaskAssignmentTargetKind.FOUNDATIONAL_PROGRAMME,
          foundationalProgrammeId: 'fp-1',
        }),
      ).toBe('FOUNDATIONAL:fp-1');
    });

    it('orders membership → access → foundational → trial', () => {
      const ordered = service.orderTargetsByPriority([
        { kind: TaskAssignmentTargetKind.TRIAL, targetKey: 'TRIAL' },
        {
          kind: TaskAssignmentTargetKind.FOUNDATIONAL_PROGRAMME,
          targetKey: 'FOUNDATIONAL:fp-1',
          foundationalProgrammeId: 'fp-1',
        },
        {
          kind: TaskAssignmentTargetKind.ACCESS_PLAN,
          targetKey: 'ACCESS:a',
          accessPlanId: 'a',
        },
        {
          kind: TaskAssignmentTargetKind.MEMBERSHIP_PLAN,
          targetKey: 'MEMBERSHIP:p:Pro',
          membershipPlanId: 'p',
          membershipPlanTier: PlanTier.Pro,
        },
      ]);
      expect(ordered.map((t) => t.targetKey)).toEqual([
        'MEMBERSHIP:p:Pro',
        'ACCESS:a',
        'FOUNDATIONAL:fp-1',
        'TRIAL',
      ]);
    });

    it('matches trial, membership plan/tier, access plan, and foundational programme targets (including wildcards)', () => {
      const snapshot = {
        userId: 'u1',
        role: Role.BUSINESS,
        businessId: 'b1',
        isPaid: true,
        isTrial: false,
        membershipPlanId: 'plan-gold',
        membershipTier: PlanTier.ProPlus,
        activeAccessPlanIds: ['access-mall'],
        activeFoundationalProgrammeIds: ['fp-starter'],
      };

      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.TRIAL,
        }),
      ).toBe(false);
      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.MEMBERSHIP_PLAN,
        }),
      ).toBe(true);
      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.MEMBERSHIP_PLAN,
          membershipPlanId: 'plan-gold',
        }),
      ).toBe(true);
      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.MEMBERSHIP_PLAN,
          membershipPlanId: 'plan-gold',
          membershipPlanTier: PlanTier.ProPlus,
        }),
      ).toBe(true);
      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.MEMBERSHIP_PLAN,
          membershipPlanId: 'plan-gold',
          membershipPlanTier: PlanTier.Pro,
        }),
      ).toBe(false);
      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.MEMBERSHIP_PLAN,
          membershipPlanId: 'plan-other',
        }),
      ).toBe(false);
      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.ACCESS_PLAN,
        }),
      ).toBe(true);
      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.ACCESS_PLAN,
          accessPlanId: 'access-mall',
        }),
      ).toBe(true);
      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.ACCESS_PLAN,
          accessPlanId: 'access-other',
        }),
      ).toBe(false);
      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.FOUNDATIONAL_PROGRAMME,
        }),
      ).toBe(true);
      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.FOUNDATIONAL_PROGRAMME,
          foundationalProgrammeId: 'fp-starter',
        }),
      ).toBe(true);
      expect(
        service.matchesTaskTarget(snapshot, {
          kind: TaskAssignmentTargetKind.FOUNDATIONAL_PROGRAMME,
          foundationalProgrammeId: 'fp-other',
        }),
      ).toBe(false);
    });

    it('requires an active paid membership for membership targets (trial does not match)', () => {
      const trialOnly = {
        userId: 'u2',
        role: Role.BUSINESS,
        businessId: 'b2',
        isPaid: false,
        isTrial: true,
        membershipPlanId: 'plan-gold',
        membershipTier: PlanTier.Standard,
        activeAccessPlanIds: [],
        activeFoundationalProgrammeIds: [],
      };
      expect(
        service.matchesTaskTarget(trialOnly, {
          kind: TaskAssignmentTargetKind.MEMBERSHIP_PLAN,
          membershipPlanId: 'plan-gold',
        }),
      ).toBe(false);
      expect(
        service.matchesTaskTarget(trialOnly, {
          kind: TaskAssignmentTargetKind.ACCESS_PLAN,
        }),
      ).toBe(false);
      expect(
        service.matchesTaskTarget(trialOnly, {
          kind: TaskAssignmentTargetKind.FOUNDATIONAL_PROGRAMME,
        }),
      ).toBe(false);
      expect(
        service.matchesTaskTarget(trialOnly, { kind: TaskAssignmentTargetKind.TRIAL }),
      ).toBe(true);
    });
  });

  describe('resolveTargetSnapshots (batched DB resolution)', () => {
    it('resolves membership plan by case-insensitive name and active access purchases', async () => {
      const prisma = {
        programmeSetting: { findMany: jest.fn().mockResolvedValue([]) },
        user: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'u1',
              role: Role.BUSINESS,
              businessProfile: {
                id: 'b1',
                membershipStatus: 'active',
                membershipPlanName: 'gold plan',
                membershipTier: MembershipTier.ProPlus,
                membershipExpiresAt: daysFromNow(5),
                hasPaidVerificationFee: false,
                verificationFeePaidAt: null,
                trialAccessDays: 14,
                trialAccessExpiresAt: null,
                createdAt: daysFromNow(-30),
                selectedRoute: OnboardingRoute.MEMBERSHIP,
                profileSetupCompletedAt: daysFromNow(-30),
              },
              customerProfile: null,
            },
          ]),
        },
        accessPurchase: {
          findMany: jest.fn().mockResolvedValue([{ businessId: 'b1', accessPlanId: 'access-1' }]),
        },
        membershipPlan: {
          findMany: jest.fn().mockResolvedValue([{ id: 'plan-1', name: 'Gold Plan' }]),
        },
        recurringSubscription: { findMany: jest.fn().mockResolvedValue([]) },
        membershipInstallmentSubscription: { findMany: jest.fn().mockResolvedValue([]) },
        membershipPlanTier: { findMany: jest.fn().mockResolvedValue([]) },
        foundationalEnrolment: {
          findMany: jest.fn().mockResolvedValue([{ businessId: 'b1', programmeId: 'fp-1' }]),
        },
      };
      const svc = new ProgrammeAccessEligibilityService(prisma as unknown as PrismaService);

      const snapshots = await svc.resolveTargetSnapshots(['u1'], NOW);
      const snapshot = snapshots.get('u1');
      expect(snapshot).toMatchObject({
        isPaid: true,
        isTrial: false,
        membershipPlanId: 'plan-1',
        membershipTier: PlanTier.ProPlus,
        activeAccessPlanIds: ['access-1'],
        activeFoundationalProgrammeIds: ['fp-1'],
      });
      expect(prisma.accessPurchase.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    });

    it('falls back to an active recurring mandate when profile plan cannot be matched', async () => {
      const prisma = {
        programmeSetting: { findMany: jest.fn().mockResolvedValue([]) },
        user: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'u2',
              role: Role.BUSINESS,
              businessProfile: {
                id: 'b2',
                membershipStatus: 'active',
                membershipPlanName: 'Legacy Plan Renamed',
                membershipTier: MembershipTier.Normal,
                membershipExpiresAt: null,
                hasPaidVerificationFee: false,
                verificationFeePaidAt: null,
                trialAccessDays: 14,
                trialAccessExpiresAt: null,
                createdAt: daysFromNow(-30),
                selectedRoute: OnboardingRoute.MEMBERSHIP,
                profileSetupCompletedAt: daysFromNow(-30),
              },
              customerProfile: null,
            },
          ]),
        },
        accessPurchase: { findMany: jest.fn().mockResolvedValue([]) },
        membershipPlan: { findMany: jest.fn().mockResolvedValue([]) },
        recurringSubscription: {
          findMany: jest
            .fn()
            .mockResolvedValue([
              { userId: 'u2', businessId: 'b2', membershipPlanId: 'plan-mandate', membershipTier: 'Pro' },
            ]),
        },
        membershipInstallmentSubscription: { findMany: jest.fn().mockResolvedValue([]) },
        membershipPlanTier: { findMany: jest.fn().mockResolvedValue([]) },
      };
      const svc = new ProgrammeAccessEligibilityService(prisma as unknown as PrismaService);

      const snapshot = await svc.resolveTargetSnapshot('u2', NOW);
      expect(snapshot?.membershipPlanId).toBe('plan-mandate');
      expect(snapshot?.membershipTier).toBe(PlanTier.Standard);
    });
  });
});
