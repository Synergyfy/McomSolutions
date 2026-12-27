import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import RouteSelection from './RouteSelection';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  refetch: vi.fn(),
  selectRoute: vi.fn(),
  enrolFree: vi.fn(),
}));

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mocks.navigate,
  };
});

vi.mock('../../services/onboarding/hooks', () => ({
  useOnboardingState: () => ({
    data: {
      data: {
        stage: 'ACCOUNT_ONLY',
        flags: { accountFirstOnboarding: true, foundationalProgramme: true },
        user: { id: 'u1', email: 'owner@example.com', firstName: 'Owner', lastName: '' },
        profile: {
          id: 'biz-1',
          businessName: 'Biz',
          businessType: 'pending',
          postcode: null,
          sectorId: null,
          categoryId: null,
          subCategoryId: null,
          profileSetupCompleted: false,
          setupCompletedAt: null,
          missingSetupFields: [],
          locationPending: false,
        },
        selectedRoute: null,
        pendingSelection: null,
        active: {
          trial: { active: false, expiresAt: null },
          foundational: null,
          accessPasses: [],
          membership: null,
        },
        catalog: {
          routes: {
            trial: {
              enabled: true,
              durationDays: 14,
              verificationRequired: false,
              verificationFeeAmount: 0,
            },
            foundationalProgrammes: [
              {
                id: 'prog-1',
                slug: 'foundational',
                name: 'Foundational Access',
                shortDescription: 'Grow',
                description: 'Grow your business',
                imageUrl: null,
                objectives: null,
                deliveryMode: 'HYBRID',
                availableFrom: null,
                availableUntil: null,
                requiresPayment: false,
                options: [
                  {
                    id: 'opt-1',
                    name: '30 days',
                    durationDays: 30,
                    price: 90,
                    currency: 'GBP',
                  },
                ],
              },
            ],
            accessPlans: [],
            membershipPlans: [],
          },
        },
      },
    },
    isLoading: false,
    isError: false,
    refetch: mocks.refetch,
  }),
  useSelectRoute: () => ({
    mutateAsync: mocks.selectRoute,
    isPending: false,
  }),
}));

vi.mock('../../services/foundational-programme/api', () => ({
  foundationalApi: {
    enrolFree: mocks.enrolFree,
  },
}));

vi.mock('../../services/auth', () => ({
  authApi: { logout: vi.fn() },
}));

vi.mock('../../components/foundational-programme/FoundationalPaymentModal', () => ({
  default: () => <div data-testid="foundational-payment-modal" />,
}));
vi.mock('../../components/payment/VerificationPaymentModal', () => ({
  default: () => null,
}));
vi.mock('../../components/payment/AccessPassPaymentModal', () => ({
  default: () => null,
}));
vi.mock('../../components/payment/MembershipPaymentModal', () => ({
  default: () => null,
}));

describe('RouteSelection free Foundational enrolment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    mocks.selectRoute.mockResolvedValue({ data: { stage: 'ROUTE_ACTIVE_SETUP' } });
    mocks.enrolFree.mockResolvedValue({ success: true });
    mocks.refetch.mockResolvedValue({});
  });

  it('enrols directly without opening the payment modal when requiresPayment is false', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <RouteSelection />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Foundational Access Programme/i }));
    fireEvent.click(screen.getByRole('button', { name: /30 days.*Free/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() => {
      expect(mocks.selectRoute).toHaveBeenCalledWith({
        route: 'FOUNDATIONAL_ACCESS',
        programmeId: 'prog-1',
        optionId: 'opt-1',
      });
    });
    await waitFor(() => {
      expect(mocks.enrolFree).toHaveBeenCalledWith('prog-1', 'opt-1');
    });
    expect(mocks.navigate).toHaveBeenCalledWith('/dashboard');
    expect(screen.queryByTestId('foundational-payment-modal')).not.toBeInTheDocument();
  });
});
