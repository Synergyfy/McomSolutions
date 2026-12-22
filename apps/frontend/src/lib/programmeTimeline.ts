const DAY_MS = 24 * 60 * 60 * 1000;

export interface ProgrammeTimelineTask {
  /** The admin-configured window for this task (`/admin/programme` → Tasks → "Deadline (days)"). */
  deadlineDays?: number | null;
  /** When the task was handed to the business. */
  assignedAt?: string | Date | null;
}

export interface ProgrammeTimelineInput {
  /** Tasks assigned to this business (`/programme/my-tasks` data). */
  tasks?: ProgrammeTimelineTask[] | null;
  /** `meta.totalProgrammeDays` from `/programme/my-tasks` (sum of all configured task windows). */
  configuredTotalDays?: number | null;
  /** Enrolment date from `/programme/my-programme`. */
  startedAt?: string | Date | null;
  /** Admin-granted extension in days (`extendedBy`). */
  extendedDays?: number | null;
  /** Last-resort programme length when nothing is configured. */
  fallbackDays?: number;
}

export interface ProgrammeTimeline {
  /** Whether any programme work exists (assigned tasks or configured task windows). */
  hasProgramme: boolean;
  /** Programme length in days = Σ of every task's configured deadline window. */
  totalDays: number;
  /** Clock start: when the first task was assigned (falls back to enrolment). */
  startsAt: Date | null;
  /** Clock end: startsAt + totalDays + extensions. */
  endsAt: Date | null;
}

export interface ProgrammeDayInput {
  /** Persisted `currentDay` from the programme record (admin override/fast-track). */
  currentDay?: number | null;
  /** Enrolment date from `/programme/my-programme`. */
  startedAt?: string | Date | null;
  /** Pause instant; freezes the derived day while the programme is paused. */
  pausedAt?: string | Date | null;
  /** Programme length used to cap the day counter. */
  totalDays?: number | null;
  /** Override for "now" (tests). */
  now?: string | Date | number | null;
}

function toMs(value?: string | Date | number | null): number | null {
  if (value === null || value === undefined || value === '') return null;
  const ms =
    value instanceof Date
      ? value.getTime()
      : typeof value === 'number'
        ? value
        : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Calendar programme day: Day 1 on the enrolment date, advancing daily.
 *
 * `currentDay` is only persisted when an admin manually changes it, so it stays
 * at the default `1` for auto-enrolled businesses. The displayed day must
 * therefore derive from `startedAt` (frozen at `pausedAt` while paused), while
 * still respecting an admin fast-track that is ahead of the elapsed day.
 */
export function resolveProgrammeDay({
  currentDay,
  startedAt,
  pausedAt,
  totalDays,
  now = Date.now(),
}: ProgrammeDayInput): number {
  const capRaw = Number(totalDays);
  const cap = Number.isFinite(capRaw) && capRaw > 0 ? Math.max(1, Math.floor(capRaw)) : 90;
  const storedRaw = Number(currentDay);
  const stored =
    Number.isFinite(storedRaw) && storedRaw > 0 ? Math.max(1, Math.floor(storedRaw)) : 1;

  const startMs = toMs(startedAt);
  if (startMs === null) return Math.min(stored, cap);

  const referenceMs = toMs(pausedAt) ?? toMs(now) ?? Date.now();
  const elapsed = Math.floor(Math.max(0, referenceMs - startMs) / DAY_MS) + 1;
  const derived = Math.min(Math.max(elapsed, 1), cap);
  return Math.min(Math.max(stored, derived), Math.max(cap, stored));
}

/**
 * Derives the programme clock from the task-engine configuration.
 *
 * - Each task expires `deadlineDays` after it is assigned (the backend sets
 *   `deadlineAt = assignedAt + deadlineDays`, which drives the per-task
 *   countdown on /dashboard).
 * - The whole programme therefore needs Σ(deadlineDays) days, counted from the
 *   moment the first task was assigned. Admin extensions (`extendedBy`) are
 *   added on top.
 */
export function resolveProgrammeTimeline({
  tasks,
  configuredTotalDays,
  startedAt,
  extendedDays,
  fallbackDays = 90,
}: ProgrammeTimelineInput): ProgrammeTimeline {
  const list = Array.isArray(tasks) ? tasks : [];

  const summedTaskDays = list.reduce((sum, task) => {
    const days = Number(task?.deadlineDays);
    return Number.isFinite(days) && days > 0 ? sum + days : sum;
  }, 0);

  const configured = Number(configuredTotalDays);
  const hasConfiguredDays = Number.isFinite(configured) && configured > 0;
  const totalDays =
    summedTaskDays > 0
      ? summedTaskDays
      : hasConfiguredDays
        ? configured
        : fallbackDays;

  const earliestAssigned = list.reduce<number | null>((min, task) => {
    const ms = toMs(task?.assignedAt);
    if (ms === null) return min;
    return min === null || ms < min ? ms : min;
  }, null);

  // Only run a countdown when there is an actual programme to count down:
  // either the business has been assigned tasks, or the task engine has
  // configured programme windows. With neither, enrolment alone must not start
  // a phantom clock.
  const hasProgramme = list.length > 0 || hasConfiguredDays;
  const startMs = hasProgramme ? earliestAssigned ?? toMs(startedAt) : null;
  const extension = Number(extendedDays) > 0 ? Number(extendedDays) : 0;

  return {
    hasProgramme,
    totalDays,
    startsAt: startMs !== null ? new Date(startMs) : null,
    endsAt: startMs !== null ? new Date(startMs + (totalDays + extension) * DAY_MS) : null,
  };
}
