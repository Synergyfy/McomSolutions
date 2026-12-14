import { cn } from '../../lib/utils';
import type { Meeting, MeetingStatus } from '../../services/meetings';

const STATUS_META: Record<MeetingStatus, { label: string; className: string }> = {
  PENDING: {
    label: 'Awaiting response',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  ACCEPTED: {
    label: 'Accepted',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  RESCHEDULE_PENDING: {
    label: 'New time proposed',
    className: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  COMPLETED: {
    label: 'Completed',
    className: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'bg-gray-100 text-gray-600 border-gray-200',
  },
  REJECTED: {
    label: 'Declined',
    className: 'bg-red-50 text-red-600 border-red-200',
  },
};

export function meetingStatusLabel(status: MeetingStatus): string {
  return STATUS_META[status]?.label ?? status;
}

export function isTerminalMeetingStatus(status: MeetingStatus): boolean {
  return status === 'COMPLETED' || status === 'CANCELLED' || status === 'REJECTED';
}

export function MeetingStatusBadge({
  status,
  className,
}: {
  status: MeetingStatus;
  className?: string;
}) {
  const meta = STATUS_META[status] ?? STATUS_META.PENDING;
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-widest',
        meta.className,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}

export function meetingNeedsMyAction(meeting: Meeting, currentUserId?: string | null): boolean {
  if (!currentUserId) return false;
  if (meeting.status === 'PENDING') {
    return meeting.createdByUserId !== currentUserId;
  }
  if (meeting.status === 'RESCHEDULE_PENDING' && meeting.pendingReschedule) {
    return meeting.pendingReschedule.proposedByUserId !== currentUserId;
  }
  return false;
}

export function meetingCounterpartyNames(
  meeting: Meeting,
  currentUserId?: string | null,
): string {
  const others = currentUserId
    ? meeting.participants.filter((p) => p.userId !== currentUserId)
    : [];
  if (others.length > 0) return others.map((p) => p.name).join(', ');
  return meeting.participants.map((p) => p.name).join(', ');
}

export function meetingParticipantRoleLabel(role: string): string {
  switch (role) {
    case 'BUSINESS_OWNER':
      return 'Business owner';
    case 'ACCOUNT_MANAGER':
      return 'Account manager';
    case 'CONSULTANT':
      return 'Consultant';
    default:
      return role;
  }
}

export function isHttpMeetingUrl(value?: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
