import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  FoundationalActivityStatus,
  FoundationalActivityType,
  FoundationalCompletionMethod,
  FoundationalEnrolmentStatus,
  FoundationalQuestionType,
  FoundationalVerificationDecision,
  FoundationalVerificationMethod,
  Prisma,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { mergeVersionSettings } from '../foundational.constants';
import { FoundationalAssessmentService } from './foundational-assessment.service';
import { FoundationalContextService } from './foundational-context.service';
import { FoundationalLifecycleService } from './foundational-lifecycle.service';
import { FoundationalNotificationService } from './foundational-notification.service';
import {
  calculateProgress,
  ProgressActivityRow,
} from './foundational-progress.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DRAFT_BYTES = 200_000;
const MAX_ANSWER_STRING = 20_000;
const MAX_EVIDENCE_FILES = 10;
const MAX_ATTACHMENTS = 20;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isEmptyAnswer(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

@Injectable()
export class FoundationalActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: FoundationalContextService,
    private readonly assessment: FoundationalAssessmentService,
    private readonly lifecycle: FoundationalLifecycleService,
    private readonly notifications: FoundationalNotificationService,
  ) {}

  // ─── Business-facing reads ────────────────────────────────────────────────

  async getMyEnrolmentOverview(userId: string) {
    const business = await this.resolveBusiness(userId);
    const enrolment = await this.loadLatestEnrolment(business.businessId);
    if (!enrolment) return { success: true, data: null };

    const rows = await this.prisma.foundationalEnrolmentActivity.findMany({
      where: { enrolmentId: enrolment.id },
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
              },
            },
          },
        },
      },
    });
    const settings = mergeVersionSettings(enrolment.programmeVersion.settings);
    const summary = calculateProgress(
      rows as ProgressActivityRow[],
      settings.progressMode,
    );
    const now = Date.now();
    const referenceNow =
      enrolment.status === FoundationalEnrolmentStatus.PAUSED && enrolment.pausedAt
        ? enrolment.pausedAt.getTime()
        : now;
    const recommendationsCount = await this.prisma.foundationalProgressionResult.count({
      where: {
        enrolmentId: enrolment.id,
        status: {
          in: ['GENERATED', 'APPROVED', 'CONVERTED'],
        },
      },
    });

    return {
      success: true,
      data: {
        id: enrolment.id,
        status: enrolment.status,
        paymentStatus: enrolment.paymentStatus,
        programmeId: enrolment.programmeId,
        programmeName: enrolment.programmeName,
        programmeVersionNumber: enrolment.programmeVersionNumber,
        programmeSlug: enrolment.programme.slug,
        durationDays: enrolment.durationDays,
        price: enrolment.price,
        currency: enrolment.currency,
        entrySource: enrolment.entrySource,
        startsAt: enrolment.startsAt,
        endsAt: enrolment.endsAt,
        completedAt: enrolment.completedAt,
        earlyCompletion: enrolment.earlyCompletion,
        earlyCompletionAt: enrolment.earlyCompletionAt,
        pausedAt: enrolment.pausedAt,
        extendedByDays: enrolment.extendedByDays,
        finalReviewRequired: enrolment.finalReviewRequired,
        finalReviewStatus: enrolment.finalReviewStatus,
        progressPercent: summary.progressPercent,
        mandatoryTotal: summary.mandatoryTotal,
        mandatoryCompleted: summary.mandatoryCompleted,
        activitiesCompleted: summary.activitiesCompleted,
        totalActivities: summary.totalActivities,
        optionalTotal: summary.optionalTotal,
        optionalCompleted: summary.optionalCompleted,
        sections: summary.sections,
        nextActivity: summary.nextActivity,
        daysRemaining:
          enrolment.endsAt !== null
            ? Math.max(0, Math.ceil((enrolment.endsAt.getTime() - referenceNow) / DAY_MS))
            : null,
        isEditable: enrolment.status === FoundationalEnrolmentStatus.ACTIVE,
        readOnly: enrolment.status !== FoundationalEnrolmentStatus.ACTIVE,
        allowParticipantPause: settings.allowParticipantPause,
        allowSelfWithdraw: settings.allowSelfWithdraw,
        recommendationsReady: recommendationsCount > 0,
        recommendationsCount,
        canReEnrol:
          ((enrolment.status === FoundationalEnrolmentStatus.EXPIRED ||
            enrolment.status === FoundationalEnrolmentStatus.WITHDRAWN) &&
            settings.allowReEnrolment) ||
          (enrolment.status === FoundationalEnrolmentStatus.COMPLETED &&
            settings.allowRepeatAfterCompletion),
      },
    };
  }

  async listMyActivities(userId: string) {
    const business = await this.resolveBusiness(userId);
    const enrolment = await this.loadLatestEnrolment(business.businessId);
    if (!enrolment) return { success: true, data: null };

    const rows = await this.prisma.foundationalEnrolmentActivity.findMany({
      where: { enrolmentId: enrolment.id },
      orderBy: [{ activity: { sortOrder: 'asc' } }],
      select: {
        id: true,
        activityId: true,
        status: true,
        dueAt: true,
        startedAt: true,
        submittedAt: true,
        completedAt: true,
        score: true,
        maxScore: true,
        attemptCount: true,
        exemptReason: true,
        activity: {
          select: {
            id: true,
            activityKey: true,
            title: true,
            description: true,
            activityType: true,
            deliveryLocation: true,
            sortOrder: true,
            isMandatory: true,
            isActive: true,
            dueOffsetDays: true,
            estimatedMinutes: true,
            points: true,
            sectionId: true,
            section: {
              select: {
                id: true,
                sectionKey: true,
                title: true,
                description: true,
                sortOrder: true,
                isMandatory: true,
                isActive: true,
              },
            },
          },
        },
      },
    });

    const settings = mergeVersionSettings(enrolment.programmeVersion.settings);
    const summary = calculateProgress(
      rows as unknown as ProgressActivityRow[],
      settings.progressMode,
    );
    const sectionProgress = new Map(
      summary.sections.map((section) => [section.sectionKey, section]),
    );
    const sectionMap = new Map<
      string,
      {
        id: string;
        sectionKey: string;
        title: string;
        description: string | null;
        sortOrder: number;
        isMandatory: boolean;
        activities: Array<Record<string, unknown>>;
      }
    >();

    for (const row of rows) {
      const section = row.activity.section;
      if (!section || !section.isActive) continue;
      let entry = sectionMap.get(section.sectionKey);
      if (!entry) {
        entry = {
          id: section.id,
          sectionKey: section.sectionKey,
          title: section.title,
          description: section.description,
          sortOrder: section.sortOrder,
          isMandatory: section.isMandatory,
          activities: [],
        };
        sectionMap.set(section.sectionKey, entry);
      }
      entry.activities.push({
        activityId: row.activityId,
        enrolmentActivityId: row.id,
        activityKey: row.activity.activityKey,
        title: row.activity.title,
        description: row.activity.description,
        activityType: row.activity.activityType,
        deliveryLocation: row.activity.deliveryLocation,
        isMandatory: row.activity.isMandatory,
        dueOffsetDays: row.activity.dueOffsetDays,
        estimatedMinutes: row.activity.estimatedMinutes,
        sortOrder: row.activity.sortOrder,
        status: row.status,
        dueAt: row.dueAt,
        startedAt: row.startedAt,
        submittedAt: row.submittedAt,
        completedAt: row.completedAt,
        score: row.score,
        maxScore: row.maxScore,
        attemptCount: row.attemptCount,
        exemptReason: row.exemptReason,
      });
    }

    return {
      success: true,
      data: {
        enrolmentId: enrolment.id,
        enrolmentStatus: enrolment.status,
        programmeName: enrolment.programmeName,
        isEditable: enrolment.status === FoundationalEnrolmentStatus.ACTIVE,
        progressPercent: summary.progressPercent,
        sections: [...sectionMap.values()]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((section) => {
            const progress = sectionProgress.get(section.sectionKey);
            return {
              ...section,
              activities: section.activities.sort(
                (a, b) => Number(a.sortOrder) - Number(b.sortOrder),
              ),
              progressStatus: progress?.status ?? 'NOT_STARTED',
              progressPercent: progress?.progressPercent ?? 0,
              mandatoryTotal: progress?.mandatoryTotal ?? 0,
              mandatoryCompleted: progress?.mandatoryCompleted ?? 0,
            };
          }),
      },
    };
  }

  async getActivityDetail(userId: string, activityId: string) {
    const business = await this.resolveBusiness(userId);
    const enrolment = await this.loadLatestEnrolment(business.businessId);
    if (!enrolment) throw new NotFoundException('No programme enrolment found');

    const instance = await this.prisma.foundationalEnrolmentActivity.findUnique({
      where: {
        enrolmentId_activityId: { enrolmentId: enrolment.id, activityId },
      },
      include: {
        activity: {
          include: {
            section: {
              select: {
                id: true,
                sectionKey: true,
                title: true,
                description: true,
                sortOrder: true,
                isMandatory: true,
              },
            },
            questions: {
              orderBy: { sortOrder: 'asc' },
              include: {
                options: { orderBy: { sortOrder: 'asc' } },
                conditions: true,
              },
            },
          },
        },
        submissions: {
          orderBy: { attemptNumber: 'desc' },
          take: 1,
        },
      },
    });
    if (!instance) throw new NotFoundException('Activity not found in this enrolment');

    const facts = await this.context.buildFacts(
      this.prisma as unknown as Prisma.TransactionClient,
      enrolment.id,
    );
    const latestSubmission = instance.submissions[0] ?? null;
    const draft = isPlainObject(instance.draftAnswers)
      ? (instance.draftAnswers as Record<string, unknown>)
      : {};
    const contextAnswers =
      Object.keys(draft).length > 0
        ? draft
        : isPlainObject(latestSubmission?.answers)
          ? (latestSubmission!.answers as Record<string, unknown>)
          : {};
    const mergedFacts = this.context.overlayAnswers(facts, {
      activityKey: instance.activity.activityKey,
      answers: contextAnswers,
    });

    const questions = instance.activity.questions.map((question) => {
      const evaluation = this.context.evaluateQuestionConditions(
        question.conditions.map((condition) => ({
          logic: condition.logic,
          effect: condition.effect,
        })),
        mergedFacts,
      );
      return {
        id: question.id,
        questionKey: question.questionKey,
        label: question.label,
        helpText: question.helpText,
        placeholder: question.placeholder,
        questionType: question.questionType,
        isRequired: question.isRequired,
        visible: evaluation.visible,
        requiredEffective:
          evaluation.visible && (question.isRequired || evaluation.explicitlyRequired),
        validation: question.validation,
        sortOrder: question.sortOrder,
        options: question.options.map((option) => ({
          id: option.id,
          label: option.label,
          value: option.value,
          sortOrder: option.sortOrder,
        })),
      };
    });

    const isActive = enrolment.status === FoundationalEnrolmentStatus.ACTIVE;
    const status = instance.status;
    const deadlinePassed = Boolean(instance.dueAt && instance.dueAt.getTime() < Date.now());
    const lateBlocked = deadlinePassed && !instance.activity.allowLateSubmission;
    const editableStatus = ([
      FoundationalActivityStatus.AVAILABLE,
      FoundationalActivityStatus.IN_PROGRESS,
      FoundationalActivityStatus.OVERDUE,
      FoundationalActivityStatus.CHANGES_REQUESTED,
      FoundationalActivityStatus.REJECTED,
    ] as FoundationalActivityStatus[]).includes(status);
    const config = isPlainObject(instance.activity.config)
      ? instance.activity.config
      : {};
    const externalUrl =
      (typeof config.externalUrl === 'string' && config.externalUrl) ||
      (typeof config.url === 'string' && config.url) ||
      null;

    const allowedActions = {
      canStart:
        isActive &&
        ([FoundationalActivityStatus.AVAILABLE, FoundationalActivityStatus.OVERDUE] as FoundationalActivityStatus[]).includes(
          status,
        ),
      canSaveDraft: isActive && editableStatus && !lateBlocked,
      canSubmit: isActive && editableStatus && !lateBlocked,
      canLaunchExternal: Boolean(isActive && editableStatus && externalUrl),
      canUploadEvidence: isActive && editableStatus && !lateBlocked,
    };

    return {
      success: true,
      data: {
        enrolment: {
          id: enrolment.id,
          status: enrolment.status,
          programmeName: enrolment.programmeName,
          endsAt: enrolment.endsAt,
          pausedAt: enrolment.pausedAt,
          finalReviewStatus: enrolment.finalReviewStatus,
        },
        activity: {
          id: instance.activity.id,
          activityKey: instance.activity.activityKey,
          title: instance.activity.title,
          description: instance.activity.description,
          instructions: instance.activity.instructions,
          activityType: instance.activity.activityType,
          deliveryLocation: instance.activity.deliveryLocation,
          isMandatory: instance.activity.isMandatory,
          dueOffsetDays: instance.activity.dueOffsetDays,
          estimatedMinutes: instance.activity.estimatedMinutes,
          allowLateSubmission: instance.activity.allowLateSubmission,
          points: instance.activity.points,
          completionMethod: instance.activity.completionMethod,
          verificationMethod: instance.activity.verificationMethod,
          requiresReview: instance.activity.requiresReview,
          config: instance.activity.config,
          assessmentConfig: instance.activity.assessmentConfig,
          section: instance.activity.section,
        },
        progress: {
          status: instance.status,
          dueAt: instance.dueAt,
          startedAt: instance.startedAt,
          submittedAt: instance.submittedAt,
          completedAt: instance.completedAt,
          verifiedAt: instance.verifiedAt,
          attemptCount: instance.attemptCount,
          score: instance.score,
          maxScore: instance.maxScore,
          exemptReason: instance.exemptReason,
          draftSavedAt: instance.draftSavedAt,
        },
        questions,
        draftAnswers: draft,
        latestSubmission: latestSubmission
          ? {
              id: latestSubmission.id,
              attemptNumber: latestSubmission.attemptNumber,
              status: latestSubmission.status,
              answers: latestSubmission.answers,
              evidenceUrls: latestSubmission.evidenceUrls,
              attachmentsMeta: latestSubmission.attachmentsMeta,
              textResponse: latestSubmission.textResponse,
              externalReference: latestSubmission.externalReference,
              submittedAt: latestSubmission.submittedAt,
              reviewedAt: latestSubmission.reviewedAt,
              reviewerNotes: latestSubmission.reviewerNotes,
              score: latestSubmission.score,
            }
          : null,
        allowedActions,
        isLocked: status === FoundationalActivityStatus.LOCKED,
      },
    };
  }

  // ─── Business-facing actions ──────────────────────────────────────────────

  async startActivity(userId: string, activityId: string) {
    return this.prisma.$transaction(async (tx) => {
      const { enrolment, instance } = await this.loadActiveActivity(
        tx,
        userId,
        activityId,
      );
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
          FoundationalActivityStatus.AWAITING_VERIFICATION,
          FoundationalActivityStatus.SUBMITTED,
        ] as FoundationalActivityStatus[]).includes(instance.status)
      ) {
        return { success: true, data: { id: instance.id, status: instance.status } };
      }
      if (instance.status === FoundationalActivityStatus.IN_PROGRESS) {
        return { success: true, data: { id: instance.id, status: instance.status } };
      }
      const now = new Date();
      const updated = await tx.foundationalEnrolmentActivity.update({
        where: { id: instance.id },
        data: {
          status: FoundationalActivityStatus.IN_PROGRESS,
          startedAt: instance.startedAt ?? now,
        },
      });
      await tx.foundationalActivityStatusEvent.create({
        data: {
          enrolmentId: enrolment.id,
          enrolmentActivityId: instance.id,
          fromStatus: instance.status,
          toStatus: FoundationalActivityStatus.IN_PROGRESS,
          actorUserId: userId,
          actorRole: 'BUSINESS',
          reason: 'Activity started',
        },
      });
      return { success: true, data: updated };
    });
  }

  async saveDraft(
    userId: string,
    activityId: string,
    answersInput: unknown,
  ) {
    if (!isPlainObject(answersInput)) {
      throw new BadRequestException('Draft answers must be an object keyed by question');
    }
    const serialised = JSON.stringify(answersInput);
    if (serialised.length > MAX_DRAFT_BYTES) {
      throw new BadRequestException('Draft is too large');
    }
    for (const [key, value] of Object.entries(answersInput)) {
      if (key.length > 100) throw new BadRequestException('Invalid draft answer key');
      if (typeof value === 'string' && value.length > MAX_ANSWER_STRING) {
        throw new BadRequestException(`Draft answer "${key}" is too long`);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const { enrolment, instance } = await this.loadActiveActivity(
        tx,
        userId,
        activityId,
      );
      if (instance.status === FoundationalActivityStatus.LOCKED) {
        throw new BadRequestException(
          'This activity is locked. Complete the prerequisite activities first.',
        );
      }
      const editableStatus: FoundationalActivityStatus[] = [
        FoundationalActivityStatus.AVAILABLE,
        FoundationalActivityStatus.IN_PROGRESS,
        FoundationalActivityStatus.OVERDUE,
        FoundationalActivityStatus.CHANGES_REQUESTED,
        FoundationalActivityStatus.REJECTED,
      ];
      if (!editableStatus.includes(instance.status)) {
        throw new ConflictException(
          `Cannot save a draft while activity is ${instance.status}`,
        );
      }

      const questionKeys = new Set(
        instance.activity.questions.map((question) => question.questionKey),
      );
      const filtered: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(answersInput)) {
        if (questionKeys.has(key)) filtered[key] = value;
      }

      const now = new Date();
      const nextStatus =
        instance.status === FoundationalActivityStatus.AVAILABLE ||
        instance.status === FoundationalActivityStatus.OVERDUE
          ? FoundationalActivityStatus.IN_PROGRESS
          : instance.status;
      const updated = await tx.foundationalEnrolmentActivity.update({
        where: { id: instance.id },
        data: {
          draftAnswers: filtered as Prisma.InputJsonValue,
          draftSavedAt: now,
          ...(nextStatus !== instance.status
            ? { status: nextStatus, startedAt: instance.startedAt ?? now }
            : {}),
        },
      });
      if (nextStatus !== instance.status) {
        await tx.foundationalActivityStatusEvent.create({
          data: {
            enrolmentId: enrolment.id,
            enrolmentActivityId: instance.id,
            fromStatus: instance.status,
            toStatus: nextStatus,
            actorUserId: userId,
            actorRole: 'BUSINESS',
            reason: 'Draft saved',
          },
        });
      }
      return {
        success: true,
        data: {
          activityId,
          status: updated.status,
          draftSavedAt: updated.draftSavedAt,
          savedKeys: Object.keys(filtered),
        },
      };
    });
  }

  async submitActivity(
    userId: string,
    activityId: string,
    payload: {
      answers?: Record<string, unknown>;
      evidenceUrls?: string[];
      textResponse?: string;
      externalReference?: string;
      attachmentsMeta?: unknown[];
    },
  ) {
    return this.processSubmit(userId, activityId, payload, { requireEvidence: false });
  }

  async attachEvidenceAndSubmit(
    userId: string,
    activityId: string,
    payload: {
      evidenceUrls?: string[];
      textResponse?: string;
      externalReference?: string;
      attachmentsMeta?: unknown[];
      answers?: Record<string, unknown>;
    },
  ) {
    if (
      isEmptyAnswer(payload.evidenceUrls) &&
      isEmptyAnswer(payload.attachmentsMeta) &&
      isEmptyAnswer(payload.textResponse)
    ) {
      throw new BadRequestException(
        'Provide at least one evidence file, attachment or explanation',
      );
    }
    return this.processSubmit(userId, activityId, payload, { requireEvidence: true });
  }

  private async processSubmit(
    userId: string,
    activityId: string,
    payload: {
      answers?: Record<string, unknown>;
      evidenceUrls?: string[];
      textResponse?: string;
      externalReference?: string;
      attachmentsMeta?: unknown[];
    },
    options: { requireEvidence: boolean },
  ) {
    const rawAnswers = payload.answers ?? {};
    if (!isPlainObject(rawAnswers)) {
      throw new BadRequestException('Answers must be an object keyed by question');
    }

    const evidenceUrlsRaw = payload.evidenceUrls ?? [];
    if (!Array.isArray(evidenceUrlsRaw)) {
      throw new BadRequestException('evidenceUrls must be an array of URLs');
    }
    if (evidenceUrlsRaw.length > MAX_EVIDENCE_FILES) {
      throw new BadRequestException(`At most ${MAX_EVIDENCE_FILES} evidence files are allowed`);
    }
    const evidenceUrls = [...new Set(evidenceUrlsRaw.map((url) => String(url ?? '').trim()).filter(Boolean))];
    for (const url of evidenceUrls) {
      if (url.length > 2048 || !isValidHttpUrl(url)) {
        throw new BadRequestException('evidenceUrls must contain valid http(s) URLs');
      }
    }

    let attachmentsMeta: unknown[] = [];
    if (payload.attachmentsMeta !== undefined) {
      if (!Array.isArray(payload.attachmentsMeta)) {
        throw new BadRequestException('attachmentsMeta must be an array');
      }
      if (payload.attachmentsMeta.length > MAX_ATTACHMENTS) {
        throw new BadRequestException(`At most ${MAX_ATTACHMENTS} attachments are allowed`);
      }
      attachmentsMeta = payload.attachmentsMeta.map((item) => {
        if (!isPlainObject(item)) {
          throw new BadRequestException('Each attachment must be an object');
        }
        const url = typeof item.url === 'string' ? item.url.trim() : '';
        if (!url || !isValidHttpUrl(url)) {
          throw new BadRequestException('Each attachment must include a valid http(s) url');
        }
        const meta: Record<string, unknown> = {
          url,
          ...(typeof item.name === 'string' ? { name: item.name.slice(0, 255) } : {}),
          ...(typeof item.mime === 'string' ? { mime: item.mime.slice(0, 120) } : {}),
          ...(typeof item.size === 'number' && Number.isFinite(item.size)
            ? { size: item.size }
            : {}),
          ...(typeof item.uploadedAt === 'string'
            ? { uploadedAt: item.uploadedAt.slice(0, 40) }
            : {}),
        };
        return meta;
      });
    }

    const textResponse =
      payload.textResponse !== undefined && payload.textResponse !== null
        ? String(payload.textResponse).trim().slice(0, 5000)
        : null;
    const externalReference =
      payload.externalReference !== undefined && payload.externalReference !== null
        ? String(payload.externalReference).trim().slice(0, 255)
        : null;

    return this.prisma.$transaction(async (tx) => {
      const { enrolment, instance } = await this.loadActiveActivity(
        tx,
        userId,
        activityId,
      );
      const activity = instance.activity;
      const config = isPlainObject(activity.config) ? activity.config : {};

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
        throw new ConflictException('This submission is already awaiting verification');
      }
      if (
        instance.status === FoundationalActivityStatus.REJECTED &&
        config.allowResubmission === false
      ) {
        throw new ConflictException('Resubmission is not allowed for this activity');
      }
      const allowedStatuses: FoundationalActivityStatus[] = [
        FoundationalActivityStatus.AVAILABLE,
        FoundationalActivityStatus.IN_PROGRESS,
        FoundationalActivityStatus.OVERDUE,
        FoundationalActivityStatus.CHANGES_REQUESTED,
        FoundationalActivityStatus.REJECTED,
      ];
      if (!allowedStatuses.includes(instance.status)) {
        throw new ConflictException(`Cannot submit while activity is ${instance.status}`);
      }
      if (instance.dueAt && instance.dueAt.getTime() < Date.now() && !activity.allowLateSubmission) {
        throw new ForbiddenException(
          'The deadline for this activity has passed and late submission is not allowed',
        );
      }
      const maxAttempts =
        typeof config.maxAttempts === 'number' && config.maxAttempts > 0
          ? Math.floor(config.maxAttempts)
          : null;
      if (maxAttempts !== null && instance.attemptCount >= maxAttempts) {
        throw new ConflictException('Maximum submission attempts reached for this activity');
      }

      // Evaluate question visibility against stored facts + current answers.
      const facts = await this.context.buildFacts(tx, enrolment.id);
      const evaluationFacts = this.context.overlayAnswers(facts, {
        activityKey: activity.activityKey,
        answers: rawAnswers,
      });

      const filteredAnswers: Record<string, unknown> = {};
      const errors: string[] = [];
      for (const question of activity.questions) {
        const conditionEval = this.context.evaluateQuestionConditions(
          question.conditions.map((condition) => ({
            logic: condition.logic,
            effect: condition.effect,
          })),
          evaluationFacts,
        );
        if (!conditionEval.visible) continue;
        const required = question.isRequired || conditionEval.explicitlyRequired;
        const provided = Object.prototype.hasOwnProperty.call(
          rawAnswers,
          question.questionKey,
        );
        const value = provided ? rawAnswers[question.questionKey] : undefined;
        if (isEmptyAnswer(value)) {
          if (required) {
            errors.push(`${question.questionKey}: ${question.label} is required`);
          }
          continue;
        }
        const validationError = this.validateAnswer(question, value);
        if (validationError) {
          errors.push(`${question.questionKey}: ${validationError}`);
          continue;
        }
        filteredAnswers[question.questionKey] = value;
      }
      if (errors.length > 0) {
        throw new BadRequestException(errors);
      }

      const evidenceRequired =
        options.requireEvidence ||
        activity.completionMethod === FoundationalCompletionMethod.EVIDENCE ||
        config.evidenceRequired === true;
      if (
        evidenceRequired &&
        evidenceUrls.length === 0 &&
        attachmentsMeta.length === 0 &&
        !textResponse
      ) {
        throw new BadRequestException(
          'Evidence is required for this activity — upload at least one file or provide a written explanation',
        );
      }

      const isAssessmentType = ([
        FoundationalActivityType.QUIZ,
        FoundationalActivityType.ASSESSMENT,
        FoundationalActivityType.FINAL_ASSESSMENT,
      ] as FoundationalActivityType[]).includes(activity.activityType);
      const scoreResult = isAssessmentType
        ? this.assessment.scoreActivity(
            {
              activityType: activity.activityType,
              config: activity.config,
              assessmentConfig: activity.assessmentConfig,
              questions: activity.questions.map((question) => ({
                questionKey: question.questionKey,
                questionType: question.questionType,
                scoring: question.scoring,
                options: question.options.map((option) => ({
                  value: option.value,
                  score: option.score,
                })),
              })),
            },
            filteredAnswers,
          )
        : null;

      const quizFailed = Boolean(scoreResult && scoreResult.passed === false);
      const autoComplete =
        !activity.requiresReview &&
        activity.completionMethod === FoundationalCompletionMethod.AUTO &&
        activity.verificationMethod === FoundationalVerificationMethod.AUTO &&
        activity.activityType !== FoundationalActivityType.REVIEW_ACTIVITY;
      const attemptNumber = instance.attemptCount + 1;
      const now = new Date();
      const submissionStatus = quizFailed
        ? 'CHANGES_REQUESTED'
        : autoComplete
          ? 'APPROVED'
          : 'SUBMITTED';
      const feedback = quizFailed && scoreResult
        ? `Score ${scoreResult.percent}% is below the pass mark of ${scoreResult.passScore}%`
        : null;

      const submission = await tx.foundationalActivitySubmission.create({
        data: {
          enrolmentId: enrolment.id,
          enrolmentActivityId: instance.id,
          attemptNumber,
          status: submissionStatus,
          answers: filteredAnswers as Prisma.InputJsonValue,
          evidenceUrls,
          attachmentsMeta:
            attachmentsMeta.length > 0
              ? (attachmentsMeta as Prisma.InputJsonValue)
              : undefined,
          textResponse,
          externalReference,
          submittedByUserId: userId,
          submittedAt: now,
          ...(submissionStatus === 'APPROVED'
            ? { reviewedAt: now, reviewerNotes: null }
            : {}),
          ...(quizFailed
            ? { reviewedAt: now, reviewerNotes: feedback }
            : {}),
          score: scoreResult ? scoreResult.totalScore : null,
        },
      });

      let assessmentResultId: string | null = null;
      if (scoreResult && isAssessmentType) {
        const createdResult = await tx.foundationalAssessmentResult.create({
          data: {
            enrolmentId: enrolment.id,
            activityId: activity.id,
            submissionId: submission.id,
            totalScore: scoreResult.totalScore,
            maxScore: scoreResult.maxScore,
            categoriesJson: scoreResult.categories as unknown as Prisma.InputJsonValue,
            resultCategory: scoreResult.resultCategory,
          },
          select: { id: true },
        });
        assessmentResultId = createdResult.id;
      }

      const nextStatus = quizFailed
        ? FoundationalActivityStatus.CHANGES_REQUESTED
        : autoComplete
          ? FoundationalActivityStatus.COMPLETED
          : FoundationalActivityStatus.AWAITING_VERIFICATION;

      const updated = await tx.foundationalEnrolmentActivity.updateMany({
        where: { id: instance.id, status: instance.status },
        data: {
          status: nextStatus,
          attemptCount: attemptNumber,
          lastSubmissionId: submission.id,
          submittedAt: now,
          ...(scoreResult
            ? {
                score: scoreResult.totalScore,
                maxScore: scoreResult.maxScore,
              }
            : {}),
          ...(nextStatus === FoundationalActivityStatus.COMPLETED
            ? {
                completedAt: now,
                verifiedAt: now,
                draftAnswers: Prisma.DbNull,
                draftSavedAt: null,
              }
            : {
                draftAnswers: Prisma.DbNull,
                draftSavedAt: null,
              }),
        },
      });
      if (updated.count === 0) {
        throw new ConflictException('Activity state changed — please refresh and try again');
      }

      await tx.foundationalActivityStatusEvent.create({
        data: {
          enrolmentId: enrolment.id,
          enrolmentActivityId: instance.id,
          fromStatus: instance.status,
          toStatus: nextStatus,
          actorUserId: userId,
          actorRole: 'BUSINESS',
          reason: quizFailed
            ? feedback ?? 'Submission needs another attempt'
            : autoComplete
              ? 'Submitted and auto-completed'
              : 'Submitted and awaiting verification',
          metadata: {
            submissionId: submission.id,
            attemptNumber,
            ...(assessmentResultId ? { assessmentResultId } : {}),
          } as Prisma.InputJsonValue,
        },
      });

      if (quizFailed) {
        await tx.foundationalActivityVerification.create({
          data: {
            enrolmentId: enrolment.id,
            enrolmentActivityId: instance.id,
            submissionId: submission.id,
            verificationMethod: FoundationalVerificationMethod.AUTO,
            decision: FoundationalVerificationDecision.CHANGES_REQUESTED,
            verifierRole: 'SYSTEM',
            notes: feedback,
          },
        });
        await this.notifications.notifyEnrolmentOwner(tx, enrolment.id, {
          eventKey: `quiz_attempt_failed:${submission.id}`,
          title: 'Quiz attempt needs another try',
          message: feedback ?? 'Your quiz score was below the pass mark. You can try again.',
          activityId: activity.id,
          link: `/dashboard/foundational/activities/${activity.id}`,
        });
      } else if (autoComplete) {
        await tx.foundationalActivityVerification.create({
          data: {
            enrolmentId: enrolment.id,
            enrolmentActivityId: instance.id,
            submissionId: submission.id,
            verificationMethod: FoundationalVerificationMethod.AUTO,
            decision: FoundationalVerificationDecision.APPROVED,
            verifierRole: 'SYSTEM',
            notes: 'Automatically verified on submission',
          },
        });
        await this.lifecycle.afterActivityTransition(tx, enrolment.id, {
          activityType: activity.activityType,
          actorUserId: userId,
          affectsProgression: activity.affectsProgression,
        });
      } else {
        await this.notifications.notifyEnrolmentOwner(tx, enrolment.id, {
          eventKey: `submission_received:${submission.id}`,
          title: 'Submission received',
          message: `Your submission for "${activity.title}" is awaiting verification.`,
          activityId: activity.id,
          link: `/dashboard/foundational/activities/${activity.id}`,
        });
        await this.notifications.notifyStaffForEnrolment(tx, enrolment.id, {
          eventKey: `submission_review_required:${submission.id}`,
          title: 'Foundational submission needs review',
          message: `"${activity.title}" was submitted and is awaiting verification.`,
          link: `/admin/foundational-programme?tab=reviews&submission=${submission.id}`,
        });
      }

      return {
        success: true,
        data: {
          status: nextStatus,
          submissionId: submission.id,
          attemptNumber,
          passed: scoreResult ? scoreResult.passed : true,
          ...(scoreResult
            ? {
                score: scoreResult.totalScore,
                maxScore: scoreResult.maxScore,
                percent: scoreResult.percent,
                resultCategory: scoreResult.resultCategory,
              }
            : {}),
          awaitingReview: nextStatus === FoundationalActivityStatus.AWAITING_VERIFICATION,
          feedback: feedback ?? undefined,
        },
      };
    });
  }

  async launchExternalActivity(userId: string, activityId: string) {
    return this.prisma.$transaction(async (tx) => {
      const { enrolment, instance } = await this.loadActiveActivity(
        tx,
        userId,
        activityId,
      );
      if (
        ([
          FoundationalActivityStatus.LOCKED,
          FoundationalActivityStatus.COMPLETED,
          FoundationalActivityStatus.EXEMPTED,
          FoundationalActivityStatus.CANCELLED,
          FoundationalActivityStatus.SUBMITTED,
          FoundationalActivityStatus.AWAITING_VERIFICATION,
        ] as FoundationalActivityStatus[]).includes(instance.status)
      ) {
        throw new ConflictException(
          `Cannot launch external activity while status is ${instance.status}`,
        );
      }
      const config = isPlainObject(instance.activity.config)
        ? instance.activity.config
        : {};
      const rawUrl =
        (typeof config.externalUrl === 'string' && config.externalUrl) ||
        (typeof config.url === 'string' && config.url) ||
        (typeof config.externalLink === 'string' && config.externalLink) ||
        null;
      if (!rawUrl || !isValidHttpUrl(rawUrl)) {
        throw new BadRequestException('This activity does not have a valid external link');
      }

      const launchRef = crypto.randomUUID();
      const provider =
        (typeof config.externalPlatform === 'string' && config.externalPlatform) ||
        (typeof config.provider === 'string' && config.provider) ||
        null;

      await tx.foundationalExternalEvent.create({
        data: {
          enrolmentId: enrolment.id,
          enrolmentActivityId: instance.id,
          eventType: 'LAUNCH',
          provider,
          launchRef,
          payload: { activityId } as Prisma.InputJsonValue,
        },
      });

      let nextStatus = instance.status;
      if (
        instance.status === FoundationalActivityStatus.AVAILABLE ||
        instance.status === FoundationalActivityStatus.OVERDUE
      ) {
        nextStatus = FoundationalActivityStatus.IN_PROGRESS;
        const updated = await tx.foundationalEnrolmentActivity.updateMany({
          where: { id: instance.id, status: instance.status },
          data: { status: nextStatus, startedAt: instance.startedAt ?? new Date() },
        });
        if (updated.count > 0) {
          await tx.foundationalActivityStatusEvent.create({
            data: {
              enrolmentId: enrolment.id,
              enrolmentActivityId: instance.id,
              fromStatus: instance.status,
              toStatus: nextStatus,
              actorUserId: userId,
              actorRole: 'BUSINESS',
              reason: 'External activity launched',
            },
          });
        }
      }

      let finalUrl = rawUrl;
      if (config.passReference === true) {
        const paramName =
          typeof config.referenceQueryParam === 'string' && config.referenceQueryParam.trim()
            ? config.referenceQueryParam.trim()
            : 'ref';
        const url = new URL(rawUrl);
        url.searchParams.set(paramName, launchRef);
        finalUrl = url.toString();
      }

      // A click is NEVER completion — status only moves to IN_PROGRESS at most.
      return {
        success: true,
        data: {
          url: finalUrl,
          launchRef,
          activityStatus: nextStatus,
        },
      };
    });
  }

  async getMyResults(userId: string) {
    const business = await this.resolveBusiness(userId);
    const enrolment = await this.loadLatestEnrolment(business.businessId);
    if (!enrolment) return { success: true, data: null };

    const results = await this.prisma.foundationalAssessmentResult.findMany({
      where: { enrolmentId: enrolment.id },
      orderBy: { computedAt: 'asc' },
      select: {
        id: true,
        activityId: true,
        submissionId: true,
        totalScore: true,
        maxScore: true,
        categoriesJson: true,
        resultCategory: true,
        computedAt: true,
      },
    });
    const activityIds = [...new Set(results.map((result) => result.activityId))];
    const activities = activityIds.length
      ? await this.prisma.foundationalActivity.findMany({
          where: { id: { in: activityIds } },
          select: { id: true, title: true, activityType: true },
        })
      : [];
    const activityById = new Map(activities.map((activity) => [activity.id, activity]));

    return {
      success: true,
      data: {
        enrolment: {
          id: enrolment.id,
          status: enrolment.status,
          programmeName: enrolment.programmeName,
          progressPercent: enrolment.progressPercent,
          startsAt: enrolment.startsAt,
          endsAt: enrolment.endsAt,
          completedAt: enrolment.completedAt,
          earlyCompletion: enrolment.earlyCompletion,
          earlyCompletionAt: enrolment.earlyCompletionAt,
          finalReviewStatus: enrolment.finalReviewStatus,
        },
        assessmentResults: results.map((result) => ({
          id: result.id,
          activityId: result.activityId,
          activityTitle: activityById.get(result.activityId)?.title ?? null,
          activityType: activityById.get(result.activityId)?.activityType ?? null,
          totalScore: result.totalScore,
          maxScore: result.maxScore,
          percent:
            result.totalScore !== null &&
            result.maxScore !== null &&
            result.maxScore > 0
              ? Math.round((result.totalScore / result.maxScore) * 100)
              : null,
          categories: result.categoriesJson,
          resultCategory: result.resultCategory,
          computedAt: result.computedAt,
        })),
      },
    };
  }

  // ─── Validation & loading helpers ─────────────────────────────────────────

  private async resolveBusiness(userId: string): Promise<{ businessId: string }> {
    if (!userId) throw new BadRequestException('User ID is required');
    const profile = await this.prisma.businessProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true },
    });
    if (!profile) throw new NotFoundException('Business profile not found');
    return { businessId: profile.id };
  }

  private async loadLatestEnrolment(businessId: string) {
    const include = {
      programme: { select: { id: true, slug: true, name: true } },
      programmeVersion: { select: { settings: true } },
    };
    // Prefer an active/live enrolment so an abandoned PENDING_PAYMENT or
    // CANCELLED checkout never hides an active or completed enrolment.
    const live = await this.prisma.foundationalEnrolment.findFirst({
      where: {
        businessId,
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
      include,
    });
    if (live) return live;

    const historical = await this.prisma.foundationalEnrolment.findFirst({
      where: {
        businessId,
        status: {
          in: [
            FoundationalEnrolmentStatus.COMPLETED,
            FoundationalEnrolmentStatus.EXPIRED,
            FoundationalEnrolmentStatus.WITHDRAWN,
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      include,
    });
    if (historical) return historical;

    return this.prisma.foundationalEnrolment.findFirst({
      where: {
        businessId,
        status: { not: FoundationalEnrolmentStatus.CANCELLED },
      },
      orderBy: { createdAt: 'desc' },
      include,
    });
  }

  private async loadActiveActivity(
    tx: Prisma.TransactionClient,
    userId: string,
    activityId: string,
  ) {
    const profile = await tx.businessProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true },
    });
    if (!profile) throw new NotFoundException('Business profile not found');
    const select = {
      id: true,
      status: true,
      pausedAt: true,
      endsAt: true,
      programmeVersionId: true,
      durationDays: true,
      programmeVersion: { select: { settings: true } },
    };
    const enrolment =
      (await tx.foundationalEnrolment.findFirst({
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
        select,
      })) ??
      (await tx.foundationalEnrolment.findFirst({
        where: {
          businessId: profile.id,
          status: {
            notIn: [
              FoundationalEnrolmentStatus.PENDING_PAYMENT,
              FoundationalEnrolmentStatus.CANCELLED,
            ],
          },
        },
        orderBy: { createdAt: 'desc' },
        select,
      }));
    if (!enrolment) throw new NotFoundException('No programme enrolment found');
    if (enrolment.status === FoundationalEnrolmentStatus.PAUSED) {
      throw new ForbiddenException('Your programme is paused — resume it to continue');
    }
    if (enrolment.status !== FoundationalEnrolmentStatus.ACTIVE) {
      throw new ConflictException(
        `Programme is read-only in status ${enrolment.status}`,
      );
    }
    if (enrolment.endsAt && enrolment.endsAt.getTime() < Date.now()) {
      throw new ForbiddenException('Your programme has expired');
    }
    const instance = await tx.foundationalEnrolmentActivity.findUnique({
      where: { enrolmentId_activityId: { enrolmentId: enrolment.id, activityId } },
      include: {
        activity: {
          include: {
            questions: {
              orderBy: { sortOrder: 'asc' },
              include: {
                options: { orderBy: { sortOrder: 'asc' } },
                conditions: true,
              },
            },
          },
        },
      },
    });
    if (!instance) throw new NotFoundException('Activity not found in this enrolment');
    return { enrolment, instance };
  }

  private validateAnswer(
    question: {
      questionType: FoundationalQuestionType;
      validation: unknown;
      label: string;
      options: Array<{ value: string }>;
    },
    value: unknown,
  ): string | null {
    const validation = isPlainObject(question.validation) ? question.validation : {};
    const optionValues = new Set(question.options.map((option) => option.value));

    switch (question.questionType) {
      case FoundationalQuestionType.SHORT_TEXT:
      case FoundationalQuestionType.LONG_TEXT: {
        if (typeof value !== 'string') return 'Must be text';
        const trimmed = value.trim();
        const maxLength =
          typeof validation.maxLength === 'number'
            ? validation.maxLength
            : question.questionType === FoundationalQuestionType.LONG_TEXT
              ? 20_000
              : 2_000;
        const minLength = typeof validation.minLength === 'number' ? validation.minLength : 1;
        if (trimmed.length < minLength) {
          return minLength > 1 ? `Must be at least ${minLength} characters` : 'Cannot be empty';
        }
        if (trimmed.length > maxLength) {
          return `Must be at most ${maxLength} characters`;
        }
        return null;
      }
      case FoundationalQuestionType.SINGLE_CHOICE:
      case FoundationalQuestionType.DROPDOWN:
      case FoundationalQuestionType.CONDITIONAL_CHOICE: {
        if (typeof value !== 'string') return 'Select a valid option';
        if (question.options.length > 0 && !optionValues.has(value)) {
          return 'Select a valid option';
        }
        return null;
      }
      case FoundationalQuestionType.MULTI_CHOICE: {
        if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
          return 'Select one or more valid options';
        }
        const unique = [...new Set(value as string[])];
        if (unique.length !== value.length) return 'Duplicate selections are not allowed';
        if (question.options.length > 0 && unique.some((item) => !optionValues.has(item))) {
          return 'Select valid options';
        }
        const minItems = typeof validation.minItems === 'number' ? validation.minItems : null;
        const maxItems = typeof validation.maxItems === 'number' ? validation.maxItems : null;
        if (minItems !== null && unique.length < minItems) {
          return `Select at least ${minItems} options`;
        }
        if (maxItems !== null && unique.length > maxItems) {
          return `Select at most ${maxItems} options`;
        }
        return null;
      }
      case FoundationalQuestionType.YES_NO: {
        if (typeof value !== 'boolean') return 'Answer must be true or false';
        return null;
      }
      case FoundationalQuestionType.DATE: {
        if (typeof value !== 'string' || Number.isNaN(new Date(value).getTime())) {
          return 'Enter a valid date';
        }
        return null;
      }
      case FoundationalQuestionType.NUMBER: {
        const numeric = typeof value === 'number' ? value : Number(value);
        if (typeof value === 'boolean' || !Number.isFinite(numeric)) {
          return 'Enter a valid number';
        }
        if (typeof validation.min === 'number' && numeric < validation.min) {
          return `Must be at least ${validation.min}`;
        }
        if (typeof validation.max === 'number' && numeric > validation.max) {
          return `Must be at most ${validation.max}`;
        }
        return null;
      }
      case FoundationalQuestionType.RATING: {
        const numeric = typeof value === 'number' ? value : Number(value);
        const min = typeof validation.min === 'number' ? validation.min : 1;
        const max = typeof validation.max === 'number' ? validation.max : 5;
        if (!Number.isFinite(numeric) || numeric < min || numeric > max) {
          return `Rating must be between ${min} and ${max}`;
        }
        return null;
      }
      case FoundationalQuestionType.URL: {
        if (typeof value !== 'string' || value.length > 2048 || !isValidHttpUrl(value.trim())) {
          return 'Enter a valid http(s) URL';
        }
        return null;
      }
      case FoundationalQuestionType.FILE_UPLOAD: {
        const urls = Array.isArray(value) ? value : [value];
        if (
          urls.length === 0 ||
          urls.some((url) => typeof url !== 'string' || url.length > 2048 || !isValidHttpUrl(url.trim()))
        ) {
          return 'Upload a valid file';
        }
        const maxFiles =
          typeof validation.maxFiles === 'number' ? validation.maxFiles : 5;
        if (urls.length > maxFiles) return `Upload at most ${maxFiles} files`;
        return null;
      }
      default:
        return typeof value === 'string' && value.trim() === ''
          ? 'This field is required'
          : null;
    }
  }
}
