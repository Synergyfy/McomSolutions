import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  FoundationalProgressionOutcomeType,
  FoundationalProgressionStatus,
  Prisma,
  Role,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { mergeVersionSettings } from '../foundational.constants';
import { FoundationalConditionService } from './foundational-condition.service';
import { FoundationalContextService } from './foundational-context.service';
import { FoundationalNotificationService } from './foundational-notification.service';

export interface EvaluateProgressionOptions {
  trigger?: 'final_assessment' | 'completion' | 'manual';
}

@Injectable()
export class FoundationalProgressionService {
  private readonly logger = new Logger(FoundationalProgressionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly conditions: FoundationalConditionService,
    private readonly context: FoundationalContextService,
    private readonly notifications: FoundationalNotificationService,
  ) {}

  /**
   * Evaluate IF/THEN progression rules in priority order, apply the version's
   * conflict policy and persist results idempotently. Never touches access
   * pass or membership entitlement tables.
   */
  async evaluateForEnrolment(
    client: Prisma.TransactionClient | PrismaService,
    enrolmentId: string,
    options: EvaluateProgressionOptions = {},
  ) {
    const db = client as unknown as Prisma.TransactionClient;
    const enrolment = await db.foundationalEnrolment.findUnique({
      where: { id: enrolmentId },
      select: {
        id: true,
        programmeVersionId: true,
        programmeVersion: {
          select: {
            settings: true,
            progressionRules: {
              where: { isActive: true },
              orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
            },
          },
        },
      },
    });
    if (!enrolment) return [];

    const settings = mergeVersionSettings(enrolment.programmeVersion.settings);
    const trigger = options.trigger ?? 'manual';
    if (trigger === 'final_assessment' && !settings.generateRecommendationsOnCompletion) {
      return [];
    }

    const facts = await this.context.buildFacts(db, enrolmentId, { forProgression: true });
    const matchedRules = enrolment.programmeVersion.progressionRules.filter((rule) =>
      this.conditions.evaluate(rule.conditions, facts),
    );

    // Keep approved/converted/dismissed results; regenerate the rest.
    const keptResults = await db.foundationalProgressionResult.findMany({
      where: {
        enrolmentId,
        status: {
          in: [
            FoundationalProgressionStatus.APPROVED,
            FoundationalProgressionStatus.CONVERTED,
            FoundationalProgressionStatus.DISMISSED,
          ],
        },
      },
      select: { ruleId: true },
    });
    const keptRuleIds = new Set(
      keptResults.map((result) => result.ruleId).filter((id): id is string => Boolean(id)),
    );
    await db.foundationalProgressionResult.deleteMany({
      where: {
        enrolmentId,
        status: {
          in: [
            FoundationalProgressionStatus.GENERATED,
            FoundationalProgressionStatus.PENDING_REVIEW,
          ],
        },
      },
    });

    type Candidate = {
      ruleId: string | null;
      outcomeType: FoundationalProgressionOutcomeType;
      targetAccessPlanId: string | null;
      targetMembershipPlanId: string | null;
      targetMembershipPlanTier: Prisma.FoundationalProgressionResultCreateManyInput['targetMembershipPlanTier'];
      message: string | null;
      priority: number;
      requiresApproval: boolean;
      config: unknown;
      targetMembershipDurationDays?: number | null;
    };

    let candidates: Candidate[] = [];
    const conflictOutcome = this.resolveConflict(matchedRules, settings.conflictPolicy);

    if (matchedRules.length === 0) {
      candidates = [
        {
          ruleId: null,
          outcomeType: FoundationalProgressionOutcomeType.FURTHER_DEVELOPMENT,
          targetAccessPlanId: null,
          targetMembershipPlanId: null,
          targetMembershipPlanTier: null,
          message:
            'Speak to your Account Manager or continue exploring the next steps on your dashboard.',
          priority: 0,
          requiresApproval: false,
          config: { noMatch: true },
        },
      ];
    } else if (conflictOutcome === 'REFER_REVIEW') {
      candidates = [
        {
          ruleId: null,
          outcomeType: FoundationalProgressionOutcomeType.REFER_REVIEW,
          targetAccessPlanId: null,
          targetMembershipPlanId: null,
          targetMembershipPlanTier: null,
          message:
            'Your responses suggest multiple possible next steps. An account manager will review your recommendation.',
          priority: matchedRules[0]?.priority ?? 0,
          requiresApproval: true,
          config: {
            conflict: true,
            sourceRuleIds: matchedRules.map((rule) => rule.id),
          },
        },
      ];
    } else {
      const selected =
        settings.conflictPolicy === 'PRIMARY_ONLY' ? matchedRules.slice(0, 1) : matchedRules;
      candidates = selected.map((rule) => ({
        ruleId: rule.id,
        outcomeType: rule.outcomeType,
        targetAccessPlanId: rule.targetAccessPlanId,
        targetMembershipPlanId: rule.targetMembershipPlanId,
        targetMembershipPlanTier: rule.targetMembershipPlanTier,
        targetMembershipDurationDays: rule.targetMembershipDurationDays ?? null,
        message: rule.recommendationMessage ?? rule.description ?? null,
        priority: rule.priority,
        requiresApproval: rule.requiresApproval,
        config: rule.config,
      }));
    }

    const rows: Prisma.FoundationalProgressionResultCreateManyInput[] = [];
    candidates.forEach((candidate, index) => {
      if (candidate.ruleId && keptRuleIds.has(candidate.ruleId)) return;
      rows.push({
        enrolmentId,
        ruleId: candidate.ruleId,
        outcomeType: candidate.outcomeType,
        targetAccessPlanId: candidate.targetAccessPlanId,
        targetMembershipPlanId: candidate.targetMembershipPlanId,
        targetMembershipPlanTier: candidate.targetMembershipPlanTier,
        message: candidate.message,
        isPrimary: rows.length === 0,
        priority: candidate.priority,
        status: candidate.requiresApproval
          ? FoundationalProgressionStatus.PENDING_REVIEW
          : FoundationalProgressionStatus.GENERATED,
        requiresApproval: candidate.requiresApproval,
        metadata: (() => {
          if (!candidate.config && !candidate.targetMembershipDurationDays) return undefined;
          const base =
            candidate.config && typeof candidate.config === 'object' && !Array.isArray(candidate.config)
              ? (candidate.config as Record<string, unknown>)
              : {};
          return {
            ...base,
            ...(candidate.targetMembershipDurationDays
              ? { targetMembershipDurationDays: candidate.targetMembershipDurationDays }
              : {}),
          } as Prisma.InputJsonValue;
        })(),
      });
      void index;
    });

    if (rows.length > 0) {
      await db.foundationalProgressionResult.createMany({ data: rows });
      const signature = rows
        .map((row) => `${row.ruleId ?? 'none'}:${row.outcomeType}`)
        .sort()
        .join('|');
      await this.notifications.notifyEnrolmentOwner(db, enrolmentId, {
        eventKey: `recommendations_ready:${enrolmentId}:${signature}`,
        title: 'Your programme recommendations are ready',
        message: 'Review your recommended next steps on your programme outcome page.',
        link: '/dashboard/foundational?view=outcome',
      });
    }

    return db.foundationalProgressionResult.findMany({
      where: { enrolmentId },
      orderBy: [{ isPrimary: 'desc' }, { priority: 'asc' }, { createdAt: 'asc' }],
    });
  }

  private resolveConflict(
    matchedRules: Array<{ outcomeType: FoundationalProgressionOutcomeType }>,
    policy: string,
  ): 'REFER_REVIEW' | 'CONTINUE' {
    if (policy !== 'REFER_REVIEW') return 'CONTINUE';
    const distinctOutcomes = new Set(matchedRules.map((rule) => rule.outcomeType));
    return distinctOutcomes.size > 1 ? 'REFER_REVIEW' : 'CONTINUE';
  }

  async getMyRecommendations(userId: string) {
    const profile = await this.prisma.businessProfile.findFirst({
      where: { userId },
      select: { id: true },
    });
    if (!profile) throw new NotFoundException('Business profile not found');

    const select = {
      id: true,
      status: true,
      programmeVersion: { select: { settings: true } },
    };
    const enrolment =
      (await this.prisma.foundationalEnrolment.findFirst({
        where: {
          businessId: profile.id,
          status: {
            in: ['ACTIVE', 'ENROLLED', 'PAUSED', 'AWAITING_FINAL_REVIEW'],
          },
        },
        orderBy: { createdAt: 'desc' },
        select,
      })) ??
      (await this.prisma.foundationalEnrolment.findFirst({
        where: {
          businessId: profile.id,
          status: { notIn: ['PENDING_PAYMENT', 'CANCELLED'] },
        },
        orderBy: { createdAt: 'desc' },
        select,
      }));
    if (!enrolment) {
      return { success: true, data: { enrolmentId: null, recommendations: [], canReEnrol: false } };
    }

    const settings = mergeVersionSettings(enrolment.programmeVersion.settings);
    const visibleStatuses: FoundationalProgressionStatus[] = [
      FoundationalProgressionStatus.GENERATED,
      FoundationalProgressionStatus.APPROVED,
      FoundationalProgressionStatus.CONVERTED,
    ];
    if (settings.showUnapprovedRecommendations) {
      visibleStatuses.push(FoundationalProgressionStatus.PENDING_REVIEW);
    }

    const results = await this.prisma.foundationalProgressionResult.findMany({
      where: { enrolmentId: enrolment.id, status: { in: visibleStatuses } },
      orderBy: [{ isPrimary: 'desc' }, { priority: 'asc' }, { createdAt: 'asc' }],
    });

    const accessPlanIds = [
      ...new Set(
        results
          .map((result) => result.targetAccessPlanId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const membershipPlanIds = [
      ...new Set(
        results
          .map((result) => result.targetMembershipPlanId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const [accessPlans, membershipPlans] = await Promise.all([
      accessPlanIds.length
        ? this.prisma.accessPlan.findMany({
            where: { id: { in: accessPlanIds }, deletedAt: null },
            select: {
              id: true,
              name: true,
              description: true,
              price: true,
              durationDays: true,
              archived: true,
            },
          })
        : Promise.resolve([]),
      membershipPlanIds.length
        ? this.prisma.membershipPlan.findMany({
            where: { id: { in: membershipPlanIds }, deletedAt: null },
            select: {
              id: true,
              name: true,
              description: true,
              price: true,
              billingCycle: true,
              archived: true,
              tiers: {
                select: { tier: true, durationDays: true, fullPrice: true },
              },
            },
          })
        : Promise.resolve([]),
    ]);
    const accessPlanById = new Map(accessPlans.map((plan) => [plan.id, plan]));
    const membershipPlanById = new Map(membershipPlans.map((plan) => [plan.id, plan]));

    const data = results.map((result) => {
      const accessPlan = result.targetAccessPlanId
        ? accessPlanById.get(result.targetAccessPlanId) ?? null
        : null;
      const membershipPlan = result.targetMembershipPlanId
        ? membershipPlanById.get(result.targetMembershipPlanId) ?? null
        : null;
      const membershipTier = membershipPlan?.tiers.find(
        (tier) => tier.tier === result.targetMembershipPlanTier,
      );
      return {
        id: result.id,
        outcomeType: result.outcomeType,
        isPrimary: result.isPrimary,
        priority: result.priority,
        message: result.message,
        status: result.status,
        requiresApproval: result.requiresApproval,
        approvedAt: result.approvedAt,
        targetAccessPlan: accessPlan
          ? {
              id: accessPlan.id,
              name: accessPlan.name,
              description: accessPlan.description,
              price: accessPlan.price,
              currency: 'GBP',
              durationDays: accessPlan.durationDays,
              archived: accessPlan.archived,
            }
          : null,
        targetMembershipPlan: membershipPlan
          ? {
              id: membershipPlan.id,
              name: membershipPlan.name,
              description: membershipPlan.description,
              price: membershipTier?.fullPrice ?? membershipPlan.price,
              billingCycle: membershipPlan.billingCycle,
              tier: result.targetMembershipPlanTier,
              durationDays:
                (result.metadata &&
                typeof result.metadata === 'object' &&
                !Array.isArray(result.metadata) &&
                typeof (result.metadata as Record<string, unknown>).targetMembershipDurationDays === 'number'
                  ? ((result.metadata as Record<string, unknown>).targetMembershipDurationDays as number)
                  : null) ??
                membershipTier?.durationDays ??
                null,
              archived: membershipPlan.archived,
            }
          : null,
      };
    });

    return {
      success: true,
      data: {
        enrolmentId: enrolment.id,
        enrolmentStatus: enrolment.status,
        recommendations: data,
        canReEnrol: settings.allowReEnrolment,
      },
    };
  }

  async decideRecommendation(
    enrolmentId: string,
    resultId: string,
    decision: 'APPROVED' | 'DISMISSED',
    actor?:
      | string
      | { userId?: string | null; role?: Role | string; name?: string | null },
  ) {
    const actorUserId = typeof actor === 'string' ? actor : actor?.userId ?? undefined;
    const actorRole = typeof actor === 'string' ? Role.ADMIN : actor?.role;
    const actorName =
      typeof actor === 'string' ? actor : actor?.name ?? actor?.userId ?? 'Admin';

    if (actorRole && actorRole !== Role.ADMIN) {
      if (!actorUserId) {
        throw new ForbiddenException('Staff identity is required to decide recommendations');
      }
      const assignment = await this.prisma.foundationalStaffAssignment.findUnique({
        where: {
          enrolmentId_staffUserId: {
            enrolmentId,
            staffUserId: actorUserId,
          },
        },
        select: { canVerify: true },
      });
      if (!assignment || !assignment.canVerify) {
        throw new ForbiddenException(
          'You must be assigned to this enrolment with verification permission to decide recommendations',
        );
      }
    }

    const result = await this.prisma.foundationalProgressionResult.findUnique({
      where: { id: resultId },
    });
    if (!result || result.enrolmentId !== enrolmentId) {
      throw new NotFoundException('Recommendation not found');
    }

    const enrolment = await this.prisma.foundationalEnrolment.findUnique({
      where: { id: enrolmentId },
      select: {
        userId: true,
        business: { select: { userId: true } },
        programmeVersion: { select: { settings: true } },
      },
    });
    const settings = mergeVersionSettings(enrolment?.programmeVersion.settings);
    if (
      settings.requireIndependentApproval &&
      actorUserId &&
      actorUserId === (enrolment?.business?.userId ?? enrolment?.userId)
    ) {
      throw new ForbiddenException(
        'You cannot decide recommendations for your own business',
      );
    }

    if (decision === 'APPROVED') {
      if (
        result.status === FoundationalProgressionStatus.APPROVED ||
        result.status === FoundationalProgressionStatus.CONVERTED
      ) {
        return { success: true, data: result };
      }
      if (result.status === FoundationalProgressionStatus.DISMISSED) {
        throw new ConflictException('This recommendation was already dismissed');
      }
    } else if (decision === 'DISMISSED') {
      if (result.status === FoundationalProgressionStatus.DISMISSED) {
        return { success: true, data: result };
      }
      if (result.status === FoundationalProgressionStatus.CONVERTED) {
        throw new ConflictException('Converted recommendations cannot be dismissed');
      }
    }

    const updated = await this.prisma.foundationalProgressionResult.update({
      where: { id: resultId },
      data:
        decision === 'APPROVED'
          ? {
              status: FoundationalProgressionStatus.APPROVED,
              approvedByUserId: actorUserId ?? null,
              approvedAt: new Date(),
            }
          : { status: FoundationalProgressionStatus.DISMISSED },
    });

    if (decision === 'APPROVED') {
      await this.notifications.notifyEnrolmentOwner(this.prisma, enrolmentId, {
        eventKey: `recommendation_approved:${result.id}`,
        title: 'A recommendation is ready for you',
        message: 'Your programme recommendation has been approved — view it on your outcome page.',
        link: '/dashboard/foundational?view=outcome',
      });
    }

    try {
      await this.prisma.auditLog.create({
        data: {
          action: `Foundational Recommendation ${decision}`,
          adminName: actorName,
          targetType: 'FoundationalProgressionResult',
          targetName: resultId,
          details: `Recommendation ${resultId} for enrolment ${enrolmentId} set to ${decision}`,
          category: 'Foundational Access',
        },
      });
    } catch (err) {
      this.logger.warn(`Audit log failed for recommendation decision: ${(err as Error).message}`);
    }

    return { success: true, data: updated };
  }

  /** Mark a progression result CONVERTED once a recommended purchase succeeds. */
  async markConverted(
    enrolmentId: string,
    outcome: {
      outcomeType?: FoundationalProgressionOutcomeType;
      accessPlanId?: string;
      membershipPlanId?: string;
      membershipTier?: string;
      reference?: string;
    },
  ) {
    const results = await this.prisma.foundationalProgressionResult.findMany({
      where: {
        enrolmentId,
        status: {
          in: [
            FoundationalProgressionStatus.APPROVED,
            FoundationalProgressionStatus.GENERATED,
          ],
        },
      },
      orderBy: [{ isPrimary: 'desc' }, { priority: 'asc' }, { createdAt: 'asc' }],
    });
    if (results.length === 0) return null;

    // Prefer APPROVED results over GENERATED, and exact plan/tier matches over broad outcomeType matches.
    const ranked = [...results].sort((a, b) => {
      const statusRank = (s: FoundationalProgressionStatus) =>
        s === FoundationalProgressionStatus.APPROVED ? 0 : 1;
      return statusRank(a.status) - statusRank(b.status);
    });

    const normalizedTier = outcome.membershipTier?.trim().toLowerCase() ?? null;

    const match =
      (outcome.accessPlanId
        ? ranked.find((result) => result.targetAccessPlanId === outcome.accessPlanId)
        : undefined) ??
      (outcome.membershipPlanId && normalizedTier
        ? ranked.find(
            (result) =>
              result.targetMembershipPlanId === outcome.membershipPlanId &&
              result.targetMembershipPlanTier?.toLowerCase() === normalizedTier,
          )
        : undefined) ??
      (outcome.membershipPlanId
        ? ranked.find((result) => result.targetMembershipPlanId === outcome.membershipPlanId)
        : undefined) ??
      (outcome.outcomeType
        ? ranked.find((result) => result.outcomeType === outcome.outcomeType)
        : undefined);

    if (!match) return null;
    return this.prisma.foundationalProgressionResult.update({
      where: { id: match.id },
      data: {
        status: FoundationalProgressionStatus.CONVERTED,
        conversionReference: outcome.reference ?? null,
      },
    });
  }

  /**
   * Look up a business's most recent Foundational Access enrolment that holds
   * an open (APPROVED or GENERATED) progression recommendation and mark the
   * matching recommendation as CONVERTED. Safe to invoke as a post-commit
   * fire-and-forget hook from membership, access-pass, or re-enrolment flows.
   */
  async markConvertedForBusiness(
    businessId: string,
    outcome: {
      outcomeType?: FoundationalProgressionOutcomeType;
      accessPlanId?: string;
      membershipPlanId?: string;
      membershipTier?: string;
      reference?: string;
      excludeEnrolmentId?: string;
    },
  ) {
    if (!businessId) return null;
    const candidateEnrolments = await this.prisma.foundationalEnrolment.findMany({
      where: {
        businessId,
        ...(outcome.excludeEnrolmentId ? { id: { not: outcome.excludeEnrolmentId } } : {}),
        progressionResults: {
          some: {
            status: {
              in: [
                FoundationalProgressionStatus.APPROVED,
                FoundationalProgressionStatus.GENERATED,
              ],
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
      take: 5,
    });

    for (const enrolment of candidateEnrolments) {
      const converted = await this.markConverted(enrolment.id, outcome);
      if (converted) return converted;
    }
    return null;
  }

  ensureValidDecision(decision: unknown): asserts decision is 'APPROVED' | 'DISMISSED' {
    if (decision !== 'APPROVED' && decision !== 'DISMISSED') {
      throw new BadRequestException('Decision must be APPROVED or DISMISSED');
    }
  }
}
