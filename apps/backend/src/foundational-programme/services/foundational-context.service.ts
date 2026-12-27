import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  FactsMap,
  FoundationalConditionService,
} from './foundational-condition.service';

/**
 * Builds the flat fact map used by question conditions, activity availability
 * rules and progression rules. Only data from the enrolment's pinned version
 * is considered (version pinning).
 */
@Injectable()
export class FoundationalContextService {
  constructor(private readonly conditions: FoundationalConditionService) {}

  async buildFacts(
    tx: Prisma.TransactionClient | { [key: string]: any },
    enrolmentId: string,
    options: { forProgression?: boolean } = {},
  ): Promise<FactsMap> {
    const enrolment = await tx.foundationalEnrolment.findUnique({
      where: { id: enrolmentId },
      select: {
        id: true,
        durationDays: true,
        status: true,
        business: {
          select: { sectorId: true, postcode: true, localMallId: true, categoryId: true },
        },
        activities: {
          select: {
            id: true,
            activityId: true,
            status: true,
            activity: {
              select: {
                activityKey: true,
                isMandatory: true,
                affectsProgression: true,
                section: { select: { sectionKey: true, isMandatory: true } },
                questions: { select: { questionKey: true } },
              },
            },
          },
        },
      },
    });
    if (!enrolment) return {};

    const facts: FactsMap = {
      'enrolment.optionDurationDays': enrolment.durationDays,
      'profile.sectorId': enrolment.business?.sectorId ?? null,
      'profile.postcodePresent': Boolean(enrolment.business?.postcode),
      'profile.localMallId': enrolment.business?.localMallId ?? null,
      'profile.categoryId': enrolment.business?.categoryId ?? null,
    };

    const completedActivityIds = new Set(
      enrolment.activities
        .filter((ea) => ea.status === 'COMPLETED' || ea.status === 'EXEMPTED')
        .map((ea) => ea.activityId),
    );
    const progressionExcludedActivityIds = new Set(
      enrolment.activities
        .filter((ea) => (ea.activity as any).affectsProgression === false)
        .map((ea) => ea.activityId),
    );

    // Activity completion facts.
    for (const ea of enrolment.activities) {
      facts[`activity.${ea.activity.activityKey}.completed`] = completedActivityIds.has(
        ea.activityId,
      );
    }

    // Section completion facts: every mandatory active activity in a section
    // must be completed/exempted (matching calculateProgress). If a section has
    // no mandatory activities, fall back to requiring all its activities.
    const sections = new Map<
      string,
      { mandatoryTotal: number; mandatoryDone: number; total: number; done: number }
    >();
    for (const ea of enrolment.activities) {
      const key = ea.activity.section.sectionKey;
      const entry = sections.get(key) ?? {
        mandatoryTotal: 0,
        mandatoryDone: 0,
        total: 0,
        done: 0,
      };
      const done = completedActivityIds.has(ea.activityId);
      entry.total += 1;
      if (done) entry.done += 1;
      if (ea.activity.isMandatory) {
        entry.mandatoryTotal += 1;
        if (done) entry.mandatoryDone += 1;
      }
      sections.set(key, entry);
    }
    for (const [sectionKey, entry] of sections) {
      facts[`section.${sectionKey}.completed`] =
        entry.mandatoryTotal > 0
          ? entry.mandatoryDone === entry.mandatoryTotal
          : entry.total > 0 && entry.done === entry.total;
    }

    // Latest approved (or auto-completed submitted) answers per activity.
    const activityInstances = await tx.foundationalEnrolmentActivity.findMany({
      where: { enrolmentId },
      select: {
        id: true,
        activityId: true,
        status: true,
        activity: {
          select: {
            activityKey: true,
            affectsProgression: true,
            questions: { select: { questionKey: true } },
          },
        },
        submissions: {
          where: { status: 'APPROVED' },
          orderBy: { attemptNumber: 'desc' },
          take: 1,
          select: { answers: true, attemptNumber: true },
        },
      },
    });

    for (const ea of activityInstances) {
      if (
        options.forProgression &&
        ((ea.activity as any).affectsProgression === false ||
          progressionExcludedActivityIds.has(ea.activityId))
      ) {
        continue;
      }
      const latest = ea.submissions[0];
      if (!latest || !latest.answers || typeof latest.answers !== 'object') continue;
      const answers = latest.answers as Record<string, unknown>;
      for (const [key, value] of Object.entries(answers)) {
        facts[`answer.${ea.activity.activityKey}.${key}`] = value;
      }
      // Unqualified question keys take precedence for the latest activity that
      // answered them (question keys are unique per activity; cross-activity
      // rules should use the qualified form).
      for (const question of ea.activity.questions) {
        if (Object.prototype.hasOwnProperty.call(answers, question.questionKey)) {
          facts[`answer.${question.questionKey}`] = answers[question.questionKey];
        }
      }
    }

    // Assessment category scores (latest computed result per category wins).
    const assessmentResults = await tx.foundationalAssessmentResult.findMany({
      where: { enrolmentId },
      orderBy: { computedAt: 'asc' },
      select: {
        activityId: true,
        categoriesJson: true,
        totalScore: true,
        maxScore: true,
        resultCategory: true,
      },
    });
    for (const result of assessmentResults) {
      if (options.forProgression && progressionExcludedActivityIds.has(result.activityId)) {
        continue;
      }
      const categories = result.categoriesJson as Record<string, any> | null;
      if (categories && typeof categories === 'object') {
        for (const [category, entry] of Object.entries(categories)) {
          const score =
            entry && typeof entry === 'object'
              ? (entry as any).score ?? (entry as any).percent ?? null
              : entry;
          if (score !== null && score !== undefined) {
            facts[`assessment.${category}`] = score;
          }
          if (entry && typeof entry === 'object' && (entry as any).percent !== undefined) {
            facts[`assessment.${category}_percent`] = (entry as any).percent;
          }
        }
      }
      if (result.totalScore !== null && result.totalScore !== undefined) {
        facts['assessment.total'] = result.totalScore;
      }
      if (result.maxScore !== null && result.maxScore !== undefined) {
        facts['assessment.maxScore'] = result.maxScore;
      }
      if (result.resultCategory) {
        facts['assessment.resultCategory'] = result.resultCategory;
      }
    }

    return facts;
  }

  /**
   * Overlay in-progress answers (draft or submission payload) on top of the
   * stored facts so conditions inside the same activity see current values.
   */
  overlayAnswers(
    facts: FactsMap,
    context: { activityKey?: string | null; answers?: Record<string, unknown> | null },
  ): FactsMap {
    if (!context.answers || typeof context.answers !== 'object') return facts;
    const merged: FactsMap = { ...facts };
    for (const [key, value] of Object.entries(context.answers)) {
      merged[`answer.${key}`] = value;
      if (context.activityKey) {
        merged[`answer.${context.activityKey}.${key}`] = value;
      }
    }
    return merged;
  }

  /**
   * Evaluates a question's conditions against the current fact map.
   * Returns visibility/required overrides. Conditions without a valid DSL
   * fail closed for SHOW and are ignored for HIDE.
   */
  evaluateQuestionConditions(
    conditions: Array<{ logic: unknown; effect: string }>,
    facts: FactsMap,
  ): { visible: boolean; explicitlyRequired: boolean } {
    let visible = true;
    let explicitlyRequired = false;
    for (const condition of conditions) {
      const matches = this.conditions.evaluate(condition.logic, facts);
      const effect = String(condition.effect || 'SHOW').toUpperCase();
      if (effect === 'SHOW') {
        if (!matches) visible = false;
      } else if (effect === 'HIDE') {
        if (matches) visible = false;
      } else if (effect === 'REQUIRE') {
        if (matches) explicitlyRequired = true;
      }
    }
    return { visible, explicitlyRequired: visible && explicitlyRequired };
  }
}
