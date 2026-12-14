import { describe, expect, it } from 'vitest';
import {
  combineDateAndTime,
  formatMeetingTimeRange,
  toDateInputValue,
  toTimeInputValue,
  validateMeetingUrl,
  validateMeetingWindow,
} from './meetingTime';

describe('meetingTime helpers', () => {
  it('combines date and time inputs as Europe/London wall-clock time', () => {
    // GMT (winter): 10:30 London == 10:30 UTC
    const winter = combineDateAndTime('2026-12-20', '10:30');
    expect(winter?.toISOString()).toBe('2026-12-20T10:30:00.000Z');
    // BST (summer): 10:30 London == 09:30 UTC
    const summer = combineDateAndTime('2026-07-20', '10:30');
    expect(summer?.toISOString()).toBe('2026-07-20T09:30:00.000Z');
    expect(combineDateAndTime('', '10:30')).toBeNull();
    expect(combineDateAndTime('not-a-date', '10:30')).toBeNull();
    expect(combineDateAndTime('2026-12-20', '25:00')).toBeNull();
  });

  it('validates time windows and duration limits', () => {
    const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 60 * 60 * 1000);

    expect(validateMeetingWindow(start, end)).toBeNull();
    expect(validateMeetingWindow(end, start)).toMatch(/after start/);
    expect(
      validateMeetingWindow(start, new Date(start.getTime() + 5 * 60 * 1000)),
    ).toMatch(/at least 15 minutes/);
    expect(
      validateMeetingWindow(start, new Date(start.getTime() + 13 * 60 * 60 * 1000)),
    ).toMatch(/12 hours/);
    expect(
      validateMeetingWindow(
        new Date(Date.now() - 60 * 60 * 1000),
        new Date(Date.now() - 30 * 60 * 1000),
      ),
    ).toMatch(/future/);
  });

  it('validates meeting links as http(s) URLs and allows empty values', () => {
    expect(validateMeetingUrl('')).toBeNull();
    expect(validateMeetingUrl('https://meet.google.com/abc-defg-hij')).toBeNull();
    expect(validateMeetingUrl('http://zoho.example.com/meet/123')).toBeNull();
    expect(validateMeetingUrl('javascript:alert(1)')).toMatch(/http/);
    expect(validateMeetingUrl('not a url')).toMatch(/valid meeting link/);
  });

  it('formats date/time inputs in Europe/London for both GMT and BST', () => {
    expect(toDateInputValue(new Date('2026-12-20T10:00:00.000Z'))).toBe('2026-12-20');
    expect(toTimeInputValue(new Date('2026-12-20T10:00:00.000Z'))).toBe('10:00');
    expect(toTimeInputValue(new Date('2026-07-20T09:30:00.000Z'))).toBe('10:30');
  });

  it('formats a meeting time range in the meeting timezone', () => {
    const formatted = formatMeetingTimeRange(
      '2026-12-20T10:00:00.000Z',
      '2026-12-20T11:30:00.000Z',
      'Europe/London',
    );
    expect(formatted).toContain('Dec 2026');
    expect(formatted).toContain('10:00');
    expect(formatted).toContain('11:30');
  });
});
