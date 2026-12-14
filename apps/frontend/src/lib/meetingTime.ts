export const DEFAULT_MEETING_TIMEZONE = 'Europe/London';

function zonedWallClockParts(
  date: Date,
  timeZone: string,
): { year: number; month: number; day: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
  };
}

export function toDateInputValue(
  date: Date,
  timeZone = DEFAULT_MEETING_TIMEZONE,
): string {
  const parts = zonedWallClockParts(date, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function toTimeInputValue(
  date: Date,
  timeZone = DEFAULT_MEETING_TIMEZONE,
): string {
  const parts = zonedWallClockParts(date, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(parts.hour)}:${pad(parts.minute)}`;
}

function timeZoneOffsetMinutes(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return (asUtc - date.getTime()) / 60_000;
}

/**
 * Combine a date input (YYYY-MM-DD) and time input (HH:mm) as wall-clock time
 * in the meeting timezone (Europe/London by default), independent of the
 * browser/device timezone. Handles GMT/BST offsets.
 */
export function combineDateAndTime(
  dateValue: string,
  timeValue: string,
  timeZone = DEFAULT_MEETING_TIMEZONE,
): Date | null {
  if (!dateValue || !timeValue) return null;
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
  const timeMatch = /^(\d{2}):(\d{2})/.exec(timeValue);
  if (!dateMatch || !timeMatch) return null;
  const [, year, month, day] = dateMatch.map(Number);
  const [, hour, minute] = timeMatch.map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;

  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const initialOffset = timeZoneOffsetMinutes(new Date(wallAsUtc), timeZone);
  let utcMs = wallAsUtc - initialOffset * 60_000;
  const correctedOffset = timeZoneOffsetMinutes(new Date(utcMs), timeZone);
  if (correctedOffset !== initialOffset) {
    utcMs = wallAsUtc - correctedOffset * 60_000;
  }
  return new Date(utcMs);
}

export function formatMeetingDateTime(
  iso: string | null | undefined,
  timezone = DEFAULT_MEETING_TIMEZONE,
): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone || DEFAULT_MEETING_TIMEZONE,
    }).format(date);
  } catch {
    return date.toLocaleString('en-GB');
  }
}

export function formatMeetingTimeRange(
  startIso: string | null | undefined,
  endIso: string | null | undefined,
  timezone = DEFAULT_MEETING_TIMEZONE,
): string {
  if (!startIso || !endIso) return '—';
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '—';
  const tz = timezone || DEFAULT_MEETING_TIMEZONE;
  try {
    const datePart = new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: tz,
    }).format(start);
    const timeFmt = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: tz,
    });
    return `${datePart} · ${timeFmt.format(start)}–${timeFmt.format(end)}`;
  } catch {
    return `${start.toLocaleString('en-GB')} – ${end.toLocaleString('en-GB')}`;
  }
}

export function validateMeetingWindow(
  startAt: Date | null,
  endAt: Date | null,
  options: { requireFuture?: boolean } = {},
): string | null {
  if (!startAt || !endAt) return 'Choose a valid date, start time and end time.';
  if (endAt.getTime() <= startAt.getTime()) return 'End time must be after start time.';
  const duration = endAt.getTime() - startAt.getTime();
  if (duration < 15 * 60_000) return 'A meeting must be at least 15 minutes long.';
  if (duration > 12 * 60 * 60_000) return 'A meeting cannot be longer than 12 hours.';
  if (options.requireFuture !== false && startAt.getTime() < Date.now() - 60_000) {
    return 'Meetings must start in the future.';
  }
  return null;
}

export function validateMeetingUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return 'Meeting link must start with http:// or https://.';
    }
    return null;
  } catch {
    return 'Enter a valid meeting link (e.g. https://meet.google.com/...).';
  }
}
