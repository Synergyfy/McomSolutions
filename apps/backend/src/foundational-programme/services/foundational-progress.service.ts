import { Injectable } from '@nestjs/common';
import {
  FoundationalActivityStatus,
  FoundationalSectionUnlockMode,
  Prisma,
} from '@prisma/client';
import { FoundationalConditionService } from './foundational-condition.service';
import { FoundationalContextService } from './foundational-context.service';

export interface ProgressActivityRow {
  id: string;
  activityId: string;
  status: FoundationalActivityStatus;
  activity: {
    activityKey?: string;
    title?: string;
    isMandatory: boolean;
    isActive: boolean;
    sortOrder: number;
    sectionId: string;
    activityType?: string;
    points?: number;
    section: {
      sectionKey: string;
      title?: string;
      sortOrder: number;
      isMandatory: boolean;
      isActive: boolean;
      unlockMode?: FoundationalSectionUnlockMode;
      dependsOnSectionId?: string | null;
      dependsOnActivityId?: string | null;
      availabilityRule?: unknown;
    };
  };
}

export type SectionProgressStatus =
  | 'LOCKED'
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'COMPLETED';

export interface SectionProgressSummary {
  sectionId: string;
  sectionKey: string;
  title?: string;
  sortOrder: number;
  isMandatory: boolean;
  status: SectionProgressStatus;
  mandatoryTotal: number;
  mandatoryCompleted: number;
  totalActivities: number;
  completedActivities: number;
  progressPercent: number;
}

export interface ProgressSummary {
  progressPercent: number;
  mandatoryTotal: number;
  mandatoryCompleted: number;
  activitiesCompleted: number;
  totalActivities: number;
  optionalTotal: number;
  optionalCompleted: number;
  sections: SectionProgressSummary[];
  nextActivity: {
    enrolmentActivityId: string;
    activityId: string;
    title: string | null;
    status: FoundationalActivityStatus;
    activityType: string | null;
  } | null;
}

const SATISFIED_STATUSES: FoundationalActivityStatus[] = [
  FoundationalActivityStatus.COMPLETED,
  FoundationalActivityStatus.EXEMPTED,
];

const IN_PROGRESS_STATUSES: FoundationalActivityStatus[] = [
  FoundationalActivityStatus.IN_PROGRESS,
  FoundationalActivityStatus.SUBMITTED,
  FoundationalActivityStatus.AWAITING_VERIFICATION,
  FoundationalActivityStatus.CHANGES_REQUESTED,
  FoundationalActivityStatus.REJECTED,
  FoundationalActivityStatus.COMPLETED,
  FoundationalActivityStatus.EXEMPTED,
];

const ACTIONABLE_STATUSES: FoundationalActivityStatus[] = [
  FoundationalActivityStatus.AVAILABLE,
  FoundationalActivityStatus.IN_PROGRESS,
  FoundationalActivityStatus.CHANGES_REQUESTED,
  FoundationalActivityStatus.OVERDUE,
];

/**
 * Pure progress calculator. Awaiting verification/submitted/in-progress/locked/
 * overdue/rejected/changes-requested activities never count toward progress.
 * Exempted activities count as satisfied for mandatory completion.
 */
export function calculateProgress(
  rows: ProgressActivityRow[],
  progressMode: 'MANDATORY_COUNT' | 'ALL_ACTIVITIES' | 'WEIGHTED_POINTS' = 'MANDATORY_COUNT',
): ProgressSummary {
  const activeRows = rows.filter((row) => row.activity.isActive);

  const mandatoryRows = activeRows.filter((row) => row.activity.isMandatory);
  const mandatoryCompleted = mandatoryRows.filter((row) =>
    SATISFIED_STATUSES.includes(row.status),
  ).length;
  const mandatoryTotal = mandatoryRows.length;

  const activitiesCompleted = activeRows.filter(
    (row) => row.status === FoundationalActivityStatus.COMPLETED,
  ).length;
  const optionalRows = activeRows.filter((row) => !row.activity.isMandatory);
  const optionalCompleted = optionalRows.filter((row) =>
    SATISFIED_STATUSES.includes(row.status),
  ).length;

  let progressPercent: number;
  if (progressMode === 'ALL_ACTIVITIES') {
    const satisfied = activeRows.filter((row) => SATISFIED_STATUSES.includes(row.status)).length;
    progressPercent =
      activeRows.length > 0 ? Math.round((satisfied / activeRows.length) * 100) : 0;
  } else if (progressMode === 'WEIGHTED_POINTS') {
    const totalPoints = activeRows.reduce(
      (sum, row) => sum + Math.max(0, Number(row.activity.points ?? 0)),
      0,
    );
    const earnedPoints = activeRows.reduce(
      (sum, row) =>
        sum +
        (SATISFIED_STATUSES.includes(row.status)
          ? Math.max(0, Number(row.activity.points ?? 0))
          : 0),
      0,
    );
    progressPercent =
      totalPoints > 0
        ? Math.round((earnedPoints / totalPoints) * 100)
        : mandatoryTotal > 0
          ? Math.round((mandatoryCompleted / mandatoryTotal) * 100)
          : 0;
  } else {
    progressPercent =
      mandatoryTotal > 0 ? Math.round((mandatoryCompleted / mandatoryTotal) * 100) : 0;
  }

  // Section summaries in pinned version order.
  const sectionMap = new Map<
    string,
    {
      meta: ProgressActivityRow['activity']['section'];
      sectionId: string;
      rows: ProgressActivityRow[];
    }
  >();
  for (const row of activeRows) {
    const meta = row.activity.section;
    const existing = sectionMap.get(meta.sectionKey);
    if (existing) {
      existing.rows.push(row);
    } else {
      sectionMap.set(meta.sectionKey, { meta, sectionId: row.activity.sectionId, rows: [row] });
    }
  }

  const sections: SectionProgressSummary[] = [...sectionMap.values()]
    .sort((a, b) => (a.meta.sortOrder ?? 0) - (b.meta.sortOrder ?? 0))
    .map(({ meta, sectionId, rows: sectionRows }) => {
      const sectionMandatory = sectionRows.filter((row) => row.activity.isMandatory);
      const sectionMandatoryCompleted = sectionMandatory.filter((row) =>
        SATISFIED_STATUSES.includes(row.status),
      ).length;
      const completedActivities = sectionRows.filter(
        (row) => row.status === FoundationalActivityStatus.COMPLETED,
      ).length;
      const allMandatoryDone =
        sectionMandatory.length > 0 &&
        sectionMandatoryCompleted === sectionMandatory.length;

      let status: SectionProgressStatus;
      if (allMandatoryDone) {
        status = 'COMPLETED';
      } else if (sectionRows.some((row) => IN_PROGRESS_STATUSES.includes(row.status))) {
        status = 'IN_PROGRESS';
      } else if (
        sectionRows.length > 0 &&
        sectionRows.every((row) => row.status === FoundationalActivityStatus.LOCKED)
      ) {
        status = 'LOCKED';
      } else {
        status = 'NOT_STARTED';
      }

      return {
        sectionId,
        sectionKey: meta.sectionKey,
        title: meta.title,
        sortOrder: meta.sortOrder,
        isMandatory: meta.isMandatory,
        status,
        mandatoryTotal: sectionMandatory.length,
        mandatoryCompleted: sectionMandatoryCompleted,
        totalActivities: sectionRows.length,
        completedActivities,
        progressPercent:
          sectionMandatory.length > 0
            ? Math.round((sectionMandatoryCompleted / sectionMandatory.length) * 100)
            : 0,
      };
    });

  const sortRows = (a: ProgressActivityRow, b: ProgressActivityRow) =>
    (a.activity.section.sortOrder ?? 0) - (b.activity.section.sortOrder ?? 0) ||
    (a.activity.sortOrder ?? 0) - (b.activity.sortOrder ?? 0);

  const actionableMandatory = activeRows
    .filter(
      (row) =>
        row.activity.isMandatory && ACTIONABLE_STATUSES.includes(row.status),
    )
    .sort(sortRows);
  const actionableOptional = activeRows
    .filter(
      (row) => !row.activity.isMandatory && ACTIONABLE_STATUSES.includes(row.status),
    )
    .sort(sortRows);
  const next = actionableMandatory[0] ?? actionableOptional[0] ?? null;

  return {
    progressPercent,
    mandatoryTotal,
    mandatoryCompleted,
    activitiesCompleted,
    totalActivities: activeRows.length,
    optionalTotal: optionalRows.length,
    optionalCompleted,
    sections,
    nextActivity: next
      ? {
          enrolmentActivityId: next.id,
          activityId: next.activityId,
          title: next.activity.title ?? null,
          status: next.status,
          activityType: next.activity.activityType ?? null,
        }
      : null,
  };
}

export interface EnrolmentStatusSnapshot {
  id: string;
  status: string;
  pausedAt?: Date | null;
  endsAt?: Date | null;
  durationDays?: number;
}

@Injectable()
export class FoundationalProgressService {
  constructor(
    private readonly conditions: FoundationalConditionService,
    private readonly context: FoundationalContextService,
  ) {}

  async recalculateProgress(tx: Prisma.TransactionClient, enrolmentId: string) {
    const [rows, enrolmentMeta] = await Promise.all([
      tx.foundationalEnrolmentActivity.findMany({
        where: { enrolmentId },
        select: {
          id: true,
          activityId: true,
          status: true,
          activity: {
            select: {
              activityKey: true,
              title: true,
              isMandatory: true,
              isActive: true,
              sortOrder: true,
              sectionId: true,
              activityType: true,
              points: true,
              section: {
                select: {
                  sectionKey: true,
                  title: true,
                  sortOrder: true,
                  isMandatory: true,
                  isActive: true,
                  unlockMode: true,
                  dependsOnSectionId: true,
                  dependsOnActivityId: true,
                  availabilityRule: true,
                },
              },
            },
          },
        },
      }),
      tx.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
        select: { programmeVersion: { select: { settings: true } } },
      }),
    ]);

    const rawSettings = enrolmentMeta?.programmeVersion?.settings as Record<string, unknown> | null;
    const progressMode =
      rawSettings?.progressMode === 'ALL_ACTIVITIES' ||
      rawSettings?.progressMode === 'WEIGHTED_POINTS'
        ? rawSettings.progressMode
        : 'MANDATORY_COUNT';
    const summary = calculateProgress(rows as ProgressActivityRow[], progressMode);
    await tx.foundationalEnrolment.update({
      where: { id: enrolmentId },
      data: {
        progressPercent: summary.progressPercent,
        mandatoryTotal: summary.mandatoryTotal,
        mandatoryCompleted: summary.mandatoryCompleted,
        activitiesCompleted: summary.activitiesCompleted,
        lastProgressAt: new Date(),
      },
    });
    return summary;
  }

  /**
   * Unlock LOCKED activities whose section and activity conditions are now
   * satisfied. Never re-locks or touches already-started/completed activities.
   */
  async unlockAvailableActivities(
    tx: Prisma.TransactionClient,
    enrolmentId: string,
  ): Promise<number> {
    const enrolment = await tx.foundationalEnrolment.findUnique({
      where: { id: enrolmentId },
      select: {
        id: true,
        activities: {
          select: {
            id: true,
            activityId: true,
            status: true,
            activity: {
              select: {
                activityKey: true,
                availabilityRule: true,
                isActive: true,
                section: {
                  select: {
                    id: true,
                    sectionKey: true,
                    isActive: true,
                    unlockMode: true,
                    dependsOnSectionId: true,
                    dependsOnActivityId: true,
                    availabilityRule: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!enrolment) return 0;

    const facts = await this.context.buildFacts(tx, enrolmentId);

    const activityKeyById = new Map<string, string>();
    const activityKeyByKey = new Map<string, string>();
    const sectionKeyById = new Map<string, string>();
    for (const row of enrolment.activities) {
      activityKeyById.set(row.activityId, row.activity.activityKey);
      activityKeyByKey.set(row.activity.activityKey, row.activity.activityKey);
      sectionKeyById.set(row.activity.section.id, row.activity.section.sectionKey);
    }

    const hasRule = (rule: unknown): rule is Record<string, unknown> =>
      Boolean(rule) &&
      typeof rule === 'object' &&
      !Array.isArray(rule) &&
      Object.keys(rule as object).length > 0;

    const isSectionUnlocked = (section: {
      id: string;
      sectionKey: string;
      isActive: boolean;
      unlockMode: FoundationalSectionUnlockMode;
      dependsOnSectionId: string | null;
      dependsOnActivityId: string | null;
      availabilityRule: unknown;
    }): boolean => {
      if (!section.isActive) return false;
      if (hasRule(section.availabilityRule) && !this.conditions.evaluate(section.availabilityRule, facts)) {
        return false;
      }
      if (section.unlockMode === 'AFTER_SECTION') {
        if (!section.dependsOnSectionId) return false;
        const dependencyKey =
          sectionKeyById.get(section.dependsOnSectionId) ??
          (Object.prototype.hasOwnProperty.call(facts, `section.${section.dependsOnSectionId}.completed`)
            ? section.dependsOnSectionId
            : null);
        if (!dependencyKey) return false;
        return facts[`section.${dependencyKey}.completed`] === true;
      }
      if (section.unlockMode === 'AFTER_ACTIVITY') {
        if (!section.dependsOnActivityId) return false;
        const activityKey =
          activityKeyById.get(section.dependsOnActivityId) ??
          activityKeyByKey.get(section.dependsOnActivityId) ??
          section.dependsOnActivityId;
        return facts[`activity.${activityKey}.completed`] === true;
      }
      return true;
    };

    const toUnlock: string[] = [];
    for (const row of enrolment.activities) {
      if (row.status !== 'LOCKED' || !row.activity.isActive) continue;
      const section = row.activity.section;
      if (!isSectionUnlocked(section)) continue;
      if (
        hasRule(row.activity.availabilityRule) &&
        !this.conditions.evaluate(row.activity.availabilityRule, facts)
      ) {
        continue;
      }
      toUnlock.push(row.id);
    }

    if (toUnlock.length === 0) return 0;

    await tx.foundationalEnrolmentActivity.updateMany({
      where: { id: { in: toUnlock }, status: 'LOCKED' },
      data: { status: 'AVAILABLE' },
    });
    await tx.foundationalActivityStatusEvent.createMany({
      data: toUnlock.map((enrolmentActivityId) => ({
        enrolmentId,
        enrolmentActivityId,
        fromStatus: 'LOCKED',
        toStatus: 'AVAILABLE',
        actorRole: 'SYSTEM',
        reason: 'Prerequisites satisfied',
      })),
    });
    return toUnlock.length;
  }
}
