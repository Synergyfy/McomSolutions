export type OnboardingRouteKey =
  | 'FREE_TRIAL'
  | 'FOUNDATIONAL_ACCESS'
  | 'PRODUCT_ACCESS_PASS'
  | 'MEMBERSHIP';

export type OnboardingStage =
  | 'ACCOUNT_ONLY'
  | 'ROUTE_PAYMENT_PENDING'
  | 'ROUTE_ACTIVE_SETUP'
  | 'DASHBOARD';

export interface RouteSelectionPayload {
  route: OnboardingRouteKey;
  membershipPlanId?: string;
  membershipTier?: 'Standard' | 'Pro' | 'ProPlus';
  billing?: string;
  paymentPlan?: 'full' | 'monthly' | 'quarterly' | 'halfYearly';
  accessPlanId?: string;
  programmeId?: string;
  optionId?: string;
}

export interface FoundationalProgrammeCatalogOption {
  id: string;
  name: string;
  durationDays: number;
  price: number;
  currency: string;
  sortOrder?: number;
  optionsConfig?: Record<string, unknown> | null;
}

export interface FoundationalProgrammeCatalogItem {
  id: string;
  slug: string;
  name: string;
  shortDescription: string | null;
  description: string;
  imageUrl: string | null;
  objectives: string[] | null;
  deliveryMode: 'CHS' | 'EXTERNAL' | 'HYBRID';
  availableFrom: string | null;
  availableUntil: string | null;
  requiresPayment?: boolean;
  options: FoundationalProgrammeCatalogOption[];
}

export interface OnboardingCatalogMembershipTier {
  tier: 'Standard' | 'Pro' | 'ProPlus';
  durationDays: number;
  fullPrice: number;
  paymentOptions: Array<{
    paymentPlan: string;
    installments: number;
    totalPrice: number;
    perChargePrice: number;
    surchargePct?: number | null;
    isActive: boolean;
  }>;
}

export interface OnboardingCatalogMembershipPlan {
  id: string;
  name: string;
  description: string;
  price: number;
  billingCycle: string;
  monthlyPrice?: number | null;
  quarterlyPrice?: number | null;
  annualPrice?: number | null;
  platformAccess: string[];
  features: string[];
  whoItIsFor?: string | null;
  badge?: string | null;
  color?: string | null;
  tiers: OnboardingCatalogMembershipTier[];
}

export interface OnboardingCatalogAccessPlan {
  id: string;
  name: string;
  description: string;
  price: number;
  durationDays: number;
  platformAccess: string[];
  features: string[];
  whoItIsFor?: string | null;
  badge?: string | null;
  color?: string | null;
}

export interface OnboardingState {
  stage: OnboardingStage;
  flags: { accountFirstOnboarding: boolean; foundationalProgramme: boolean };
  user: { id: string; email: string; firstName: string | null; lastName: string | null };
  profile: {
    id: string;
    businessName: string;
    businessType: string;
    postcode: string | null;
    sectorId: string | null;
    categoryId: string | null;
    subCategoryId: string | null;
    industry: string | null;
    category: string | null;
    subCategory: string | null;
    logoUrl: string | null;
    bannerUrl: string | null;
    phone?: string | null;
    address?: string | null;
    website?: string | null;
    openingHours?: string | null;
    googlePlaceId?: string | null;
    isOnGoogle?: boolean;
    profileSetupCompleted: boolean;
    setupCompletedAt: string | null;
    setupRequiredFields: string[];
    missingSetupFields: string[];
    locationPending: boolean;
  };
  selectedRoute: OnboardingRouteKey | null;
  selectedRouteAt: string | null;
  pendingSelection: RouteSelectionPayload | null;
  history?: {
    hasFoundational: boolean;
    hasAccessPass: boolean;
  };
  active: {
    trial: { active: boolean; expiresAt: string | null };
    foundational: {
      enrolmentId: string;
      status: string;
      programmeName: string;
      optionName: string;
      startsAt: string | null;
      endsAt: string | null;
      progressPercent: number;
    } | null;
    accessPasses: Array<{
      id: string;
      accessPlanId: string;
      accessPlanName: string;
      startsAt: string;
      expiresAt: string;
    }>;
    membership: {
      active: boolean;
      planName: string | null;
      status: string;
      expiresAt: string | null;
    } | null;
  };
  catalog: {
    routes: {
      trial: {
        enabled: boolean;
        durationDays: number;
        trialFree: boolean;
        verificationFeeAmount: number;
      };
      foundationalProgrammes: FoundationalProgrammeCatalogItem[];
      accessPlans: OnboardingCatalogAccessPlan[];
      membershipPlans: OnboardingCatalogMembershipPlan[];
    };
  };
}

export interface UpdateSetupPayload {
  businessName?: string;
  postcode?: string;
  sectorId?: string;
  categoryId?: string;
  subCategoryId?: string;
  logoUrl?: string;
  bannerUrl?: string;
  phone?: string;
  address?: string;
  website?: string;
  openingHours?: string;
  googlePlaceId?: string;
  finalize?: boolean;
}
