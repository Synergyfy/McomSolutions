import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Meeting } from '../../services/meetings';
import {
  MeetingStatusBadge,
  meetingNeedsMyAction,
  meetingParticipantRoleLabel,
} from './MeetingStatusBadge';

function makeMeeting(overrides: Partial<Meeting> = {}): Meeting {
  const startAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const endAt = new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString();
  return {
    id: 'meeting-1',
    type: 'BUSINESS_ACCOUNT_MANAGER',
    status: 'PENDING',
    title: 'Review',
    description: null,
    meetingUrl: null,
    startAt,
    endAt,
    timezone: 'Europe/London',
    reserveSlot: false,
    business: null,
    createdByUserId: 'owner-1',
    participants: [],
    pendingReschedule: null,
    acceptedAt: null,
    rejectedAt: null,
    rejectionReason: null,
    cancelledAt: null,
    cancelledByUserId: null,
    cancellationReason: null,
    completedAt: null,
    completedByUserId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('MeetingStatusBadge helpers', () => {
  it('renders the human status label', () => {
    render(<MeetingStatusBadge status="RESCHEDULE_PENDING" />);
    expect(screen.getByText('New time proposed')).toBeInTheDocument();
  });

  it('marks incoming pending invites as needing my action', () => {
    const meeting = makeMeeting({ status: 'PENDING', createdByUserId: 'owner-1' });
    expect(meetingNeedsMyAction(meeting, 'am-1')).toBe(true);
    expect(meetingNeedsMyAction(meeting, 'owner-1')).toBe(false);
    expect(meetingNeedsMyAction(meeting, null)).toBe(false);
  });

  it('marks pending reschedule proposals from the other participant as needing action', () => {
    const meeting = makeMeeting({
      status: 'RESCHEDULE_PENDING',
      pendingReschedule: {
        id: 'p-1',
        proposedByUserId: 'am-1',
        proposedBy: null,
        proposedStartAt: new Date().toISOString(),
        proposedEndAt: new Date().toISOString(),
        proposedMeetingUrl: null,
        reason: null,
        reserveSlot: false,
        createdAt: new Date().toISOString(),
      },
    });
    expect(meetingNeedsMyAction(meeting, 'owner-1')).toBe(true);
    expect(meetingNeedsMyAction(meeting, 'am-1')).toBe(false);
  });

  it('labels participant roles for display', () => {
    expect(meetingParticipantRoleLabel('BUSINESS_OWNER')).toBe('Business owner');
    expect(meetingParticipantRoleLabel('ACCOUNT_MANAGER')).toBe('Account manager');
    expect(meetingParticipantRoleLabel('CONSULTANT')).toBe('Consultant');
  });
});
