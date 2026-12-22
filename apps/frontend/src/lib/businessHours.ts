/**
 * Structured business-hours helpers shared by the dashboard profile editor.
 *
 * The backend stores opening hours as a single human-readable string (legacy
 * free-text + serialized onboarding formats). These helpers convert between
 * that string and the day-by-day schedule the onboarding flow configures.
 */

export interface BusinessHoursDay {
  dayOfWeek: number;
  name: string;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
}

export type BusinessHoursMode = 'standard' | '247' | 'custom';

export interface BusinessHoursValue {
  mode: BusinessHoursMode;
  days: BusinessHoursDay[];
}

export interface ParsedBusinessHours {
  value: BusinessHoursValue;
  /** False when the stored value could not be interpreted as a schedule. */
  recognized: boolean;
}

const DAY_DEFINITIONS: Array<{ dayOfWeek: number; name: string; aliases: string[] }> = [
  { dayOfWeek: 1, name: 'Monday', aliases: ['mon', 'monday'] },
  { dayOfWeek: 2, name: 'Tuesday', aliases: ['tue', 'tues', 'tuesday'] },
  { dayOfWeek: 3, name: 'Wednesday', aliases: ['wed', 'weds', 'wednesday'] },
  { dayOfWeek: 4, name: 'Thursday', aliases: ['thu', 'thur', 'thurs', 'thursday'] },
  { dayOfWeek: 5, name: 'Friday', aliases: ['fri', 'friday'] },
  { dayOfWeek: 6, name: 'Saturday', aliases: ['sat', 'saturday'] },
  { dayOfWeek: 0, name: 'Sunday', aliases: ['sun', 'sunday'] },
];

export function createDefaultBusinessDays(): BusinessHoursDay[] {
  return DAY_DEFINITIONS.map((day) => ({
    dayOfWeek: day.dayOfWeek,
    name: day.name,
    isOpen: day.dayOfWeek >= 1 && day.dayOfWeek <= 5,
    openTime: '09:00',
    closeTime: '17:00',
  }));
}

export function createDefaultBusinessHours(): BusinessHoursValue {
  return { mode: 'standard', days: createDefaultBusinessDays() };
}

function normalizeTime(raw: string): string | null {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}

function findDay(raw: string) {
  const key = raw.trim().toLowerCase().replace(/\.$/, '');
  return DAY_DEFINITIONS.find((day) => day.aliases.includes(key));
}

export function parseBusinessHours(raw?: string | null): ParsedBusinessHours {
  const value = (raw || '').trim();
  if (!value) {
    return { value: createDefaultBusinessHours(), recognized: true };
  }

  const compact = value.toLowerCase().replace(/\s+/g, ' ');
  if (compact === 'open 24/7' || compact === '24/7' || compact === 'open 24 hours') {
    return {
      value: { mode: '247', days: createDefaultBusinessDays() },
      recognized: true,
    };
  }

  if (compact === 'closed') {
    return {
      value: {
        mode: 'custom',
        days: createDefaultBusinessDays().map((day) => ({ ...day, isOpen: false })),
      },
      recognized: true,
    };
  }

  // Standard weekday range emitted by the onboarding flow.
  const rangeMatch = value.match(
    /^mon(?:day)?\s*[-–—]\s*fri(?:day)?\s*,?\s*(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})$/i,
  );
  if (rangeMatch) {
    const openTime = normalizeTime(rangeMatch[1]);
    const closeTime = normalizeTime(rangeMatch[2]);
    if (openTime && closeTime) {
      const days = createDefaultBusinessDays().map((day) => ({
        ...day,
        isOpen: day.dayOfWeek >= 1 && day.dayOfWeek <= 5,
        openTime,
        closeTime,
      }));
      if (openTime === '09:00' && closeTime === '17:00') {
        return { value: { mode: 'standard', days }, recognized: true };
      }
      return { value: { mode: 'custom', days }, recognized: true };
    }
  }

  // Custom day-by-day values such as "Monday: 09:00 - 17:00, Tuesday: ...".
  const days = createDefaultBusinessDays().map((day) => ({ ...day, isOpen: false }));
  let matchedDays = 0;
  for (const segment of value.split(',')) {
    const part = segment.trim();
    if (!part) continue;
    const match = part.match(
      /^([A-Za-z.]+)\s*:\s*(\d{1,2}:\d{2})\s*(?:-|–|—|\bto\b)\s*(\d{1,2}:\d{2})/i,
    );
    if (!match) continue;
    const definition = findDay(match[1]);
    const openTime = normalizeTime(match[2]);
    const closeTime = normalizeTime(match[3]);
    if (!definition || !openTime || !closeTime) continue;
    const target = days.find((day) => day.dayOfWeek === definition.dayOfWeek);
    if (!target) continue;
    target.isOpen = true;
    target.openTime = openTime;
    target.closeTime = closeTime;
    matchedDays += 1;
  }

  if (matchedDays > 0) {
    return { value: { mode: 'custom', days }, recognized: true };
  }

  return {
    value: { mode: 'custom', days: createDefaultBusinessDays() },
    recognized: false,
  };
}

export function serializeBusinessHours(value: BusinessHoursValue): string {
  if (value.mode === '247') return 'Open 24/7';
  if (value.mode === 'standard') return 'Mon-Fri 09:00 - 17:00';

  const openDays = value.days.filter((day) => day.isOpen);
  if (openDays.length === 0) return 'Closed';
  return openDays
    .map((day) => `${day.name}: ${day.openTime} - ${day.closeTime}`)
    .join(', ');
}
