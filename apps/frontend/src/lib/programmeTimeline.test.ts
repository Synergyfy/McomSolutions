import { describe, expect, it } from 'vitest';
import { resolveProgrammeDay, resolveProgrammeTimeline } from './programmeTimeline';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('resolveProgrammeTimeline', () => {
  it('adds up each task window and starts at the first assignment', () => {
    const timeline = resolveProgrammeTimeline({
      tasks: [
        { deadlineDays: 7, assignedAt: '2026-01-01T00:00:00.000Z' },
        { deadlineDays: 14, assignedAt: '2026-01-01T00:00:00.000Z' },
        { deadlineDays: 7, assignedAt: '2026-01-03T00:00:00.000Z' },
      ],
    });

    expect(timeline.hasProgramme).toBe(true);
    expect(timeline.totalDays).toBe(28);
    expect(timeline.startsAt?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(timeline.endsAt?.getTime()).toBe(
      new Date('2026-01-01T00:00:00.000Z').getTime() + 28 * DAY_MS
    );
  });

  it('falls back to the configured total when tasks carry no windows', () => {
    const timeline = resolveProgrammeTimeline({
      tasks: [{ assignedAt: '2026-01-01T00:00:00.000Z' }],
      configuredTotalDays: 57,
    });

    expect(timeline.totalDays).toBe(57);
    expect(timeline.endsAt?.getTime()).toBe(
      new Date('2026-01-01T00:00:00.000Z').getTime() + 57 * DAY_MS
    );
  });

  it('falls back to 90 days but starts no clock when nothing is configured or assigned', () => {
    const timeline = resolveProgrammeTimeline({
      tasks: [],
      configuredTotalDays: 0,
      startedAt: '2026-01-01T00:00:00.000Z',
    });

    expect(timeline.hasProgramme).toBe(false);
    expect(timeline.totalDays).toBe(90);
    expect(timeline.startsAt).toBeNull();
    expect(timeline.endsAt).toBeNull();
  });

  it('anchors on enrolment when no task has been assigned yet', () => {
    const timeline = resolveProgrammeTimeline({
      tasks: [],
      configuredTotalDays: 57,
      startedAt: '2025-12-01T00:00:00.000Z',
    });

    expect(timeline.startsAt?.toISOString()).toBe('2025-12-01T00:00:00.000Z');
    expect(timeline.endsAt?.getTime()).toBe(
      new Date('2025-12-01T00:00:00.000Z').getTime() + 57 * DAY_MS
    );
  });

  it('adds admin extensions on top of the task windows', () => {
    const timeline = resolveProgrammeTimeline({
      tasks: [
        { deadlineDays: 10, assignedAt: '2026-01-01T00:00:00.000Z' },
        { deadlineDays: 10, assignedAt: '2026-01-01T00:00:00.000Z' },
      ],
      extendedDays: 7,
    });

    expect(timeline.totalDays).toBe(20);
    expect(timeline.endsAt?.getTime()).toBe(
      new Date('2026-01-01T00:00:00.000Z').getTime() + 27 * DAY_MS
    );
  });

  it('has no end date without a start date', () => {
    const timeline = resolveProgrammeTimeline({ tasks: [], configuredTotalDays: 30 });

    expect(timeline.totalDays).toBe(30);
    expect(timeline.startsAt).toBeNull();
    expect(timeline.endsAt).toBeNull();
  });
});

describe('resolveProgrammeDay', () => {
  it('derives the calendar day from startedAt when stored currentDay is still 1', () => {
    expect(
      resolveProgrammeDay({
        currentDay: 1,
        startedAt: '2026-12-01T00:00:00.000Z',
        totalDays: 90,
        now: '2026-12-22T00:00:00.000Z',
      }),
    ).toBe(22);
  });

  it('freezes the day at pausedAt while the programme is paused', () => {
    expect(
      resolveProgrammeDay({
        currentDay: 1,
        startedAt: '2026-12-01T00:00:00.000Z',
        pausedAt: '2026-12-10T00:00:00.000Z',
        totalDays: 90,
        now: '2026-12-22T00:00:00.000Z',
      }),
    ).toBe(10);
  });

  it('keeps an admin fast-tracked day when it is ahead of elapsed time', () => {
    expect(
      resolveProgrammeDay({
        currentDay: 50,
        startedAt: '2026-12-20T00:00:00.000Z',
        totalDays: 90,
        now: '2026-12-22T00:00:00.000Z',
      }),
    ).toBe(50);
  });

  it('caps the derived day at the programme length', () => {
    expect(
      resolveProgrammeDay({
        currentDay: 1,
        startedAt: '2026-01-01T00:00:00.000Z',
        totalDays: 90,
        now: '2026-12-22T00:00:00.000Z',
      }),
    ).toBe(90);
  });

  it('falls back to the stored day without a start date', () => {
    expect(resolveProgrammeDay({ currentDay: 4, totalDays: 90 })).toBe(4);
    expect(resolveProgrammeDay({ currentDay: 1, totalDays: 90 })).toBe(1);
  });
});
