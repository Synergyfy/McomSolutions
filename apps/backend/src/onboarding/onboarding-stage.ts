import { OnboardingRoute } from '@prisma/client';

export type OnboardingStage =
  | 'ACCOUNT_ONLY'
  | 'ROUTE_PAYMENT_PENDING'
  | 'ROUTE_ACTIVE_SETUP'
  | 'DASHBOARD';

export const SETUP_REQUIRED_FIELDS = [
  'businessName',
  'postcode',
  'sectorId',
  'categoryId',
  'subCategoryId',
] as const;
export type SetupRequiredField = (typeof SETUP_REQUIRED_FIELDS)[number];

/**
 * Pure onboarding stage resolver.
 *
 * Order matters:
 * 1. Completed setup always wins (backfilled legacy profiles included).
 * 2. A live route (trial, membership, access pass, foundational) moves a
 *    shell account into the setup gate.
 * 3. A saved route choice awaiting payment/activation.
 * 4. Otherwise the account exists but no route was chosen yet.
 */
export function deriveOnboardingStage(input: {
  profileSetupCompletedAt: Date | null | undefined;
  selectedRoute: OnboardingRoute | null | undefined;
  pendingRouteSelection: unknown;
  routeActive: boolean;
}): OnboardingStage {
  // Strict `!== null` is intentional: Prisma returns `null` for incomplete
  // shell profiles, whereas older callers/fixtures that omit the new column
  // (`undefined`) are treated as legacy completed profiles for backwards compat.
  if (input.profileSetupCompletedAt !== null) {
    return 'DASHBOARD';
  }
  if (input.routeActive) {
    return 'ROUTE_ACTIVE_SETUP';
  }
  if (input.pendingRouteSelection != null || input.selectedRoute != null) {
    return 'ROUTE_PAYMENT_PENDING';
  }
  return 'ACCOUNT_ONLY';
}

export function computeMissingSetupFields(profile: {
  businessName?: string | null;
  postcode?: string | null;
  sectorId?: string | null;
  categoryId?: string | null;
  subCategoryId?: string | null;
}): SetupRequiredField[] {
  const missing: SetupRequiredField[] = [];
  if (!profile.businessName || !profile.businessName.trim()) missing.push('businessName');
  if (!profile.postcode || !profile.postcode.trim()) missing.push('postcode');
  if (!profile.sectorId) missing.push('sectorId');
  if (!profile.categoryId) missing.push('categoryId');
  if (!profile.subCategoryId) missing.push('subCategoryId');
  return missing;
}

/** Mirrors UK postcode format validation used across registration/profile. */
export const UK_POSTCODE_REGEX = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/;
