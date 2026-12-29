import React from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import FoundationalProgrammePage from './FoundationalProgrammePage'

const { overviewMock, activitiesMock, catalogMock, withdrawMock } = vi.hoisted(() => ({
  overviewMock: vi.fn(),
  activitiesMock: vi.fn(),
  catalogMock: vi.fn(),
  withdrawMock: vi.fn(),
}))

vi.mock('../../services/foundational-programme/hooks', () => ({
  useFoundationalOverview: () => overviewMock(),
  useFoundationalActivities: () => activitiesMock(),
  useFoundationalCatalog: () => catalogMock(),
  usePauseProgramme: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useResumeProgramme: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useWithdrawProgramme: () => ({ mutateAsync: withdrawMock, isPending: false }),
  useEnrolFree: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

const baseOverview = {
  id: 'enrol-1',
  status: 'ACTIVE',
  paymentStatus: 'PAID',
  programmeId: 'prog-1',
  programmeName: '14-Day Business Foundation',
  programmeVersionNumber: 1,
  programmeSlug: '14-day-foundation',
  durationDays: 14,
  price: 0,
  currency: 'GBP',
  startsAt: '2026-12-20T00:00:00.000Z',
  endsAt: '2027-01-03T00:00:00.000Z',
  completedAt: null,
  earlyCompletion: false,
  earlyCompletionAt: null,
  pausedAt: null,
  extendedByDays: 0,
  finalReviewRequired: false,
  finalReviewStatus: null,
  progressPercent: 40,
  mandatoryTotal: 5,
  mandatoryCompleted: 2,
  activitiesCompleted: 2,
  totalActivities: 5,
  optionalTotal: 0,
  optionalCompleted: 0,
  sections: [],
  nextActivity: null,
  daysRemaining: 5,
  isEditable: true,
  readOnly: false,
  allowParticipantPause: true,
  recommendationsReady: false,
  recommendationsCount: 0,
  canReEnrol: false,
}

describe('FoundationalProgrammePage countdown', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    activitiesMock.mockReturnValue({ data: { data: { sections: [] } } })
    catalogMock.mockReturnValue({ data: { data: [] } })
  })

  it('shows the live programme countdown when the foundational programme is active', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-29T00:00:00.000Z'))
    try {
      overviewMock.mockReturnValue({
        data: { data: baseOverview },
        isLoading: false,
        refetch: vi.fn(),
      })

      render(
        <MemoryRouter initialEntries={['/dashboard/foundational']}>
          <FoundationalProgrammePage />
        </MemoryRouter>,
      )

      expect(screen.getByText('Programme time remaining')).toBeInTheDocument()
      expect(screen.getByRole('timer')).toHaveAttribute(
        'aria-label',
        'Programme ends in 5 days, 0 hours, 0 minutes and 0 seconds',
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('freezes the countdown at pausedAt when the programme is paused', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T00:00:00.000Z'))
    try {
      overviewMock.mockReturnValue({
        data: {
          data: {
            ...baseOverview,
            status: 'PAUSED',
            pausedAt: '2026-12-29T00:00:00.000Z',
            isEditable: false,
          },
        },
        isLoading: false,
        refetch: vi.fn(),
      })

      render(
        <MemoryRouter initialEntries={['/dashboard/foundational']}>
          <FoundationalProgrammePage />
        </MemoryRouter>,
      )

      expect(screen.getByText('Programme paused')).toBeInTheDocument()
      expect(screen.getByRole('timer')).toHaveAttribute(
        'aria-label',
        'Programme ends in 5 days, 0 hours, 0 minutes and 0 seconds',
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('hides the countdown once the programme is completed', () => {
    overviewMock.mockReturnValue({
      data: {
        data: {
          ...baseOverview,
          status: 'COMPLETED',
          completedAt: '2026-12-28T12:00:00.000Z',
          isEditable: false,
        },
      },
      isLoading: false,
      refetch: vi.fn(),
    })

    render(
      <MemoryRouter initialEntries={['/dashboard/foundational']}>
        <FoundationalProgrammePage />
      </MemoryRouter>,
    )

    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(screen.queryByText('Programme time remaining')).not.toBeInTheDocument()
  })

  it('allows self-withdrawal when allowSelfWithdraw is enabled', async () => {
    withdrawMock.mockResolvedValue({ success: true })
    overviewMock.mockReturnValue({
      data: {
        data: {
          ...baseOverview,
          allowSelfWithdraw: true,
        },
      },
      isLoading: false,
      refetch: vi.fn(),
    })

    render(
      <MemoryRouter initialEntries={['/dashboard/foundational']}>
        <FoundationalProgrammePage />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: /Withdraw/i }))
    expect(screen.getByText('Withdraw from this programme?')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Optional reason for withdrawing'), {
      target: { value: 'Switching plans' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Confirm withdrawal/i }))

    await waitFor(() => {
      expect(withdrawMock).toHaveBeenCalledWith('Switching plans')
    })
  })

  it('shows the enrol-again picker when a completed programme allows repeating', () => {
    overviewMock.mockReturnValue({
      data: {
        data: {
          ...baseOverview,
          status: 'COMPLETED',
          completedAt: '2026-12-28T12:00:00.000Z',
          isEditable: false,
          canReEnrol: true,
        },
      },
      isLoading: false,
      refetch: vi.fn(),
    })
    catalogMock.mockReturnValue({
      data: {
        data: [
          {
            id: 'prog-1',
            slug: '14-day-foundation',
            name: '14-Day Business Foundation',
            shortDescription: 'Build your foundation',
            description: 'Build your foundation',
            price: 0,
            currency: 'GBP',
            durationDays: 14,
            features: [],
            deliveryMode: 'CHS',
            requiresPayment: false,
          },
        ],
      },
    })

    render(
      <MemoryRouter initialEntries={['/dashboard/foundational']}>
        <FoundationalProgrammePage />
      </MemoryRouter>,
    )

    const enrolAgainBtn = screen.getByRole('button', { name: /Enrol again/i })
    fireEvent.click(enrolAgainBtn)
    expect(screen.getByText('Choose a programme to enrol again')).toBeInTheDocument()
  })
})
