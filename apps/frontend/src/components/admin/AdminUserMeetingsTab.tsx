import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Link as LinkIcon,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  formatMeetingDateTime,
  formatMeetingTimeRange,
} from '../../lib/meetingTime';
import { useAdminMeeting, useAdminMeetings } from '../../services/admin/hooks';
import type { Meeting } from '../../services/meetings';
import {
  isHttpMeetingUrl,
  isTerminalMeetingStatus,
  MeetingStatusBadge,
  meetingParticipantRoleLabel,
} from '../meetings/MeetingStatusBadge';

const EVENT_LABELS: Record<string, string> = {
  CREATED: 'Meeting scheduled',
  UPDATED: 'Details updated',
  ACCEPTED: 'Meeting accepted',
  REJECTED: 'Meeting declined',
  RESCHEDULE_PROPOSED: 'New time proposed',
  RESCHEDULE_ACCEPTED: 'New time accepted',
  RESCHEDULE_REJECTED: 'New time rejected',
  RESCHEDULE_SUPERSEDED: 'Proposal replaced',
  CANCELLED: 'Meeting cancelled',
  COMPLETED: 'Marked as done',
};

function AdminMeetingDetailModal({
  meetingId,
  onClose,
}: {
  meetingId: string | null;
  onClose: () => void;
}) {
  const query = useAdminMeeting(meetingId);
  if (!meetingId) return null;
  const meeting: Meeting | undefined = query.data;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Meeting schedule detail"
    >
      <div
        className="my-auto w-full max-w-2xl rounded-3xl bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-black text-gray-900">
                {meeting?.title || 'Meeting details'}
              </h3>
              {meeting && <MeetingStatusBadge status={meeting.status} />}
              {meeting?.reserveSlot && !isTerminalMeetingStatus(meeting.status) && (
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-brand-blue">
                  Reserved
                </span>
              )}
            </div>
            {meeting && (
              <p className="mt-1 text-xs font-medium text-gray-500">
                {formatMeetingTimeRange(meeting.startAt, meeting.endAt, meeting.timezone)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-gray-100 text-gray-500 shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4 space-y-4">
          {query.isLoading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-brand-blue" />
            </div>
          ) : query.isError || !meeting ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" /> Could not load meeting details.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
                    When
                  </p>
                  <p className="font-bold text-gray-900">
                    {formatMeetingDateTime(meeting.startAt, meeting.timezone)}
                  </p>
                  <p className="text-gray-500 mt-0.5">
                    Ends {formatMeetingDateTime(meeting.endAt, meeting.timezone)}
                  </p>
                  <p className="text-gray-400 mt-0.5">{meeting.timezone}</p>
                </div>
                <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
                    Participants
                  </p>
                  {meeting.participants.map((p) => (
                    <p key={p.userId} className="text-gray-800">
                      <span className="font-bold">{p.name}</span>{' '}
                      <span className="text-gray-400">
                        · {meetingParticipantRoleLabel(p.role)} · {p.email}
                      </span>
                    </p>
                  ))}
                  {meeting.business && (
                    <p className="mt-1 text-[11px] text-gray-500">
                      Business: <span className="font-semibold">{meeting.business.businessName}</span>
                    </p>
                  )}
                </div>
              </div>

              {meeting.status === 'REJECTED' && meeting.rejectionReason && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <span className="font-black">Declined:</span> {meeting.rejectionReason}
                </div>
              )}
              {meeting.status === 'CANCELLED' && (
                <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">
                  <span className="font-black">Cancelled</span>
                  {meeting.cancellationReason ? `: ${meeting.cancellationReason}` : ''}
                </div>
              )}

              {isHttpMeetingUrl(meeting.meetingUrl) && (
                <div className="rounded-2xl border border-gray-100 p-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
                    Meeting link
                  </p>
                  <a
                    href={meeting.meetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-blue hover:underline break-all"
                  >
                    <LinkIcon className="w-3.5 h-3.5 shrink-0" /> {meeting.meetingUrl}
                  </a>
                </div>
              )}

              {meeting.description && (
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
                    Description
                  </p>
                  <p className="whitespace-pre-line text-sm text-gray-700">{meeting.description}</p>
                </div>
              )}

              {meeting.rescheduleHistory && meeting.rescheduleHistory.length > 0 && (
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">
                    Reschedule proposals
                  </p>
                  <div className="space-y-2">
                    {meeting.rescheduleHistory.map((proposal) => (
                      <div
                        key={proposal.id}
                        className="rounded-xl border border-gray-100 bg-gray-50/70 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-gray-800">
                            {formatMeetingTimeRange(
                              proposal.proposedStartAt,
                              proposal.proposedEndAt,
                              meeting.timezone,
                            )}
                          </span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-gray-500 border border-gray-200">
                            {proposal.status || 'PENDING'}
                          </span>
                          {proposal.reserveSlot && (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-brand-blue border border-blue-200">
                              Reserved
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-gray-500">
                          Proposed by {proposal.proposedBy?.name || proposal.proposedByUserId}
                          {proposal.reason ? ` · ${proposal.reason}` : ''}
                        </p>
                        {proposal.responseReason && (
                          <p className="mt-1 text-[11px] text-red-600">
                            Rejection reason: {proposal.responseReason}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {meeting.events && meeting.events.length > 0 && (
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">
                    Activity
                  </p>
                  <div className="space-y-2 border-l-2 border-gray-100 pl-3">
                    {meeting.events.map((event) => (
                      <div key={event.id} className="text-xs">
                        <p className="font-bold text-gray-800">
                          {EVENT_LABELS[event.type] || event.type.replaceAll('_', ' ').toLowerCase()}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          {event.actor?.name || 'Participant'} ·{' '}
                          {formatMeetingDateTime(event.createdAt, meeting.timezone)}
                        </p>
                        {event.reason && (
                          <p className="text-[11px] text-gray-600 mt-0.5">“{event.reason}”</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminUserMeetingsTab({ userId }: { userId: string }) {
  const [view, setView] = useState<'all' | 'upcoming' | 'past'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const query = useAdminMeetings({ userId, limit: 100 });
  const meetings = query.data?.items ?? [];

  const counts = useMemo(() => {
    const now = Date.now();
    return {
      all: meetings.length,
      upcoming: meetings.filter(
        (m) => !isTerminalMeetingStatus(m.status) && new Date(m.startAt).getTime() >= now,
      ).length,
      past: meetings.filter(
        (m) => isTerminalMeetingStatus(m.status) || new Date(m.startAt).getTime() < now,
      ).length,
    };
  }, [meetings]);

  const filtered = useMemo(() => {
    const now = Date.now();
    return meetings.filter((meeting) => {
      if (view === 'upcoming') {
        return (
          !isTerminalMeetingStatus(meeting.status) &&
          new Date(meeting.startAt).getTime() >= now
        );
      }
      if (view === 'past') {
        return (
          isTerminalMeetingStatus(meeting.status) ||
          new Date(meeting.startAt).getTime() < now
        );
      }
      return true;
    });
  }, [meetings, view]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-black text-gray-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-brand-blue" /> Meeting schedule
            </h2>
            <p className="text-xs text-gray-500 font-medium mt-0.5">
              Read-only view of all scheduled, accepted, completed and closed meetings for this user.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'All'],
                ['upcoming', 'Upcoming'],
                ['past', 'Past / closed'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setView(key)}
                className={cn(
                  'rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors',
                  view === key
                    ? 'bg-brand-blue text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200',
                )}
              >
                {label} ({counts[key]})
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
        {query.isLoading ? (
          <div className="py-14 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-brand-blue" />
          </div>
        ) : query.isError ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-bold text-red-700">Meetings could not be loaded.</p>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
            >
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <Calendar className="w-9 h-9 text-gray-300 mx-auto" />
            <p className="mt-2 text-sm font-bold text-gray-700">No meetings to show</p>
            <p className="mt-1 text-xs text-gray-500">
              {meetings.length === 0
                ? 'This user has no scheduled meetings yet.'
                : 'No meetings match this filter.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-50">
            {filtered.map((meeting) => (
              <button
                key={meeting.id}
                type="button"
                onClick={() => setSelectedId(meeting.id)}
                className="w-full text-left px-5 py-4 hover:bg-gray-50/70 transition-colors"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-gray-900 break-words">
                        {meeting.title}
                      </span>
                      <MeetingStatusBadge status={meeting.status} />
                      {meeting.reserveSlot && !isTerminalMeetingStatus(meeting.status) && (
                        <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-brand-blue">
                          Reserved
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-gray-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="w-3.5 h-3.5 text-gray-400" />
                        {formatMeetingTimeRange(
                          meeting.startAt,
                          meeting.endAt,
                          meeting.timezone,
                        )}
                      </span>
                      <span className="text-gray-500">
                        {meeting.participants.map((p) => p.name).join(' · ')}
                      </span>
                    </p>
                    {meeting.business && (
                      <p className="mt-1 text-[11px] text-gray-500">
                        Business: {meeting.business.businessName}
                      </p>
                    )}
                    {meeting.status === 'REJECTED' && meeting.rejectionReason && (
                      <p className="mt-1 text-[11px] text-red-600">
                        Declined: {meeting.rejectionReason}
                      </p>
                    )}
                    {meeting.status === 'CANCELLED' && meeting.cancellationReason && (
                      <p className="mt-1 text-[11px] text-gray-500">
                        Cancelled: {meeting.cancellationReason}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] font-bold text-brand-blue">
                    {meeting.pendingReschedule && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 border border-purple-200 px-2 py-1 text-purple-700">
                        <RefreshCw className="w-3 h-3" /> New time pending
                      </span>
                    )}
                    {meeting.status === 'COMPLETED' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2 py-1 text-blue-700">
                        <CheckCircle2 className="w-3 h-3" /> Done
                      </span>
                    )}
                    <span>View details</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <AdminMeetingDetailModal
        meetingId={selectedId}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}
