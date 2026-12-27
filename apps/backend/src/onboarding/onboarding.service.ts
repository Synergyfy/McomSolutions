import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  OnboardingRoute,
  Prisma,
  Role,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LocationAssignmentService } from '../geography/location-assignment.service';
import type { ResolvedPostcode } from '../geography/postcode.service';
import {
  ProgrammeAccessEligibilityService,
  UserAccessShape,
} from '../programme-access/eligibility.service';
import { FeatureFlagsService } from '../common/feature-flags/feature-flags.service';
import { FeatureFlag } from '../common/feature-flags/feature-flag.constants';
import { BusinessAcquisitionService } from '../affiliate/business-acquisition.service';
import { AffiliateReferralService } from '../local-affiliate/affiliate-referral.service';
import { ProfileSyncService } from '../profile-sync/profile-sync.service';
import {
  FOUNDATIONAL_ACTIVE_STATUSES,
  mergeVersionSettings,
} from '../foundational-programme/foundational.constants';
import {
  SETUP_REQUIRED_FIELDS,
  OnboardingStage,
  UK_POSTCODE_REGEX,
  computeMissingSetupFields,
  deriveOnboardingStage,
} from './onboarding-stage';
import { RouteSelectionDto, RouteSelectionIntentDto, UpdateSetupDto } from './dto/onboarding.dto';

export const onboardingProfileSelect = {
  id: true,
  userId: true,
  businessName: true,
  businessType: true,
  postcode: true,
  sectorId: true,
  categoryId: true,
  subCategoryId: true,
  industry: true,
  category: true,
  subCategory: true,
  logoUrl: true,
  bannerUrl: true,
  phone: true,
  address: true,
  website: true,
  openingHours: true,
  googlePlaceId: true,
  isOnGoogle: true,
  locationAssignedAt: true,
  profileSetupCompletedAt: true,
  selectedRoute: true,
  selectedRouteAt: true,
  pendingRouteSelection: true,
  onboardingState: true,
  membershipStatus: true,
  membershipPlanName: true,
  membershipExpiresAt: true,
  hasPaidVerificationFee: true,
  verificationFeePaidAt: true,
  trialAccessDays: true,
  trialAccessExpiresAt: true,
  createdAt: true,
} satisfies Prisma.BusinessProfileSelect;

type OnboardingProfileRow = Prisma.BusinessProfileGetPayload<{
  select: typeof onboardingProfileSelect;
}>;

export interface FoundationalAccessSummary {
  active: boolean;
  enrolmentId?: string;
  status?: string;
  endsAt?: string | null;
  programmeName?: string;
  progressPercent?: number;
}

export interface AuthOnboardingSummary {
  onboardingStage: OnboardingStage | null;
  profileSetupCompleted: boolean;
  selectedRoute: OnboardingRoute | null;
  pendingRouteSelection: Prisma.JsonValue | null;
  foundationalAccess: FoundationalAccessSummary;
}

export interface AuthSummaryUserShape {
  id: string;
  role: Role;
  businessProfile: {
    id: string;
    membershipStatus: string;
    membershipPlanName: string | null;
    membershipExpiresAt: Date | null;
    hasPaidVerificationFee: boolean;
    verificationFeePaidAt: Date | null;
    trialAccessDays: number;
    trialAccessExpiresAt: Date | null;
    createdAt: Date;
    selectedRoute?: OnboardingRoute | null;
    pendingRouteSelection?: Prisma.JsonValue | null;
    profileSetupCompletedAt?: Date | null;
    onboardingState?: string | null;
  } | null;
  customerProfile?: { membershipStatus: string } | null;
}

function hasActiveMembershipProfile(
  profile: {
    membershipStatus: string;
    membershipPlanName: string | null;
    membershipExpiresAt: Date | null;
  },
  now: Date,
): boolean {
  const status = String(profile.membershipStatus || '').toLowerCase();
  const expires = profile.membershipExpiresAt ? new Date(profile.membershipExpiresAt) : null;
  return (
    Boolean(profile.membershipPlanName) &&
    ['active', 'trial', 'past_due'].includes(status) &&
    (!expires || expires.getTime() > now.getTime())
  );
}

@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: ProgrammeAccessEligibilityService,
    private readonly locationAssignment: LocationAssignmentService,
    private readonly featureFlags: FeatureFlagsService,
    private readonly businessAcquisition: BusinessAcquisitionService,
    private readonly affiliateReferrals: AffiliateReferralService,
    private readonly profileSync: ProfileSyncService,
  ) {}

  // ─── Route selection validation (shared with registration intent) ────────

  async validateRouteSelection(
    input: RouteSelectionDto | RouteSelectionIntentDto,
  ): Promise<Record<string, unknown>> {
    const route = input.route;
    if (!route) {
      throw new BadRequestException('Select how you want to join before continuing');
    }

    switch (route) {
      case OnboardingRoute.FREE_TRIAL:
        return { route: OnboardingRoute.FREE_TRIAL };

      case OnboardingRoute.FOUNDATIONAL_ACCESS: {
        if (!this.featureFlags.isEnabled(FeatureFlag.FOUNDATIONAL_PROGRAMME)) {
          throw new BadRequestException('Foundational Access Programme is not currently available');
        }
        const programmeId = input.programmeId?.trim();
        const optionId = input.optionId?.trim();
        if (!programmeId || !optionId) {
          throw new BadRequestException('Choose a programme and duration option');
        }
        const now = new Date();
        const programme = await this.prisma.foundationalProgramme.findFirst({
          where: { id: programmeId },
          select: {
            id: true,
            status: true,
            currentVersionId: true,
            availableFrom: true,
            availableUntil: true,
            currentVersion: { select: { settings: true } },
          },
        });
        if (
          !programme ||
          programme.status !== 'PUBLISHED' ||
          !programme.currentVersionId ||
          (programme.availableFrom && programme.availableFrom > now) ||
          (programme.availableUntil && programme.availableUntil < now)
        ) {
          throw new BadRequestException('Selected programme is not currently available');
        }
        const programmeSettings = mergeVersionSettings(programme.currentVersion?.settings);
        if (programmeSettings.invitationOnly || programmeSettings.externalEnrolment) {
          throw new BadRequestException(
            'This programme is not open for self-enrolment — contact your Account Manager',
          );
        }
        const option = await this.prisma.foundationalProgrammeOption.findFirst({
          where: {
            id: optionId,
            programmeId: programme.id,
            isActive: true,
          },
          select: { id: true, availableFrom: true, availableUntil: true },
        });
        if (
          !option ||
          (option.availableFrom && option.availableFrom > now) ||
          (option.availableUntil && option.availableUntil < now)
        ) {
          throw new BadRequestException('Selected programme option is not currently available');
        }
        return {
          route: OnboardingRoute.FOUNDATIONAL_ACCESS,
          programmeId: programme.id,
          optionId: option.id,
        };
      }

      case OnboardingRoute.PRODUCT_ACCESS_PASS: {
        const accessPlanId = input.accessPlanId?.trim();
        if (!accessPlanId) {
          throw new BadRequestException('Choose an access pass');
        }
        const plan = await this.prisma.accessPlan.findFirst({
          where: { id: accessPlanId, archived: false, deletedAt: null },
          select: { id: true },
        });
        if (!plan) {
          throw new BadRequestException('Selected access pass is no longer available');
        }
        return { route: OnboardingRoute.PRODUCT_ACCESS_PASS, accessPlanId: plan.id };
      }

      case OnboardingRoute.MEMBERSHIP: {
        const membershipPlanId = input.membershipPlanId?.trim();
        const membershipTier = input.membershipTier;
        if (!membershipPlanId || !membershipTier) {
          throw new BadRequestException('Choose a membership plan and tier');
        }
        const plan = await this.prisma.membershipPlan.findFirst({
          where: { id: membershipPlanId, archived: false, deletedAt: null },
          select: { id: true },
        });
        if (!plan) {
          throw new BadRequestException('Selected membership plan is no longer available');
        }
        const tier = await this.prisma.membershipPlanTier.findFirst({
          where: { planId: plan.id, tier: membershipTier },
          select: {
            id: true,
            paymentOptions: { where: { isActive: true }, select: { paymentPlan: true } },
          },
        });
        if (!tier) {
          throw new BadRequestException('Selected membership tier is not available for this plan');
        }
        if (input.paymentPlan) {
          const offersPaymentPlan = tier.paymentOptions.some(
            (option) => option.paymentPlan === input.paymentPlan,
          );
          if (!offersPaymentPlan) {
            throw new BadRequestException('Selected payment option is not available for this tier');
          }
        }
        const normalized: Record<string, unknown> = {
          route: OnboardingRoute.MEMBERSHIP,
          membershipPlanId: plan.id,
          membershipTier,
        };
        if (input.billing?.trim()) normalized.billing = input.billing.trim();
        if (input.paymentPlan) normalized.paymentPlan = input.paymentPlan;
        return normalized;
      }

      default:
        throw new BadRequestException('Unsupported onboarding route');
    }
  }

  // ─── Onboarding state ──────────────────────────────────────────────────────

  async getState(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        businessProfile: { select: onboardingProfileSelect },
        customerProfile: { select: { membershipStatus: true } },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    if (!user.businessProfile) throw new NotFoundException('Business profile not found');

    const profile = user.businessProfile;
    const now = new Date();
    const flags = this.featureFlags.snapshot();

    const [settings, feeSetting] = await Promise.all([
      this.availability.getProgrammeAccessSettings(),
      this.prisma.programmeSetting.findUnique({
        where: { key: 'verification_fee_amount' },
        select: { value: true },
      }),
    ]);
    const [accessPasses, foundational, catalog, foundationalHistoryCount, accessPassHistoryCount] = await Promise.all([
      this.prisma.accessPurchase.findMany({
        where: {
          businessId: profile.id,
          status: 'ACTIVE',
          expiresAt: { gt: now },
        },
        orderBy: { expiresAt: 'asc' },
        select: {
          id: true,
          accessPlanId: true,
          accessPlanName: true,
          startsAt: true,
          expiresAt: true,
        },
      }),
      flags.foundationalProgramme
        ? this.prisma.foundationalEnrolment.findFirst({
            where: {
              businessId: profile.id,
              status: { in: FOUNDATIONAL_ACTIVE_STATUSES },
            },
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              status: true,
              endsAt: true,
              startsAt: true,
              programmeName: true,
              optionName: true,
              progressPercent: true,
            },
          })
        : Promise.resolve(null),
      this.getRouteCatalog(flags, settings, now),
      flags.foundationalProgramme
        ? this.prisma.foundationalEnrolment.count({
            where: {
              businessId: profile.id,
              status: { notIn: ['PENDING_PAYMENT', 'CANCELLED'] },
            },
          })
        : Promise.resolve(0),
      this.prisma.accessPurchase.count({
        where: { businessId: profile.id },
      }),
    ]);

    const baseAccess = this.availability.resolveUserAccess(
      {
        role: user.role,
        businessProfile: profile,
        customerProfile: user.customerProfile,
      },
      settings,
      now,
    );
    const membershipActive = hasActiveMembershipProfile(profile, now);
    const trialActive = baseAccess.isTrial;
    const routeActive =
      membershipActive || trialActive || accessPasses.length > 0 || Boolean(foundational);

    const stage = deriveOnboardingStage({
      profileSetupCompletedAt: profile.profileSetupCompletedAt,
      selectedRoute: profile.selectedRoute,
      pendingRouteSelection: profile.pendingRouteSelection,
      routeActive,
    });
    const missingSetupFields = computeMissingSetupFields(profile);
    const verificationFee = feeSetting ? parseFloat(feeSetting.value) : 1;
    const trialExpiresAt = trialActive ? this.computeTrialExpiry(profile, settings, now) : null;

    return {
      success: true,
      data: {
        stage,
        flags,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
        },
        profile: {
          id: profile.id,
          businessName: profile.businessName,
          businessType: profile.businessType,
          postcode: profile.postcode,
          sectorId: profile.sectorId,
          categoryId: profile.categoryId,
          subCategoryId: profile.subCategoryId,
          industry: profile.industry,
          category: profile.category,
          subCategory: profile.subCategory,
          logoUrl: profile.logoUrl,
          bannerUrl: profile.bannerUrl,
          phone: profile.phone,
          address: profile.address,
          website: profile.website,
          openingHours: profile.openingHours,
          googlePlaceId: profile.googlePlaceId,
          isOnGoogle: profile.isOnGoogle,
          profileSetupCompleted: profile.profileSetupCompletedAt !== null,
          setupCompletedAt: profile.profileSetupCompletedAt,
          setupRequiredFields: [...SETUP_REQUIRED_FIELDS],
          missingSetupFields,
          locationPending: Boolean(profile.postcode && !profile.locationAssignedAt),
        },
        selectedRoute: profile.selectedRoute,
        selectedRouteAt: profile.selectedRouteAt,
        pendingSelection: stage === 'ROUTE_PAYMENT_PENDING' ? profile.pendingRouteSelection : null,
        history: {
          hasFoundational: foundationalHistoryCount > 0,
          hasAccessPass: accessPassHistoryCount > 0,
        },
        active: {
          trial: {
            active: trialActive,
            expiresAt: trialExpiresAt,
          },
          foundational: foundational
            ? {
                enrolmentId: foundational.id,
                status: foundational.status,
                programmeName: foundational.programmeName,
                optionName: foundational.optionName,
                startsAt: foundational.startsAt,
                endsAt: foundational.endsAt,
                progressPercent: foundational.progressPercent,
              }
            : null,
          accessPasses,
          membership: membershipActive
            ? {
                active: true,
                planName: profile.membershipPlanName,
                status: profile.membershipStatus,
                expiresAt: profile.membershipExpiresAt,
              }
            : null,
        },
        catalog: {
          routes: {
            trial: {
              enabled: settings.trialDays > 0,
              durationDays: settings.trialDays,
              trialFree: settings.trialFree,
              verificationFeeAmount: Number.isNaN(verificationFee) ? 1 : verificationFee,
            },
            foundationalProgrammes: catalog.foundationalProgrammes,
            accessPlans: catalog.accessPlans,
            membershipPlans: catalog.membershipPlans,
          },
        },
      },
    };
  }

  private computeTrialExpiry(
    profile: OnboardingProfileRow,
    settings: { trialFree: boolean; trialDays: number; trialFreeSince: Date | null },
    now: Date,
  ): Date | null {
    let expires: Date | null = profile.trialAccessExpiresAt
      ? new Date(profile.trialAccessExpiresAt)
      : null;
    if (!expires && profile.hasPaidVerificationFee && profile.verificationFeePaidAt) {
      const days = profile.trialAccessDays || settings.trialDays;
      expires = new Date(
        new Date(profile.verificationFeePaidAt).getTime() + days * 24 * 60 * 60 * 1000,
      );
    }
    if (!expires && settings.trialFree) {
      const selectedRoute = profile.selectedRoute ?? null;
      const isLegacyProfile =
        selectedRoute === null && profile.profileSetupCompletedAt !== null;
      const explicitFreeTrial = selectedRoute === OnboardingRoute.FREE_TRIAL;
      if (isLegacyProfile || explicitFreeTrial) {
        const profileCreatedAt = profile.createdAt ? new Date(profile.createdAt) : null;
        const trialFreeSince = settings.trialFreeSince;
        const startedAt = !profileCreatedAt
          ? trialFreeSince
          : trialFreeSince && trialFreeSince.getTime() > profileCreatedAt.getTime()
            ? trialFreeSince
            : profileCreatedAt;
        if (startedAt && !Number.isNaN(startedAt.getTime())) {
          expires = new Date(startedAt.getTime() + settings.trialDays * 24 * 60 * 60 * 1000);
        }
      }
    }
    return expires && expires.getTime() > now.getTime() ? expires : null;
  }

  private async getRouteCatalog(
    flags: { accountFirstOnboarding: boolean; foundationalProgramme: boolean },
    settings: { trialDays: number; trialFree: boolean },
    now: Date,
  ) {
    const [programmes, accessPlans, membershipPlans] = await Promise.all([
      flags.foundationalProgramme
        ? this.prisma.foundationalProgramme.findMany({
            where: {
              status: 'PUBLISHED',
              currentVersionId: { not: null },
              AND: [
                { OR: [{ availableFrom: null }, { availableFrom: { lte: now } }] },
                { OR: [{ availableUntil: null }, { availableUntil: { gte: now } }] },
              ],
            },
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              slug: true,
              name: true,
              shortDescription: true,
              description: true,
              imageUrl: true,
              objectives: true,
              deliveryMode: true,
              availableFrom: true,
              availableUntil: true,
              currentVersion: { select: { settings: true } },
              options: {
                where: {
                  isActive: true,
                  AND: [
                    { OR: [{ availableFrom: null }, { availableFrom: { lte: now } }] },
                    { OR: [{ availableUntil: null }, { availableUntil: { gte: now } }] },
                  ],
                },
                orderBy: { sortOrder: 'asc' },
                select: {
                  id: true,
                  name: true,
                  durationDays: true,
                  price: true,
                  currency: true,
                  availableFrom: true,
                  availableUntil: true,
                  sortOrder: true,
                  optionsConfig: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      this.prisma.accessPlan.findMany({
        where: { archived: false, deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          durationDays: true,
          platformAccess: true,
          features: true,
          whoItIsFor: true,
          badge: true,
          color: true,
        },
      }),
      this.prisma.membershipPlan.findMany({
        where: { archived: false, deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          billingCycle: true,
          monthlyPrice: true,
          quarterlyPrice: true,
          annualPrice: true,
          platformAccess: true,
          features: true,
          whoItIsFor: true,
          badge: true,
          color: true,
          tiers: {
            orderBy: { sortOrder: 'asc' },
            select: {
              tier: true,
              durationDays: true,
              fullPrice: true,
              paymentOptions: {
                where: { isActive: true },
                orderBy: { sortOrder: 'asc' },
                select: {
                  paymentPlan: true,
                  installments: true,
                  totalPrice: true,
                  perChargePrice: true,
                  surchargePct: true,
                  isActive: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const publicProgrammes: Array<Record<string, unknown>> = [];
    for (const programme of programmes as Array<any>) {
      const programmeSettings = mergeVersionSettings(programme.currentVersion?.settings);
      if (programmeSettings.invitationOnly || programmeSettings.externalEnrolment) continue;
      if (!programme.options || programme.options.length === 0) continue;
      const { currentVersion: _currentVersion, ...rest } = programme;
      publicProgrammes.push({
        ...rest,
        requiresPayment: programmeSettings.requiresPayment !== false,
      });
    }
    return {
      foundationalProgrammes: publicProgrammes,
      accessPlans,
      membershipPlans,
    };
  }

  // ─── Route selection ──────────────────────────────────────────────────────

  async selectRoute(userId: string, dto: RouteSelectionDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        businessProfile: { select: onboardingProfileSelect },
        customerProfile: { select: { membershipStatus: true } },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    if (!user.businessProfile) throw new NotFoundException('Business profile not found');
    const profile = user.businessProfile;

    if (profile.profileSetupCompletedAt !== null) {
      throw new ConflictException(
        'Your business setup is already complete. Purchase additional plans from your dashboard.',
      );
    }

    const now = new Date();
    const [settings, accessPassesCount, foundational] = await Promise.all([
      this.availability.getProgrammeAccessSettings(),
      this.prisma.accessPurchase.count({
        where: { businessId: profile.id, status: 'ACTIVE', expiresAt: { gt: now } },
      }),
      this.prisma.foundationalEnrolment.findFirst({
        where: { businessId: profile.id, status: { in: FOUNDATIONAL_ACTIVE_STATUSES } },
        select: { id: true },
      }),
    ]);
    const baseAccess = this.availability.resolveUserAccess(
      { role: user.role, businessProfile: profile, customerProfile: user.customerProfile },
      settings,
      now,
    );
    const routeActive =
      hasActiveMembershipProfile(profile, now) ||
      baseAccess.isTrial ||
      accessPassesCount > 0 ||
      Boolean(foundational);
    if (routeActive) {
      throw new ConflictException(
        'You already have an active plan. Manage additional purchases from your dashboard.',
      );
    }

    const normalized = await this.validateRouteSelection(dto);

    const freeTrialActivation =
      dto.route === OnboardingRoute.FREE_TRIAL && settings.trialFree && settings.trialDays > 0;
    const trialAccessExpiresAt = freeTrialActivation
      ? new Date(now.getTime() + settings.trialDays * 24 * 60 * 60 * 1000)
      : null;

    await this.prisma.businessProfile.update({
      where: { id: profile.id },
      data: freeTrialActivation
        ? {
            pendingRouteSelection: Prisma.DbNull,
            selectedRoute: dto.route,
            selectedRouteAt: now,
            onboardingState: 'ROUTE_ACTIVE_SETUP',
            trialAccessDays: settings.trialDays,
            trialAccessExpiresAt,
          }
        : {
            pendingRouteSelection: normalized as Prisma.InputJsonValue,
            selectedRoute: dto.route,
            selectedRouteAt: now,
            onboardingState: 'ROUTE_PAYMENT_PENDING',
          },
    });

    return this.getState(userId);
  }

  // ─── Progressive business setup ────────────────────────────────────────────

  async updateSetup(userId: string, dto: UpdateSetupDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        businessProfile: { select: onboardingProfileSelect },
        customerProfile: { select: { membershipStatus: true } },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    if (!user.businessProfile) throw new NotFoundException('Business profile not found');
    const profile = user.businessProfile;

    const data: Prisma.BusinessProfileUpdateInput = {};
    let resolvedPostcode: ResolvedPostcode | undefined;
    let sectorName: string | undefined;
    let categoryName: string | undefined;
    let subCategoryName: string | undefined;

    if (dto.businessName !== undefined) {
      const name = dto.businessName.trim();
      if (!name) throw new BadRequestException('Business name is required');
      data.businessName = name;
      // Transition out of 'pending' so resumable setup knows the user
      // explicitly entered a business name rather than showing the derived
      // account-first placeholder.
      if (profile.businessType === 'pending') {
        data.businessType = 'setup_in_progress';
      }
    }

    if (dto.postcode !== undefined) {
      const trimmed = dto.postcode.trim().toUpperCase();
      if (!trimmed) {
        throw new BadRequestException('Please enter a valid UK postcode (e.g. SW1A 1AA).');
      }
      if (!UK_POSTCODE_REGEX.test(trimmed)) {
        throw new BadRequestException('Please enter a valid UK postcode (e.g. SW1A 1AA).');
      }
      try {
        resolvedPostcode = await this.locationAssignment.resolvePostcode(trimmed);
        data.postcode = resolvedPostcode.postcode;
      } catch (err) {
        if (err instanceof BadRequestException) throw err;
        // Geocoder outage: store the format-valid postcode and retry location
        // assignment later rather than losing the user's progress.
        this.logger.warn(
          `Postcode lookup unavailable during setup for ${trimmed}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        data.postcode = trimmed;
      }
    }

    if (dto.sectorId !== undefined) {
      const sectorId = dto.sectorId.trim();
      if (!sectorId) throw new BadRequestException('Select your business sector');
      const sector = await this.prisma.sector.findUnique({
        where: { id: sectorId },
        select: { id: true, name: true },
      });
      if (!sector) throw new BadRequestException('Selected industry was not found.');
      data.sector = { connect: { id: sector.id } };
      data.industry = sector.name;
      sectorName = sector.name;
    }

    if (dto.categoryId !== undefined) {
      const categoryId = dto.categoryId.trim();
      if (!categoryId) {
        data.categoryRef = { disconnect: true };
        data.category = '';
      } else {
        const category = await this.prisma.category.findUnique({
          where: { id: categoryId },
          select: { id: true, name: true },
        });
        if (!category) throw new BadRequestException('Selected category was not found.');
        data.categoryRef = { connect: { id: category.id } };
        data.category = category.name;
        categoryName = category.name;
      }
    }

    if (dto.subCategoryId !== undefined) {
      const subCategoryId = dto.subCategoryId.trim();
      if (!subCategoryId) {
        data.subCategoryRef = { disconnect: true };
        data.subCategory = '';
      } else {
        const subCategory = await this.prisma.subCategory.findUnique({
          where: { id: subCategoryId },
          select: { id: true, name: true, categoryId: true },
        });
        if (!subCategory) throw new BadRequestException('Selected sub-category was not found.');
        const effectiveCategoryId =
          dto.categoryId !== undefined ? dto.categoryId.trim() : profile.categoryId;
        if (
          effectiveCategoryId &&
          subCategory.categoryId &&
          subCategory.categoryId !== effectiveCategoryId
        ) {
          throw new BadRequestException(
            'Selected sub-category does not belong to the selected category.',
          );
        }
        data.subCategoryRef = { connect: { id: subCategory.id } };
        data.subCategory = subCategory.name;
        subCategoryName = subCategory.name;
      }
    }

    for (const field of ['logoUrl', 'bannerUrl', 'website'] as const) {
      const raw = dto[field];
      if (raw === undefined) continue;
      const trimmed = raw.trim();
      if (!trimmed) {
        data[field] = null;
        continue;
      }
      try {
        const parsed = new URL(trimmed);
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('protocol');
      } catch {
        throw new BadRequestException(`Enter a valid http(s) URL for ${field}`);
      }
      data[field] = trimmed;
    }

    if (dto.phone !== undefined) {
      data.phone = dto.phone.trim();
    }

    if (dto.address !== undefined) {
      const trimmed = dto.address.trim();
      data.address = trimmed || null;
    }

    if (dto.openingHours !== undefined) {
      const trimmed = dto.openingHours.trim();
      data.openingHours = trimmed || null;
    }

    if (dto.googlePlaceId !== undefined) {
      const trimmed = dto.googlePlaceId.trim();
      if (trimmed) {
        data.googlePlaceId = trimmed;
        data.isOnGoogle = true;
      }
    }

    // Determine completion against the merged profile state. Setup only
    // completes after a route is actually active, so calling this endpoint
    // early can never bypass route payment/activation.
    const now = new Date();
    const [settings, accessPassesCount, foundational] = await Promise.all([
      this.availability.getProgrammeAccessSettings(),
      this.prisma.accessPurchase.count({
        where: { businessId: profile.id, status: 'ACTIVE', expiresAt: { gt: now } },
      }),
      this.prisma.foundationalEnrolment.findFirst({
        where: { businessId: profile.id, status: { in: FOUNDATIONAL_ACTIVE_STATUSES } },
        select: { id: true },
      }),
    ]);
    const baseAccess = this.availability.resolveUserAccess(
      { role: user.role, businessProfile: profile, customerProfile: user.customerProfile },
      settings,
      now,
    );
    const routeActive =
      hasActiveMembershipProfile(profile, now) ||
      baseAccess.isTrial ||
      accessPassesCount > 0 ||
      Boolean(foundational);

    const merged = {
      businessName:
        typeof data.businessName === 'string' ? data.businessName : profile.businessName,
      postcode: typeof data.postcode === 'string' ? data.postcode : profile.postcode,
      sectorId:
        dto.sectorId !== undefined
          ? dto.sectorId.trim() || null
          : profile.sectorId,
      categoryId:
        dto.categoryId !== undefined
          ? dto.categoryId.trim() || null
          : profile.categoryId,
      subCategoryId:
        dto.subCategoryId !== undefined
          ? dto.subCategoryId.trim() || null
          : profile.subCategoryId,
    };
    const missing = computeMissingSetupFields(merged);
    const alreadyCompleted = profile.profileSetupCompletedAt !== null;
    const shouldFinalize = dto.finalize !== false;
    const completesNow = !alreadyCompleted && shouldFinalize && routeActive && missing.length === 0;

    if (completesNow) {
      data.profileSetupCompletedAt = now;
      data.onboardingState = 'DASHBOARD';
      if (profile.businessType === 'pending' || profile.businessType === 'setup_in_progress') {
        data.businessType = 'business';
      }
    }

    if (Object.keys(data).length > 0) {
      await this.prisma.businessProfile.update({
        where: { id: profile.id },
        data,
      });
    }

    if (completesNow) {
      try {
        await this.businessAcquisition.markOnboardingCompleted(profile.id);
      } catch (err) {
        this.logger.warn(
          `Mark onboarding completed failed for business ${profile.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
      try {
        await this.affiliateReferrals.awardOnboardingForBusiness(profile.id);
      } catch (err) {
        this.logger.warn(
          `Award local affiliate onboarding failed for business ${profile.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
      void this.profileSync.emitProfileUpdated({
        userId,
        role: Role.BUSINESS,
        profileId: profile.id,
        changedFields: Object.keys(data),
      });
    }

    const finalPostcode =
      typeof data.postcode === 'string' ? data.postcode : profile.postcode;
    if (finalPostcode && (resolvedPostcode || dto.postcode !== undefined || !profile.locationAssignedAt)) {
      try {
        await this.locationAssignment.assignBusiness(profile.id, {
          postcode: finalPostcode,
          resolvedPostcode,
          sectorId: dto.sectorId !== undefined ? dto.sectorId.trim() || undefined : profile.sectorId ?? undefined,
          categoryId:
            dto.categoryId !== undefined ? dto.categoryId.trim() || undefined : profile.categoryId ?? undefined,
          subCategoryId:
            dto.subCategoryId !== undefined
              ? dto.subCategoryId.trim() || undefined
              : profile.subCategoryId ?? undefined,
          industry: sectorName ?? profile.industry ?? undefined,
          category: categoryName ?? profile.category ?? undefined,
          subCategory: subCategoryName ?? profile.subCategory ?? undefined,
        });
      } catch (err) {
        this.logger.warn(
          `Location assignment failed during setup for business ${profile.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    return this.getState(userId);
  }

  // ─── Lightweight summary for auth login / me responses ─────────────────────

  async getAuthSummary(user: AuthSummaryUserShape): Promise<AuthOnboardingSummary> {
    const profile = user.businessProfile;
    if (user.role !== Role.BUSINESS || !profile) {
      return {
        onboardingStage: null,
        profileSetupCompleted: false,
        selectedRoute: null,
        pendingRouteSelection: null,
        foundationalAccess: { active: false },
      };
    }

    const now = new Date();
    const [settings, accessPassCount, foundational] = await Promise.all([
      this.availability.getProgrammeAccessSettings(),
      this.prisma.accessPurchase.count({
        where: { businessId: profile.id, status: 'ACTIVE', expiresAt: { gt: now } },
      }),
      this.prisma.foundationalEnrolment.findFirst({
        where: { businessId: profile.id, status: { in: FOUNDATIONAL_ACTIVE_STATUSES } },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          endsAt: true,
          programmeName: true,
          progressPercent: true,
        },
      }),
    ]);

    const baseAccess = this.availability.resolveUserAccess(
      {
        role: user.role,
        businessProfile: profile,
        customerProfile: user.customerProfile ?? null,
      } as UserAccessShape,
      settings,
      now,
    );
    const routeActive =
      hasActiveMembershipProfile(profile, now) ||
      baseAccess.isTrial ||
      accessPassCount > 0 ||
      Boolean(foundational);
    const profileSetupCompleted = profile.profileSetupCompletedAt !== null;

    const stage = deriveOnboardingStage({
      profileSetupCompletedAt: profile.profileSetupCompletedAt,
      selectedRoute: profile.selectedRoute,
      pendingRouteSelection: profile.pendingRouteSelection,
      routeActive,
    });

    return {
      onboardingStage: stage,
      profileSetupCompleted,
      selectedRoute: profile.selectedRoute ?? null,
      pendingRouteSelection:
        stage === 'ROUTE_PAYMENT_PENDING' ? profile.pendingRouteSelection ?? null : null,
      foundationalAccess: foundational
        ? {
            active: true,
            enrolmentId: foundational.id,
            status: foundational.status,
            endsAt: foundational.endsAt ? foundational.endsAt.toISOString() : null,
            programmeName: foundational.programmeName,
            progressPercent: foundational.progressPercent,
          }
        : { active: false },
    };
  }
}
