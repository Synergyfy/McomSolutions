import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TaskEngineSection from './TaskEngineSection';

const {
  featuresMock,
  tasksMock,
  plansMock,
  accessPlansMock,
  foundationalProgrammesMock,
  breakdownMock,
  createTaskMock,
} = vi.hoisted(() => ({
  featuresMock: vi.fn(),
  tasksMock: vi.fn(),
  plansMock: vi.fn(),
  accessPlansMock: vi.fn(),
  foundationalProgrammesMock: vi.fn(),
  breakdownMock: vi.fn(),
  createTaskMock: vi.fn(),
}));

vi.mock('../../services/admin/hooks', () => ({
  useTaskFeatures: () => featuresMock(),
  useTaskOverviewStats: () => ({
    data: {
      totalTasks: 0,
      activeTasks: 0,
      totalAssignments: 0,
      completedAssignments: 0,
      pendingAssignments: 0,
      expiredAssignments: 0,
      completionRate: 0,
    },
    refetch: vi.fn(),
  }),
  useTaskDefinitions: () => tasksMock(),
  useCreateTaskDefinition: () => ({ mutateAsync: createTaskMock, isPending: false }),
  useUpdateTaskDefinition: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteTaskDefinition: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAssignTask: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useTaskAssignments: () => ({ data: [], isLoading: false, refetch: vi.fn() }),
  useUpdateTaskAssignmentStatus: () => ({ mutateAsync: vi.fn() }),
  useTaskBreakdown: () => breakdownMock(),
  useAdminPlans: () => plansMock(),
  useAdminAccessPlans: () => accessPlansMock(),
}));

vi.mock('../../services/foundational-programme/admin-hooks', () => ({
  useAdminProgrammes: () => foundationalProgrammesMock(),
}));

vi.mock('./console/hooks/useConsoleApps', () => ({
  useConsoleApps: () => ({ data: [], isLoading: false }),
}));

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const openCreateModal = () => {
  renderWithClient(<TaskEngineSection />);
  fireEvent.click(screen.getByRole('button', { name: /Create New Task/i }));
};

const sampleTask = (overrides: Record<string, unknown> = {}) => ({
  id: 'task-1',
  title: 'Upload Your Logo',
  description: 'Upload a logo',
  targetAudience: 'BUSINESS',
  accessScope: 'ALL',
  submissionType: 'AUTO',
  taskSource: 'INTERNAL',
  featureKey: 'business.logo_uploaded',
  deadlineDays: 7,
  rewardCouponEnabled: false,
  isActive: true,
  targets: [],
  stats: { totalAssigned: 0, completed: 0, pending: 0, expired: 0 },
  ...overrides,
});

describe('TaskEngineSection audience-first task creation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    featuresMock.mockReturnValue({
      data: {
        success: true,
        data: [
          {
            key: 'business.logo_uploaded',
            label: 'Upload Business Logo',
            targetAudience: 'BUSINESS',
          },
          {
            key: 'customer.profile_completed',
            label: 'Complete Customer Profile',
            targetAudience: 'CUSTOMER',
          },
        ],
      },
      isLoading: false,
    });
    tasksMock.mockReturnValue({ data: { data: [] }, isLoading: false, refetch: vi.fn() });
    plansMock.mockReturnValue({ data: { data: [] } });
    accessPlansMock.mockReturnValue({ data: { data: [] } });
    foundationalProgrammesMock.mockReturnValue({ data: { data: [] } });
    createTaskMock.mockResolvedValue({ success: true });
    breakdownMock.mockReturnValue({
      data: { data: { taskId: '', totalAssigned: 0, hasTargets: false, groups: [] } },
    });
  });

  it('shows only the three audience options before any form fields', () => {
    openCreateModal();

    expect(screen.getByText('Who is this task for?')).toBeInTheDocument();
    expect(screen.getByText('Businesses')).toBeInTheDocument();
    expect(screen.getByText('Customers')).toBeInTheDocument();
    expect(screen.getByText('Businesses & Customers')).toBeInTheDocument();
    expect(screen.queryByText('Task Title *')).not.toBeInTheDocument();
  });

  it('adapts a customer task to customer capabilities', () => {
    openCreateModal();
    fireEvent.click(screen.getByRole('button', { name: /^Customers/ }));

    expect(screen.getByText('Task Title *')).toBeInTheDocument();
    expect(screen.getByText('All customers')).toBeInTheDocument();
    expect(screen.getByText('Members only')).toBeInTheDocument();
    expect(screen.queryByText('Trial only')).not.toBeInTheDocument();
    expect(screen.getByText('Auto Event')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Complete Customer Profile' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Upload Business Logo' })).not.toBeInTheDocument();
  });

  it('explains who receives a customer task for the selected access scope', () => {
    openCreateModal();
    fireEvent.click(screen.getByRole('button', { name: /^Customers/ }));

    // "All customers" is selected by default.
    expect(screen.getByText(/Every customer will see this task/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Members only/i }));

    expect(screen.getByText(/Only customers with an active membership/i)).toBeInTheDocument();
    expect(screen.queryByText(/Every customer will see this task/i)).not.toBeInTheDocument();
  });

  it('falls back to manual task types for the shared audience', () => {
    openCreateModal();
    fireEvent.click(screen.getByRole('button', { name: /Businesses & Customers/ }));

    expect(screen.queryByText('Auto Event')).not.toBeInTheDocument();
    expect(
      screen.getByText(/no automatic trigger shared by businesses and customers/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Paid & Trial')).toBeInTheDocument();
    expect(screen.getByText('Trial only')).toBeInTheDocument();
  });

  it('disables legacy Available To scopes when Specific targets is selected', () => {
    openCreateModal();
    fireEvent.click(screen.getByText('Businesses').closest('button')!);

    const paidAndTrial = screen.getByRole('button', { name: /Paid & Trial/i });
    expect(paidAndTrial).not.toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Specific targets/i }));

    expect(screen.getByRole('button', { name: /Paid & Trial/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Paid only/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Trial only/i })).toBeDisabled();
    expect(
      screen.getByText(/Specific targets replace the Availability scope/i),
    ).toBeInTheDocument();
  });

  it('excludes multi-target tasks from the target group summary and shows a notice', () => {
    tasksMock.mockReturnValue({
      data: {
        data: [
          sampleTask({
            id: 'single-target',
            targets: [{ kind: 'TRIAL', label: 'Trial Access' }],
            stats: { totalAssigned: 10, completed: 5, pending: 3, expired: 2 },
          }),
          sampleTask({
            id: 'multi-target',
            title: 'Multi-target task',
            targets: [
              { kind: 'TRIAL', label: 'Trial Access' },
              { kind: 'ACCESS_PLAN', accessPlanId: 'plan-1', label: 'Starter Pass' },
            ],
            stats: { totalAssigned: 99, completed: 50, pending: 40, expired: 9 },
          }),
        ],
      },
      isLoading: false,
      refetch: vi.fn(),
    });

    renderWithClient(<TaskEngineSection />);
    fireEvent.change(screen.getByLabelText('Filter by target group'), {
      target: { value: 'TRIAL' },
    });

    const notice = screen.getByText(/1 multi-target task excluded from totals/i);
    expect(notice).toBeInTheDocument();
    const summary = notice.closest('div')?.parentElement;
    expect(summary?.textContent).toMatch(/Assigned:\s*10/);
    expect(summary?.textContent).toMatch(/Completed:\s*5/);
    expect(summary?.textContent).not.toMatch(/Assigned:\s*109/);
  });

  it('renders the per-target completion breakdown when viewing progress', () => {
    tasksMock.mockReturnValue({
      data: {
        data: [
          sampleTask({
            id: 'task-1',
            targets: [{ kind: 'TRIAL', label: 'Trial Access' }],
          }),
        ],
      },
      isLoading: false,
      refetch: vi.fn(),
    });
    breakdownMock.mockReturnValue({
      data: {
        data: {
          taskId: 'task-1',
          totalAssigned: 12,
          hasTargets: true,
          groups: [
            {
              key: 'TRIAL',
              label: 'Trial Access',
              assigned: 12,
              completed: 6,
              pending: 2,
              inProgress: 1,
              expired: 3,
              completionRate: 50,
            },
          ],
        },
      },
    });

    renderWithClient(<TaskEngineSection />);
    fireEvent.click(screen.getByRole('button', { name: /View Progress/i }));

    expect(screen.getByText(/Completion by target group/i)).toBeInTheDocument();
    expect(screen.getAllByText('Trial Access').length).toBeGreaterThan(0);
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('Assigned 12')).toBeInTheDocument();
    expect(screen.getByText('Done 6')).toBeInTheDocument();
    expect(screen.getByText('Expired 3')).toBeInTheDocument();
  });

  it('allows combining All Access Passes, a membership variant, and a foundational programme', async () => {
    plansMock.mockReturnValue({
      data: {
        data: [
          {
            id: 'plan-gold',
            name: 'Gold Membership',
            archived: false,
            tiers: [{ tier: 'Standard' }, { tier: 'Pro' }, { tier: 'Pro+' }],
          },
        ],
      },
    });
    accessPlansMock.mockReturnValue({
      data: {
        data: [{ id: 'access-mall', name: 'Mall Pass', durationDays: 30, archived: false }],
      },
    });
    foundationalProgrammesMock.mockReturnValue({
      data: {
        data: [
          {
            id: 'fp-launchpad',
            name: 'Launchpad Foundation',
            durationDays: 30,
            status: 'PUBLISHED',
          },
        ],
      },
    });

    openCreateModal();
    fireEvent.click(screen.getByText('Businesses').closest('button')!);

    fireEvent.change(screen.getByPlaceholderText(/Upload Your Business Logo/i), {
      target: { value: 'Complete Onboarding' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Explain what the business/i), {
      target: { value: 'Finish your setup' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Specific targets/i }));

    // Select All Access Passes, then switch to Memberships -> Gold Pro+, then Foundational -> Launchpad Foundation
    fireEvent.click(screen.getByLabelText(/All Access Passes/i));
    fireEvent.click(screen.getByRole('button', { name: /^Memberships/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Pro+' }));
    fireEvent.click(screen.getByRole('button', { name: /^Foundational/i }));
    fireEvent.click(screen.getByLabelText(/Launchpad Foundation/i));

    fireEvent.click(screen.getByRole('button', { name: /^Create Task$/ }));

    expect(createTaskMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Complete Onboarding',
        targets: [
          { kind: 'ACCESS_PLAN' },
          { kind: 'MEMBERSHIP_PLAN', membershipPlanId: 'plan-gold', membershipPlanTier: 'ProPlus' },
          { kind: 'FOUNDATIONAL_PROGRAMME', foundationalProgrammeId: 'fp-launchpad' },
        ],
      }),
    );
  });
});
