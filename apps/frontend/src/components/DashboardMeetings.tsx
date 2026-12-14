import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Link as LinkIcon,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Video,
  X,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { formatMeetingTimeRange } from '../lib/meetingTime';
import { readStoredAuthUser } from '../lib/authUser';
import { useMeetings, useMeetingSummary } from '../services/meetings/hooks';
import type { Meeting } from '../services/meetings';
import {
  isHttpMeetingUrl,
  isTerminalMeetingStatus,
  MeetingStatusBadge,
  meetingCounterpartyNames,
  meetingNeedsMyAction,
} from './meetings/MeetingStatusBadge';
import ScheduleMeetingModal from './meetings/ScheduleMeetingModal';
import MeetingDetailsModal from './meetings/MeetingDetailsModal';

type FilterTab = 'all' | 'needs_action' | 'upcoming' | 'pending' | 'completed' | 'closed';

const FILTER_TABS: Array<{ key: FilterTab; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'needs_action', label: 'Needs my response' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'pending', label: 'Pending' },
  { key: 'completed', label: 'Completed' },
  { key: 'closed', label: 'Cancelled / declined' },
];

function SummaryCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  icon: any;
  tone: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">{label}</p>
        <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center', tone)}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <p className="mt-2 text-2xl font-black text-gray-900">{value}</p>
    </div>
  );
}

function MeetingCard({
  meeting,
  currentUserId,
  onOpen,
}: {
  key?: string;
  meeting: Meeting;
  currentUserId?: string | null;
  onOpen: (meeting: Meeting) => void;
}) {
  const needsAction = meetingNeedsMyAction(meeting, currentUserId);
  const otherNames = meetingCounterpartyNames(meeting, currentUserId);
  return (
    <article
      className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm hover:shadow-md transition-shadow cursor-pointer"
      onClick={() => onOpen(meeting)}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onOpen(meeting);
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-black text-gray-900 break-words">{meeting.title}</h3>
            <MeetingStatusBadge status={meeting.status} />
            {meeting.reserveSlot && !isTerminalMeetingStatus(meeting.status) && (
              <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-brand-blue">
                Reserved
              </span>
            )}
            {needsAction && (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-700">
                Action needed
              </span>
            )}
          </div>
          <p className="mt-1 text-xs font-semibold text-gray-500">
            With {otherNames || 'participants'}
            {meeting.business ? ` · ${meeting.business.businessName}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {isHttpMeetingUrl(meeting.meetingUrl) && (
            <a
              href={meeting.meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => event.stopPropagation()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
            >
              <LinkIcon className="w-3.5 h-3.5" /> Join
            </a>
          )}
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onOpen(meeting);
            }}
            className="rounded-xl bg-brand-blue px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-dark"
          >
            {needsAction ? 'Respond' : 'Manage'}
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Calendar className="w-3.5 h-3.5 text-gray-400" />
          {formatMeetingTimeRange(meeting.startAt, meeting.endAt, meeting.timezone)}
        </span>
        <span className="inline-flex items-center gap-1.5 text-gray-400 font-medium">
          <Clock className="w-3.5 h-3.5" /> {meeting.timezone}
        </span>
      </div>

      {meeting.pendingReschedule && (
        <div className="mt-3 rounded-xl border border-purple-200 bg-purple-50/60 px-3 py-2 text-xs text-purple-800">
          <span className="font-bold">New time proposed:</span>{' '}
          {formatMeetingTimeRange(
            meeting.pendingReschedule.proposedStartAt,
            meeting.pendingReschedule.proposedEndAt,
            meeting.timezone,
          )}
          {meeting.pendingReschedule.reason ? ` — ${meeting.pendingReschedule.reason}` : ''}
        </div>
      )}

      {meeting.description && (
        <p className="mt-2 line-clamp-2 text-xs text-gray-500">{meeting.description}</p>
      )}
    </article>
  );
}

export default function DashboardMeetings() {
  const [tab, setTab] = useState<FilterTab>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [selectedMeeting, setSelectedMeeting] = useState<Meeting | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const meetingsQuery = useMeetings({ limit: 100, search: search || undefined });
  const summaryQuery = useMeetingSummary();
  const storedUser = readStoredAuthUser();
  const currentUserId = summaryQuery.data?.actorUserId ?? storedUser?.id ?? null;

  const meetings = meetingsQuery.data?.items ?? [];
  const summary = summaryQuery.data;

  const counts = useMemo(() => {
    const now = Date.now();
    return {
      all: meetings.length,
      needs_action: meetings.filter((m) => meetingNeedsMyAction(m, currentUserId)).length,
      upcoming: meetings.filter(
        (m) =>
          !isTerminalMeetingStatus(m.status) && new Date(m.startAt).getTime() >= now - 60_000,
      ).length,
      pending: meetings.filter(
        (m) => m.status === 'PENDING' || m.status === 'RESCHEDULE_PENDING',
      ).length,
      completed: meetings.filter((m) => m.status === 'COMPLETED').length,
      closed: meetings.filter((m) => m.status === 'CANCELLED' || m.status === 'REJECTED').length,
    };
  }, [meetings, currentUserId]);

  const filtered = useMemo(() => {
    const now = Date.now();
    return meetings.filter((meeting) => {
      switch (tab) {
        case 'needs_action':
          return meetingNeedsMyAction(meeting, currentUserId);
        case 'upcoming':
          return (
            !isTerminalMeetingStatus(meeting.status) &&
            new Date(meeting.startAt).getTime() >= now - 60_000
          );
        case 'pending':
          return meeting.status === 'PENDING' || meeting.status === 'RESCHEDULE_PENDING';
        case 'completed':
          return meeting.status === 'COMPLETED';
        case 'closed':
          return meeting.status === 'CANCELLED' || meeting.status === 'REJECTED';
        default:
          return true;
      }
    });
  }, [meetings, tab, currentUserId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight">Meetings</h1>
          <p className="text-sm text-gray-500 font-medium">
            Schedule and manage meetings with your account manager and consultants.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScheduleOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-blue px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-dark transition-colors"
        >
          <Plus className="w-4 h-4" /> Schedule meeting
        </button>
      </div>

      {notice && (
        <div className="rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-semibold text-green-800 flex items-start justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard
          label="Needs my response"
          value={summary?.needsResponse ?? counts.needs_action}
          icon={RefreshCw}
          tone="bg-amber-50 text-amber-600"
        />
        <SummaryCard
          label="Upcoming"
          value={summary?.upcoming ?? counts.upcoming}
          icon={Calendar}
          tone="bg-blue-50 text-brand-blue"
        />
        <SummaryCard
          label="Awaiting response"
          value={(summary?.counts?.PENDING ?? 0) + (summary?.counts?.RESCHEDULE_PENDING ?? 0)}
          icon={Clock}
          tone="bg-purple-50 text-purple-600"
        />
        <SummaryCard
          label="Completed"
          value={summary?.counts?.COMPLETED ?? counts.completed}
          icon={Video}
          tone="bg-emerald-50 text-emerald-600"
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {FILTER_TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={cn(
                'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-[11px] font-bold transition-colors',
                tab === item.key
                  ? 'bg-brand-blue text-white'
                  : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50',
              )}
            >
              {item.label}
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-black',
                  tab === item.key ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500',
                )}
              >
                {counts[item.key]}
              </span>
            </button>
          ))}
        </div>
        <div className="relative sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search meeting titles..."
            className="w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
          />
        </div>
      </div>

      {meetingsQuery.isLoading ? (
        <div className="rounded-3xl border border-gray-100 bg-white p-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-brand-blue" />
        </div>
      ) : meetingsQuery.isError ? (
        <div className="rounded-3xl border border-red-100 bg-red-50 p-8 text-center space-y-3">
          <p className="text-sm font-bold text-red-700">Meetings could not be loaded.</p>
          <p className="text-xs text-red-600">
            {(meetingsQuery.error as any)?.response?.data?.message ||
              (meetingsQuery.error as Error)?.message ||
              'Please try again.'}
          </p>
          <button
            type="button"
            onClick={() => void meetingsQuery.refetch()}
            className="rounded-xl bg-white border border-red-200 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-gray-200 bg-white p-10 text-center">
          <Calendar className="w-10 h-10 text-gray-300 mx-auto" />
          <h2 className="mt-3 text-base font-black text-gray-900">
            {meetings.length === 0 ? 'No meetings yet' : 'No meetings match this filter'}
          </h2>
          <p className="mt-1 text-sm text-gray-500 font-medium max-w-md mx-auto">
            {meetings.length === 0
              ? 'Schedule a meeting with your account manager or search for a consultant from your Account Manager page.'
              : 'Try another status filter or clear your search.'}
          </p>
          {meetings.length === 0 && (
            <button
              type="button"
              onClick={() => setScheduleOpen(true)}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-brand-blue px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-dark"
            >
              <Plus className="w-4 h-4" /> Schedule your first meeting
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((meeting) => (
            <MeetingCard
              key={meeting.id}
              meeting={meeting}
              currentUserId={currentUserId}
              onOpen={setSelectedMeeting}
            />
          ))}
        </div>
      )}

      <p className="text-[11px] text-gray-400 font-medium">
        Showing {filtered.length} meeting{filtered.length === 1 ? '' : 's'}
        {meetingsQuery.data?.meta?.total ? ` of ${meetingsQuery.data.meta.total}` : ''}.
      </p>

      <ScheduleMeetingModal
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        onCreated={(meeting) => {
          setNotice(`Meeting invitation "${meeting.title}" has been sent.`);
          setTab('all');
        }}
      />

      <MeetingDetailsModal
        open={Boolean(selectedMeeting)}
        meeting={selectedMeeting}
        currentUserId={currentUserId}
        onClose={() => setSelectedMeeting(null)}
      />
    </div>
  );
}
