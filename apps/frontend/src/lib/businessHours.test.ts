import { describe, expect, it } from 'vitest';
import {
  createDefaultBusinessDays,
  parseBusinessHours,
  serializeBusinessHours,
  type BusinessHoursValue,
} from './businessHours';

describe('businessHours helpers', () => {
  it('parses standard, 24/7, and custom schedules', () => {
    expect(parseBusinessHours('Mon-Fri 09:00 - 17:00')).toEqual({
      value: expect.objectContaining({ mode: 'standard' }),
      recognized: true,
    });

    expect(parseBusinessHours('Open 24/7')).toEqual({
      value: expect.objectContaining({ mode: '247' }),
      recognized: true,
    });

    const custom = parseBusinessHours(
      'Monday: 09:00 - 17:00, Tuesday: 09:00 - 17:00, Saturday: 10:00 - 14:00',
    );
    expect(custom.recognized).toBe(true);
    expect(custom.value.mode).toBe('custom');
    const saturday = custom.value.days.find((day) => day.name === 'Saturday');
    const sunday = custom.value.days.find((day) => day.name === 'Sunday');
    expect(saturday).toMatchObject({ isOpen: true, openTime: '10:00', closeTime: '14:00' });
    expect(sunday).toMatchObject({ isOpen: false });
  });

  it('parses compact custom values emitted by onboarding', () => {
    const parsed = parseBusinessHours('Monday: 09:00-17:00, Friday: 09:00-17:00');
    expect(parsed.recognized).toBe(true);
    expect(parsed.value.mode).toBe('custom');
    expect(parsed.value.days.find((day) => day.name === 'Monday')).toMatchObject({
      isOpen: true,
      openTime: '09:00',
      closeTime: '17:00',
    });
    expect(parsed.value.days.find((day) => day.name === 'Tuesday')).toMatchObject({
      isOpen: false,
    });
  });

  it('marks unrecognized free-text values and falls back to a schedule', () => {
    const parsed = parseBusinessHours('Call us for hours');
    expect(parsed.recognized).toBe(false);
    expect(parsed.value.mode).toBe('custom');
    expect(parsed.value.days).toHaveLength(7);
  });

  it('serializes schedules back to readable strings', () => {
    expect(serializeBusinessHours({ mode: '247', days: createDefaultBusinessDays() })).toBe(
      'Open 24/7',
    );
    expect(serializeBusinessHours({ mode: 'standard', days: createDefaultBusinessDays() })).toBe(
      'Mon-Fri 09:00 - 17:00',
    );

    const custom: BusinessHoursValue = {
      mode: 'custom',
      days: createDefaultBusinessDays().map((day) =>
        day.name === 'Monday'
          ? { ...day, isOpen: true, openTime: '08:30', closeTime: '18:00' }
          : { ...day, isOpen: false },
      ),
    };
    expect(serializeBusinessHours(custom)).toBe('Monday: 08:30 - 18:00');
  });
});
