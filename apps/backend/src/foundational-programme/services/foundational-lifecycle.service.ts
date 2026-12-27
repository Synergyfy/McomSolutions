import { Injectable } from '@nestjs/common';
import {
  FoundationalEnrolmentStatus,
  Prisma,
} from '@prisma/client';
import { mergeVersionSettings } from '../foundational.constants';
import { FoundationalNotificationService } from './foundational-notification.service';
import { FoundationalProgressService } from './foundational-progress.service';
import { FoundationalProgressionService } from './foundational-progression.service';

export type CompletionCheckOutcome =
  | 'NONE'
  | 'AWAITING_FINAL_REVIEW'
  | 'COMPLETED';

const SATISFIED = new Set<FoundationalEnrolmentStatus>([
  FoundationalEnrolmentStatus.COMPLETED,
  FoundationalEnrolmentStatus.EXPIRED,
  FoundationalEnrolmentStatus.WITHDRAWN,
  FoundationalEnrolmentStatus.CANCELLED,
]);

/**
 * Coordinates post-transition side effects: unlocking, progress recalculation,
 * completion detection, final review gate and recommendation generation.
 */
@Injectable()
export class FoundationalLifecycleService {
  constructor(
    private readonly progress: FoundationalProgressService,
    private readonly progression: FoundationalProgressionService,
    private readonly notifications: FoundationalNotificationService,
  ) {}

  async afterActivityTransition(
    tx: Prisma.TransactionClient,
    enrolmentId: string,
    options: {
      activityType?: string | null;
      actorUserId?: string | null;
      affectsProgression?: boolean;
    } = {},
  ) {
    await this.progress.unlockAvailableActivities(tx, enrolmentId);
    const summary = await this.progress.recalculateProgress(tx, enrolmentId);
    if (options.activityType === 'FINAL_ASSESSMENT') {
      await this.progression.evaluateForEnrolment(tx, enrolmentId, {
        trigger: 'final_assessment',
      });
    } else if (options.affectsProgression === true) {
      await this.progression.evaluateForEnrolment(tx, enrolmentId, {
        trigger: 'manual',
      });
    }
    await this.checkCompletion(tx, enrolmentId);
    return summary;
  }

  async checkCompletion(
    tx: Prisma.TransactionClient,
    enrolmentId: string,
  ): Promise<CompletionCheckOutcome> {
    const enrolment = await tx.foundationalEnrolment.findUnique({
      where: { id: enrolmentId },
      select: {
        id: true,
        status: true,
        endsAt: true,
        completedAt: true,
        finalReviewRequired: true,
        finalReviewStatus: true,
        programmeVersion: { select: { settings: true } },
        activities: {
          select: {
            status: true,
            activity: { select: { isMandatory: true, isActive: true } },
          },
        },
      },
    });
    if (!enrolment) return 'NONE';
    if (enrolment.status === FoundationalEnrolmentStatus.COMPLETED) return 'COMPLETED';
    if (enrolment.status === FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW) {
      return 'AWAITING_FINAL_REVIEW';
    }
    // Only ACTIVE enrolments can complete automatically.
    if (enrolment.status !== FoundationalEnrolmentStatus.ACTIVE) return 'NONE';

    const activeRows = enrolment.activities.filter(
      (row) => row.activity.isActive,
    );
    if (activeRows.length === 0) return 'NONE';
    const mandatoryRows = activeRows.filter((row) => row.activity.isMandatory);
    const isSatisfied = (status: string) => status === 'COMPLETED' || status === 'EXEMPTED';
    const requiredSatisfied =
      mandatoryRows.length > 0
        ? mandatoryRows.every((row) => isSatisfied(row.status))
        : activeRows.every((row) => isSatisfied(row.status));
    if (!requiredSatisfied) return 'NONE';

    const settings = mergeVersionSettings(
      enrolment.programmeVersion.settings,
    );
    const isEarly =
      Boolean(enrolment.endsAt) &&
      new Date().getTime() < (enrolment.endsAt as Date).getTime();
    const finalReviewRequired =
      (enrolment.finalReviewRequired ?? settings.finalReviewRequired) ||
      (isEarly && settings.earlyCompletionPolicy === 'MANUAL_REVIEW');

    if (finalReviewRequired && enrolment.finalReviewStatus !== 'APPROVED') {
      await tx.foundationalEnrolment.update({
        where: { id: enrolmentId },
        data: {
          status: FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW,
          finalReviewStatus:
            enrolment.finalReviewStatus === 'CHANGES_REQUESTED'
              ? 'PENDING'
              : enrolment.finalReviewStatus ?? 'PENDING',
        },
      });
      await tx.foundationalActivityStatusEvent.create({
        data: {
          enrolmentId,
          fromStatus: enrolment.status,
          toStatus: FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW,
          actorRole: 'SYSTEM',
          reason: 'All required activities completed',
        },
      });
      const existingReview = await tx.foundationalReview.findFirst({
        where: { enrolmentId, reviewType: 'FINAL', status: 'PENDING' },
        select: { id: true },
      });
      if (!existingReview) {
        await tx.foundationalReview.create({
          data: { enrolmentId, reviewType: 'FINAL', status: 'PENDING' },
        });
      }
      await this.notifications.notifyStaffForEnrolment(tx, enrolmentId, {
        eventKey: `final_review_required:${enrolmentId}`,
        title: 'Foundational programme final review required',
        message:
          'A participant completed all required activities and is awaiting final review.',
        link: `/admin/foundational-programme?tab=reviews&enrolment=${enrolmentId}`,
      });
      await this.notifications.notifyEnrolmentOwner(tx, enrolmentId, {
        eventKey: `final_review_pending:${enrolmentId}`,
        title: 'Your programme is awaiting final review',
        message:
          'All required activities are complete. Our team will review your programme shortly.',
        link: '/dashboard/foundational',
      });
      return 'AWAITING_FINAL_REVIEW';
    }

    await this.finalizeCompletion(tx, enrolmentId);
    return 'COMPLETED';
  }

  /**
   * Move an eligible enrolment to COMPLETED. Records early completion (never
   * awards a refund automatically), generates recommendations and notifies the
   * business owner.
   */
  async finalizeCompletion(
    tx: Prisma.TransactionClient,
    enrolmentId: string,
  ) {
    const enrolment = await tx.foundationalEnrolment.findUnique({
      where: { id: enrolmentId },
      select: {
        id: true,
        status: true,
        endsAt: true,
        completedAt: true,
        earlyCompletion: true,
        programmeVersion: { select: { settings: true } },
      },
    });
    if (!enrolment) return null;
    if (enrolment.status === FoundationalEnrolmentStatus.COMPLETED) return enrolment;
    if (SATISFIED.has(enrolment.status)) return enrolment;

    const settings = mergeVersionSettings(enrolment.programmeVersion.settings);
    const now = new Date();
    const early =
      settings.allowEarlyCompletion !== false &&
      Boolean(enrolment.endsAt && now.getTime() < enrolment.endsAt.getTime());
    const updated = await tx.foundationalEnrolment.update({
      where: { id: enrolmentId },
      data: {
        status: FoundationalEnrolmentStatus.COMPLETED,
        completedAt: now,
        ...(early
          ? { earlyCompletion: true, earlyCompletionAt: now }
          : {}),
      },
    });
    await tx.foundationalActivityStatusEvent.create({
      data: {
        enrolmentId,
        fromStatus: enrolment.status,
        toStatus: FoundationalEnrolmentStatus.COMPLETED,
        actorRole: 'SYSTEM',
        reason: early ? 'Programme completed early' : 'Programme completed',
      },
    });
    await this.progress.recalculateProgress(tx, enrolmentId);
    await this.progression.evaluateForEnrolment(tx, enrolmentId, {
      trigger: 'completion',
    });
    await this.notifications.notifyEnrolmentOwner(tx, enrolmentId, {
      eventKey: `programme_completed:${enrolmentId}`,
      title: 'Programme complete',
      message:
        'Congratulations — you have completed the Foundational Access Programme. View your outcome and recommendations.',
      link: '/dashboard/foundational?view=outcome',
    });
    return updated;
  }
}
