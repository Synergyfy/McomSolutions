import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  FoundationalActivityStatus,
  FoundationalEnrolmentStatus,
  FoundationalPaymentStatus,
  FoundationalProgressionOutcomeType,
  FoundationalProgressionStatus,
  Prisma,
  Role,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  FOUNDATIONAL_LIVE_STATUSES,
  mergeVersionSettings,
} from '../foundational.constants';
import { FoundationalLifecycleService } from './foundational-lifecycle.service';
import { FoundationalNotificationService } from './foundational-notification.service';
import { FoundationalProgressService } from './foundational-progress.service';
import { FoundationalProgressionService } from './foundational-progression.service';

const DAY_MS = 24 * 60 * 60 * 1000;

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export interface FoundationalActor {
  userId?: string | null;
  role?: string | null;
  name?: string | null;
}

@Injectable()
export class FoundationalEnrolmentService {
  private readonly logger = new Logger(FoundationalEnrolmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly progress: FoundationalProgressService,
    private readonly lifecycle: FoundationalLifecycleService,
    private readonly progression: FoundationalProgressionService,
    private readonly notifications: FoundationalNotificationService,
  ) {}

  // ─── Enrolment preparation & activation ───────────────────────────────────

  async prepareEnrolmentForPayment(input: {
    businessId: string;
    userId?: string | null;
    programmeId: string;
    optionId: string;
    provider?: string | null;
    idempotencyKey?: string | null;
    entrySource?: string | null;
  }) {
    const now = new Date();
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (input.idempotencyKey) {
          const replay = await tx.foundationalEnrolment.findUnique({
            where: { idempotencyKey: input.idempotencyKey },
          });
          if (replay) {
            if (replay.businessId !== input.businessId) {
              throw new ConflictException('Idempotency key already used by another business');
            }
            return replay;
          }
        }

        const programme = await tx.foundationalProgramme.findUnique({
          where: { id: input.programmeId },
          include: {
            currentVersion: {
              select: { id: true, versionNumber: true, status: true, settings: true },
            },
          },
        });
        if (
          !programme ||
          programme.status !== 'PUBLISHED' ||
          (programme.availableFrom && programme.availableFrom > now) ||
          (programme.availableUntil && programme.availableUntil < now)
        ) {
          throw new BadRequestException('Selected programme is not currently available');
        }
        const version = programme.currentVersion;
        if (!version || version.status !== 'PUBLISHED') {
          throw new BadRequestException('Selected programme has no published version');
        }

        const option = await tx.foundationalProgrammeOption.findFirst({
          where: { id: input.optionId, programmeId: programme.id, isActive: true },
        });
        if (
          !option ||
          option.durationDays <= 0 ||
          (option.availableFrom && option.availableFrom > now) ||
          (option.availableUntil && option.availableUntil < now)
        ) {
          throw new BadRequestException('Selected programme option is not currently available');
        }

        const settings = mergeVersionSettings(version.settings);
        const staffEntry = ['admin_grant', 'admin', 'external'].includes(
          String(input.entrySource ?? ''),
        );
        if (settings.externalEnrolment && !staffEntry) {
          throw new ForbiddenException(
            'This programme is enrolled externally — contact your Account Manager to be enrolled',
          );
        }
        if (settings.invitationOnly && !staffEntry) {
          throw new ForbiddenException(
            'This programme is invitation only — contact your Account Manager to be enrolled',
          );
        }

        const live = await tx.foundationalEnrolment.findFirst({
          where: {
            businessId: input.businessId,
            programmeId: programme.id,
            status: { in: FOUNDATIONAL_LIVE_STATUSES },
          },
          orderBy: { createdAt: 'desc' },
        });
        if (live && live.status !== FoundationalEnrolmentStatus.PENDING_PAYMENT) {
          throw new ConflictException(
            'You already have an active enrolment for this programme',
          );
        }

        if (live) {
          // Reuse the pending row so the partial unique index never blocks a
          // retry. Price/version snapshots are refreshed server-side.
          return tx.foundationalEnrolment.update({
            where: { id: live.id },
            data: {
              userId: input.userId ?? live.userId,
              programmeVersionId: version.id,
              programmeVersionNumber: version.versionNumber,
              programmeName: programme.name,
              optionId: option.id,
              optionName: option.name,
              durationDays: option.durationDays,
              price: option.price,
              currency: option.currency,
              paymentStatus: FoundationalPaymentStatus.PENDING,
              status: FoundationalEnrolmentStatus.PENDING_PAYMENT,
              provider: input.provider ?? null,
              providerPaymentId: null,
              idempotencyKey: input.idempotencyKey ?? live.idempotencyKey,
              entrySource: input.entrySource ?? live.entrySource,
              finalReviewRequired: settings.finalReviewRequired,
            },
          });
        }

        const latest = await tx.foundationalEnrolment.findFirst({
          where: { businessId: input.businessId, programmeId: programme.id },
          orderBy: { createdAt: 'desc' },
          select: { status: true },
        });
        if (latest?.status === FoundationalEnrolmentStatus.COMPLETED && !settings.allowRepeatAfterCompletion) {
          throw new ConflictException('You have already completed this programme');
        }
        if (
          latest &&
          ([FoundationalEnrolmentStatus.EXPIRED, FoundationalEnrolmentStatus.WITHDRAWN] as FoundationalEnrolmentStatus[]).includes(
            latest.status,
          ) &&
          !settings.allowReEnrolment
        ) {
          throw new ConflictException('Re-enrolment is not allowed for this programme');
        }

        return tx.foundationalEnrolment.create({
          data: {
            businessId: input.businessId,
            userId: input.userId ?? null,
            programmeId: programme.id,
            programmeVersionId: version.id,
            optionId: option.id,
            programmeName: programme.name,
            programmeVersionNumber: version.versionNumber,
            optionName: option.name,
            durationDays: option.durationDays,
            price: option.price,
            currency: option.currency,
            paymentStatus: FoundationalPaymentStatus.PENDING,
            status: FoundationalEnrolmentStatus.PENDING_PAYMENT,
            provider: input.provider ?? null,
            idempotencyKey: input.idempotencyKey ?? null,
            entrySource: input.entrySource ?? 'direct',
            finalReviewRequired: settings.finalReviewRequired,
          },
        });
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        if (input.idempotencyKey) {
          const existing = await this.prisma.foundationalEnrolment.findUnique({
            where: { idempotencyKey: input.idempotencyKey },
          });
          if (existing && existing.businessId === input.businessId) return existing;
        }
        throw new ConflictException('You already have an active enrolment for this programme');
      }
      throw err;
    }
  }

  /**
   * Idempotent payment confirmation / activation. Safe to call repeatedly from
   * payment confirms, webhooks and admin actions.
   */
  async activateEnrolment(
    enrolmentId: string,
    options: {
      provider?: string | null;
      providerPaymentId?: string | null;
      paymentStatus?: 'PAID' | 'WAIVED';
      amountPaid?: number;
      actor?: FoundationalActor;
      forceActivation?: boolean;
      createBillingTransaction?: boolean;
    } = {},
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
        include: {
          programmeVersion: { select: { id: true, settings: true, status: true } },
          business: {
            select: {
              id: true,
              userId: true,
              accountManagerId: true,
              pendingRouteSelection: true,
              profileSetupCompletedAt: true,
            },
          },
        },
      });
      if (!enrolment) throw new NotFoundException('Enrolment not found');

      if (options.providerPaymentId) {
        const replay = await tx.foundationalEnrolment.findUnique({
          where: { providerPaymentId: options.providerPaymentId },
          select: { id: true, businessId: true },
        });
        if (replay && replay.id !== enrolment.id) {
          if (replay.businessId !== enrolment.businessId) {
            throw new ConflictException('Payment reference already used by another enrolment');
          }
          return tx.foundationalEnrolment.findUniqueOrThrow({ where: { id: replay.id } });
        }
      }

      const paymentAlreadyRecorded = ([
        FoundationalPaymentStatus.PAID,
        FoundationalPaymentStatus.WAIVED,
      ] as FoundationalPaymentStatus[]).includes(enrolment.paymentStatus);

      if (
        enrolment.status === FoundationalEnrolmentStatus.CANCELLED ||
        enrolment.status === FoundationalEnrolmentStatus.WITHDRAWN
      ) {
        throw new ConflictException('Enrolment is no longer payable');
      }
      if (
        enrolment.status === FoundationalEnrolmentStatus.PENDING_PAYMENT ||
        (enrolment.status === FoundationalEnrolmentStatus.ENROLLED && !paymentAlreadyRecorded)
      ) {
        // proceed
      } else if (enrolment.status === FoundationalEnrolmentStatus.ENROLLED && options.forceActivation) {
        // admin activation after approval
      } else if (paymentAlreadyRecorded) {
        // Idempotent replay.
        return enrolment;
      } else {
        throw new ConflictException(
          `Enrolment cannot be activated from status ${enrolment.status}`,
        );
      }

      const settings = mergeVersionSettings(enrolment.programmeVersion.settings);
      const now = new Date();
      const shouldActivate = !settings.requiresApproval || options.forceActivation === true;
      // Stripe/PayPal initiation pre-writes the intent/order id to
      // `providerPaymentId` before the user pays, so a stored id alone does
      // not prove payment. Only an explicit id captured at confirmation is proof.
      const hasPaymentProof = Boolean(options.providerPaymentId);
      const paymentStatus =
        options.paymentStatus ??
        (paymentAlreadyRecorded
          ? enrolment.paymentStatus
          : options.forceActivation && !hasPaymentProof
            ? FoundationalPaymentStatus.WAIVED
            : FoundationalPaymentStatus.PAID);
      const provider = options.provider ?? enrolment.provider ?? null;
      const providerPaymentId =
        options.providerPaymentId ?? enrolment.providerPaymentId ?? null;

      let startsAt = enrolment.startsAt;
      let endsAt = enrolment.endsAt;
      if (shouldActivate) {
        startsAt = startsAt ?? now;
        endsAt = endsAt ?? addDays(startsAt, enrolment.durationDays);
      }

      const previousStatus = enrolment.status;
      const nextStatus = shouldActivate
        ? FoundationalEnrolmentStatus.ACTIVE
        : FoundationalEnrolmentStatus.ENROLLED;

      const updated = await tx.foundationalEnrolment.update({
        where: { id: enrolment.id },
        data: {
          paymentStatus,
          provider,
          providerPaymentId,
          status: nextStatus,
          enrolledAt: enrolment.enrolledAt ?? now,
          startsAt,
          endsAt,
          finalReviewRequired: settings.finalReviewRequired,
        },
      });

      if (previousStatus !== nextStatus) {
        await this.logStatusEvent(tx, {
          enrolmentId: enrolment.id,
          fromStatus: previousStatus,
          toStatus: nextStatus,
          actorUserId: options.actor?.userId ?? null,
          actorRole: options.actor?.role ?? 'SYSTEM',
          reason: shouldActivate ? 'Payment confirmed' : 'Payment confirmed — awaiting approval',
        });
      }

      if (options.createBillingTransaction !== false) {
        await this.createBillingTransaction(tx, updated, {
          provider: options.provider ?? (paymentStatus === 'WAIVED' ? 'admin_grant' : null),
          providerPaymentId: options.providerPaymentId ?? null,
          amount:
            options.amountPaid ??
            (paymentStatus === 'WAIVED' ? 0 : enrolment.price),
          paymentStatus,
        });
      }

      // Clear the onboarding pending route for account-first shells.
      if (enrolment.business?.pendingRouteSelection) {
        await tx.businessProfile.update({
          where: { id: enrolment.businessId },
          data: {
            pendingRouteSelection: Prisma.DbNull,
            ...(enrolment.business.profileSetupCompletedAt === null
              ? { selectedRoute: 'FOUNDATIONAL_ACCESS', onboardingState: 'ROUTE_ACTIVE_SETUP' }
              : {}),
          },
        });
      }

      if (shouldActivate) {
        const existingCount = await tx.foundationalEnrolmentActivity.count({
          where: { enrolmentId: enrolment.id },
        });
        if (existingCount === 0) {
          await this.materializeActivities(tx, {
            enrolmentId: enrolment.id,
            programmeVersionId: enrolment.programmeVersionId,
            optionId: enrolment.optionId,
            startsAt: startsAt ?? now,
          });
        }
        await this.progress.unlockAvailableActivities(tx, enrolment.id);
        await this.progress.recalculateProgress(tx, enrolment.id);
        if (enrolment.business?.accountManagerId) {
          await tx.foundationalStaffAssignment.upsert({
            where: {
              enrolmentId_staffUserId: {
                enrolmentId: enrolment.id,
                staffUserId: enrolment.business.accountManagerId,
              },
            },
            create: {
              enrolmentId: enrolment.id,
              staffUserId: enrolment.business.accountManagerId,
              staffRole: 'ACCOUNT_MANAGER',
              canView: true,
              canVerify: true,
              canUploadEvidence: true,
              canAddNotes: true,
              assignedByUserId: options.actor?.userId ?? null,
            },
            update: {},
          });
        }
        await this.notifications.notifyEnrolmentOwner(tx, enrolment.id, {
          eventKey: `enrolment_activated:${enrolment.id}`,
          title: 'Your Foundational Access Programme is active',
          message: `Welcome to ${enrolment.programmeName}. Start with your first activity in the dashboard.`,
          link: '/dashboard/foundational',
        });
      } else {
        await this.notifications.notifyEnrolmentOwner(tx, enrolment.id, {
          eventKey: `enrolment_awaiting_approval:${enrolment.id}`,
          title: 'Payment received — enrolment pending approval',
          message: 'Your enrolment has been received and is awaiting approval.',
          link: '/dashboard/foundational',
        });
      }

      return updated;
    });

    // If this is a re-enrolment following an earlier FURTHER_DEVELOPMENT
    // recommendation, mark that prior recommendation as CONVERTED.
    void this.progression
      .markConvertedForBusiness(result.businessId, {
        outcomeType: FoundationalProgressionOutcomeType.FURTHER_DEVELOPMENT,
        reference: result.id,
        excludeEnrolmentId: result.id,
      })
      .catch((err: unknown) =>
        this.logger.warn(
          `Foundational re-enrolment conversion tracking failed for ${result.businessId}: ${
            err instanceof Error ? err.message : err
          }`,
        ),
      );

    return result;
  }

  private async materializeActivities(
    tx: Prisma.TransactionClient,
    input: {
      enrolmentId: string;
      programmeVersionId: string;
      optionId: string;
      startsAt: Date;
    },
  ): Promise<void> {
    const activities = await tx.foundationalActivity.findMany({
      where: {
        versionId: input.programmeVersionId,
        isActive: true,
        section: { isActive: true },
        OR: [{ options: { none: {} } }, { options: { some: { optionId: input.optionId } } }],
      },
      select: { id: true, dueOffsetDays: true },
    });
    if (activities.length === 0) return;
    await tx.foundationalEnrolmentActivity.createMany({
      data: activities.map((activity) => ({
        enrolmentId: input.enrolmentId,
        activityId: activity.id,
        status: FoundationalActivityStatus.LOCKED,
        dueAt:
          activity.dueOffsetDays !== null && activity.dueOffsetDays !== undefined
            ? addDays(input.startsAt, activity.dueOffsetDays)
            : null,
      })),
      skipDuplicates: true,
    });
  }

  private async createBillingTransaction(
    tx: Prisma.TransactionClient,
    enrolment: {
      id: string;
      businessId: string;
      programmeId: string;
      optionId: string;
      optionName: string;
      price: number;
      currency: string;
    },
    input: {
      provider: string | null;
      providerPaymentId: string | null;
      amount: number;
      paymentStatus: FoundationalPaymentStatus;
    },
  ): Promise<void> {
    const reference =
      input.providerPaymentId ??
      (input.paymentStatus === FoundationalPaymentStatus.WAIVED
        ? `foundational-waived-${enrolment.id}`
        : `foundational-${enrolment.id}`);
    try {
      const existing = await tx.billingTransaction.findUnique({
        where: { providerPaymentId: reference },
        select: { id: true },
      });
      if (existing) return;
      await tx.billingTransaction.create({
        data: {
          businessId: enrolment.businessId,
          amount: input.amount,
          description: `Foundational Access Programme — ${enrolment.optionName}`,
          status: 'paid',
          provider: input.provider ?? 'internal',
          providerPaymentId: reference,
          metadata: {
            kind: 'foundational',
            enrolmentId: enrolment.id,
            programmeId: enrolment.programmeId,
            optionId: enrolment.optionId,
            paymentStatus: input.paymentStatus,
          } as Prisma.InputJsonValue,
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        return;
      }
      throw err;
    }
  }

  // ─── Lifecycle transitions ────────────────────────────────────────────────

  private assertAdminActor(actor: FoundationalActor, actionLabel: string) {
    if (actor.role !== Role.ADMIN) {
      throw new ForbiddenException(`Only administrators can ${actionLabel}`);
    }
  }

  private async assertCanPerformFinalReview(
    tx: Prisma.TransactionClient,
    enrolmentId: string,
    actor: FoundationalActor,
    input: {
      settings?: unknown;
      businessOwnerUserId?: string | null;
      notes?: string | null;
    } = {},
  ) {
    if (actor.role !== Role.ADMIN) {
      if (!actor.userId) {
        throw new ForbiddenException('Staff identity is required to submit a final review');
      }
      const assignment = await tx.foundationalStaffAssignment.findUnique({
        where: {
          enrolmentId_staffUserId: {
            enrolmentId,
            staffUserId: actor.userId,
          },
        },
        select: { canVerify: true, canAddNotes: true },
      });
      if (!assignment || !assignment.canVerify) {
        throw new ForbiddenException(
          'You must be assigned to this enrolment with verification permission to complete the final review',
        );
      }
      if (input.notes?.trim() && !assignment.canAddNotes) {
        throw new ForbiddenException(
          'You do not have permission to add notes to this enrolment',
        );
      }
    }
    const settings = mergeVersionSettings(input.settings);
    if (
      settings.requireIndependentApproval &&
      actor.userId &&
      input.businessOwnerUserId &&
      actor.userId === input.businessOwnerUserId
    ) {
      throw new ForbiddenException('You cannot complete the final review for your own business');
    }
  }

  async pauseEnrolment(
    enrolmentId: string,
    actor: FoundationalActor,
    reason?: string,
    options: { allowSelf?: boolean } = {},
  ) {
    if (!options.allowSelf) {
      this.assertAdminActor(actor, 'pause enrolments');
    }
    return this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
        include: { programmeVersion: { select: { settings: true } } },
      });
      if (!enrolment) throw new NotFoundException('Enrolment not found');
      if (
        !([
          FoundationalEnrolmentStatus.ACTIVE,
          FoundationalEnrolmentStatus.ENROLLED,
        ] as FoundationalEnrolmentStatus[]).includes(enrolment.status)
      ) {
        throw new ConflictException(`Cannot pause an enrolment in status ${enrolment.status}`);
      }
      if (options.allowSelf) {
        const settings = mergeVersionSettings(enrolment.programmeVersion.settings);
        if (!settings.allowParticipantPause) {
          throw new ForbiddenException('Self-pause is not enabled for this programme');
        }
      }
      const now = new Date();
      const metadata = {
        ...((enrolment.metadata as Record<string, unknown> | null) ?? {}),
        pausedFromStatus: enrolment.status,
        pausedBy: options.allowSelf ? 'PARTICIPANT' : 'ADMIN',
      };
      const updated = await tx.foundationalEnrolment.update({
        where: { id: enrolment.id },
        data: { status: FoundationalEnrolmentStatus.PAUSED, pausedAt: now, metadata: metadata as Prisma.InputJsonValue },
      });
      await this.logStatusEvent(tx, {
        enrolmentId: enrolment.id,
        fromStatus: enrolment.status,
        toStatus: FoundationalEnrolmentStatus.PAUSED,
        actorUserId: actor.userId ?? null,
        actorRole: actor.role ?? 'ADMIN',
        reason: reason ?? 'Programme paused',
      });
      await this.notifications.notifyEnrolmentOwner(tx, enrolment.id, {
        eventKey: `enrolment_paused:${enrolment.id}:${now.getTime()}`,
        title: 'Programme paused',
        message: 'Your Foundational Access Programme has been paused. Your dates and deadlines are frozen.',
        link: '/dashboard/foundational',
      });
      await this.audit(tx, 'Foundational Enrolment Paused', enrolment.id, reason ?? 'Paused', actor);
      return updated;
    });
  }

  async resumeEnrolment(
    enrolmentId: string,
    actor: FoundationalActor,
    reason?: string,
    options: { allowSelf?: boolean } = {},
  ) {
    if (!options.allowSelf) {
      this.assertAdminActor(actor, 'resume enrolments');
    }
    return this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
        include: { programmeVersion: { select: { settings: true } } },
      });
      if (!enrolment) throw new NotFoundException('Enrolment not found');
      if (enrolment.status !== FoundationalEnrolmentStatus.PAUSED) {
        throw new ConflictException('Only paused enrolments can be resumed');
      }
      const metadata = (enrolment.metadata as Record<string, unknown> | null) ?? {};
      if (options.allowSelf) {
        const settings = mergeVersionSettings(enrolment.programmeVersion.settings);
        if (!settings.allowParticipantPause) {
          throw new ForbiddenException('Self-resume is not enabled for this programme');
        }
        if (metadata.pausedBy !== 'PARTICIPANT') {
          throw new ForbiddenException(
            'This pause was applied by an administrator and can only be lifted by staff',
          );
        }
      }
      const now = new Date();
      const pausedAt = enrolment.pausedAt ?? now;
      const deltaMs = Math.max(0, now.getTime() - pausedAt.getTime());
      const restoredStatus =
        metadata.pausedFromStatus === 'ENROLLED'
          ? FoundationalEnrolmentStatus.ENROLLED
          : FoundationalEnrolmentStatus.ACTIVE;
      const nextMetadata = { ...metadata };
      delete nextMetadata.pausedFromStatus;
      delete nextMetadata.pausedBy;

      const updated = await tx.foundationalEnrolment.update({
        where: { id: enrolment.id },
        data: {
          status: restoredStatus,
          pausedAt: null,
          pausedSeconds: enrolment.pausedSeconds + Math.floor(deltaMs / 1000),
          endsAt: enrolment.endsAt
            ? new Date(enrolment.endsAt.getTime() + deltaMs)
            : enrolment.endsAt,
          metadata: nextMetadata as Prisma.InputJsonValue,
        },
      });

      if (deltaMs > 0) {
        const openActivities = await tx.foundationalEnrolmentActivity.findMany({
          where: {
            enrolmentId: enrolment.id,
            dueAt: { not: null },
            status: {
              notIn: [
                FoundationalActivityStatus.COMPLETED,
                FoundationalActivityStatus.EXEMPTED,
                FoundationalActivityStatus.CANCELLED,
              ],
            },
          },
          select: { id: true, dueAt: true, status: true, startedAt: true },
        });
        for (const activity of openActivities) {
          if (!activity.dueAt) continue;
          const nextDueAt = new Date(activity.dueAt.getTime() + deltaMs);
          const reopenedStatus =
            activity.status === FoundationalActivityStatus.OVERDUE &&
            nextDueAt.getTime() > now.getTime()
              ? activity.startedAt
                ? FoundationalActivityStatus.IN_PROGRESS
                : FoundationalActivityStatus.AVAILABLE
              : activity.status;
          await tx.foundationalEnrolmentActivity.update({
            where: { id: activity.id },
            data: {
              dueAt: nextDueAt,
              ...(reopenedStatus !== activity.status ? { status: reopenedStatus } : {}),
            },
          });
          if (reopenedStatus !== activity.status) {
            await this.logStatusEvent(tx, {
              enrolmentId: enrolment.id,
              enrolmentActivityId: activity.id,
              fromStatus: activity.status,
              toStatus: reopenedStatus,
              actorUserId: actor.userId ?? null,
              actorRole: actor.role ?? 'ADMIN',
              reason: 'Activity reopened after programme resume',
            });
          }
        }
      }

      await this.logStatusEvent(tx, {
        enrolmentId: enrolment.id,
        fromStatus: enrolment.status,
        toStatus: restoredStatus,
        actorUserId: actor.userId ?? null,
        actorRole: actor.role ?? 'ADMIN',
        reason: reason ?? 'Programme resumed',
      });
      await this.notifications.notifyEnrolmentOwner(tx, enrolment.id, {
        eventKey: `enrolment_resumed:${enrolment.id}:${now.getTime()}`,
        title: 'Programme resumed',
        message: 'Your Foundational Access Programme has resumed and the clock is running again.',
        link: '/dashboard/foundational',
      });
      await this.audit(tx, 'Foundational Enrolment Resumed', enrolment.id, reason ?? 'Resumed', actor);
      return updated;
    });
  }

  async extendEnrolment(
    enrolmentId: string,
    days: number,
    actor: FoundationalActor,
    reason?: string,
  ) {
    this.assertAdminActor(actor, 'extend enrolments');
    if (!Number.isInteger(days) || days <= 0 || days > 3650) {
      throw new BadRequestException('Extension days must be a positive whole number (max 3650)');
    }
    return this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
      });
      if (!enrolment) throw new NotFoundException('Enrolment not found');
      if (
        !([
          FoundationalEnrolmentStatus.ACTIVE,
          FoundationalEnrolmentStatus.PAUSED,
          FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW,
        ] as FoundationalEnrolmentStatus[]).includes(enrolment.status)
      ) {
        throw new ConflictException(`Cannot extend an enrolment in status ${enrolment.status}`);
      }
      if (!enrolment.endsAt) {
        throw new BadRequestException('Enrolment has not been activated yet');
      }
      const deltaMs = days * DAY_MS;
      const updated = await tx.foundationalEnrolment.update({
        where: { id: enrolment.id },
        data: {
          endsAt: new Date(enrolment.endsAt.getTime() + deltaMs),
          extendedByDays: enrolment.extendedByDays + days,
        },
      });
      const openActivities = await tx.foundationalEnrolmentActivity.findMany({
        where: {
          enrolmentId: enrolment.id,
          dueAt: { not: null },
          status: {
            notIn: [
              FoundationalActivityStatus.COMPLETED,
              FoundationalActivityStatus.EXEMPTED,
              FoundationalActivityStatus.CANCELLED,
            ],
          },
        },
        select: { id: true, dueAt: true },
      });
      for (const activity of openActivities) {
        if (!activity.dueAt) continue;
        await tx.foundationalEnrolmentActivity.update({
          where: { id: activity.id },
          data: { dueAt: new Date(activity.dueAt.getTime() + deltaMs) },
        });
      }
      await this.logStatusEvent(tx, {
        enrolmentId: enrolment.id,
        fromStatus: enrolment.status,
        toStatus: enrolment.status,
        actorUserId: actor.userId ?? null,
        actorRole: actor.role ?? 'ADMIN',
        reason: reason ?? `Extended by ${days} days`,
        metadata: { extendedByDays: days },
      });
      await this.notifications.notifyEnrolmentOwner(tx, enrolment.id, {
        eventKey: `enrolment_extended:${enrolment.id}:${updated.extendedByDays}`,
        title: 'Programme extended',
        message: `Your programme deadline has been extended by ${days} day${days === 1 ? '' : 's'}.`,
        link: '/dashboard/foundational',
      });
      await this.audit(tx, 'Foundational Enrolment Extended', enrolment.id, `Extended by ${days} days`, actor);
      return updated;
    });
  }

  async withdrawEnrolment(
    enrolmentId: string,
    actor: FoundationalActor,
    reason?: string,
  ) {
    this.assertAdminActor(actor, 'withdraw enrolments');
    return this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
      });
      if (!enrolment) throw new NotFoundException('Enrolment not found');
      if (
        ([
          FoundationalEnrolmentStatus.COMPLETED,
          FoundationalEnrolmentStatus.EXPIRED,
          FoundationalEnrolmentStatus.WITHDRAWN,
          FoundationalEnrolmentStatus.CANCELLED,
        ] as FoundationalEnrolmentStatus[]).includes(enrolment.status)
      ) {
        throw new ConflictException(`Cannot withdraw an enrolment in status ${enrolment.status}`);
      }
      const now = new Date();
      const updated = await tx.foundationalEnrolment.update({
        where: { id: enrolment.id },
        data: { status: FoundationalEnrolmentStatus.WITHDRAWN, withdrawnAt: now },
      });
      await this.logStatusEvent(tx, {
        enrolmentId: enrolment.id,
        fromStatus: enrolment.status,
        toStatus: FoundationalEnrolmentStatus.WITHDRAWN,
        actorUserId: actor.userId ?? null,
        actorRole: actor.role ?? 'ADMIN',
        reason: reason ?? 'Withdrawn',
      });
      await this.notifications.notifyEnrolmentOwner(tx, enrolment.id, {
        eventKey: `enrolment_withdrawn:${enrolment.id}`,
        title: 'Programme withdrawn',
        message: 'Your Foundational Access Programme has been withdrawn. Your history remains available.',
        link: '/dashboard/foundational',
      });
      await this.audit(tx, 'Foundational Enrolment Withdrawn', enrolment.id, reason ?? 'Withdrawn', actor);
      return updated;
    });
  }

  async adminGrantEnrolment(input: {
    businessId: string;
    programmeId: string;
    optionId: string;
    actor: FoundationalActor;
    reason?: string;
  }) {
    const business = await this.prisma.businessProfile.findFirst({
      where: { id: input.businessId, deletedAt: null },
      select: { id: true, userId: true },
    });
    if (!business) throw new NotFoundException('Business not found');

    const pending = await this.prepareEnrolmentForPayment({
      businessId: input.businessId,
      userId: business.userId,
      programmeId: input.programmeId,
      optionId: input.optionId,
      provider: 'admin_grant',
      entrySource: 'admin_grant',
    });
    const activated = await this.activateEnrolment(pending.id, {
      provider: 'admin_grant',
      paymentStatus: 'WAIVED',
      amountPaid: 0,
      actor: input.actor,
      forceActivation: true,
      createBillingTransaction: true,
    });
    await this.audit(
      this.prisma,
      'Foundational Enrolment Granted',
      activated.id,
      input.reason ?? 'Manual admin grant (fee waived)',
      input.actor,
    );
    return activated;
  }

  async handleFinalReview(
    enrolmentId: string,
    decision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REFERRED',
    actor: FoundationalActor,
    input: { notes?: string; requestedChanges?: string } = {},
  ) {
    return this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
        include: {
          business: { select: { userId: true } },
          programmeVersion: { select: { settings: true } },
        },
      });
      if (!enrolment) throw new NotFoundException('Enrolment not found');
      await this.assertCanPerformFinalReview(tx, enrolmentId, actor, {
        settings: enrolment.programmeVersion.settings,
        businessOwnerUserId: enrolment.business?.userId ?? enrolment.userId ?? null,
        notes: [input.notes, input.requestedChanges].filter(Boolean).join(' ') || null,
      });
      if (enrolment.status !== FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW) {
        throw new ConflictException('Enrolment is not awaiting final review');
      }
      const now = new Date();
      const review = await tx.foundationalReview.findFirst({
        where: { enrolmentId, reviewType: 'FINAL' },
        orderBy: { createdAt: 'desc' },
      });

      if (decision === 'APPROVED') {
        if (review) {
          await tx.foundationalReview.update({
            where: { id: review.id },
            data: {
              status: 'APPROVED',
              reviewerUserId: actor.userId ?? null,
              notes: input.notes ?? null,
              decidedAt: now,
            },
          });
        } else {
          await tx.foundationalReview.create({
            data: {
              enrolmentId,
              reviewType: 'FINAL',
              status: 'APPROVED',
              reviewerUserId: actor.userId ?? null,
              notes: input.notes ?? null,
              decidedAt: now,
            },
          });
        }
        await tx.foundationalEnrolment.update({
          where: { id: enrolmentId },
          data: { finalReviewStatus: 'APPROVED' },
        });
        const completed = await this.lifecycle.finalizeCompletion(tx, enrolmentId);
        await this.audit(tx, 'Foundational Final Review Approved', enrolmentId, input.notes ?? 'Approved', actor);
        return completed;
      }

      if (decision === 'CHANGES_REQUESTED') {
        const reviewData = {
          status: 'CHANGES_REQUESTED' as const,
          reviewerUserId: actor.userId ?? null,
          notes: input.notes ?? null,
          requestedChanges: input.requestedChanges ?? input.notes ?? null,
          decidedAt: now,
        };
        if (review) {
          await tx.foundationalReview.update({ where: { id: review.id }, data: reviewData });
        } else {
          await tx.foundationalReview.create({
            data: { enrolmentId, reviewType: 'FINAL', ...reviewData },
          });
        }
        await tx.foundationalEnrolment.update({
          where: { id: enrolmentId },
          data: {
            status: FoundationalEnrolmentStatus.ACTIVE,
            finalReviewStatus: 'CHANGES_REQUESTED',
          },
        });
        // Reopen the most recently completed activity so the participant can
        // make the requested changes and resubmit — otherwise every activity
        // stays COMPLETED and the programme can never re-enter final review.
        const lastCompleted = await tx.foundationalEnrolmentActivity.findFirst({
          where: {
            enrolmentId,
            status: FoundationalActivityStatus.COMPLETED,
          },
          orderBy: [{ completedAt: 'desc' }, { updatedAt: 'desc' }],
          select: { id: true, status: true },
        });
        if (lastCompleted) {
          await tx.foundationalEnrolmentActivity.update({
            where: { id: lastCompleted.id },
            data: {
              status: FoundationalActivityStatus.CHANGES_REQUESTED,
              completedAt: null,
              verifiedAt: null,
              verifiedByUserId: null,
            },
          });
          await tx.foundationalActivityStatusEvent.create({
            data: {
              enrolmentId,
              enrolmentActivityId: lastCompleted.id,
              fromStatus: lastCompleted.status,
              toStatus: FoundationalActivityStatus.CHANGES_REQUESTED,
              actorUserId: actor.userId ?? null,
              actorRole: actor.role ?? 'ADMIN',
              reason: input.requestedChanges ?? input.notes ?? 'Final review changes requested',
            },
          });
          await this.progress.recalculateProgress(tx, enrolmentId);
        }
        await this.logStatusEvent(tx, {
          enrolmentId,
          fromStatus: FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW,
          toStatus: FoundationalEnrolmentStatus.ACTIVE,
          actorUserId: actor.userId ?? null,
          actorRole: actor.role ?? 'ADMIN',
          reason: input.requestedChanges ?? input.notes ?? 'Final review changes requested',
        });
        await this.notifications.notifyEnrolmentOwner(tx, enrolmentId, {
          eventKey: `final_review_changes:${enrolmentId}:${now.getTime()}`,
          title: 'Final review: changes requested',
          message:
            input.requestedChanges ??
            input.notes ??
            'Your final review needs a few changes before approval.',
          link: '/dashboard/foundational',
        });
        await this.audit(tx, 'Foundational Final Review Changes Requested', enrolmentId, input.requestedChanges ?? input.notes ?? '', actor);
        return tx.foundationalEnrolment.findUniqueOrThrow({ where: { id: enrolmentId } });
      }

      // REFERRED: keep awaiting review with internal notes.
      const reviewData = {
        status: 'REFERRED' as const,
        reviewerUserId: actor.userId ?? null,
        notes: input.notes ?? null,
        decidedAt: now,
      };
      if (review) {
        await tx.foundationalReview.update({ where: { id: review.id }, data: reviewData });
      } else {
        await tx.foundationalReview.create({
          data: { enrolmentId, reviewType: 'FINAL', ...reviewData },
        });
      }
      await tx.foundationalEnrolment.update({
        where: { id: enrolmentId },
        data: { finalReviewStatus: 'REFERRED' },
      });
      await this.audit(tx, 'Foundational Final Review Referred', enrolmentId, input.notes ?? 'Referred', actor);
      return tx.foundationalEnrolment.findUniqueOrThrow({ where: { id: enrolmentId } });
    });
  }

  async exemptActivity(input: {
    enrolmentId: string;
    activityId: string;
    reason: string;
    actor: FoundationalActor;
  }) {
    const reason = input.reason?.trim();
    if (!reason) throw new BadRequestException('An exemption reason is required');

    return this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.foundationalEnrolment.findUnique({
        where: { id: input.enrolmentId },
        select: { id: true, status: true },
      });
      if (!enrolment) throw new NotFoundException('Enrolment not found');
      if (
        ([
          FoundationalEnrolmentStatus.CANCELLED,
          FoundationalEnrolmentStatus.WITHDRAWN,
          FoundationalEnrolmentStatus.COMPLETED,
          FoundationalEnrolmentStatus.EXPIRED,
        ] as FoundationalEnrolmentStatus[]).includes(enrolment.status)
      ) {
        throw new ConflictException(`Cannot exempt activities in status ${enrolment.status}`);
      }
      const activity = await tx.foundationalEnrolmentActivity.findFirst({
        where: { enrolmentId: input.enrolmentId, activityId: input.activityId },
        include: { activity: { select: { activityType: true, affectsProgression: true } } },
      });
      if (!activity) throw new NotFoundException('Activity not found in this enrolment');
      if (
        ([FoundationalActivityStatus.COMPLETED, FoundationalActivityStatus.EXEMPTED] as FoundationalActivityStatus[]).includes(
          activity.status,
        )
      ) {
        throw new ConflictException(`Activity is already ${activity.status}`);
      }
      const updated = await tx.foundationalEnrolmentActivity.update({
        where: { id: activity.id },
        data: {
          status: FoundationalActivityStatus.EXEMPTED,
          exemptedByUserId: input.actor.userId ?? null,
          exemptReason: reason,
        },
      });
      await this.logStatusEvent(tx, {
        enrolmentId: input.enrolmentId,
        enrolmentActivityId: activity.id,
        fromStatus: activity.status,
        toStatus: FoundationalActivityStatus.EXEMPTED,
        actorUserId: input.actor.userId ?? null,
        actorRole: input.actor.role ?? 'ADMIN',
        reason,
      });
      await this.lifecycle.afterActivityTransition(tx, input.enrolmentId, {
        activityType: activity.activity.activityType,
        actorUserId: input.actor.userId ?? null,
        affectsProgression: activity.activity.affectsProgression,
      });
      await this.audit(tx, 'Foundational Activity Exempted', activity.id, reason, input.actor);
      return updated;
    });
  }

  async forceCompleteEnrolment(
    enrolmentId: string,
    actor: FoundationalActor,
    reason?: string,
  ) {
    this.assertAdminActor(actor, 'force-complete enrolments');
    return this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
        select: { id: true, status: true },
      });
      if (!enrolment) throw new NotFoundException('Enrolment not found');
      if (
        ([
          FoundationalEnrolmentStatus.COMPLETED,
          FoundationalEnrolmentStatus.EXPIRED,
          FoundationalEnrolmentStatus.WITHDRAWN,
          FoundationalEnrolmentStatus.CANCELLED,
        ] as FoundationalEnrolmentStatus[]).includes(enrolment.status)
      ) {
        throw new ConflictException(`Enrolment is already ${enrolment.status}`);
      }
      if (enrolment.status === FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW) {
        await tx.foundationalEnrolment.update({
          where: { id: enrolmentId },
          data: { finalReviewStatus: 'APPROVED' },
        });
      }
      const completed = await this.lifecycle.finalizeCompletion(tx, enrolmentId);
      await this.audit(
        tx,
        'Foundational Enrolment Force Completed',
        enrolmentId,
        reason ?? 'Force completed by admin',
        actor,
      );
      return completed;
    });
  }

  async reopenEnrolment(
    enrolmentId: string,
    actor: FoundationalActor,
    reason?: string,
  ) {
    this.assertAdminActor(actor, 'reopen enrolments');
    return this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
      });
      if (!enrolment) throw new NotFoundException('Enrolment not found');
      if (
        !([FoundationalEnrolmentStatus.EXPIRED, FoundationalEnrolmentStatus.WITHDRAWN] as FoundationalEnrolmentStatus[]).includes(
          enrolment.status,
        )
      ) {
        throw new ConflictException(
          `Only expired or withdrawn enrolments can be reopened (current status: ${enrolment.status})`,
        );
      }
      const now = new Date();
      const endsAt =
        !enrolment.endsAt || enrolment.endsAt.getTime() <= now.getTime()
          ? addDays(now, enrolment.durationDays)
          : enrolment.endsAt;
      let updated;
      try {
        updated = await tx.foundationalEnrolment.update({
          where: { id: enrolmentId },
          data: {
            status: FoundationalEnrolmentStatus.ACTIVE,
            withdrawnAt: null,
            endsAt,
          },
        });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          throw new ConflictException(
            'Another active enrolment already exists for this business and programme',
          );
        }
        throw err;
      }
      const extensionMs = Math.max(
        0,
        endsAt.getTime() - (enrolment.endsAt?.getTime() ?? now.getTime()),
      );
      const staleActivities = await tx.foundationalEnrolmentActivity.findMany({
        where: {
          enrolmentId,
          status: {
            notIn: [
              FoundationalActivityStatus.COMPLETED,
              FoundationalActivityStatus.EXEMPTED,
              FoundationalActivityStatus.CANCELLED,
            ],
          },
        },
        select: { id: true, status: true, dueAt: true },
      });
      for (const activity of staleActivities) {
        await tx.foundationalEnrolmentActivity.update({
          where: { id: activity.id },
          data: {
            ...(activity.status === FoundationalActivityStatus.OVERDUE
              ? { status: FoundationalActivityStatus.AVAILABLE }
              : {}),
            ...(activity.dueAt && extensionMs > 0
              ? { dueAt: new Date(activity.dueAt.getTime() + extensionMs) }
              : {}),
          },
        });
      }
      await this.logStatusEvent(tx, {
        enrolmentId,
        fromStatus: enrolment.status,
        toStatus: FoundationalEnrolmentStatus.ACTIVE,
        actorUserId: actor.userId ?? null,
        actorRole: actor.role ?? 'ADMIN',
        reason: reason ?? 'Enrolment reopened',
      });
      await this.notifications.notifyEnrolmentOwner(tx, enrolmentId, {
        eventKey: `enrolment_reopened:${enrolmentId}:${now.getTime()}`,
        title: 'Programme reopened',
        message: 'Your Foundational Access Programme has been reopened.',
        link: '/dashboard/foundational',
      });
      await this.audit(tx, 'Foundational Enrolment Reopened', enrolmentId, reason ?? 'Reopened', actor);
      return updated;
    });
  }

  async selfPause(userId: string, reason?: string) {
    const profile = await this.prisma.businessProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true },
    });
    if (!profile) throw new NotFoundException('Business profile not found');
    const enrolment = await this.prisma.foundationalEnrolment.findFirst({
      where: {
        businessId: profile.id,
        status: {
          in: [FoundationalEnrolmentStatus.ACTIVE, FoundationalEnrolmentStatus.ENROLLED],
        },
        pausedAt: null,
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (!enrolment) throw new NotFoundException('No active enrolment found to pause');
    return this.pauseEnrolment(
      enrolment.id,
      { userId, role: 'BUSINESS' },
      reason,
      { allowSelf: true },
    );
  }

  async selfResume(userId: string, reason?: string) {
    const profile = await this.prisma.businessProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true },
    });
    if (!profile) throw new NotFoundException('Business profile not found');
    const enrolment = await this.prisma.foundationalEnrolment.findFirst({
      where: {
        businessId: profile.id,
        status: FoundationalEnrolmentStatus.PAUSED,
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (!enrolment) throw new NotFoundException('No paused enrolment found to resume');
    return this.resumeEnrolment(
      enrolment.id,
      { userId, role: 'BUSINESS' },
      reason ?? 'Resumed by participant',
      { allowSelf: true },
    );
  }

  async selfWithdraw(userId: string, reason?: string) {
    const profile = await this.prisma.businessProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true },
    });
    if (!profile) throw new NotFoundException('Business profile not found');
    const enrolment = await this.prisma.foundationalEnrolment.findFirst({
      where: {
        businessId: profile.id,
        status: {
          in: [
            FoundationalEnrolmentStatus.ACTIVE,
            FoundationalEnrolmentStatus.ENROLLED,
            FoundationalEnrolmentStatus.PAUSED,
            FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW,
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      include: { programmeVersion: { select: { settings: true } } },
    });
    if (!enrolment) throw new NotFoundException('No active enrolment found to withdraw');
    const settings = mergeVersionSettings(enrolment.programmeVersion.settings);
    if (!settings.allowSelfWithdraw) {
      throw new ForbiddenException('Self-withdrawal is not enabled for this programme');
    }
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.foundationalEnrolment.update({
        where: { id: enrolment.id },
        data: {
          status: FoundationalEnrolmentStatus.WITHDRAWN,
          withdrawnAt: now,
          pausedAt: null,
        },
      });
      await this.logStatusEvent(tx, {
        enrolmentId: enrolment.id,
        fromStatus: enrolment.status,
        toStatus: FoundationalEnrolmentStatus.WITHDRAWN,
        actorUserId: userId,
        actorRole: 'BUSINESS',
        reason: reason ?? 'Withdrawn by participant',
      });
      await this.notifications.notifyEnrolmentOwner(tx, enrolment.id, {
        eventKey: `enrolment_withdrawn:${enrolment.id}`,
        title: 'Programme withdrawn',
        message: 'Your Foundational Access Programme has been withdrawn. Your history remains available.',
        link: '/dashboard/foundational',
      });
      return updated;
    });
  }

  async getProgrammeAnalytics(programmeId: string) {
    const programme = await this.prisma.foundationalProgramme.findUnique({
      where: { id: programmeId },
      select: { id: true, name: true },
    });
    if (!programme) throw new NotFoundException('Programme not found');

    const [
      totalEnrolments,
      byStatus,
      byOption,
      options,
      awaitingVerificationCount,
      overdueCount,
      earlyCompletionCount,
      completedRows,
      progressionByOutcome,
      convertedCount,
      paidAggregate,
      waivedCount,
    ] = await Promise.all([
      this.prisma.foundationalEnrolment.count({ where: { programmeId } }),
      this.prisma.foundationalEnrolment.groupBy({
        by: ['status'],
        where: { programmeId },
        _count: { _all: true },
      }),
      this.prisma.foundationalEnrolment.groupBy({
        by: ['optionId'],
        where: { programmeId },
        _count: { _all: true },
      }),
      this.prisma.foundationalProgrammeOption.findMany({
        where: { programmeId },
        select: { id: true, name: true, durationDays: true },
      }),
      this.prisma.foundationalEnrolmentActivity.count({
        where: {
          status: FoundationalActivityStatus.AWAITING_VERIFICATION,
          enrolment: { programmeId },
        },
      }),
      this.prisma.foundationalEnrolmentActivity.count({
        where: {
          status: FoundationalActivityStatus.OVERDUE,
          enrolment: { programmeId },
        },
      }),
      this.prisma.foundationalEnrolment.count({
        where: { programmeId, earlyCompletion: true },
      }),
      this.prisma.foundationalEnrolment.findMany({
        where: {
          programmeId,
          status: FoundationalEnrolmentStatus.COMPLETED,
          startsAt: { not: null },
          completedAt: { not: null },
        },
        select: { startsAt: true, completedAt: true },
      }),
      this.prisma.foundationalProgressionResult.groupBy({
        by: ['outcomeType'],
        where: { enrolment: { programmeId } },
        _count: { _all: true },
      }),
      this.prisma.foundationalProgressionResult.count({
        where: { enrolment: { programmeId }, status: FoundationalProgressionStatus.CONVERTED },
      }),
      this.prisma.foundationalEnrolment.aggregate({
        where: { programmeId, paymentStatus: FoundationalPaymentStatus.PAID },
        _sum: { price: true },
      }),
      this.prisma.foundationalEnrolment.count({
        where: { programmeId, paymentStatus: FoundationalPaymentStatus.WAIVED },
      }),
    ]);

    const statusCounts = byStatus.reduce<Record<string, number>>((acc, row) => {
      acc[row.status] = row._count._all;
      return acc;
    }, {});
    const optionNameById = new Map(options.map((option) => [option.id, option]));
    const completedCount = statusCounts[FoundationalEnrolmentStatus.COMPLETED] ?? 0;
    const activeCount =
      (statusCounts[FoundationalEnrolmentStatus.ACTIVE] ?? 0) +
      (statusCounts[FoundationalEnrolmentStatus.ENROLLED] ?? 0) +
      (statusCounts[FoundationalEnrolmentStatus.PAUSED] ?? 0) +
      (statusCounts[FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW] ?? 0);
    const avgCompletionDays =
      completedRows.length > 0
        ? Math.round(
            (completedRows.reduce(
              (sum, row) =>
                sum +
                ((row.completedAt as Date).getTime() - (row.startsAt as Date).getTime()),
              0,
            ) /
              completedRows.length /
              (24 * 60 * 60 * 1000)) *
              10,
          ) / 10
        : null;

    return {
      success: true,
      data: {
        programmeId: programme.id,
        programmeName: programme.name,
        totalEnrolments,
        activeEnrolments: activeCount,
        completedEnrolments: completedCount,
        completionRate:
          totalEnrolments > 0 ? Math.round((completedCount / totalEnrolments) * 100) : 0,
        averageCompletionDays: avgCompletionDays,
        earlyCompletionCount,
        awaitingVerificationCount,
        overdueCount,
        revenuePaid: paidAggregate._sum.price ?? 0,
        waivedEnrolments: waivedCount,
        byStatus: statusCounts,
        byOption: byOption.map((row) => ({
          optionId: row.optionId,
          optionName: optionNameById.get(row.optionId)?.name ?? row.optionId,
          durationDays: optionNameById.get(row.optionId)?.durationDays ?? null,
          count: row._count._all,
        })),
        progressionOutcomes: progressionByOutcome.map((row) => ({
          outcomeType: row.outcomeType,
          count: row._count._all,
        })),
        convertedRecommendations: convertedCount,
      },
    };
  }

  // ─── Scheduled sweeps ─────────────────────────────────────────────────────

  /** Marks active enrolments past endsAt as EXPIRED. Safe to call repeatedly. */
  async expireDueEnrolments(): Promise<number> {
    const now = new Date();
    const BATCH_SIZE = 500;
    let expired = 0;
    // Loop until every due enrolment is processed — a single capped batch
    // would leave older expired rows ACTIVE once volume exceeds the cap.
    for (;;) {
      const due = await this.prisma.foundationalEnrolment.findMany({
        where: {
          status: {
            in: [FoundationalEnrolmentStatus.ACTIVE, FoundationalEnrolmentStatus.ENROLLED],
          },
          endsAt: { lt: now },
          pausedAt: null,
        },
        select: { id: true, status: true, businessId: true },
        take: BATCH_SIZE,
      });
      if (due.length === 0) break;
      let changedInBatch = 0;
      for (const enrolment of due) {
        await this.prisma.$transaction(async (tx) => {
          const result = await tx.foundationalEnrolment.updateMany({
            where: {
              id: enrolment.id,
              status: enrolment.status,
              endsAt: { lt: now },
              pausedAt: null,
            },
            data: { status: FoundationalEnrolmentStatus.EXPIRED },
          });
          if (result.count === 0) return;
          await this.logStatusEvent(tx, {
            enrolmentId: enrolment.id,
            fromStatus: enrolment.status,
            toStatus: FoundationalEnrolmentStatus.EXPIRED,
            actorRole: 'SYSTEM',
            reason: 'Programme end date passed',
          });
          await this.notifications.notifyEnrolmentOwner(tx, enrolment.id, {
            eventKey: `enrolment_expired:${enrolment.id}`,
            title: 'Programme expired',
            message: 'Your Foundational Access Programme has reached its end date. Your history and outcome remain available.',
            link: '/dashboard/foundational',
          });
          expired += 1;
          changedInBatch += 1;
        });
      }
      if (due.length < BATCH_SIZE || changedInBatch === 0) break;
    }
    return expired;
  }

  /** Cancels abandoned PENDING_PAYMENT enrolments older than 24 hours. */
  async cancelAbandonedPendingEnrolments(): Promise<number> {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const result = await this.prisma.foundationalEnrolment.updateMany({
      where: {
        status: FoundationalEnrolmentStatus.PENDING_PAYMENT,
        paymentStatus: FoundationalPaymentStatus.PENDING,
        updatedAt: { lt: cutoff },
      },
      data: { status: FoundationalEnrolmentStatus.CANCELLED },
    });
    return result.count;
  }

  /** Flags open activities past their due date as OVERDUE (reported status). */
  async markOverdueActivities(): Promise<number> {
    const now = new Date();
    const candidates = await this.prisma.foundationalEnrolmentActivity.findMany({
      where: {
        status: {
          in: [
            FoundationalActivityStatus.AVAILABLE,
            FoundationalActivityStatus.IN_PROGRESS,
          ],
        },
        dueAt: { lt: now },
        enrolment: {
          status: FoundationalEnrolmentStatus.ACTIVE,
          pausedAt: null,
        },
      },
      select: {
        id: true,
        enrolmentId: true,
        activityId: true,
        status: true,
        activity: { select: { allowLateSubmission: true, title: true } },
      },
      take: 500,
    });
    let count = 0;
    for (const activity of candidates) {
      await this.prisma.$transaction(async (tx) => {
        const updated = await tx.foundationalEnrolmentActivity.updateMany({
          where: { id: activity.id, status: activity.status },
          data: { status: FoundationalActivityStatus.OVERDUE },
        });
        if (updated.count === 0) return;
        await this.logStatusEvent(tx, {
          enrolmentId: activity.enrolmentId,
          enrolmentActivityId: activity.id,
          fromStatus: activity.status,
          toStatus: FoundationalActivityStatus.OVERDUE,
          actorRole: 'SYSTEM',
          reason: 'Activity due date passed',
        });
        await this.notifications.notifyEnrolmentOwner(tx, activity.enrolmentId, {
          eventKey: `activity_overdue:${activity.id}`,
          title: 'Activity overdue',
          message: `"${activity.activity.title}" is past its due date.`,
          activityId: activity.activityId,
          link: '/dashboard/foundational',
        });
        count += 1;
      });
    }
    return count;
  }

  // ─── Admin reads ──────────────────────────────────────────────────────────

  async listEnrolments(
    query: {
      page?: number;
      limit?: number;
      search?: string;
      programmeId?: string;
      optionId?: string;
      status?: string;
      staffUserId?: string;
      awaitingVerification?: boolean;
      startFrom?: string;
      startTo?: string;
    } = {},
    actor?: FoundationalActor,
  ) {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 20;
    const skip = (page - 1) * limit;
    const staffScope =
      actor && actor.role !== 'ADMIN' ? actor.userId ?? '__none__' : query.staffUserId;

    const where: Prisma.FoundationalEnrolmentWhereInput = {
      ...(query.programmeId ? { programmeId: query.programmeId } : {}),
      ...(query.optionId ? { optionId: query.optionId } : {}),
      ...(query.status ? { status: query.status as FoundationalEnrolmentStatus } : {}),
      ...(query.startFrom || query.startTo
        ? {
            startsAt: {
              ...(query.startFrom ? { gte: new Date(query.startFrom) } : {}),
              ...(query.startTo ? { lte: new Date(query.startTo) } : {}),
            },
          }
        : {}),
      ...(staffScope
        ? { staffAssignments: { some: { staffUserId: staffScope, canView: true } } }
        : {}),
      ...(query.awaitingVerification
        ? {
            activities: {
              some: { status: FoundationalActivityStatus.AWAITING_VERIFICATION },
            },
          }
        : {}),
      ...(query.search
        ? {
            business: {
              businessName: { contains: query.search, mode: 'insensitive' },
            },
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.foundationalEnrolment.count({ where }),
      this.prisma.foundationalEnrolment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          programmeName: true,
          programmeVersionNumber: true,
          optionName: true,
          durationDays: true,
          price: true,
          currency: true,
          progressPercent: true,
          mandatoryTotal: true,
          mandatoryCompleted: true,
          activitiesCompleted: true,
          startsAt: true,
          endsAt: true,
          completedAt: true,
          earlyCompletion: true,
          pausedAt: true,
          finalReviewStatus: true,
          createdAt: true,
          business: {
            select: {
              id: true,
              businessName: true,
              userId: true,
              profileSetupCompletedAt: true,
              selectedRoute: true,
              user: { select: { email: true, firstName: true, lastName: true } },
            },
          },
          staffAssignments: {
            select: {
              staffUserId: true,
              staffRole: true,
              canVerify: true,
            },
          },
          activities: {
            where: { status: FoundationalActivityStatus.AWAITING_VERIFICATION },
            select: { id: true },
          },
          progressionResults: {
            where: {
              status: {
                in: [
                  FoundationalProgressionStatus.GENERATED,
                  FoundationalProgressionStatus.APPROVED,
                  FoundationalProgressionStatus.PENDING_REVIEW,
                ],
              },
            },
            orderBy: [{ isPrimary: 'desc' }, { priority: 'asc' }],
            take: 1,
            select: { id: true, outcomeType: true, isPrimary: true, status: true },
          },
        },
      }),
    ]);

    return {
      success: true,
      data: rows.map((row) => ({
        ...row,
        awaitingVerificationCount: row.activities.length,
        activities: undefined,
        primaryRecommendation: row.progressionResults[0] ?? null,
        progressionResults: undefined,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getEnrolmentDetail(enrolmentId: string, actor?: FoundationalActor) {
    if (actor && actor.role !== 'ADMIN') {
      const assignment = await this.prisma.foundationalStaffAssignment.findUnique({
        where: {
          enrolmentId_staffUserId: {
            enrolmentId,
            staffUserId: actor.userId ?? '__none__',
          },
        },
        select: { canView: true },
      });
      if (!assignment?.canView) {
        throw new ForbiddenException('You are not assigned to this enrolment');
      }
    }
    const enrolment = await this.prisma.foundationalEnrolment.findUnique({
      where: { id: enrolmentId },
      include: {
        business: {
          select: {
            id: true,
            businessName: true,
            email: true,
            phone: true,
            logoUrl: true,
            postcode: true,
            sectorId: true,
            profileSetupCompletedAt: true,
            user: {
              select: { id: true, email: true, firstName: true, lastName: true },
            },
          },
        },
        programme: {
          select: { id: true, name: true, slug: true, status: true },
        },
        option: { select: { id: true, name: true, durationDays: true, price: true, currency: true } },
        activities: {
          orderBy: { createdAt: 'asc' },
          include: {
            activity: {
              select: {
                id: true,
                activityKey: true,
                title: true,
                activityType: true,
                deliveryLocation: true,
                isMandatory: true,
                sortOrder: true,
                section: {
                  select: { id: true, sectionKey: true, title: true, sortOrder: true },
                },
              },
            },
            submissions: {
              orderBy: { attemptNumber: 'desc' },
              select: {
                id: true,
                attemptNumber: true,
                status: true,
                answers: true,
                evidenceUrls: true,
                attachmentsMeta: true,
                textResponse: true,
                externalReference: true,
                submittedAt: true,
                reviewedAt: true,
                reviewerNotes: true,
                score: true,
                submittedByUserId: true,
              },
            },
          },
        },
        verificationRecords: { orderBy: { createdAt: 'desc' }, take: 100 },
        assessmentResults: { orderBy: { computedAt: 'desc' } },
        progressionResults: {
          orderBy: [{ isPrimary: 'desc' }, { priority: 'asc' }],
          include: {
            rule: { select: { id: true, name: true, outcomeType: true } },
          },
        },
        reviews: { orderBy: { createdAt: 'desc' } },
        staffAssignments: { orderBy: { assignedAt: 'desc' } },
        externalEvents: { orderBy: { createdAt: 'desc' }, take: 50 },
        statusEvents: { orderBy: { createdAt: 'desc' }, take: 200 },
      },
    });
    if (!enrolment) throw new NotFoundException('Enrolment not found');
    return { success: true, data: enrolment };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private async logStatusEvent(
    tx: Prisma.TransactionClient,
    input: {
      enrolmentId: string;
      enrolmentActivityId?: string | null;
      fromStatus: string;
      toStatus: string;
      actorUserId?: string | null;
      actorRole?: string | null;
      reason?: string | null;
      metadata?: Record<string, unknown>;
    },
  ) {
    await tx.foundationalActivityStatusEvent.create({
      data: {
        enrolmentId: input.enrolmentId,
        enrolmentActivityId: input.enrolmentActivityId ?? null,
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
        actorUserId: input.actorUserId ?? null,
        actorRole: input.actorRole ?? null,
        reason: input.reason ?? null,
        metadata: input.metadata
          ? (input.metadata as Prisma.InputJsonValue)
          : undefined,
      },
    });
  }

  private async audit(
    client: Prisma.TransactionClient | PrismaService,
    action: string,
    targetName: string,
    details: string,
    actor: FoundationalActor,
  ) {
    try {
      await (client as PrismaService).auditLog.create({
        data: {
          action,
          adminName: actor.name || actor.userId || actor.role || 'Admin',
          targetType: 'FoundationalEnrolment',
          targetName,
          details,
          category: 'Foundational Access',
        },
      });
    } catch (err) {
      this.logger.warn(`Audit log failed for ${action}: ${(err as Error).message}`);
    }
  }
}
