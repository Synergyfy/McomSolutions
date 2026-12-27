import * as crypto from 'crypto';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import {
  FoundationalActivityStatus,
  FoundationalCompletionMethod,
  FoundationalEnrolmentStatus,
  Role,
} from '@prisma/client';
import { deriveOnboardingStage } from '../../onboarding/onboarding-stage';
import { FoundationalVerificationService } from './foundational-verification.service';
import { FoundationalEnrolmentService } from './foundational-enrolment.service';
import { FoundationalActivityService } from './foundational-activity.service';
import { FoundationalProgrammeIntegrationController } from '../foundational-programme.integration.controller';
import { FoundationalProgressionService } from './foundational-progression.service';
import { FoundationalIntegrationService } from './foundational-integration.service';
import { FoundationalNotificationService } from './foundational-notification.service';
import { FoundationalContextService } from './foundational-context.service';
import { FoundationalConditionService } from './foundational-condition.service';

describe('Foundational security & integration guards', () => {
  describe('deriveOnboardingStage', () => {
    it('treats explicit null profileSetupCompletedAt as incomplete shell account', () => {
      expect(
        deriveOnboardingStage({
          profileSetupCompletedAt: null,
          selectedRoute: null,
          pendingRouteSelection: null,
          routeActive: false,
        }),
      ).toBe('ACCOUNT_ONLY');
    });
  });

  describe('FoundationalVerificationService.listReviewQueue', () => {
    it('scopes non-ADMIN staff queries by staffAssignments with canView=true', async () => {
      const prisma: any = {
        foundationalActivitySubmission: {
          count: jest.fn().mockResolvedValue(0),
          findMany: jest.fn().mockResolvedValue([]),
        },
      };
      const service = new FoundationalVerificationService(prisma, {} as any, {} as any);

      await service.listReviewQueue({}, { userId: 'agent-1', role: Role.AGENT });

      expect(prisma.foundationalActivitySubmission.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            enrolment: expect.objectContaining({
              staffAssignments: {
                some: { staffUserId: 'agent-1', canView: true },
              },
            }),
          }),
        }),
      );
    });

    it('rejects non-ADMIN actors without a userId', async () => {
      const prisma: any = {
        foundationalActivitySubmission: {
          count: jest.fn(),
          findMany: jest.fn(),
        },
      };
      const service = new FoundationalVerificationService(prisma, {} as any, {} as any);

      await expect(
        service.listReviewQueue({}, { userId: '', role: Role.AGENT }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('FoundationalProgressionService.decideRecommendation', () => {
    it('blocks an unassigned ACCOUNT_MANAGER from approving recommendations', async () => {
      const prisma: any = {
        foundationalStaffAssignment: {
          findUnique: jest.fn().mockResolvedValue(null),
        },
        foundationalProgressionResult: {
          findUnique: jest.fn(),
        },
      };
      const service = new FoundationalProgressionService(
        prisma,
        {} as any,
        {} as any,
        {} as any,
      );

      await expect(
        service.decideRecommendation('enr-1', 'res-1', 'APPROVED', {
          userId: 'am-1',
          role: Role.ACCOUNT_MANAGER,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('FoundationalIntegrationService', () => {
    const secret = 'test-webhook-secret-123';
    const config: any = {
      get: jest.fn((key: string) => {
        if (key === 'FOUNDATIONAL_WEBHOOK_SECRETS') return JSON.stringify({ zoom: secret });
        if (key === 'FOUNDATIONAL_INTEGRATION_API_KEY') return 'partner-api-key-xyz';
        return undefined;
      }),
    };

    it('accepts valid HMAC-SHA256 webhook signature and rejects stale timestamps or bad signatures', () => {
      const service = new FoundationalIntegrationService(config, {} as any, {} as any, {} as any);
      const ts = String(Math.floor(Date.now() / 1000));
      const body = JSON.stringify({ eventId: 'evt_1', launchRef: 'ref_1' });
      const sig = crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');

      expect(() => service.verifyWebhookSignature('zoom', body, `sha256=${sig}`, ts)).not.toThrow();
      expect(() => service.verifyWebhookSignature('zoom', body, 'sha256=deadbeef', ts)).toThrow(
        UnauthorizedException,
      );

      const oldTs = String(Math.floor((Date.now() - 10 * 60 * 1000) / 1000));
      const oldSig = crypto.createHmac('sha256', secret).update(`${oldTs}.${body}`).digest('hex');
      expect(() => service.verifyWebhookSignature('zoom', body, oldSig, oldTs)).toThrow(
        UnauthorizedException,
      );
    });

    it('validates integration API key using constant-time equality', () => {
      const service = new FoundationalIntegrationService(config, {} as any, {} as any, {} as any);
      expect(() => service.verifyApiKey('partner-api-key-xyz')).not.toThrow();
      expect(() => service.verifyApiKey('wrong-key')).toThrow(UnauthorizedException);
    });

    it('marks external completion AWAITING_VERIFICATION when requiresReview is true', async () => {
      const updateActivity = jest.fn().mockResolvedValue({});
      const tx: any = {
        foundationalExternalEvent: {
          findUnique: jest.fn().mockResolvedValue({
            enrolmentId: 'enr-1',
            enrolmentActivityId: 'ea-1',
          }),
          create: jest.fn().mockResolvedValue({ id: 'ext-1' }),
        },
        foundationalEnrolmentActivity: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'ea-1',
            enrolmentId: 'enr-1',
            status: FoundationalActivityStatus.IN_PROGRESS,
            startedAt: new Date(),
            attemptCount: 0,
            enrolment: { id: 'enr-1', status: FoundationalEnrolmentStatus.ACTIVE },
            activity: {
              title: 'External Webinar',
              activityType: 'WEBINAR',
              completionMethod: FoundationalCompletionMethod.EXTERNAL_INTEGRATION,
              requiresReview: true,
            },
          }),
          update: updateActivity,
        },
        foundationalActivitySubmission: {
          create: jest.fn().mockResolvedValue({ id: 'sub-1' }),
        },
        foundationalActivityVerification: {
          create: jest.fn(),
        },
        foundationalActivityStatusEvent: {
          create: jest.fn().mockResolvedValue({}),
        },
      };
      const prisma: any = {
        foundationalExternalEvent: {
          findUnique: jest.fn().mockResolvedValue(null),
        },
        $transaction: jest.fn((cb: any) => cb(tx)),
      };
      const notifications: any = { notifyEnrolmentOwner: jest.fn().mockResolvedValue(undefined) };
      const lifecycle: any = { afterActivityTransition: jest.fn() };
      const service = new FoundationalIntegrationService(config, prisma, lifecycle, notifications);

      const res = await service.handleExternalCompletion({
        provider: 'zoom',
        providerEventId: 'evt-99',
        launchRef: 'launch-1',
      });

      expect('status' in res ? res.status : undefined).toBe(
        FoundationalActivityStatus.AWAITING_VERIFICATION,
      );
      expect(lifecycle.afterActivityTransition).not.toHaveBeenCalled();
      expect(tx.foundationalActivityVerification.create).not.toHaveBeenCalled();
    });
  });

  describe('FoundationalEnrolmentService.activateEnrolment', () => {
    it('force-activates an abandoned Stripe checkout as WAIVED, not PAID, despite a pre-saved intent id', async () => {
      const update = jest.fn().mockImplementation(async ({ data }: any) => ({
        id: 'enr-1',
        businessId: 'biz-1',
        programmeId: 'prog-1',
        optionId: 'opt-1',
        optionName: '30 days',
        price: 90,
        currency: 'GBP',
        durationDays: 30,
        programmeVersionId: 'ver-1',
        ...data,
      }));
      const tx: any = {
        foundationalEnrolment: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'enr-1',
            businessId: 'biz-1',
            programmeId: 'prog-1',
            programmeVersionId: 'ver-1',
            optionId: 'opt-1',
            optionName: '30 days',
            programmeName: 'Programme',
            price: 90,
            currency: 'GBP',
            durationDays: 30,
            status: FoundationalEnrolmentStatus.PENDING_PAYMENT,
            paymentStatus: 'PENDING',
            provider: 'stripe',
            providerPaymentId: 'pi_abandoned_123',
            enrolledAt: null,
            startsAt: null,
            endsAt: null,
            finalReviewRequired: false,
            programmeVersion: { id: 'ver-1', settings: {}, status: 'PUBLISHED' },
            business: {
              id: 'biz-1',
              userId: 'user-1',
              accountManagerId: null,
              pendingRouteSelection: null,
              profileSetupCompletedAt: new Date(),
            },
          }),
          update,
        },
        foundationalActivityStatusEvent: { create: jest.fn().mockResolvedValue({}) },
        foundationalEnrolmentActivity: { count: jest.fn().mockResolvedValue(0) },
        foundationalActivity: { findMany: jest.fn().mockResolvedValue([]) },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      };
      const prisma: any = { $transaction: jest.fn((cb: any) => cb(tx)) };
      const progress: any = {
        unlockAvailableActivities: jest.fn().mockResolvedValue(0),
        recalculateProgress: jest.fn().mockResolvedValue({}),
      };
      const notifications: any = { notifyEnrolmentOwner: jest.fn().mockResolvedValue(undefined) };
      const progression: any = {
        markConvertedForBusiness: jest.fn().mockResolvedValue(undefined),
      };
      const service = new FoundationalEnrolmentService(
        prisma,
        progress,
        {} as any,
        progression,
        notifications,
      );

      const res = await service.activateEnrolment('enr-1', {
        forceActivation: true,
        createBillingTransaction: false,
        actor: { userId: 'admin-1', role: 'ADMIN' },
      });

      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: FoundationalEnrolmentStatus.ACTIVE,
            paymentStatus: 'WAIVED',
          }),
        }),
      );
      expect(res.paymentStatus).toBe('WAIVED');
    });
  });

  describe('FoundationalActivityService.submitActivity', () => {
    it('accepts a text-only submission for an EVIDENCE activity via /submit', async () => {
      const tx: any = {
        businessProfile: { findFirst: jest.fn().mockResolvedValue({ id: 'biz-1' }) },
        foundationalEnrolment: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'enr-1',
            status: FoundationalEnrolmentStatus.ACTIVE,
            pausedAt: null,
            endsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            programmeVersionId: 'ver-1',
            optionId: 'opt-1',
            durationDays: 30,
            programmeVersion: { settings: {} },
          }),
        },
        foundationalEnrolmentActivity: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'ea-1',
            enrolmentId: 'enr-1',
            activityId: 'act-1',
            status: FoundationalActivityStatus.IN_PROGRESS,
            attemptCount: 0,
            dueAt: null,
            startedAt: new Date(),
            activity: {
              id: 'act-1',
              title: 'Evidence task',
              activityType: 'PRACTICAL_TASK',
              completionMethod: FoundationalCompletionMethod.EVIDENCE,
              verificationMethod: 'EVIDENCE',
              requiresReview: true,
              allowLateSubmission: false,
              keep: true,
              affectsProgression: false,
              config: {},
              assessmentConfig: null,
              questions: [],
            },
          }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        foundationalActivitySubmission: {
          create: jest.fn().mockResolvedValue({ id: 'sub-1' }),
        },
        foundationalActivityStatusEvent: {
          create: jest.fn().mockResolvedValue({}),
        },
      };
      const prisma: any = { $transaction: jest.fn((cb: any) => cb(tx)) };
      const context: any = {
        buildFacts: jest.fn().mockResolvedValue({}),
        overlayAnswers: jest.fn().mockReturnValue({}),
        evaluateQuestionConditions: jest.fn(),
      };
      const notifications: any = {
        notifyEnrolmentOwner: jest.fn().mockResolvedValue(undefined),
        notifyStaffForEnrolment: jest.fn().mockResolvedValue(undefined),
      };
      const service = new FoundationalActivityService(
        prisma,
        context,
        {} as any,
        {} as any,
        notifications,
      );

      const res = await service.submitActivity('user-1', 'act-1', {
        textResponse: 'Completed the practical task with written explanation.',
      });

      expect(res.success).toBe(true);
      expect(res.data.status).toBe(FoundationalActivityStatus.AWAITING_VERIFICATION);
      expect(tx.foundationalActivitySubmission.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            textResponse: 'Completed the practical task with written explanation.',
          }),
        }),
      );
    });
  });

  describe('FoundationalProgrammeIntegrationController webhooks', () => {
    it('fails closed when the raw request body is missing', async () => {
      const integrations: any = { verifyWebhookSignature: jest.fn() };
      const controller = new FoundationalProgrammeIntegrationController(integrations);
      await expect(
        controller.receiveWebhook(
          'zoom',
          {},
          'sha256=deadbeef',
          String(Math.floor(Date.now() / 1000)),
          { eventId: 'evt-1' },
        ),
      ).rejects.toThrow('Raw request body is required');
      expect(integrations.verifyWebhookSignature).not.toHaveBeenCalled();
    });
  });

  describe('FoundationalNotificationService.notifyStaffForEnrolment', () => {
    it('creates staff notifications with businessId=null so they never leak into the business inbox', async () => {
      const create = jest.fn().mockResolvedValue({ id: 'n-1' });
      const client: any = {
        user: { findMany: jest.fn().mockResolvedValue([{ id: 'admin-1' }]) },
        foundationalStaffAssignment: {
          findMany: jest.fn().mockResolvedValue([{ staffUserId: 'am-1' }]),
        },
        foundationalEnrolment: {
          findUnique: jest.fn().mockResolvedValue({ businessId: 'biz-1' }),
        },
        notification: {
          findFirst: jest.fn().mockResolvedValue(null),
          create,
        },
      };
      const service = new FoundationalNotificationService(client);
      await service.notifyStaffForEnrolment(client, 'enr-1', {
        eventKey: 'submission_review:sub-1',
        title: 'Submission needs review',
        message: 'Review required',
      });

      expect(create).toHaveBeenCalledTimes(2);
      for (const call of create.mock.calls) {
        expect(call[0].data.businessId).toBeNull();
      }
    });
  });

  describe('FoundationalContextService.buildFacts', () => {
    it('marks a section completed when all mandatory activities are done even if an optional activity is open', async () => {
      const tx: any = {
        foundationalEnrolment: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'enr-1',
            durationDays: 30,
            status: 'ACTIVE',
            business: { sectorId: 'sec-1', postcode: 'SE15 3TR', localMallId: null, categoryId: null },
            activities: [
              {
                id: 'ea-1',
                activityId: 'act-1',
                status: 'COMPLETED',
                activity: {
                  activityKey: 'mandatory_task',
                  isMandatory: true,
                  section: { sectionKey: 'section_1', isMandatory: true },
                  questions: [],
                },
              },
              {
                id: 'ea-2',
                activityId: 'act-2',
                status: 'AVAILABLE',
                activity: {
                  activityKey: 'optional_task',
                  isMandatory: false,
                  section: { sectionKey: 'section_1', isMandatory: true },
                  questions: [],
                },
              },
            ],
          }),
        },
        foundationalEnrolmentActivity: { findMany: jest.fn().mockResolvedValue([]) },
        foundationalAssessmentResult: { findMany: jest.fn().mockResolvedValue([]) },
      };
      const context = new FoundationalContextService(new FoundationalConditionService());
      const facts = await context.buildFacts(tx, 'enr-1');
      expect(facts['section.section_1.completed']).toBe(true);
    });

    it('excludes answers and assessment results from activities with affectsProgression=false during progression evaluation', async () => {
      const activity = (key: string, affectsProgression: boolean) => ({
        id: `ea-${key}`,
        activityId: `act-${key}`,
        status: 'COMPLETED',
        activity: {
          activityKey: key,
          isMandatory: true,
          affectsProgression,
          section: { sectionKey: 'section_1', isMandatory: true },
          questions: [{ questionKey: `${key}_q` }],
        },
      });
      const tx: any = {
        foundationalEnrolment: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'enr-1',
            durationDays: 30,
            status: 'ACTIVE',
            business: { sectorId: 'sec-1', postcode: 'SE15 3TR', localMallId: null, categoryId: null },
            activities: [activity('excluded', false), activity('included', true)],
          }),
        },
        foundationalEnrolmentActivity: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'ea-excluded',
              activityId: 'act-excluded',
              status: 'COMPLETED',
              activity: {
                activityKey: 'excluded',
                affectsProgression: false,
                questions: [{ questionKey: 'excluded_q' }],
              },
              submissions: [{ answers: { excluded_q: 'hidden' }, attemptNumber: 1 }],
            },
            {
              id: 'ea-included',
              activityId: 'act-included',
              status: 'COMPLETED',
              activity: {
                activityKey: 'included',
                affectsProgression: true,
                questions: [{ questionKey: 'included_q' }],
              },
              submissions: [{ answers: { included_q: 'visible' }, attemptNumber: 1 }],
            },
          ]),
        },
        foundationalAssessmentResult: {
          findMany: jest.fn().mockResolvedValue([
            {
              activityId: 'act-excluded',
              categoriesJson: { excluded_cat: { score: 1 } },
              totalScore: 10,
              maxScore: 100,
              resultCategory: null,
            },
            {
              activityId: 'act-included',
              categoriesJson: { included_cat: { score: 5 } },
              totalScore: 80,
              maxScore: 100,
              resultCategory: 'ready',
            },
          ]),
        },
      };
      const context = new FoundationalContextService(new FoundationalConditionService());

      const facts = await context.buildFacts(tx, 'enr-1', { forProgression: true });

      expect(facts['answer.excluded.excluded_q']).toBeUndefined();
      expect(facts['answer.included.included_q']).toBe('visible');
      expect(facts['assessment.excluded_cat']).toBeUndefined();
      expect(facts['assessment.included_cat']).toBe(5);
      expect(facts['assessment.total']).toBe(80);
      expect(facts['assessment.resultCategory']).toBe('ready');
    });
  });

  describe('FoundationalLifecycleService.afterActivityTransition', () => {
    it('evaluates progression when a completed activity has affectsProgression=true', async () => {
      const progress: any = {
        unlockAvailableActivities: jest.fn().mockResolvedValue(0),
        recalculateProgress: jest.fn().mockResolvedValue({}),
      };
      const progression: any = {
        evaluateForEnrolment: jest.fn().mockResolvedValue([]),
      };
      const notifications: any = { notifyEnrolmentOwner: jest.fn() };
      const tx: any = {
        foundationalEnrolment: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'enr-1',
            status: 'ACTIVE',
            endsAt: null,
            completedAt: null,
            finalReviewRequired: false,
            finalReviewStatus: null,
            programmeVersion: { settings: {} },
            activities: [],
          }),
        },
      };
      const { FoundationalLifecycleService } = await import('./foundational-lifecycle.service');
      const lifecycle = new FoundationalLifecycleService(progress, progression, notifications);

      await lifecycle.afterActivityTransition(tx, 'enr-1', {
        activityType: 'QUIZ',
        affectsProgression: true,
      });

      expect(progression.evaluateForEnrolment).toHaveBeenCalledWith(tx, 'enr-1', {
        trigger: 'manual',
      });
    });
  });
});
