import { OnboardingRoute } from '@prisma/client';
import {
  computeMissingSetupFields,
  deriveOnboardingStage,
} from './onboarding-stage';

describe('onboarding stage helpers', () => {
  it('resolves ACCOUNT_ONLY for a fresh shell profile', () => {
    expect(
      deriveOnboardingStage({
        profileSetupCompletedAt: null,
        selectedRoute: null,
        pendingRouteSelection: null,
        routeActive: false,
      }),
    ).toBe('ACCOUNT_ONLY');
  });

  it('resolves ROUTE_PAYMENT_PENDING when a route/pending selection exists', () => {
    expect(
      deriveOnboardingStage({
        profileSetupCompletedAt: null,
        selectedRoute: OnboardingRoute.FOUNDATIONAL_ACCESS,
        pendingRouteSelection: { route: 'FOUNDATIONAL_ACCESS' },
        routeActive: false,
      }),
    ).toBe('ROUTE_PAYMENT_PENDING');
  });

  it('prioritises active routes over pending selections', () => {
    expect(
      deriveOnboardingStage({
        profileSetupCompletedAt: null,
        selectedRoute: OnboardingRoute.PRODUCT_ACCESS_PASS,
        pendingRouteSelection: { route: 'PRODUCT_ACCESS_PASS' },
        routeActive: true,
      }),
    ).toBe('ROUTE_ACTIVE_SETUP');
  });

  it('resolves DASHBOARD once setup is complete (even if other state lingers)', () => {
    expect(
      deriveOnboardingStage({
        profileSetupCompletedAt: new Date(),
        selectedRoute: null,
        pendingRouteSelection: null,
        routeActive: false,
      }),
    ).toBe('DASHBOARD');
  });

  it('treats legacy profiles without the new column value as DASHBOARD', () => {
    expect(
      deriveOnboardingStage({
        profileSetupCompletedAt: undefined,
        selectedRoute: null,
        pendingRouteSelection: null,
        routeActive: false,
      }),
    ).toBe('DASHBOARD');
  });

  it('computes missing setup fields', () => {
    expect(
      computeMissingSetupFields({
        businessName: 'Acme',
        postcode: 'SE15 3TR',
        sectorId: 's1',
        categoryId: 'c1',
        subCategoryId: 'sc1',
      }),
    ).toEqual([]);
    expect(
      computeMissingSetupFields({ businessName: '', postcode: null, sectorId: null }),
    ).toEqual(['businessName', 'postcode', 'sectorId', 'categoryId', 'subCategoryId']);
    expect(
      computeMissingSetupFields({
        businessName: 'Acme',
        postcode: 'SE15 3TR',
        sectorId: 's1',
        categoryId: 'c1',
      }),
    ).toEqual(['subCategoryId']);
  });
});
