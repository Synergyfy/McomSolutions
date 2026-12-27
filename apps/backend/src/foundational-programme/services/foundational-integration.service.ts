import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FoundationalActivityStatus,
  FoundationalCompletionMethod,
  FoundationalEnrolmentStatus,
  FoundationalSubmissionStatus,
  FoundationalVerificationDecision,
  FoundationalVerificationMethod,
  Prisma,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { FoundationalLifecycleService } from './foundational-lifecycle.service';
import { FoundationalNotificationService } from './foundational-notification.service';

export interface ExternalCompletionInput {
  provider: string;
  providerEventId: string;
  launchRef?: string;
  enrolmentId?: string;
  activityId?: string;
  externalActivityRef?: string;
  notes?: string;
  evidenceUrls?: string[];
  payload?: Record<string, unknown>;
}

const MAX_TIMESTAMP_SKEW_MS = 5 * 60 * 1000;

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function asPlainObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

@Injectable()
export class FoundationalIntegrationService {
  private readonly logger = new Logger(FoundationalIntegrationService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly lifecycle: FoundationalLifecycleService,
    private readonly notifications: FoundationalNotificationService,
  ) {}

  private parseWebhookSecrets(): Record<string, string> {
    const raw = this.config.get<string>('FOUNDATIONAL_WEBHOOK_SECRETS');
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      this.logger.warn('FOUNDATIONAL_WEBHOOK_SECRETS is not valid JSON');
      return {};
    }
  }

  private safeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  verifyWebhookSignature(
    provider: string,
    rawBody: string | Buffer,
    signatureHeader: string | undefined,
    timestampHeader: string | undefined,
  ): void {
    const secrets = this.parseWebhookSecrets();
    const secret = secrets[provider] || secrets[provider.toLowerCase()];
    if (!secret) {
      throw new UnauthorizedException(`Unknown or unconfigured webhook provider: ${provider}`);
    }
    if (!signatureHeader || !timestampHeader) {
      throw new UnauthorizedException('Missing webhook signature or timestamp header');
    }

    const parsedTs = Number(timestampHeader);
    if (!Number.isFinite(parsedTs)) {
      throw new UnauthorizedException('Invalid webhook timestamp header');
    }
    const tsMs = parsedTs > 1e12 ? parsedTs : parsedTs * 1000;
    if (Math.abs(Date.now() - tsMs) > MAX_TIMESTAMP_SKEW_MS) {
      throw new UnauthorizedException('Webhook timestamp is outside the allowed 5-minute window');
    }

    const bodyText = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody ?? '');
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${timestampHeader}.${bodyText}`)
      .digest('hex');

    const cleanedSig = signatureHeader.trim().replace(/^sha256=/i, '');
    if (!this.safeEqual(cleanedSig.toLowerCase(), expected.toLowerCase())) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
  }

  verifyApiKey(apiKeyHeader: string | undefined): void {
    const configured = this.config.get<string>('FOUNDATIONAL_INTEGRATION_API_KEY')?.trim();
    if (!configured) {
      throw new UnauthorizedException('Foundational integration API key is not configured');
    }
    if (!apiKeyHeader || !this.safeEqual(apiKeyHeader.trim(), configured)) {
      throw new UnauthorizedException('Invalid integration API key');
    }
  }

  async handleExternalCompletion(input: ExternalCompletionInput) {
    const provider = input.provider?.trim().toLowerCase();
    const providerEventId = input.providerEventId?.trim();
    if (!provider || !providerEventId) {
      throw new BadRequestException('provider and providerEventId are required');
    }

    // Idempotent deduplication by (provider, providerEventId).
    const existing = await this.prisma.foundationalExternalEvent.findUnique({
      where: {
        provider_providerEventId: { provider, providerEventId },
      },
      select: { id: true, enrolmentId: true, enrolmentActivityId: true, verified: true },
    });
    if (existing) {
      return {
        received: true,
        duplicate: true,
        eventId: existing.id,
        enrolmentId: existing.enrolmentId,
        enrolmentActivityId: existing.enrolmentActivityId,
      };
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
      let enrolmentId = input.enrolmentId?.trim() || null;
      let enrolmentActivityId: string | null = null;
      let activityId = input.activityId?.trim() || null;

      if (input.launchRef?.trim()) {
        const launchEvent = await tx.foundationalExternalEvent.findUnique({
          where: { launchRef: input.launchRef.trim() },
          select: { enrolmentId: true, enrolmentActivityId: true, provider: true },
        });
        if (!launchEvent) {
          throw new NotFoundException('Unknown external launch reference');
        }
        if (
          launchEvent.provider &&
          launchEvent.provider.trim().toLowerCase() !== provider
        ) {
          throw new ForbiddenException(
            'Webhook provider does not match the activity launch provider',
          );
        }
        enrolmentId = launchEvent.enrolmentId;
        enrolmentActivityId = launchEvent.enrolmentActivityId;
      }

      if (!enrolmentId) {
        throw new BadRequestException('launchRef or enrolmentId + activityId is required');
      }

      const instance = enrolmentActivityId
        ? await tx.foundationalEnrolmentActivity.findUnique({
            where: { id: enrolmentActivityId },
            include: {
              activity: true,
              enrolment: { select: { id: true, status: true } },
            },
          })
        : activityId
          ? await tx.foundationalEnrolmentActivity.findUnique({
              where: { enrolmentId_activityId: { enrolmentId, activityId } },
              include: {
                activity: true,
                enrolment: { select: { id: true, status: true } },
              },
            })
          : null;

      if (!instance) {
        throw new NotFoundException('Matching foundational enrolment activity not found');
      }
      if (
        instance.enrolment.status !== FoundationalEnrolmentStatus.ACTIVE &&
        instance.enrolment.status !== FoundationalEnrolmentStatus.ENROLLED
      ) {
        throw new ConflictException(
          `Enrolment is ${instance.enrolment.status} and cannot accept external completions`,
        );
      }
      if (instance.activity.deliveryLocation === 'CHS') {
        throw new ConflictException(
          'CHS-only activities cannot be completed through an external integration',
        );
      }
      if (instance.status === FoundationalActivityStatus.LOCKED) {
        throw new ConflictException('Locked activities cannot be completed externally');
      }
      const activityConfig = asPlainObject(instance.activity.config);
      const expectedProvider =
        (typeof activityConfig.provider === 'string' && activityConfig.provider) ||
        (typeof activityConfig.externalPlatform === 'string' &&
          activityConfig.externalPlatform) ||
        null;
      if (expectedProvider && expectedProvider.trim().toLowerCase() !== provider) {
        throw new ForbiddenException(
          'Webhook provider does not match the activity integration provider',
        );
      }

      const event = await tx.foundationalExternalEvent.create({
        data: {
          enrolmentId: instance.enrolmentId,
          enrolmentActivityId: instance.id,
          eventType: 'WEBHOOK_COMPLETION',
          provider,
          providerEventId,
          externalActivityRef: input.externalActivityRef?.trim() || null,
          payload: (input.payload ?? {}) as Prisma.InputJsonValue,
          verified: true,
        },
      });

      if (
        instance.status === FoundationalActivityStatus.COMPLETED ||
        instance.status === FoundationalActivityStatus.EXEMPTED
      ) {
        return {
          received: true,
          duplicate: false,
          eventId: event.id,
          status: instance.status,
        };
      }

      const autoComplete =
        instance.activity.completionMethod === FoundationalCompletionMethod.EXTERNAL_INTEGRATION &&
        !instance.activity.requiresReview;

      const now = new Date();
      const attemptNumber = instance.attemptCount + 1;
      const evidenceUrls = Array.isArray(input.evidenceUrls)
        ? [
            ...new Set(
              input.evidenceUrls
                .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
                .map((u) => u.trim())
                .filter((u) => u.length <= 2048 && isValidHttpUrl(u)),
            ),
          ].slice(0, 10)
        : [];

      const submission = await tx.foundationalActivitySubmission.create({
        data: {
          enrolmentId: instance.enrolmentId,
          enrolmentActivityId: instance.id,
          attemptNumber,
          status: autoComplete
            ? FoundationalSubmissionStatus.APPROVED
            : FoundationalSubmissionStatus.SUBMITTED,
          evidenceUrls,
          textResponse: input.notes?.trim() || null,
          externalReference: input.externalActivityRef?.trim() || providerEventId,
          submittedAt: now,
          reviewedAt: autoComplete ? now : null,
          reviewerNotes: autoComplete ? `Verified via ${provider} integration` : null,
          metadata: {
            provider,
            providerEventId,
            externalEventId: event.id,
          } as Prisma.InputJsonValue,
        },
      });

      const nextStatus = autoComplete
        ? FoundationalActivityStatus.COMPLETED
        : FoundationalActivityStatus.AWAITING_VERIFICATION;

      await tx.foundationalEnrolmentActivity.update({
        where: { id: instance.id },
        data: {
          status: nextStatus,
          startedAt: instance.startedAt ?? now,
          submittedAt: now,
          completedAt: autoComplete ? now : null,
          verifiedAt: autoComplete ? now : null,
          attemptCount: attemptNumber,
          lastSubmissionId: submission.id,
        },
      });

      if (autoComplete) {
        await tx.foundationalActivityVerification.create({
          data: {
            enrolmentId: instance.enrolmentId,
            enrolmentActivityId: instance.id,
            submissionId: submission.id,
            verificationMethod: FoundationalVerificationMethod.EXTERNAL_INTEGRATION,
            decision: FoundationalVerificationDecision.APPROVED,
            verifierRole: 'INTEGRATION',
            notes: `Verified via ${provider} integration`,
            externalReference: input.externalActivityRef?.trim() || providerEventId,
          },
        });
      }

      await tx.foundationalActivityStatusEvent.create({
        data: {
          enrolmentId: instance.enrolmentId,
          enrolmentActivityId: instance.id,
          fromStatus: instance.status,
          toStatus: nextStatus,
          actorRole: 'INTEGRATION',
          reason: autoComplete
            ? `External completion verified by ${provider}`
            : `External completion received from ${provider}; awaiting review`,
          metadata: {
            provider,
            providerEventId,
            submissionId: submission.id,
          } as Prisma.InputJsonValue,
        },
      });

      if (autoComplete) {
        await this.lifecycle.afterActivityTransition(tx, instance.enrolmentId, {
          activityType: instance.activity.activityType,
          affectsProgression: instance.activity.affectsProgression,
        });
        await this.notifications.notifyEnrolmentOwner(tx, instance.enrolmentId, {
          eventKey: `integration_completed:${instance.id}:${submission.id}`,
          title: `Completed: ${instance.activity.title}`,
          message: `Your external completion for "${instance.activity.title}" has been verified.`,
          link: `/dashboard/foundational`,
        });
      } else {
        await this.notifications.notifyEnrolmentOwner(tx, instance.enrolmentId, {
          eventKey: `integration_review:${instance.id}:${submission.id}`,
          title: `Received: ${instance.activity.title}`,
          message: `We received your external completion for "${instance.activity.title}". It is now awaiting review.`,
          link: `/dashboard/foundational`,
        });
        await this.notifications.notifyStaffForEnrolment?.(tx, instance.enrolmentId, {
          eventKey: `integration_review_staff:${instance.id}:${submission.id}`,
          title: `External completion needs review: ${instance.activity.title}`,
          message: `A ${provider} completion for "${instance.activity.title}" is awaiting verification.`,
          link: `/admin/foundational-programme?tab=reviews`,
        });
      }

      return {
        received: true,
        duplicate: false,
        eventId: event.id,
        submissionId: submission.id,
        status: nextStatus,
      };
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const existing = await this.prisma.foundationalExternalEvent.findUnique({
          where: {
            provider_providerEventId: { provider, providerEventId },
          },
          select: { id: true, enrolmentId: true, enrolmentActivityId: true, verified: true },
        });
        if (existing) {
          return {
            received: true,
            duplicate: true,
            eventId: existing.id,
            enrolmentId: existing.enrolmentId,
            enrolmentActivityId: existing.enrolmentActivityId,
          };
        }
      }
      throw err;
    }
  }

  async lookupLaunchReference(reference: string) {
    const launchRef = reference?.trim();
    if (!launchRef) {
      throw new BadRequestException('Activity reference is required');
    }
    const event = await this.prisma.foundationalExternalEvent.findUnique({
      where: { launchRef },
      select: {
        id: true,
        launchRef: true,
        provider: true,
        enrolmentId: true,
        enrolmentActivityId: true,
        createdAt: true,
        enrolment: {
          select: {
            id: true,
            status: true,
            programmeName: true,
          },
        },
      },
    });
    if (!event) {
      throw new NotFoundException('Unknown external activity reference');
    }

    const instance = event.enrolmentActivityId
      ? await this.prisma.foundationalEnrolmentActivity.findUnique({
          where: { id: event.enrolmentActivityId },
          select: {
            id: true,
            activityId: true,
            status: true,
            completedAt: true,
            verifiedAt: true,
            activity: {
              select: {
                activityKey: true,
                title: true,
                activityType: true,
                completionMethod: true,
                requiresReview: true,
              },
            },
          },
        })
      : null;

    return {
      success: true,
      data: {
        launchRef: event.launchRef,
        provider: event.provider,
        launchedAt: event.createdAt,
        enrolment: event.enrolment,
        activity: instance
          ? {
              id: instance.activityId,
              activityKey: instance.activity.activityKey,
              title: instance.activity.title,
              activityType: instance.activity.activityType,
              status: instance.status,
              completedAt: instance.completedAt,
              verifiedAt: instance.verifiedAt,
              completionMethod: instance.activity.completionMethod,
              requiresReview: instance.activity.requiresReview,
            }
          : null,
      },
    };
  }
}
