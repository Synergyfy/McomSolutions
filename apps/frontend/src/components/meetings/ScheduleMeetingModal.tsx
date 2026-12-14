import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Link as LinkIcon,
  Loader2,
  Search,
  UserCog,
  X,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  combineDateAndTime,
  DEFAULT_MEETING_TIMEZONE,
  toDateInputValue,
  validateMeetingUrl,
  validateMeetingWindow,
} from '../../lib/meetingTime';
import { useAccountManager, useNearbyAffiliates } from '../../services/business/hooks';
import { useCreateMeeting } from '../../services/meetings/hooks';
import {
  getMeetingErrorInfo,
  type Meeting,
  type MeetingCounterpartyType,
} from '../../services/meetings';

export interface MeetingPreset {
  counterpartyType: Extract<MeetingCounterpartyType, 'ACCOUNT_MANAGER' | 'CONSULTANT'>;
  counterpartyUserId: string;
  name: string;
  email?: string;
}

interface ScheduleMeetingModalProps {
  open: boolean;
  onClose: () => void;
  preset?: MeetingPreset | null;
  onCreated?: (meeting: Meeting) => void;
}

function defaultDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toDateInputValue(d);
}

export default function ScheduleMeetingModal({
  open,
  onClose,
  preset = null,
  onCreated,
}: ScheduleMeetingModalProps) {
  const managerQuery = useAccountManager();
  const manager = managerQuery.data?.data ?? null;
  const createMeeting = useCreateMeeting();

  const [mode, setMode] = useState<'ACCOUNT_MANAGER' | 'CONSULTANT'>(
    preset?.counterpartyType ?? 'ACCOUNT_MANAGER',
  );
  const [selected, setSelected] = useState<MeetingPreset | null>(preset);
  const [consultantSearch, setConsultantSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [date, setDate] = useState(defaultDate());
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [reserveSlot, setReserveSlot] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(preset?.counterpartyType ?? 'ACCOUNT_MANAGER');
    setSelected(preset);
    setConsultantSearch('');
    setDebouncedSearch('');
    setTitle('');
    setDescription('');
    setMeetingUrl('');
    setDate(defaultDate());
    setStartTime('10:00');
    setEndTime('11:00');
    setReserveSlot(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preset?.counterpartyType, preset?.counterpartyUserId]);

  useEffect(() => {
    if (!open || selected || mode !== 'ACCOUNT_MANAGER' || !manager) return;
    setSelected({
      counterpartyType: 'ACCOUNT_MANAGER',
      counterpartyUserId: manager.userId,
      name: manager.name,
      email: manager.email,
    });
  }, [open, selected, mode, manager]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setDebouncedSearch(consultantSearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [consultantSearch, open]);

  const consultantsQuery = useNearbyAffiliates({
    role: 'CONSULTANT',
    search: debouncedSearch || undefined,
    limit: 20,
  });
  const consultants = useMemo(
    () => (consultantsQuery.data?.items ?? []) as Array<{
      userId: string;
      name: string;
      email: string;
      role: string;
      specialisation?: string | null;
      postcode?: string | null;
    }>,
    [consultantsQuery.data],
  );

  if (!open) return null;

  const selectManager = () => {
    setMode('ACCOUNT_MANAGER');
    if (manager) {
      setSelected({
        counterpartyType: 'ACCOUNT_MANAGER',
        counterpartyUserId: manager.userId,
        name: manager.name,
        email: manager.email,
      });
      setError(null);
    }
  };

  const selectConsultant = (consultant: {
    userId: string;
    name: string;
    email: string;
  }) => {
    setMode('CONSULTANT');
    setSelected({
      counterpartyType: 'CONSULTANT',
      counterpartyUserId: consultant.userId,
      name: consultant.name,
      email: consultant.email,
    });
    setError(null);
  };

  const handleSubmit = async () => {
    setError(null);
    if (!selected) {
      setError('Choose who you want to schedule the meeting with.');
      return;
    }
    if (title.trim().length < 3) {
      setError('Meeting title must be at least 3 characters.');
      return;
    }
    const urlError = validateMeetingUrl(meetingUrl);
    if (urlError) {
      setError(urlError);
      return;
    }
    const startAt = combineDateAndTime(date, startTime);
    const endAt = combineDateAndTime(date, endTime);
    const timeError = validateMeetingWindow(startAt, endAt, { requireFuture: true });
    if (timeError || !startAt || !endAt) {
      setError(timeError || 'Choose a valid date and time.');
      return;
    }

    try {
      const meeting = await createMeeting.mutateAsync({
        counterpartyType: selected.counterpartyType,
        counterpartyUserId: selected.counterpartyUserId,
        title: title.trim(),
        description: description.trim() || undefined,
        meetingUrl: meetingUrl.trim() || undefined,
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        reserveSlot,
        timezone: DEFAULT_MEETING_TIMEZONE,
      });
      onCreated?.(meeting);
      onClose();
    } catch (err) {
      setError(getMeetingErrorInfo(err).message);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Schedule meeting"
    >
      <div
        className="my-auto w-full max-w-2xl rounded-3xl bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <div>
            <h3 className="text-base font-black text-gray-900">Schedule a meeting</h3>
            <p className="mt-0.5 text-xs font-medium text-gray-500">
              Send an invitation with your meeting link (Google Meet, Zoho, Teams, etc.).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-gray-100 text-gray-500"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto px-5 py-4 space-y-4">
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-gray-400 mb-2">
              Who are you meeting?
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={selectManager}
                disabled={!manager}
                className={cn(
                  'flex items-start gap-3 rounded-2xl border p-3 text-left transition-all disabled:opacity-50 disabled:cursor-not-allowed',
                  mode === 'ACCOUNT_MANAGER' && selected?.counterpartyType === 'ACCOUNT_MANAGER'
                    ? 'border-brand-blue bg-blue-50/60'
                    : 'border-gray-200 hover:border-gray-300',
                )}
              >
                <UserCog className="w-4 h-4 mt-0.5 text-brand-blue shrink-0" />
                <span className="min-w-0">
                  <span className="block text-xs font-black text-gray-900">My account manager</span>
                  <span className="block text-[11px] text-gray-500 truncate">
                    {manager ? `${manager.name} · ${manager.email}` : 'No account manager assigned yet'}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('CONSULTANT');
                  setSelected(null);
                }}
                className={cn(
                  'flex items-start gap-3 rounded-2xl border p-3 text-left transition-all',
                  mode === 'CONSULTANT'
                    ? 'border-brand-blue bg-blue-50/60'
                    : 'border-gray-200 hover:border-gray-300',
                )}
              >
                <Search className="w-4 h-4 mt-0.5 text-brand-blue shrink-0" />
                <span className="min-w-0">
                  <span className="block text-xs font-black text-gray-900">A consultant</span>
                  <span className="block text-[11px] text-gray-500">
                    Search by name or email
                  </span>
                </span>
              </button>
            </div>

            {mode === 'CONSULTANT' ? (
              <div className="mt-3 space-y-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    value={consultantSearch}
                    onChange={(event) => setConsultantSearch(event.target.value)}
                    placeholder="Search consultants by name or email..."
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/20 focus:bg-white"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-gray-100 divide-y divide-gray-50">
                  {consultantsQuery.isLoading ? (
                    <p className="p-3 text-xs text-gray-500 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching consultants...
                    </p>
                  ) : consultants.length === 0 ? (
                    <p className="p-3 text-xs text-gray-500">
                      {debouncedSearch
                        ? 'No consultants match that search.'
                        : 'No active consultants available right now.'}
                    </p>
                  ) : (
                    consultants.map((consultant) => {
                      const active =
                        selected?.counterpartyType === 'CONSULTANT' &&
                        selected.counterpartyUserId === consultant.userId;
                      return (
                        <button
                          key={consultant.userId}
                          type="button"
                          onClick={() => selectConsultant(consultant)}
                          className={cn(
                            'w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-gray-50',
                            active && 'bg-blue-50/70',
                          )}
                        >
                          <span className="min-w-0">
                            <span className="block text-xs font-bold text-gray-900 truncate">
                              {consultant.name}
                            </span>
                            <span className="block text-[11px] text-gray-500 truncate">
                              {consultant.email}
                              {consultant.specialisation ? ` · ${consultant.specialisation}` : ''}
                            </span>
                          </span>
                          {active && <Check className="w-4 h-4 text-brand-blue shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
                {selected?.counterpartyType === 'CONSULTANT' && (
                  <p className="text-[11px] font-semibold text-brand-blue">
                    Selected: {selected.name} ({selected.email})
                  </p>
                )}
              </div>
            ) : selected?.counterpartyType === 'ACCOUNT_MANAGER' ? (
              <p className="mt-2 text-[11px] font-semibold text-brand-blue">
                Selected: {selected.name}
              </p>
            ) : null}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1" htmlFor="meeting-title">
                Title
              </label>
              <input
                id="meeting-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={200}
                placeholder="e.g. Monthly account review"
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/20 focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1" htmlFor="meeting-description">
                Description <span className="font-medium text-gray-400">(optional)</span>
              </label>
              <textarea
                id="meeting-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={3}
                maxLength={5000}
                placeholder="Agenda, context or anything the other person should know."
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/20 focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1" htmlFor="meeting-date">
                <Calendar className="inline w-3.5 h-3.5 mr-1 -mt-0.5" /> Date
              </label>
              <input
                id="meeting-date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/20 focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1" htmlFor="meeting-start">
                <Clock className="inline w-3.5 h-3.5 mr-1 -mt-0.5" /> Start time
              </label>
              <input
                id="meeting-start"
                type="time"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/20 focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1" htmlFor="meeting-end">
                <Clock className="inline w-3.5 h-3.5 mr-1 -mt-0.5" /> End time
              </label>
              <input
                id="meeting-end"
                type="time"
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/20 focus:bg-white"
              />
            </div>
          </div>
          <p className="-mt-2 text-[11px] text-gray-400 font-medium">
            Times are scheduled in {DEFAULT_MEETING_TIMEZONE}.
          </p>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1" htmlFor="meeting-url">
              <LinkIcon className="inline w-3.5 h-3.5 mr-1 -mt-0.5" /> Meeting link{' '}
              <span className="font-medium text-gray-400">(Google Meet, Zoho, Teams...)</span>
            </label>
            <input
              id="meeting-url"
              type="url"
              value={meetingUrl}
              onChange={(event) => setMeetingUrl(event.target.value)}
              maxLength={2048}
              placeholder="https://meet.google.com/abc-defg-hij"
              className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/20 focus:bg-white"
            />
          </div>

          <label className="flex items-start gap-3 rounded-2xl border border-gray-200 bg-gray-50/70 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={reserveSlot}
              onChange={(event) => setReserveSlot(event.target.checked)}
              className="mt-0.5 h-4 w-4 accent-brand-blue"
            />
            <span>
              <span className="block text-xs font-black text-gray-900">Reserve this time</span>
              <span className="block text-[11px] text-gray-500 mt-0.5">
                Blocks this date and time for both participants. No other meeting can be booked at that
                time until this meeting is cancelled, declined or postponed.
              </span>
            </span>
          </label>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-100 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-gray-200 px-4 py-2.5 text-xs font-bold text-gray-600 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={createMeeting.isPending}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-blue px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
          >
            {createMeeting.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Send meeting invitation
          </button>
        </div>
      </div>
    </div>
  );
}
