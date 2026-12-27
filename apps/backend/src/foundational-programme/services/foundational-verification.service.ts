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
  FoundationalSubmissionStatus,
  FoundationalVerificationDecision,
  FoundationalVerificationMethod,
  Prisma,
  Role,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { mergeVersionSettings } from '../foundational.constants';
import { FoundationalLifecycleService } from './foundational-lifecycle.service';
import { FoundationalNotificationService } from './foundational-notification.service';

export interface VerificationActor {
  userId: string;
  role: Role | string;
  name?: string | null;
}

const STAFF_ROLES: string[] = [
  Role.ADMIN,
  Role.ACCOUNT_MANAGER,
  Role.AGENT,
  Role.CONSULTANT,
];

@Injectable()
export class FoundationalVerificationService {
  private readonly logger = new Logger(FoundationalVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: FoundationalLifecycleService,
    private readonly notifications: FoundationalNotificationService,
  ) {}

  async listReviewQueue(
    query: {
      page?: number;
      limit?: number;
      status?: string;
      programmeId?: string;
      activityId?: string;
      search?: string;
    } = {},
    actor?: VerificationActor,
  ) {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 20;
    const skip = (page - 1) * limit;
    const status = query.status
      ? (query.status as FoundationalSubmissionStatus)
      : FoundationalSubmissionStatus.SUBMITTED;

    const isAdmin = !actor || actor.role === Role.ADMIN;
    if (!isAdmin && !actor.userId) {
      throw new ForbiddenException('Staff identity is required to view assigned submissions');
    }

    const enrolmentFilter: Prisma.FoundationalEnrolmentWhereInput = {
      ...(query.programmeId ? { programmeId: query.programmeId } : {}),
      ...(!isAdmin
        ? {
            staffAssignments: {
              some: {
                staffUserId: actor.userId,
                canView: true,
              },
            },
          }
        : {}),
    };

    const where: Prisma.FoundationalActivitySubmissionWhereInput = {
      status,
      ...(Object.keys(enrolmentFilter).length > 0 ? { enrolment: enrolmentFilter } : {}),
      ...(query.activityId ? { enrolmentActivity: { activityId: query.activityId } } : {}),
      ...(query.search
        ? {
            OR: [
              {
                enrolment: {
                  business: {
                    businessName: { contains: query.search, mode: 'insensitive' },
                  },
                },
              },
              {
                enrolmentActivity: {
                  activity: { title: { contains: query.search, mode: 'insensitive' } },
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.foundationalActivitySubmission.count({ where }),
      this.prisma.foundationalActivitySubmission.findMany({
        where,
        skip,
        take: limit,
        orderBy: { submittedAt: 'asc' },
        select: {
          id: true,
          attemptNumber: true,
          status: true,
          answers: true,
          textResponse: true,
          evidenceUrls: true,
          attachmentsMeta: true,
          externalReference: true,
          submittedAt: true,
          submittedByUserId: true,
          score: true,
          enrolmentId: true,
          enrolment: {
            select: {
              id: true,
              programmeName: true,
              programmeId: true,
              status: true,
              business: {
                select: { id: true, businessName: true, logoUrl: true },
              },
            },
          },
          enrolmentActivity: {
            select: {
              id: true,
              activityId: true,
              status: true,
              dueAt: true,
              activity: {
                select: {
                  id: true,
                  title: true,
                  activityType: true,
                  deliveryLocation: true,
                  verificationMethod: true,
                  requiresReview: true,
                  isMandatory: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return {
      success: true,
      data: rows,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async reviewSubmission(
    submissionId: string,
    actor: VerificationActor,
    input: {
      decision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED';
      notes?: string;
      evidenceUrls?: string[];
    },
  ) {
    if (!['APPROVED', 'CHANGES_REQUESTED', 'REJECTED'].includes(input.decision)) {
      throw new BadRequestException('Decision must be APPROVED, CHANGES_REQUESTED or REJECTED');
    }
    const notes = input.notes?.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      const submission = await tx.foundationalActivitySubmission.findUnique({
        where: { id: submissionId },
        include: {
          enrolmentActivity: {
            include: {
              activity: {
                select: {
                  id: true,
                  title: true,
                  activityType: true,
                  verificationMethod: true,
                  affectsProgression: true,
                },
              },
            },
          },
          enrolment: {
            select: {
              id: true,
              businessId: true,
              userId: true,
              status: true,
              programmeVersionId: true,
              programmeName: true,
              business: { select: { userId: true } },
              programmeVersion: { select: { settings: true } },
            },
          },
        },
      });
      if (!submission) throw new NotFoundException('Submission not found');
      if (submission.status !== FoundationalSubmissionStatus.SUBMITTED) {
        throw new ConflictException(
          `Submission has already been ${submission.status.toLowerCase()}`,
        );
      }

      const enrolment = submission.enrolment;
      if (
        !([FoundationalEnrolmentStatus.ACTIVE, FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW] as FoundationalEnrolmentStatus[]).includes(
          enrolment.status,
        )
      ) {
        throw new ConflictException(
          `Cannot review submissions for an enrolment in status ${enrolment.status}`,
        );
      }

      await this.assertCanVerify(tx, {
        actor,
        enrolmentId: enrolment.id,
        submittedByUserId: submission.submittedByUserId,
        businessOwnerUserId: enrolment.business?.userId ?? enrolment.userId ?? null,
        settings: enrolment.programmeVersion.settings,
      });
      await this.assertCanAddNotes(tx, actor, enrolment.id, notes);

      const now = new Date();
      const submissionStatusMap: Record<
        'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED',
        FoundationalSubmissionStatus
      > = {
        APPROVED: FoundationalSubmissionStatus.APPROVED,
        CHANGES_REQUESTED: FoundationalSubmissionStatus.CHANGES_REQUESTED,
        REJECTED: FoundationalSubmissionStatus.REJECTED,
      };
      const verificationDecisionMap: Record<
        'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED',
        FoundationalVerificationDecision
      > = {
        APPROVED: FoundationalVerificationDecision.APPROVED,
        CHANGES_REQUESTED: FoundationalVerificationDecision.CHANGES_REQUESTED,
        REJECTED: FoundationalVerificationDecision.REJECTED,
      };
      const activityStatusMap: Record<
        'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED',
        FoundationalActivityStatus
      > = {
        APPROVED: FoundationalActivityStatus.COMPLETED,
        CHANGES_REQUESTED: FoundationalActivityStatus.CHANGES_REQUESTED,
        REJECTED: FoundationalActivityStatus.REJECTED,
      };

      const updatedSubmission = await tx.foundationalActivitySubmission.updateMany({
        where: { id: submission.id, status: FoundationalSubmissionStatus.SUBMITTED },
        data: {
          status: submissionStatusMap[input.decision],
          reviewedByUserId: actor.userId,
          reviewedAt: now,
          reviewerNotes: notes,
        },
      });
      if (updatedSubmission.count === 0) {
        throw new ConflictException('Submission was already reviewed');
      }

      await tx.foundationalActivityVerification.create({
        data: {
          enrolmentId: enrolment.id,
          enrolmentActivityId: submission.enrolmentActivityId,
          submissionId: submission.id,
          verificationMethod: this.resolveVerificationMethod(actor.role),
          decision: verificationDecisionMap[input.decision],
          verifierUserId: actor.userId,
          verifierRole: String(actor.role),
          notes,
          evidenceUrls: input.evidenceUrls ?? submission.evidenceUrls ?? [],
          externalReference: submission.externalReference,
        },
      });

      const previousActivityStatus = submission.enrolmentActivity.status;
      const nextActivityStatus = activityStatusMap[input.decision];
      const activityUpdate = await tx.foundationalEnrolmentActivity.updateMany({
        where: {
          id: submission.enrolmentActivityId,
          status: {
            in: [
              FoundationalActivityStatus.AWAITING_VERIFICATION,
              FoundationalActivityStatus.SUBMITTED,
            ],
          },
        },
        data: {
          status: nextActivityStatus,
          ...(input.decision === 'APPROVED'
            ? {
                completedAt: now,
                verifiedAt: now,
                verifiedByUserId: actor.userId,
              }
            : {}),
        },
      });
      if (activityUpdate.count === 0) {
        throw new ConflictException('Activity state changed — please refresh and try again');
      }

      await tx.foundationalActivityStatusEvent.create({
        data: {
          enrolmentId: enrolment.id,
          enrolmentActivityId: submission.enrolmentActivityId,
          fromStatus: previousActivityStatus,
          toStatus: nextActivityStatus,
          actorUserId: actor.userId,
          actorRole: String(actor.role),
          reason:
            notes ??
            (input.decision === 'APPROVED'
              ? 'Submission approved'
              : input.decision === 'CHANGES_REQUESTED'
                ? 'Changes requested'
                : 'Submission rejected'),
          metadata: {
            submissionId: submission.id,
            decision: input.decision,
          } as Prisma.InputJsonValue,
        },
      });

      if (input.decision === 'APPROVED') {
        await this.lifecycle.afterActivityTransition(tx, enrolment.id, {
          activityType: submission.enrolmentActivity.activity.activityType,
          actorUserId: actor.userId,
          affectsProgression: submission.enrolmentActivity.activity.affectsProgression,
        });
      }

      const eventMessages: Record<'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED', string> = {
        APPROVED: `Your submission for "${submission.enrolmentActivity.activity.title}" was approved.`,
        CHANGES_REQUESTED: `Changes were requested for "${submission.enrolmentActivity.activity.title}".${notes ? ` ${notes}` : ''}`,
        REJECTED: `Your submission for "${submission.enrolmentActivity.activity.title}" was rejected.${notes ? ` ${notes}` : ''}`,
      };
      await this.notifications.notifyEnrolmentOwner(tx, enrolment.id, {
        eventKey: `submission_reviewed:${submission.id}:${input.decision}`,
        title:
          input.decision === 'APPROVED'
            ? 'Submission approved'
            : input.decision === 'CHANGES_REQUESTED'
              ? 'Changes requested'
              : 'Submission rejected',
        message: eventMessages[input.decision],
        activityId: submission.enrolmentActivity.activityId,
        link: `/dashboard/foundational/activities/${submission.enrolmentActivity.activityId}`,
      });

      await this.audit(tx, actor, 'Foundational Submission Reviewed', submission.id, `${input.decision}${notes ? ` — ${notes}` : ''}`);

      return {
        success: true,
        data: {
          submissionId: submission.id,
          decision: input.decision,
          submissionStatus: submissionStatusMap[input.decision],
          activityStatus: nextActivityStatus,
        },
      };
    });
  }

  async manualVerifyActivity(
    enrolmentId: string,
    activityId: string,
    actor: VerificationActor,
    input: { notes?: string; decision?: 'APPROVED' } = {},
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
      if (
        !([FoundationalEnrolmentStatus.ACTIVE, FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW] as FoundationalEnrolmentStatus[]).includes(
          enrolment.status,
        )
      ) {
        throw new ConflictException(
          `Cannot verify activities for an enrolment in status ${enrolment.status}`,
        );
      }

      const instance = await tx.foundationalEnrolmentActivity.findUnique({
        where: { enrolmentId_activityId: { enrolmentId, activityId } },
        include: {
          activity: { select: { title: true, activityType: true, affectsProgression: true } },
          submissions: {
            where: { status: FoundationalSubmissionStatus.SUBMITTED },
            orderBy: { attemptNumber: 'desc' },
          },
        },
      });
      if (!instance) throw new NotFoundException('Activity not found in this enrolment');
      if (instance.status === FoundationalActivityStatus.LOCKED) {
        throw new ConflictException('Locked activities cannot be verified');
      }
      if (
        ([FoundationalActivityStatus.COMPLETED, FoundationalActivityStatus.EXEMPTED] as FoundationalActivityStatus[]).includes(
          instance.status,
        )
      ) {
        throw new ConflictException(`Activity is already ${instance.status}`);
      }
      const latestSubmission = instance.submissions[0] ?? null;
      await this.assertCanVerify(tx, {
        actor,
        enrolmentId,
        submittedByUserId: latestSubmission?.submittedByUserId ?? enrolment.userId ?? null,
        businessOwnerUserId: enrolment.business?.userId ?? enrolment.userId ?? null,
        settings: enrolment.programmeVersion.settings,
      });
      await this.assertCanAddNotes(tx, actor, enrolmentId, input.notes);

      const now = new Date();
      const updated = await tx.foundationalEnrolmentActivity.update({
        where: { id: instance.id },
        data: {
          status: FoundationalActivityStatus.COMPLETED,
          completedAt: now,
          verifiedAt: now,
          verifiedByUserId: actor.userId,
        },
      });
      if (instance.submissions.length > 0) {
        await tx.foundationalActivitySubmission.updateMany({
          where: {
            id: { in: instance.submissions.map((s) => s.id) },
            status: FoundationalSubmissionStatus.SUBMITTED,
          },
          data: {
            status: FoundationalSubmissionStatus.APPROVED,
            reviewedByUserId: actor.userId,
            reviewedAt: now,
            reviewerNotes: input.notes?.trim() || 'Manually verified',
          },
        });
      }
      await tx.foundationalActivityVerification.create({
        data: {
          enrolmentId,
          enrolmentActivityId: instance.id,
          ...(latestSubmission ? { submissionId: latestSubmission.id } : {}),
          verificationMethod: this.resolveVerificationMethod(actor.role),
          decision: FoundationalVerificationDecision.APPROVED,
          verifierUserId: actor.userId,
          verifierRole: String(actor.role),
          notes: input.notes?.trim() || 'Manually verified',
        },
      });
      await tx.foundationalActivityStatusEvent.create({
        data: {
          enrolmentId,
          enrolmentActivityId: instance.id,
          fromStatus: instance.status,
          toStatus: FoundationalActivityStatus.COMPLETED,
          actorUserId: actor.userId,
          actorRole: String(actor.role),
          reason: input.notes?.trim() || 'Manually verified',
        },
      });
      await this.lifecycle.afterActivityTransition(tx, enrolmentId, {
        activityType: instance.activity.activityType,
        actorUserId: actor.userId,
        affectsProgression: instance.activity.affectsProgression,
      });
      await this.notifications.notifyEnrolmentOwner(tx, enrolmentId, {
        eventKey: `activity_manually_verified:${instance.id}`,
        title: 'Activity verified',
        message: `"${instance.activity.title}" has been verified as complete.`,
        activityId: activityId,
        link: `/dashboard/foundational/activities/${activityId}`,
      });
      await this.audit(tx, actor, 'Foundational Activity Verified', instance.id, input.notes ?? 'Manual verification');
      return { success: true, data: updated };
    });
  }

  /**
   * Staff upload/submission of evidence on behalf of the business. Requires an
   * assigned staff member with `canUploadEvidence` (admins bypass assignment).
   */
  async staffSubmitEvidence(
    enrolmentId: string,
    activityId: string,
    actor: VerificationActor,
    input: {
      evidenceUrls?: string[];
      textResponse?: string;
      externalReference?: string;
      attachmentsMeta?: Array<Record<string, unknown>>;
    },
  ) {
    if (!actor?.userId) throw new ForbiddenException('Authentication required');
    const evidenceUrlsRaw = input.evidenceUrls ?? [];
    if (!Array.isArray(evidenceUrlsRaw)) {
      throw new BadRequestException('evidenceUrls must be an array of URLs');
    }
    if (evidenceUrlsRaw.length > 10) {
      throw new BadRequestException('At most 10 evidence files are allowed');
    }
    const evidenceUrls = [
      ...new Set(evidenceUrlsRaw.map((url) => String(url ?? '').trim()).filter(Boolean)),
    ];
    for (const url of evidenceUrls) {
      let valid = false;
      try {
        const parsed = new URL(url);
        valid = (parsed.protocol === 'http:' || parsed.protocol === 'https:') && url.length <= 2048;
      } catch {
        valid = false;
      }
      if (!valid) throw new BadRequestException('evidenceUrls must contain valid http(s) URLs');
    }
    let attachmentsMeta: unknown[] = [];
    if (input.attachmentsMeta !== undefined) {
      if (!Array.isArray(input.attachmentsMeta)) {
        throw new BadRequestException('attachmentsMeta must be an array');
      }
      if (input.attachmentsMeta.length > 20) {
        throw new BadRequestException('At most 20 attachments are allowed');
      }
      attachmentsMeta = input.attachmentsMeta.map((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          throw new BadRequestException('Each attachment must be an object');
        }
        const record = item as Record<string, unknown>;
        const url = typeof record.url === 'string' ? record.url.trim() : '';
        let valid = false;
        try {
          const parsed = new URL(url);
          valid = (parsed.protocol === 'http:' || parsed.protocol === 'https:') && url.length <= 2048;
        } catch {
          valid = false;
        }
        if (!valid) throw new BadRequestException('Each attachment must include a valid http(s) url');
        return {
          url,
          ...(typeof record.name === 'string' ? { name: record.name.slice(0, 255) } : {}),
          ...(typeof record.mime === 'string' ? { mime: record.mime.slice(0, 120) } : {}),
          ...(typeof record.size === 'number' && Number.isFinite(record.size)
            ? { size: record.size }
            : {}),
        };
      });
    }
    const textResponse =
      input.textResponse !== undefined && input.textResponse !== null
        ? String(input.textResponse).trim().slice(0, 5000)
        : null;
    const externalReference =
      input.externalReference !== undefined && input.externalReference !== null
        ? String(input.externalReference).trim().slice(0, 255)
        : null;
    if (evidenceUrls.length === 0 && attachmentsMeta.length === 0 && !textResponse) {
      throw new BadRequestException(
        'Provide at least one evidence file, attachment or explanation',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
        select: { id: true, status: true, programmeName: true },
      });
      if (!enrolment) throw new NotFoundException('Enrolment not found');
      if (
        !([FoundationalEnrolmentStatus.ACTIVE, FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW] as FoundationalEnrolmentStatus[]).includes(
          enrolment.status,
        )
      ) {
        throw new ConflictException(
          `Cannot upload evidence for an enrolment in status ${enrolment.status}`,
        );
      }

      await this.assertCanUploadEvidence(tx, actor, enrolmentId);

      const instance = await tx.foundationalEnrolmentActivity.findUnique({
        where: { enrolmentId_activityId: { enrolmentId, activityId } },
        include: { activity: { select: { id: true, title: true, activityType: true } } },
      });
      if (!instance) throw new NotFoundException('Activity not found in this enrolment');
      if (instance.status === FoundationalActivityStatus.LOCKED) {
        throw new BadRequestException(
          'This activity is locked. Complete the prerequisite activities first.',
        );
      }
      if (
        ([
          FoundationalActivityStatus.COMPLETED,
          FoundationalActivityStatus.EXEMPTED,
          FoundationalActivityStatus.CANCELLED,
        ] as FoundationalActivityStatus[]).includes(instance.status)
      ) {
        throw new ConflictException(`Activity is already ${instance.status}`);
      }
      if (
        ([FoundationalActivityStatus.SUBMITTED, FoundationalActivityStatus.AWAITING_VERIFICATION] as FoundationalActivityStatus[]).includes(
          instance.status,
        )
      ) {
        throw new ConflictException('This activity is already awaiting verification');
      }

      const now = new Date();
      const attemptNumber = instance.attemptCount + 1;
      const submission = await tx.foundationalActivitySubmission.create({
        data: {
          enrolmentId,
          enrolmentActivityId: instance.id,
          attemptNumber,
          status: FoundationalSubmissionStatus.SUBMITTED,
          answers: {} as Prisma.InputJsonValue,
          evidenceUrls,
          attachmentsMeta:
            attachmentsMeta.length > 0
              ? (attachmentsMeta as Prisma.InputJsonValue)
              : undefined,
          textResponse,
          externalReference,
          submittedByUserId: actor.userId,
          submittedAt: now,
        },
      });
      await tx.foundationalEnrolmentActivity.update({
        where: { id: instance.id },
        data: {
          status: FoundationalActivityStatus.AWAITING_VERIFICATION,
          attemptCount: attemptNumber,
          lastSubmissionId: submission.id,
          startedAt: instance.startedAt ?? now,
          submittedAt: now,
          draftAnswers: Prisma.DbNull,
          draftSavedAt: null,
        },
      });
      await tx.foundationalActivityStatusEvent.create({
        data: {
          enrolmentId,
          enrolmentActivityId: instance.id,
          fromStatus: instance.status,
          toStatus: FoundationalActivityStatus.AWAITING_VERIFICATION,
          actorUserId: actor.userId,
          actorRole: String(actor.role),
          reason: 'Evidence uploaded on behalf of business by staff',
          metadata: { submissionId: submission.id, attemptNumber } as Prisma.InputJsonValue,
        },
      });
      await this.notifications.notifyEnrolmentOwner(tx, enrolmentId, {
        eventKey: `staff_evidence_uploaded:${submission.id}`,
        title: 'Evidence added to your activity',
        message: `Evidence was submitted for "${instance.activity.title}" on your behalf and is awaiting verification.`,
        activityId,
        link: `/dashboard/foundational/activities/${activityId}`,
      });
      await this.notifications.notifyStaffForEnrolment(tx, enrolmentId, {
        eventKey: `submission_review_required:${submission.id}`,
        title: 'Foundational submission needs review',
        message: `"${instance.activity.title}" has evidence awaiting verification.`,
        link: `/admin/foundational-programme?tab=reviews&submission=${submission.id}`,
      });
      await this.audit(
        tx,
        actor,
        'Foundational Staff Evidence Uploaded',
        instance.id,
        `Uploaded evidence for "${instance.activity.title}"`,
      );
      return {
        success: true,
        data: {
          submissionId: submission.id,
          activityId,
          status: FoundationalActivityStatus.AWAITING_VERIFICATION,
        },
      };
    });
  }

  async assignStaff(
    enrolmentId: string,
    input: {
      staffUserId: string;
      staffRole?: string;
      canView?: boolean;
      canVerify?: boolean;
      canUploadEvidence?: boolean;
      canAddNotes?: boolean;
    },
    actor: VerificationActor,
  ) {
    const enrolment = await this.prisma.foundationalEnrolment.findUnique({
      where: { id: enrolmentId },
      select: { id: true },
    });
    if (!enrolment) throw new NotFoundException('Enrolment not found');

    const staffUser = await this.prisma.user.findFirst({
      where: { id: input.staffUserId, deletedAt: null },
      select: { id: true, role: true, firstName: true, lastName: true, email: true },
    });
    if (!staffUser) throw new NotFoundException('Staff user not found');
    if (!STAFF_ROLES.includes(staffUser.role)) {
      throw new BadRequestException(
        'Only admin, account manager, agent or consultant users can be assigned',
      );
    }
    const staffRole =
      input.staffRole?.trim() ||
      (staffUser.role === Role.ADMIN
        ? 'ADMIN'
        : staffUser.role === Role.ACCOUNT_MANAGER
          ? 'ACCOUNT_MANAGER'
          : staffUser.role === Role.AGENT
            ? 'AGENT'
            : 'CONSULTANT');

    const assignment = await this.prisma.foundationalStaffAssignment.upsert({
      where: {
        enrolmentId_staffUserId: { enrolmentId, staffUserId: staffUser.id },
      },
      create: {
        enrolmentId,
        staffUserId: staffUser.id,
        staffRole,
        canView: input.canView ?? true,
        canVerify: input.canVerify ?? false,
        canUploadEvidence: input.canUploadEvidence ?? false,
        canAddNotes: input.canAddNotes ?? true,
        assignedByUserId: actor.userId,
      },
      update: {
        staffRole,
        ...(input.canView !== undefined ? { canView: input.canView } : {}),
        ...(input.canVerify !== undefined ? { canVerify: input.canVerify } : {}),
        ...(input.canUploadEvidence !== undefined
          ? { canUploadEvidence: input.canUploadEvidence }
          : {}),
        ...(input.canAddNotes !== undefined ? { canAddNotes: input.canAddNotes } : {}),
      },
    });

    try {
      await this.prisma.auditLog.create({
        data: {
          action: 'Foundational Staff Assigned',
          adminName: actor.name || actor.userId,
          targetType: 'FoundationalEnrolment',
          targetName: enrolmentId,
          details: `Assigned ${staffUser.email} (${staffRole}) to enrolment ${enrolmentId}`,
          category: 'Foundational Access',
        },
      });
    } catch {
      // audit best effort
    }
    return { success: true, data: assignment };
  }

  async removeStaff(
    enrolmentId: string,
    staffUserId: string,
    actor: VerificationActor,
  ) {
    const deleted = await this.prisma.foundationalStaffAssignment.deleteMany({
      where: { enrolmentId, staffUserId },
    });
    if (deleted.count === 0) throw new NotFoundException('Staff assignment not found');
    try {
      await this.prisma.auditLog.create({
        data: {
          action: 'Foundational Staff Removed',
          adminName: actor.name || actor.userId,
          targetType: 'FoundationalEnrolment',
          targetName: enrolmentId,
          details: `Removed staff ${staffUserId} from enrolment ${enrolmentId}`,
          category: 'Foundational Access',
        },
      });
    } catch {
      // audit best effort
    }
    return { success: true, message: 'Staff assignment removed' };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private resolveVerificationMethod(role: Role | string): FoundationalVerificationMethod {
    switch (role) {
      case Role.ADMIN:
        return FoundationalVerificationMethod.ADMIN;
      case Role.ACCOUNT_MANAGER:
        return FoundationalVerificationMethod.ACCOUNT_MANAGER;
      case Role.AGENT:
        return FoundationalVerificationMethod.AGENT;
      default:
        return FoundationalVerificationMethod.ADMIN;
    }
  }

  private async assertCanUploadEvidence(
    tx: Prisma.TransactionClient,
    actor: VerificationActor,
    enrolmentId: string,
  ): Promise<void> {
    if (!actor?.userId) throw new ForbiddenException('Authentication required');
    if (actor.role === Role.ADMIN) return;
    if (!STAFF_ROLES.includes(String(actor.role))) {
      throw new ForbiddenException('You do not have permission to upload evidence');
    }
    const assignment = await tx.foundationalStaffAssignment.findUnique({
      where: {
        enrolmentId_staffUserId: { enrolmentId, staffUserId: actor.userId },
      },
      select: { canView: true, canUploadEvidence: true },
    });
    if (!assignment || !assignment.canView || !assignment.canUploadEvidence) {
      throw new ForbiddenException(
        'You do not have permission to upload evidence for this enrolment',
      );
    }
  }

  private async assertCanAddNotes(
    tx: Prisma.TransactionClient,
    actor: VerificationActor,
    enrolmentId: string,
    notes?: string | null,
  ): Promise<void> {
    if (!notes || !notes.trim()) return;
    if (actor.role === Role.ADMIN) return;
    if (!actor?.userId) throw new ForbiddenException('Authentication required');
    const assignment = await tx.foundationalStaffAssignment.findUnique({
      where: {
        enrolmentId_staffUserId: { enrolmentId, staffUserId: actor.userId },
      },
      select: { canAddNotes: true },
    });
    if (!assignment || !assignment.canAddNotes) {
      throw new ForbiddenException(
        'You do not have permission to add notes to this enrolment',
      );
    }
  }

  private async assertCanVerify(
    tx: Prisma.TransactionClient,
    input: {
      actor: VerificationActor;
      enrolmentId: string;
      submittedByUserId: string | null;
      businessOwnerUserId?: string | null;
      settings: unknown;
    },
  ): Promise<void> {
    const { actor } = input;
    if (!actor?.userId) throw new ForbiddenException('Authentication required');

    if (actor.role === Role.ADMIN) {
      // Admin has all permissions except independent approval.
    } else {
      if (!STAFF_ROLES.includes(String(actor.role))) {
        throw new ForbiddenException('You do not have permission to verify submissions');
      }
      const assignment = await tx.foundationalStaffAssignment.findUnique({
        where: {
          enrolmentId_staffUserId: {
            enrolmentId: input.enrolmentId,
            staffUserId: actor.userId,
          },
        },
        select: { canVerify: true, canView: true },
      });
      if (!assignment || !assignment.canVerify || !assignment.canView) {
        throw new ForbiddenException(
          'You are not assigned to verify this enrolment',
        );
      }
    }

    const settings = mergeVersionSettings(input.settings);
    if (settings.requireIndependentApproval) {
      if (input.submittedByUserId && input.submittedByUserId === actor.userId) {
        throw new ForbiddenException('You cannot verify your own submission');
      }
      if (input.businessOwnerUserId && input.businessOwnerUserId === actor.userId) {
        throw new ForbiddenException('You cannot verify activities for your own business');
      }
    }
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actor: VerificationActor,
    action: string,
    targetName: string,
    details: string,
  ) {
    try {
      await tx.auditLog.create({
        data: {
          action,
          adminName: actor.name || actor.userId,
          targetType: 'FoundationalActivitySubmission',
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
