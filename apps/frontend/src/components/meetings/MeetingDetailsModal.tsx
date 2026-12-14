import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Link as LinkIcon,
  Loader2,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  combineDateAndTime,
  DEFAULT_MEETING_TIMEZONE,
  formatMeetingDateTime,
  formatMeetingTimeRange,
  toDateInputValue,
  toTimeInputValue,
  validateMeetingUrl,
  validateMeetingWindow,
} from '../../lib/meetingTime';
import {
  useAcceptMeeting,
  useCancelMeeting,
  useCompleteMeeting,
  useMeeting,
  useRejectMeeting,
  useRescheduleMeeting,
  useRespondReschedule,
} from '../../services/meetings/hooks';
import {
  getMeetingErrorInfo,
  type Meeting,
  type MeetingRescheduleProposal,
} from '../../services/meetings';
import {
  isHttpMeetingUrl,
  isTerminalMeetingStatus,
  MeetingStatusBadge,
  meetingParticipantRoleLabel,
} from './MeetingStatusBadge';

type ActionMode = 'view' | 'reject' | 'reschedule' | 'respond-reject' | 'cancel';

interface MeetingDetailsModalProps {
  open: boolean;
  meeting: Meeting | null;
  currentUserId?: string | null;
  onClose: () => void;
}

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

export default function MeetingDetailsModal({
  open,
  meeting,
  currentUserId,
  onClose,
}: MeetingDetailsModalProps) {
  const meetingId = meeting?.id ?? null;
  const detailQuery = useMeeting(meetingId, open && Boolean(meetingId));
  const latest = detailQuery.data ?? meeting;

  const accept = useAcceptMeeting();
  const reject = useRejectMeeting();
  const reschedule = useRescheduleMeeting();
  const respondReschedule = useRespondReschedule();
  const cancel = useCancelMeeting();
  const complete = useCompleteMeeting();

  const [mode, setMode] = useState<ActionMode>('view');
  const [reason, setReason] = useState('');
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleStart, setRescheduleStart] = useState('');
  const [rescheduleEnd, setRescheduleEnd] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [rescheduleUrl, setRescheduleUrl] = useState('');
  const [rescheduleReserve, setRescheduleReserve] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode('view');
    setReason('');
    setRescheduleReason('');
    setRescheduleUrl('');
    setError(null);
  }, [open, meetingId]);

  useEffect(() => {
    if (!latest || mode !== 'reschedule') return;
    const start = new Date(latest.startAt);
    const end = new Date(latest.endAt);
    setRescheduleDate(toDateInputValue(start));
    setRescheduleStart(toTimeInputValue(start));
    setRescheduleEnd(toTimeInputValue(end));
    setRescheduleReason('');
    setRescheduleUrl('');
    setRescheduleReserve(Boolean(latest.reserveSlot));
    // Only initialise when entering reschedule mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const pending = latest?.pendingReschedule ?? null;
  const isCreator = Boolean(latest && currentUserId && latest.createdByUserId === currentUserId);
  const busy = useMemo(
    () =>
      accept.isPending ||
      reject.isPending ||
      reschedule.isPending ||
      respondReschedule.isPending ||
      cancel.isPending ||
      complete.isPending,
    [
      accept.isPending,
      reject.isPending,
      reschedule.isPending,
      respondReschedule.isPending,
      cancel.isPending,
      complete.isPending,
    ],
  );

  if (!open || !latest) return null;

  const isPendingResponse =
    latest.status === 'PENDING' && (!currentUserId || latest.createdByUserId !== currentUserId);
  const isRescheduleResponder =
    latest.status === 'RESCHEDULE_PENDING' &&
    pending &&
    (!currentUserId || pending.proposedByUserId !== currentUserId);
  const isRescheduleProposer =
    latest.status === 'RESCHEDULE_PENDING' &&
    pending &&
    currentUserId &&
    pending.proposedByUserId === currentUserId;
  const activeStatus = !isTerminalMeetingStatus(latest.status);

  const runAction = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      setMode('view');
      setReason('');
    } catch (err) {
      setError(getMeetingErrorInfo(err).message);
    }
  };

  const submitReject = () => {
    if (reason.trim().length < 2) {
      setError('Please provide a reason for declining.');
      return;
    }
    void runAction(() => reject.mutateAsync({ id: latest.id, reason: reason.trim() }));
  };

  const submitCancel = () => {
    void runAction(() => cancel.mutateAsync({ id: latest.id, reason: reason.trim() || undefined }));
  };

  const submitRespondReject = () => {
    if (!pending) return;
    if (reason.trim().length < 2) {
      setError('Please provide a reason for rejecting the new time.');
      return;
    }
    void runAction(() =>
      respondReschedule.mutateAsync({
        id: latest.id,
        proposalId: pending.id,
        input: { decision: 'REJECT', reason: reason.trim() },
      }),
    );
  };

  const submitReschedule = () => {
    const startAt = combineDateAndTime(rescheduleDate, rescheduleStart);
    const endAt = combineDateAndTime(rescheduleDate, rescheduleEnd);
    const timeError = validateMeetingWindow(startAt, endAt, { requireFuture: true });
    if (timeError || !startAt || !endAt) {
      setError(timeError || 'Choose a valid new date and time.');
      return;
    }
    const urlError = validateMeetingUrl(rescheduleUrl);
    if (urlError) {
      setError(urlError);
      return;
    }
    void runAction(() =>
      reschedule.mutateAsync({
        id: latest.id,
        input: {
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          meetingUrl: rescheduleUrl.trim() || undefined,
          reason: rescheduleReason.trim() || undefined,
          reserveSlot: rescheduleReserve,
        },
      }),
    );
  };

  const renderProposalSummary = (proposal: MeetingRescheduleProposal) => (
    <div className="rounded-2xl border border-purple-200 bg-purple-50/60 p-4 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <RefreshCw className="w-4 h-4 text-purple-700" />
        <p className="text-xs font-black text-purple-900">
          New time proposed by {proposal.proposedBy?.name || 'the other participant'}
        </p>
        {proposal.reserveSlot && (
          <span className="rounded-full border border-purple-300 bg-white px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-purple-700">
            Reserved
          </span>
        )}
      </div>
      <p className="text-sm font-bold text-gray-900">
        {formatMeetingTimeRange(proposal.proposedStartAt, proposal.proposedEndAt, latest.timezone)}
      </p>
      <p className="text-[11px] font-medium text-gray-500">
        Current time: {formatMeetingTimeRange(latest.startAt, latest.endAt, latest.timezone)}
      </p>
      {proposal.reason && (
        <p className="text-xs text-gray-700">
          <span className="font-bold">Reason:</span> {proposal.reason}
        </p>
      )}
      {proposal.proposedMeetingUrl && (
        <a
          href={proposal.proposedMeetingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-blue hover:underline break-all"
        >
          <LinkIcon className="w-3.5 h-3.5 shrink-0" /> {proposal.proposedMeetingUrl}
        </a>
      )}
      {isRescheduleResponder && mode === 'view' && (
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runAction(() =>
                respondReschedule.mutateAsync({
                  id: latest.id,
                  proposalId: proposal.id,
                  input: { decision: 'ACCEPT' },
                }),
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" /> Accept new time
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode('respond-reject');
              setReason('');
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-2 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            <XCircle className="w-3.5 h-3.5" /> Reject new time
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Meeting details"
    >
      <div
        className="my-auto w-full max-w-2xl rounded-3xl bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-black text-gray-900 break-words">{latest.title}</h3>
              <MeetingStatusBadge status={latest.status} />
              {latest.reserveSlot && !isTerminalMeetingStatus(latest.status) && (
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-brand-blue">
                  Reserved slot
                </span>
              )}
            </div>
            <p className="mt-1 text-xs font-medium text-gray-500">
              {formatMeetingTimeRange(latest.startAt, latest.endAt, latest.timezone)}
            </p>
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

        <div className="max-h-[68vh] overflow-y-auto px-5 py-4 space-y-4">
          {latest.status === 'REJECTED' && latest.rejectionReason && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              <span className="font-black">Declined:</span> {latest.rejectionReason}
            </div>
          )}
          {latest.status === 'CANCELLED' && (
            <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-xs text-gray-700">
              <span className="font-black">Cancelled</span>
              {latest.cancellationReason ? `: ${latest.cancellationReason}` : ' — no reason provided.'}
            </div>
          )}
          {latest.status === 'COMPLETED' && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-700 font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> This meeting was marked as done
              {latest.completedAt ? ` on ${formatMeetingDateTime(latest.completedAt, latest.timezone)}` : ''}.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-3">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                <Calendar className="inline w-3.5 h-3.5 mr-1 -mt-0.5" /> When
              </p>
              <p className="font-bold text-gray-900">
                {formatMeetingDateTime(latest.startAt, latest.timezone)}
              </p>
              <p className="text-gray-500 mt-0.5">
                Ends {formatMeetingDateTime(latest.endAt, latest.timezone)} ({latest.timezone})
              </p>
            </div>
            <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-3">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                <Clock className="inline w-3.5 h-3.5 mr-1 -mt-0.5" /> Participants
              </p>
              <div className="space-y-1">
                {latest.participants.map((participant) => (
                  <p key={participant.userId} className="text-gray-800">
                    <span className="font-bold">{participant.name}</span>
                    <span className="text-gray-400">
                      {' '}
                      · {meetingParticipantRoleLabel(participant.role)}
                      {participant.userId === currentUserId ? ' (you)' : ''}
                    </span>
                  </p>
                ))}
              </div>
              {latest.business && (
                <p className="mt-1.5 text-[11px] text-gray-500">
                  Business: <span className="font-semibold">{latest.business.businessName}</span>
                </p>
              )}
            </div>
          </div>

          {isHttpMeetingUrl(latest.meetingUrl) && (
            <div className="rounded-2xl border border-gray-100 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
                  <LinkIcon className="inline w-3.5 h-3.5 mr-1 -mt-0.5" /> Meeting link
                </p>
                <p className="text-xs font-semibold text-gray-700 break-all">{latest.meetingUrl}</p>
              </div>
              <a
                href={latest.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-blue px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-dark"
              >
                Join meeting
              </a>
            </div>
          )}

          {latest.description && (
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
                Description
              </p>
              <p className="whitespace-pre-line text-sm text-gray-700">{latest.description}</p>
            </div>
          )}

          {pending && renderProposalSummary(pending)}

          {isRescheduleProposer && pending && mode === 'view' && (
            <p className="text-xs font-semibold text-purple-700">
              Waiting for {pending.proposedBy?.userId === currentUserId ? 'the other participant' : 'them'} to
              respond to your proposed time.
            </p>
          )}

          {/* Inline action forms */}
          {(mode === 'reject' || mode === 'respond-reject' || mode === 'cancel') && (
            <div className="rounded-2xl border border-gray-200 bg-gray-50/70 p-3 space-y-2">
              <p className="text-xs font-black text-gray-900">
                {mode === 'reject'
                  ? 'Reason for declining'
                  : mode === 'respond-reject'
                    ? 'Reason for rejecting the new time'
                    : 'Reason for cancelling (optional)'}
              </p>
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={2}
                maxLength={1000}
                placeholder={
                  mode === 'cancel'
                    ? 'Let the other participant know why this meeting is cancelled.'
                    : 'Let the other participant know why.'
                }
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMode('view');
                    setError(null);
                  }}
                  className="rounded-xl border border-gray-200 px-3 py-2 text-xs font-bold text-gray-600 hover:bg-white"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={
                    mode === 'reject'
                      ? submitReject
                      : mode === 'respond-reject'
                        ? submitRespondReject
                        : submitCancel
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {mode === 'cancel' ? 'Confirm cancellation' : 'Confirm'}
                </button>
              </div>
            </div>
          )}

          {mode === 'reschedule' && (
            <div className="rounded-2xl border border-gray-200 bg-gray-50/70 p-3 space-y-3">
              <p className="text-xs font-black text-gray-900">Propose a new date and time</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="date"
                  value={rescheduleDate}
                  onChange={(event) => setRescheduleDate(event.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"
                  aria-label="New date"
                />
                <input
                  type="time"
                  value={rescheduleStart}
                  onChange={(event) => setRescheduleStart(event.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"
                  aria-label="New start time"
                />
                <input
                  type="time"
                  value={rescheduleEnd}
                  onChange={(event) => setRescheduleEnd(event.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"
                  aria-label="New end time"
                />
              </div>
              <p className="text-[11px] text-gray-400 font-medium -mt-1">
                Times are in {DEFAULT_MEETING_TIMEZONE}. The other participant must accept or reject the new
                time.
              </p>
              <input
                type="url"
                value={rescheduleUrl}
                onChange={(event) => setRescheduleUrl(event.target.value)}
                placeholder="New meeting link (optional)"
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"
              />
              <textarea
                value={rescheduleReason}
                onChange={(event) => setRescheduleReason(event.target.value)}
                rows={2}
                maxLength={1000}
                placeholder="Reason for the new time (optional)"
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"
              />
              <label className="flex items-start gap-2 text-xs text-gray-600">
                <input
                  type="checkbox"
                  checked={rescheduleReserve}
                  onChange={(event) => setRescheduleReserve(event.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-brand-blue"
                />
                <span>
                  <span className="font-bold text-gray-800">Reserve the proposed time</span> — blocks
                  overlapping meetings for both participants while it is being decided and once accepted.
                </span>
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMode('view');
                    setError(null);
                  }}
                  className="rounded-xl border border-gray-200 px-3 py-2 text-xs font-bold text-gray-600 hover:bg-white"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={submitReschedule}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-blue px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Send new time proposal
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {error}
            </div>
          )}

          {latest.events && latest.events.length > 0 && (
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">
                Activity
              </p>
              <div className="space-y-2 border-l-2 border-gray-100 pl-3">
                {latest.events.map((event) => (
                  <div key={event.id} className="text-xs">
                    <p className="font-bold text-gray-800">
                      {EVENT_LABELS[event.type] || event.type.replaceAll('_', ' ').toLowerCase()}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {event.actor?.name || 'Participant'} ·{' '}
                      {formatMeetingDateTime(event.createdAt, latest.timezone)}
                    </p>
                    {event.reason && (
                      <p className="text-[11px] text-gray-600 mt-0.5">“{event.reason}”</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {mode === 'view' && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 px-5 py-4">
            {activeStatus && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMode('cancel');
                  setReason('');
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3.5 py-2 text-xs font-bold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel meeting
              </button>
            )}

            {(latest.status === 'PENDING' || latest.status === 'ACCEPTED' || isRescheduleProposer) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMode('reschedule');
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 px-3.5 py-2 text-xs font-bold text-purple-700 hover:bg-purple-50 disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" /> {isRescheduleProposer ? 'Change proposed time' : 'Postpone'}
              </button>
            )}

            {latest.status === 'ACCEPTED' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction(() => complete.mutateAsync(latest.id))}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <CheckCircle2 className="w-3.5 h-3.5" /> Mark as done
              </button>
            )}

            {isPendingResponse && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMode('reject');
                    setReason('');
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-2 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" /> Decline
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction(() => accept.mutateAsync(latest.id))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  Accept meeting
                </button>
              </>
            )}
            {busy && mode === 'view' && (
              <span className="inline-flex items-center gap-1.5 text-xs text-gray-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Updating...
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
