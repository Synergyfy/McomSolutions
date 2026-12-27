import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from './Dashboard';

const { profileMock, onboardingMock, accessPolicyMock } = vi.hoisted(() => ({
  profileMock: vi.fn(),
  onboardingMock: vi.fn(),
  accessPolicyMock: vi.fn(),
}));

vi.mock('../services/business/hooks', () => ({
  useProfile: () => profileMock(),
}));

vi.mock('../services/auth/hooks', () => ({
  useLogout: () => vi.fn(),
}));

vi.mock('../services/api', () => ({
  apiClient: {
    get: (...args: unknown[]) => accessPolicyMock(...args),
  },
}));

vi.mock('../services/onboarding/hooks', () => ({
  useOnboardingState: () => onboardingMock(),
}));

vi.mock('../components/CHSLogo', () => ({ default: () => null }));
vi.mock('../components/DashboardOverview', () => ({ default: () => <div>overview-page</div> }));
vi.mock('../components/DashboardAllProducts', () => ({ default: () => <div>products-page</div> }));
vi.mock('../components/DashboardAccess', () => ({ default: () => <div>access-page</div> }));
vi.mock('../components/DashboardAccessPasses', () => ({ default: () => <div>access-passes-page</div> }));
vi.mock('../components/DashboardNotifications', () => ({ default: () => <div>notifications-page</div> }));
vi.mock('../components/DashboardMessages', () => ({ default: () => <div>messages-page</div> }));
vi.mock('../components/DashboardMemberships', () => ({ default: () => <div>memberships-page</div> }));
vi.mock('../components/DashboardCoupons', () => ({ default: () => <div>coupons-page</div> }));
vi.mock('../components/DashboardBilling', () => ({ default: () => <div>billing-page</div> }));
vi.mock('../components/DashboardWallet', () => ({ default: () => <div>wallet-page</div> }));
vi.mock('../components/DashboardBusinessProfile', () => ({ default: () => <div>business-profile-page</div> }));
vi.mock('../components/DashboardReferrals', () => ({ default: () => <div>referrals-page</div> }));
vi.mock('../components/DashboardSupport', () => ({ default: () => <div>support-page</div> }));
vi.mock('../components/DashboardSettings', () => ({ default: () => <div>settings-page</div> }));
vi.mock('../components/FirstDashboardWelcome', () => ({ default: () => <div>first-welcome</div> }));
vi.mock('../components/payment/VerificationPaymentModal', () => ({ default: () => null }));
vi.mock('./dashboard/FoundationalProgrammePage', () => ({ default: () => <div>foundational-page</div> }));

const dayMs = 24 * 60 * 60 * 1000;

const expiredProfile = {
  businessName: 'Acme Ltd',
  email: 'owner@acme.test',
  membershipLevel: 'Bronze',
  membershipStatus: 'expired',
  membershipExpiresAt: null,
  hasPaidVerificationFee: true,
  trialAccessExpiresAt: new Date(Date.now() - dayMs).toISOString(),
  createdAt: new Date(Date.now() - 30 * dayMs).toISOString(),
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Dashboard />
    </MemoryRouter>
  );
}

describe('Dashboard trial-expired gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('auth_token', 'test-token');
    accessPolicyMock.mockResolvedValue({ data: { data: {} } });
    profileMock.mockReturnValue({ data: expiredProfile, refetch: vi.fn() });
    onboardingMock.mockReturnValue({ data: undefined, refetch: vi.fn() });
  });

  it('blocks regular dashboard pages when the access period has expired', async () => {
    renderAt('/dashboard');
    expect(await screen.findByText('Your Access Has Expired')).toBeInTheDocument();
  });

  it('gates businesses that never had an active trial, membership, or access pass', async () => {
    profileMock.mockReturnValue({
      data: { ...expiredProfile, trialAccessExpiresAt: null, packages: [] },
      refetch: vi.fn(),
    });
    renderAt('/dashboard');
    expect(await screen.findByText('Your Access Has Expired')).toBeInTheDocument();
  });

  it('lets expired businesses open the memberships page without the blocking modal', async () => {
    renderAt('/dashboard/memberships');
    expect(
      await screen.findByText(/You don't have an active trial, membership, or access pass/i)
    ).toBeInTheDocument();
    expect(screen.getByText('memberships-page')).toBeInTheDocument();
    expect(screen.queryByText('Your Access Has Expired')).not.toBeInTheDocument();
  });

  it('lets expired businesses open the access passes page without the blocking modal', async () => {
    renderAt('/dashboard/access-passes');
    expect(
      await screen.findByText(/You don't have an active trial, membership, or access pass/i)
    ).toBeInTheDocument();
    expect(screen.getByText('access-passes-page')).toBeInTheDocument();
    expect(screen.queryByText('Your Access Has Expired')).not.toBeInTheDocument();
  });

  it('lets expired or completed foundational participants open /dashboard/foundational read-only', async () => {
    renderAt('/dashboard/foundational');
    expect(screen.getByText('foundational-page')).toBeInTheDocument();
    expect(screen.queryByText('Your Access Has Expired')).not.toBeInTheDocument();
  });

  it('does not trap completed foundational participants behind the £1 trial verification modal when they never paid a trial fee', async () => {
    profileMock.mockReturnValue({
      data: {
        ...expiredProfile,
        hasPaidVerificationFee: false,
        trialAccessExpiresAt: null,
      },
      refetch: vi.fn(),
    });
    onboardingMock.mockReturnValue({
      data: {
        data: {
          stage: 'DASHBOARD',
          selectedRoute: 'FOUNDATIONAL_ACCESS',
          history: { hasFoundational: true, hasAccessPass: false },
          active: {
            trial: { active: false, expiresAt: null },
            foundational: null,
            accessPasses: [],
            membership: null,
          },
          profile: { profileSetupCompleted: true },
          flags: { accountFirstOnboarding: true, foundationalProgramme: true },
        },
      },
      refetch: vi.fn(),
    });
    renderAt('/dashboard/foundational');
    expect(screen.getByText('foundational-page')).toBeInTheDocument();
    expect(screen.queryByText('Account Verification Required')).not.toBeInTheDocument();
  });

  it('does not gate businesses holding an active access pass', () => {
    profileMock.mockReturnValue({
      data: {
        ...expiredProfile,
        packages: [
          {
            id: 'pkg-1',
            platform: 'MCOM Mall',
            planType: 'ACCESS',
            status: 'active',
            expiresAt: new Date(Date.now() + 7 * dayMs).toISOString(),
          },
        ],
      },
      refetch: vi.fn(),
    });
    renderAt('/dashboard');
    expect(screen.queryByText('Your Access Has Expired')).not.toBeInTheDocument();
    expect(screen.getByText('overview-page')).toBeInTheDocument();
  });

  it('gates businesses whose access pass has also expired', async () => {
    profileMock.mockReturnValue({
      data: {
        ...expiredProfile,
        packages: [
          {
            id: 'pkg-1',
            platform: 'MCOM Mall',
            planType: 'ACCESS',
            status: 'active',
            expiresAt: new Date(Date.now() - dayMs).toISOString(),
          },
        ],
      },
      refetch: vi.fn(),
    });
    renderAt('/dashboard');
    expect(await screen.findByText('Your Access Has Expired')).toBeInTheDocument();
  });

  it('does not gate businesses with an active membership', () => {
    profileMock.mockReturnValue({
      data: {
        ...expiredProfile,
        membershipLevel: 'Gold',
        membershipStatus: 'active',
        membershipExpiresAt: new Date(Date.now() + 30 * dayMs).toISOString(),
      },
      refetch: vi.fn(),
    });
    renderAt('/dashboard');
    expect(screen.queryByText('Your Access Has Expired')).not.toBeInTheDocument();
  });

  it('does not gate businesses that are still inside their trial window', () => {
    profileMock.mockReturnValue({
      data: {
        ...expiredProfile,
        trialAccessExpiresAt: new Date(Date.now() + 3 * dayMs).toISOString(),
      },
      refetch: vi.fn(),
    });
    renderAt('/dashboard');
    expect(screen.queryByText('Your Access Has Expired')).not.toBeInTheDocument();
  });

  it('does not grant a verification-optional trial to a foundational-only business', () => {
    accessPolicyMock.mockResolvedValue({
      data: {
        data: {
          trialAccessDays: 14,
          verificationFeeAmount: 1,
          trialFree: false,
        },
      },
    });
    profileMock.mockReturnValue({
      data: {
        ...expiredProfile,
        membershipStatus: 'active',
        membershipLevel: 'Bronze',
        membershipPlanName: null,
        hasPaidVerificationFee: false,
        trialAccessExpiresAt: null,
        createdAt: new Date().toISOString(),
      },
      refetch: vi.fn(),
    });
    onboardingMock.mockReturnValue({
      data: {
        data: {
          stage: 'DASHBOARD',
          selectedRoute: 'FOUNDATIONAL_ACCESS',
          history: { hasFoundational: true, hasAccessPass: false },
          active: {
            trial: { active: false, expiresAt: null },
            foundational: {
              enrolmentId: 'enr-1',
              status: 'ACTIVE',
              programmeName: 'Foundational Access Programme',
              startsAt: null,
              endsAt: null,
              progressPercent: 0,
            },
            accessPasses: [],
            membership: null,
          },
          profile: { profileSetupCompleted: true },
          flags: { accountFirstOnboarding: true, foundationalProgramme: true },
        },
      },
      refetch: vi.fn(),
    });

    renderAt('/dashboard/all-products');
    expect(
      screen.getByText('Available with a Product Access Pass or Membership'),
    ).toBeInTheDocument();
    expect(screen.queryByText('products-page')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/remaining of your full platform access/i),
    ).not.toBeInTheDocument();
  });

  it('hides the trial countdown banner when a trial overlaps an active foundational enrolment', () => {
    profileMock.mockReturnValue({
      data: {
        ...expiredProfile,
        trialAccessExpiresAt: new Date(Date.now() + 14 * dayMs).toISOString(),
        packages: [],
      },
      refetch: vi.fn(),
    });
    onboardingMock.mockReturnValue({
      data: {
        data: {
          stage: 'DASHBOARD',
          selectedRoute: 'FOUNDATIONAL_ACCESS',
          history: { hasFoundational: true, hasAccessPass: false },
          active: {
            trial: { active: true, expiresAt: new Date(Date.now() + 14 * dayMs).toISOString() },
            foundational: {
              enrolmentId: 'enr-1',
              status: 'ACTIVE',
              programmeName: 'Foundational Access Programme',
              startsAt: null,
              endsAt: null,
              progressPercent: 0,
            },
            accessPasses: [],
            membership: null,
          },
          profile: { profileSetupCompleted: true },
          flags: { accountFirstOnboarding: true, foundationalProgramme: true },
        },
      },
      refetch: vi.fn(),
    });

    renderAt('/dashboard');
    expect(
      screen.queryByText(/remaining of your full platform access/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Choose a Membership Plan/i)).not.toBeInTheDocument();
  });

  it('hides the trial countdown banner when a trial overlaps an active access pass', () => {
    profileMock.mockReturnValue({
      data: {
        ...expiredProfile,
        trialAccessExpiresAt: new Date(Date.now() + 14 * dayMs).toISOString(),
        packages: [
          {
            id: 'pkg-1',
            platform: 'MCOM Mall',
            planType: 'ACCESS',
            status: 'active',
            expiresAt: new Date(Date.now() + 30 * dayMs).toISOString(),
          },
        ],
      },
      refetch: vi.fn(),
    });
    onboardingMock.mockReturnValue({
      data: {
        data: {
          stage: 'DASHBOARD',
          selectedRoute: 'PRODUCT_ACCESS_PASS',
          history: { hasFoundational: false, hasAccessPass: true },
          active: {
            trial: { active: true, expiresAt: new Date(Date.now() + 14 * dayMs).toISOString() },
            foundational: null,
            accessPasses: [{ status: 'ACTIVE' }],
            membership: null,
          },
          profile: { profileSetupCompleted: true },
          flags: { accountFirstOnboarding: true, foundationalProgramme: true },
        },
      },
      refetch: vi.fn(),
    });

    renderAt('/dashboard');
    expect(
      screen.queryByText(/remaining of your full platform access/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Choose a Membership Plan/i)).not.toBeInTheDocument();
  });

  it('shows the trial countdown banner for trial-only accounts', () => {
    profileMock.mockReturnValue({
      data: {
        ...expiredProfile,
        trialAccessExpiresAt: new Date(Date.now() + 14 * dayMs).toISOString(),
        packages: [],
      },
      refetch: vi.fn(),
    });
    onboardingMock.mockReturnValue({
      data: {
        data: {
          stage: 'DASHBOARD',
          selectedRoute: 'FREE_TRIAL',
          history: { hasFoundational: false, hasAccessPass: false },
          active: {
            trial: { active: true, expiresAt: new Date(Date.now() + 14 * dayMs).toISOString() },
            foundational: null,
            accessPasses: [],
            membership: null,
          },
          profile: { profileSetupCompleted: true },
          flags: { accountFirstOnboarding: true, foundationalProgramme: true },
        },
      },
      refetch: vi.fn(),
    });

    renderAt('/dashboard');
    expect(
      screen.getByText(/remaining of your full platform access/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Choose a Membership Plan/i)).toBeInTheDocument();
  });
});
