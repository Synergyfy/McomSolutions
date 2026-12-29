import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DashboardOverview from './DashboardOverview';

const { profileMock, myTasksMock, myProgrammeMock } = vi.hoisted(() => ({
  profileMock: vi.fn(),
  myTasksMock: vi.fn(),
  myProgrammeMock: vi.fn(),
}));

vi.mock('../services/business/hooks', () => ({
  useProfile: () => profileMock(),
  useMyTasks: () => myTasksMock(),
  useStartMyTask: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCompleteMyTask: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useMyProgramme: () => myProgrammeMock(),
  useCompleteMission: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useProgrammePhases: () => ({ data: { data: [] } }),
  useUploadBusinessFile: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAccountManager: () => ({ data: null }),
  usePlatformAccess: () => ({ data: null }),
  useCreateAffiliateTask: () => ({ mutateAsync: vi.fn(), isPending: false }),
  usePauseMyProgramme: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useResumeMyProgramme: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('./ProgrammeCountdown', () => ({
  default: () => <span data-testid="programme-countdown" />,
}));

describe('DashboardOverview membership badge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    myTasksMock.mockReturnValue({ data: { data: [], meta: {} }, isLoading: false });
    myProgrammeMock.mockReturnValue({ data: { data: {} } });
  });

  it('renders the live profile membership instead of the stale cached session', () => {
    localStorage.setItem(
      'business_user',
      JSON.stringify({ membership: 'Bronze Standard', businessName: 'Cached Co' }),
    );
    profileMock.mockReturnValue({
      data: {
        businessName: 'Acme Ltd',
        membershipLevel: 'Platinum',
        membershipTier: 'ProPlus',
        membershipStatus: 'active',
      },
    });

    render(<DashboardOverview />);

    expect(screen.getByText('Platinum Pro+')).toBeInTheDocument();
    expect(screen.queryByText('Bronze Standard')).not.toBeInTheDocument();
  });

  it('falls back to the cached session only when the profile has no membership', () => {
    localStorage.setItem(
      'business_user',
      JSON.stringify({ membershipLevel: 'Silver', membershipTier: 'Pro', businessName: 'Cached Co' }),
    );
    profileMock.mockReturnValue({ data: { businessName: 'Cached Co' } });

    render(<DashboardOverview />);

    expect(screen.getByText('Silver Pro')).toBeInTheDocument();
  });

  it('shows the empty state instead of hardcoded tasks when the task engine has none', () => {
    profileMock.mockReturnValue({ data: { businessName: 'Acme Ltd' } });

    render(<DashboardOverview />);

    expect(screen.getByText('No active tasks available right now. Check back soon!')).toBeInTheDocument();
    expect(screen.queryByText('Business Verification & Profile Foundation')).not.toBeInTheDocument();
    expect(screen.queryByText('Upload Logo & Brand Assets')).not.toBeInTheDocument();
    expect(screen.getByText('No programme tasks configured.')).toBeInTheDocument();
  });

  it('hides the programme countdown when no tasks or programme windows are configured', () => {
    profileMock.mockReturnValue({ data: { businessName: 'Acme Ltd' } });
    myTasksMock.mockReturnValue({
      data: { data: [], meta: { totalProgrammeDays: 0, configuredTaskCount: 0 } },
      isLoading: false,
    });
    myProgrammeMock.mockReturnValue({
      data: { data: { startedAt: '2025-10-29T09:12:00.000Z', currentDay: 1, extendedBy: 0 } },
    });

    render(<DashboardOverview />);

    expect(screen.queryByText('Programme time remaining')).not.toBeInTheDocument();
    expect(screen.queryByTestId('programme-countdown')).not.toBeInTheDocument();
    expect(screen.getAllByText('Not configured').length).toBeGreaterThan(0);
    expect(screen.getByText('No programme tasks configured.')).toBeInTheDocument();
    expect(screen.queryByText(/Day \d+ of \d+/)).not.toBeInTheDocument();
  });

  it('hides the pause programme button when no tasks are configured', () => {
    profileMock.mockReturnValue({ data: { id: 'biz-1', businessName: 'Acme Ltd' } });
    myTasksMock.mockReturnValue({
      data: { data: [], meta: { totalProgrammeDays: 0, configuredTaskCount: 0 } },
      isLoading: false,
    });
    myProgrammeMock.mockReturnValue({
      data: { data: { startedAt: '2026-10-29T09:12:00.000Z', currentDay: 1, extendedBy: 0 } },
    });

    render(<DashboardOverview />);

    expect(screen.queryByRole('button', { name: /Pause programme/i })).not.toBeInTheDocument();
  });

  it('derives the programme day from startedAt instead of the stale stored day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T12:00:00.000Z'));
    try {
      profileMock.mockReturnValue({ data: { businessName: 'Acme Ltd' } });
      myTasksMock.mockReturnValue({
        data: { data: [], meta: { totalProgrammeDays: 90, configuredTaskCount: 1 } },
        isLoading: false,
      });
      myProgrammeMock.mockReturnValue({
        data: {
          data: {
            startedAt: '2026-10-29T09:12:00.000Z',
            currentDay: 1,
            extendedBy: 0,
          },
        },
      });

      render(<DashboardOverview />);

      expect(screen.getAllByText(/Day 55/).length).toBeGreaterThan(0);
      expect(screen.queryByText(/Day 1 of 90/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows only the top 3 priority active tasks initially and expands to show all on click', async () => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const makeTask = (id: string, title: string, daysFromNow: number) => ({
      id,
      taskId: id,
      title,
      status: 'PENDING',
      deadlineAt: new Date(now + daysFromNow * dayMs).toISOString(),
      daysRemaining: daysFromNow,
    });

    profileMock.mockReturnValue({ data: { businessName: 'Acme Ltd' } });
    myTasksMock.mockReturnValue({
      data: {
        data: [
          makeTask('t5', 'Task Five (Lowest Priority)', 20),
          makeTask('t2', 'Task Two', 5),
          makeTask('t4', 'Task Four', 12),
          makeTask('t1', 'Task One (Most Urgent)', 2),
          makeTask('t3', 'Task Three', 7),
        ],
        meta: { totalProgrammeDays: 30, configuredTaskCount: 5 },
      },
      isLoading: false,
    });

    render(<DashboardOverview />);

    const tasksCard = screen.getByText('Your Programme Tasks').closest('.lg\\:col-span-2') as HTMLElement;
    const card = within(tasksCard);

    // Top 3 priority tasks (soonest deadlines) are visible immediately
    expect(card.getByText('Task One (Most Urgent)')).toBeInTheDocument();
    expect(card.getByText('Task Two')).toBeInTheDocument();
    expect(card.getByText('Task Three')).toBeInTheDocument();

    // Remaining tasks are hidden until expanded
    expect(card.queryByText('Task Four')).not.toBeInTheDocument();
    expect(card.queryByText('Task Five (Lowest Priority)')).not.toBeInTheDocument();

    const expandButton = card.getByRole('button', { name: /See all 5 tasks/i });
    expect(expandButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(expandButton);

    expect(card.getByText('Task Four')).toBeInTheDocument();
    expect(card.getByText('Task Five (Lowest Priority)')).toBeInTheDocument();

    const collapseButton = card.getByRole('button', { name: /Show top 3 priority tasks/i });
    expect(collapseButton).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(collapseButton);

    await waitFor(() => {
      expect(card.queryByText('Task Four')).not.toBeInTheDocument();
      expect(card.queryByText('Task Five (Lowest Priority)')).not.toBeInTheDocument();
    });
  });

  it('does not render the expand toggle when there are 3 or fewer active tasks', () => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    profileMock.mockReturnValue({ data: { businessName: 'Acme Ltd' } });
    myTasksMock.mockReturnValue({
      data: {
        data: [
          { id: 't1', taskId: 't1', title: 'Only Task One', status: 'PENDING', deadlineAt: new Date(now + 2 * dayMs).toISOString() },
          { id: 't2', taskId: 't2', title: 'Only Task Two', status: 'PENDING', deadlineAt: new Date(now + 4 * dayMs).toISOString() },
        ],
        meta: { totalProgrammeDays: 10, configuredTaskCount: 2 },
      },
      isLoading: false,
    });

    render(<DashboardOverview />);

    const tasksCard = screen.getByText('Your Programme Tasks').closest('.lg\\:col-span-2') as HTMLElement;
    const card = within(tasksCard);

    expect(card.getByText('Only Task One')).toBeInTheDocument();
    expect(card.getByText('Only Task Two')).toBeInTheDocument();
    expect(card.queryByRole('button', { name: /See all/i })).not.toBeInTheDocument();
  });
});
