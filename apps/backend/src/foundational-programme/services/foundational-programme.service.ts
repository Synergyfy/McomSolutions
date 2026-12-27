import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  FoundationalActivityType,
  FoundationalCompletionMethod,
  FoundationalDeliveryLocation,
  FoundationalProgressionOutcomeType,
  FoundationalQuestionType,
  FoundationalVerificationMethod,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  DEFAULT_VERSION_SETTINGS,
  mergeVersionSettings,
} from '../foundational.constants';
import { FoundationalConditionService } from './foundational-condition.service';
import {
  CreateActivityDto,
  CreateFoundationalProgrammeDto,
  CreateFoundationalSectionDto,
  CreateProgrammeOptionDto,
  CreateProgressionRuleDto,
  CreateQuestionDto,
  DuplicateSectionDto,
  QuestionConditionInputDto,
  UpdateActivityDto,
  UpdateFoundationalProgrammeDto,
  UpdateFoundationalSectionDto,
  UpdateFoundationalVersionDto,
  UpdateProgrammeOptionDto,
  UpdateProgressionRuleDto,
  UpdateQuestionDto,
} from '../dto/foundational-programme.dto';

function jsonOrUndefined(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === null || value === undefined) return undefined;
  return value as Prisma.InputJsonValue;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
}

const EXTERNAL_ACTIVITY_TYPES: FoundationalActivityType[] = [
  FoundationalActivityType.WEBINAR,
  FoundationalActivityType.EXTERNAL_ACTIVITY,
  FoundationalActivityType.CAMPAIGN_ACTIVITY,
  FoundationalActivityType.EVENT_ACTIVITY,
  FoundationalActivityType.LINK_ACTIVITY,
];

const QUESTION_DRIVEN_TYPES: FoundationalActivityType[] = [
  FoundationalActivityType.INFORMATION_FORM,
  FoundationalActivityType.QUESTIONNAIRE,
  FoundationalActivityType.ASSESSMENT,
  FoundationalActivityType.QUIZ,
  FoundationalActivityType.FINAL_ASSESSMENT,
];

const CHOICE_QUESTION_TYPES: FoundationalQuestionType[] = [
  FoundationalQuestionType.SINGLE_CHOICE,
  FoundationalQuestionType.MULTI_CHOICE,
  FoundationalQuestionType.DROPDOWN,
  FoundationalQuestionType.CONDITIONAL_CHOICE,
];

function defaultActivityBehavior(activityType: FoundationalActivityType): {
  deliveryLocation: FoundationalDeliveryLocation;
  completionMethod: FoundationalCompletionMethod;
  verificationMethod: FoundationalVerificationMethod;
  requiresReview: boolean;
} {
  switch (activityType) {
    case FoundationalActivityType.WEBINAR:
    case FoundationalActivityType.EXTERNAL_ACTIVITY:
    case FoundationalActivityType.CAMPAIGN_ACTIVITY:
    case FoundationalActivityType.EVENT_ACTIVITY:
    case FoundationalActivityType.DOCUMENT_SUBMISSION:
    case FoundationalActivityType.LINK_ACTIVITY:
      return {
        deliveryLocation: EXTERNAL_ACTIVITY_TYPES.includes(activityType)
          ? FoundationalDeliveryLocation.EXTERNAL
          : FoundationalDeliveryLocation.CHS,
        completionMethod: FoundationalCompletionMethod.EVIDENCE,
        verificationMethod: FoundationalVerificationMethod.EVIDENCE,
        requiresReview: true,
      };
    case FoundationalActivityType.PRACTICAL_TASK:
    case FoundationalActivityType.REVIEW_ACTIVITY:
      return {
        deliveryLocation: FoundationalDeliveryLocation.CHS,
        completionMethod: FoundationalCompletionMethod.MANUAL,
        verificationMethod: FoundationalVerificationMethod.ADMIN,
        requiresReview: true,
      };
    default:
      return {
        deliveryLocation: FoundationalDeliveryLocation.CHS,
        completionMethod: FoundationalCompletionMethod.AUTO,
        verificationMethod: FoundationalVerificationMethod.AUTO,
        requiresReview: false,
      };
  }
}

@Injectable()
export class FoundationalProgrammeService {
  private readonly logger = new Logger(FoundationalProgrammeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly conditions: FoundationalConditionService,
  ) {}

  // ─── Programmes ───────────────────────────────────────────────────────────

  async listProgrammes() {
    const programmes = await this.prisma.foundationalProgramme.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        currentVersion: {
          select: { id: true, versionNumber: true, status: true, publishedAt: true },
        },
        options: { orderBy: { sortOrder: 'asc' } },
        _count: { select: { versions: true, enrolments: true } },
      },
    });
    return { success: true, data: programmes };
  }

  async createProgramme(dto: CreateFoundationalProgrammeDto, actorUserId?: string) {
    let slug = dto.slug?.trim() || slugify(dto.name);
    if (!slug) slug = `programme-${Date.now()}`;
    const existingSlug = await this.prisma.foundationalProgramme.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (existingSlug) {
      if (dto.slug) {
        throw new BadRequestException('A programme with this slug already exists');
      }
      slug = `${slug}-${Math.random().toString(36).slice(2, 7)}`;
    }

    const programme = await this.prisma.foundationalProgramme.create({
      data: {
        slug,
        name: dto.name.trim(),
        shortDescription: dto.shortDescription?.trim() || null,
        description: dto.description,
        imageUrl: dto.imageUrl?.trim() || null,
        objectives: dto.objectives ? (dto.objectives as Prisma.InputJsonValue) : undefined,
        deliveryMode: dto.deliveryMode ?? 'HYBRID',
        availableFrom: dto.availableFrom ? new Date(dto.availableFrom) : null,
        availableUntil: dto.availableUntil ? new Date(dto.availableUntil) : null,
        ownerAdminId: dto.ownerAdminId ?? actorUserId ?? null,
        versions: {
          create: {
            versionNumber: 1,
            status: 'DRAFT',
            settings: DEFAULT_VERSION_SETTINGS as unknown as Prisma.InputJsonValue,
            createdBy: actorUserId ?? null,
          },
        },
      },
      include: {
        versions: true,
        options: true,
      },
    });
    return { success: true, data: programme };
  }

  async getProgramme(id: string) {
    const programme = await this.prisma.foundationalProgramme.findUnique({
      where: { id },
      include: {
        currentVersion: {
          select: { id: true, versionNumber: true, status: true, publishedAt: true },
        },
        versions: { orderBy: { versionNumber: 'desc' } },
        options: { orderBy: { sortOrder: 'asc' } },
        _count: { select: { enrolments: true } },
      },
    });
    if (!programme) throw new NotFoundException('Programme not found');
    return { success: true, data: programme };
  }

  async updateProgramme(id: string, dto: UpdateFoundationalProgrammeDto) {
    const existing = await this.prisma.foundationalProgramme.findUnique({
      where: { id },
      select: { id: true, slug: true, currentVersionId: true },
    });
    if (!existing) throw new NotFoundException('Programme not found');

    if (dto.slug && dto.slug !== existing.slug) {
      const clash = await this.prisma.foundationalProgramme.findUnique({
        where: { slug: dto.slug },
        select: { id: true },
      });
      if (clash) throw new BadRequestException('A programme with this slug already exists');
    }

    const data: Prisma.FoundationalProgrammeUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.slug !== undefined) data.slug = dto.slug;
    if (dto.shortDescription !== undefined) {
      data.shortDescription = dto.shortDescription?.trim() || null;
    }
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.imageUrl !== undefined) data.imageUrl = dto.imageUrl?.trim() || null;
    if (dto.objectives !== undefined) {
      data.objectives = dto.objectives as unknown as Prisma.InputJsonValue;
    }
    if (dto.deliveryMode !== undefined) data.deliveryMode = dto.deliveryMode;
    if (dto.availableFrom !== undefined) {
      data.availableFrom = dto.availableFrom ? new Date(dto.availableFrom) : null;
    }
    if (dto.availableUntil !== undefined) {
      data.availableUntil = dto.availableUntil ? new Date(dto.availableUntil) : null;
    }
    if (dto.ownerAdminId !== undefined) data.ownerAdminId = dto.ownerAdminId;
    if (dto.status !== undefined) {
      if (dto.status === 'PUBLISHED' && !existing.currentVersionId) {
        const publishedVersion = await this.prisma.foundationalProgrammeVersion.findFirst({
          where: { programmeId: id, status: 'PUBLISHED' },
          orderBy: { versionNumber: 'desc' },
          select: { id: true },
        });
        if (!publishedVersion) {
          throw new BadRequestException(
            'Publish a programme version before marking the programme as published',
          );
        }
        data.currentVersion = { connect: { id: publishedVersion.id } };
      }
      data.status = dto.status;
    }

    const programme = await this.prisma.foundationalProgramme.update({
      where: { id },
      data,
    });
    return { success: true, data: programme };
  }

  async deleteProgramme(id: string) {
    const programme = await this.prisma.foundationalProgramme.findUnique({
      where: { id },
      select: { id: true, _count: { select: { enrolments: true } } },
    });
    if (!programme) throw new NotFoundException('Programme not found');
    if (programme._count.enrolments > 0) {
      throw new ConflictException(
        'Programme has enrolments and cannot be deleted — archive it instead',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.foundationalProgramme.update({
        where: { id },
        data: { currentVersionId: null },
      });
      await tx.foundationalProgramme.delete({ where: { id } });
    });
    return { success: true, message: 'Programme deleted' };
  }

  // ─── Versions ─────────────────────────────────────────────────────────────

  async listVersions(programmeId: string) {
    const programme = await this.prisma.foundationalProgramme.findUnique({
      where: { id: programmeId },
      select: { id: true },
    });
    if (!programme) throw new NotFoundException('Programme not found');
    const versions = await this.prisma.foundationalProgrammeVersion.findMany({
      where: { programmeId },
      orderBy: { versionNumber: 'desc' },
      include: {
        _count: { select: { sections: true, activities: true, enrolments: true } },
      },
    });
    return {
      success: true,
      data: versions.map((version) => ({
        ...version,
        settings: mergeVersionSettings(version.settings),
      })),
    };
  }

  private versionTreeInclude = {
    sections: {
      orderBy: { sortOrder: 'asc' as const },
      include: {
        dependents: { select: { id: true, sectionKey: true, title: true } },
        activities: {
          orderBy: { sortOrder: 'asc' as const },
          include: {
            options: { select: { optionId: true } },
            questions: {
              orderBy: { sortOrder: 'asc' as const },
              include: {
                options: { orderBy: { sortOrder: 'asc' as const } },
                conditions: true,
              },
            },
          },
        },
      },
    },
    activities: {
      orderBy: { sortOrder: 'asc' as const },
      include: {
        options: { select: { optionId: true } },
        questions: {
          orderBy: { sortOrder: 'asc' as const },
          include: {
            options: { orderBy: { sortOrder: 'asc' as const } },
            conditions: true,
          },
        },
      },
    },
    progressionRules: {
      orderBy: [{ priority: 'asc' as const }, { createdAt: 'asc' as const }],
      include: {
        targetAccessPlan: { select: { id: true, name: true, archived: true } },
        targetMembershipPlan: { select: { id: true, name: true, archived: true } },
      },
    },
  };

  async getVersion(versionId: string) {
    const version = await this.prisma.foundationalProgrammeVersion.findUnique({
      where: { id: versionId },
      include: {
        programme: { select: { id: true, name: true, slug: true, status: true } },
        ...this.versionTreeInclude,
      },
    });
    if (!version) throw new NotFoundException('Programme version not found');
    return {
      success: true,
      data: { ...version, settings: mergeVersionSettings(version.settings) },
    };
  }

  async createVersion(programmeId: string, actorUserId?: string) {
    const programme = await this.prisma.foundationalProgramme.findUnique({
      where: { id: programmeId },
      include: {
        versions: {
          orderBy: { versionNumber: 'desc' },
          include: {
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: {
                activities: {
                  orderBy: { sortOrder: 'asc' },
                  include: {
                    options: true,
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
            },
            progressionRules: {
              orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
            },
          },
        },
      },
    });
    if (!programme) throw new NotFoundException('Programme not found');

    const source =
      programme.versions.find((version) => version.id === programme.currentVersionId) ??
      programme.versions[0] ??
      null;
    const nextVersionNumber = (programme.versions[0]?.versionNumber ?? 0) + 1;

    const created = await this.prisma.$transaction(async (tx) => {
      const newVersion = await tx.foundationalProgrammeVersion.create({
        data: {
          programmeId,
          versionNumber: nextVersionNumber,
          status: 'DRAFT',
          settings:
            (source?.settings as Prisma.InputJsonValue | undefined) ??
            (DEFAULT_VERSION_SETTINGS as unknown as Prisma.InputJsonValue),
          createdBy: actorUserId ?? null,
        },
      });
      if (!source) return newVersion;

      const sectionIdMap = new Map<string, string>();
      for (const section of source.sections) {
        const newSection = await tx.foundationalSection.create({
          data: {
            versionId: newVersion.id,
            sectionKey: section.sectionKey,
            title: section.title,
            description: section.description,
            sortOrder: section.sortOrder,
            isMandatory: section.isMandatory,
            isActive: section.isActive,
            unlockMode: section.unlockMode,
            availabilityRule: jsonOrUndefined(section.availabilityRule),
          },
        });
        sectionIdMap.set(section.id, newSection.id);
      }

      const activityIdByKey = new Map<string, string>();
      const oldActivityToNewId = new Map<string, string>();
      const questionIdMap = new Map<string, string>();
      const pendingConditions: Array<{
        newQuestionId: string;
        sourceOldQuestionId: string | null;
        logic: unknown;
        effect: string;
      }> = [];

      for (const section of source.sections) {
        const newSectionId = sectionIdMap.get(section.id)!;
        for (const activity of section.activities) {
          const newActivity = await tx.foundationalActivity.create({
            data: {
              versionId: newVersion.id,
              sectionId: newSectionId,
              activityKey: activity.activityKey,
              title: activity.title,
              description: activity.description,
              instructions: activity.instructions,
              activityType: activity.activityType,
              deliveryLocation: activity.deliveryLocation,
              sortOrder: activity.sortOrder,
              isMandatory: activity.isMandatory,
              isActive: activity.isActive,
              dueOffsetDays: activity.dueOffsetDays,
              estimatedMinutes: activity.estimatedMinutes,
              allowLateSubmission: activity.allowLateSubmission,
              points: activity.points,
              affectsProgression: activity.affectsProgression,
              completionMethod: activity.completionMethod,
              verificationMethod: activity.verificationMethod,
              requiresReview: activity.requiresReview,
              config: jsonOrUndefined(activity.config),
              availabilityRule: jsonOrUndefined(activity.availabilityRule),
              assessmentConfig: jsonOrUndefined(activity.assessmentConfig),
              ...(activity.options.length > 0
                ? {
                    options: {
                      create: activity.options.map((option) => ({
                        optionId: option.optionId,
                      })),
                    },
                  }
                : {}),
            },
          });
          activityIdByKey.set(activity.activityKey, newActivity.id);
          oldActivityToNewId.set(activity.id, newActivity.id);

          for (const question of activity.questions) {
            const newQuestion = await tx.foundationalActivityQuestion.create({
              data: {
                activityId: newActivity.id,
                sortOrder: question.sortOrder,
                questionKey: question.questionKey,
                label: question.label,
                helpText: question.helpText,
                placeholder: question.placeholder,
                questionType: question.questionType,
                isRequired: question.isRequired,
                validation: jsonOrUndefined(question.validation),
                scoring: jsonOrUndefined(question.scoring),
                ...(question.options.length > 0
                  ? {
                      options: {
                        create: question.options.map((option) => ({
                          label: option.label,
                          value: option.value,
                          sortOrder: option.sortOrder,
                          score: option.score,
                          metadata: jsonOrUndefined(option.metadata),
                        })),
                      },
                    }
                  : {}),
              },
            });
            questionIdMap.set(question.id, newQuestion.id);
            for (const condition of question.conditions) {
              pendingConditions.push({
                newQuestionId: newQuestion.id,
                sourceOldQuestionId: condition.sourceQuestionId,
                logic: condition.logic,
                effect: condition.effect,
              });
            }
          }
        }
      }

      for (const condition of pendingConditions) {
        await tx.foundationalQuestionCondition.create({
          data: {
            questionId: condition.newQuestionId,
            sourceQuestionId: condition.sourceOldQuestionId
              ? questionIdMap.get(condition.sourceOldQuestionId) ?? null
              : null,
            logic: condition.logic as Prisma.InputJsonValue,
            effect: condition.effect,
          },
        });
      }

      for (const section of source.sections) {
        const newSectionId = sectionIdMap.get(section.id)!;
        const dependsOnSectionId = section.dependsOnSectionId
          ? sectionIdMap.get(section.dependsOnSectionId) ?? null
          : null;
        let dependsOnActivityId: string | null = null;
        if (section.dependsOnActivityId) {
          dependsOnActivityId =
            oldActivityToNewId.get(section.dependsOnActivityId) ??
            activityIdByKey.get(section.dependsOnActivityId) ??
            null;
        }
        if (dependsOnSectionId || dependsOnActivityId || section.dependsOnSectionId) {
          await tx.foundationalSection.update({
            where: { id: newSectionId },
            data: {
              dependsOnSectionId,
              ...(dependsOnActivityId ? { dependsOnActivityId } : {}),
            },
          });
        }
      }

      for (const rule of source.progressionRules) {
        await tx.foundationalProgressionRule.create({
          data: {
            versionId: newVersion.id,
            name: rule.name,
            description: rule.description,
            priority: rule.priority,
            isActive: rule.isActive,
            conditions: rule.conditions as Prisma.InputJsonValue,
            outcomeType: rule.outcomeType,
            targetAccessPlanId: rule.targetAccessPlanId,
            targetMembershipPlanId: rule.targetMembershipPlanId,
            targetMembershipPlanTier: rule.targetMembershipPlanTier,
            targetMembershipDurationDays: rule.targetMembershipDurationDays,
            recommendationMessage: rule.recommendationMessage,
            requiresApproval: rule.requiresApproval,
            config: jsonOrUndefined(rule.config),
          },
        });
      }

      return newVersion;
    });

    return { success: true, data: created };
  }

  async updateVersion(versionId: string, dto: UpdateFoundationalVersionDto) {
    const version = await this.prisma.foundationalProgrammeVersion.findUnique({
      where: { id: versionId },
      select: { id: true, status: true, settings: true },
    });
    if (!version) throw new NotFoundException('Programme version not found');
    if (version.status !== 'DRAFT') {
      throw new ConflictException('Only draft versions can be edited');
    }
    const merged = mergeVersionSettings({
      ...mergeVersionSettings(version.settings),
      ...(dto.settings ?? {}),
    });
    const updated = await this.prisma.foundationalProgrammeVersion.update({
      where: { id: versionId },
      data: { settings: merged as unknown as Prisma.InputJsonValue },
    });
    return {
      success: true,
      data: { ...updated, settings: mergeVersionSettings(updated.settings) },
    };
  }

  async previewVersion(versionId: string) {
    const version = await this.getVersion(versionId);
    const errors = await this.validateVersionForPublish(versionId);
    return {
      success: true,
      data: {
        valid: errors.length === 0,
        errors,
        version: version.data,
      },
    };
  }

  async publishVersion(versionId: string, actorUserId?: string, actorName?: string) {
    const version = await this.prisma.foundationalProgrammeVersion.findUnique({
      where: { id: versionId },
      include: { programme: { select: { id: true, status: true } } },
    });
    if (!version) throw new NotFoundException('Programme version not found');
    if (version.status !== 'DRAFT') {
      throw new ConflictException('Only draft versions can be published');
    }
    if (version.programme.status === 'ARCHIVED') {
      throw new ConflictException('Archived programmes cannot be published');
    }
    const errors = await this.validateVersionForPublish(versionId);
    if (errors.length > 0) {
      throw new BadRequestException(errors);
    }

    const now = new Date();
    const published = await this.prisma.$transaction(async (tx) => {
      await tx.foundationalProgrammeVersion.updateMany({
        where: {
          programmeId: version.programmeId,
          status: 'PUBLISHED',
          id: { not: versionId },
        },
        data: { status: 'ARCHIVED' },
      });
      const updated = await tx.foundationalProgrammeVersion.update({
        where: { id: versionId },
        data: {
          status: 'PUBLISHED',
          publishedAt: now,
          publishedBy: actorUserId ?? actorName ?? 'Admin',
        },
      });
      await tx.foundationalProgramme.update({
        where: { id: version.programmeId },
        data: {
          currentVersionId: versionId,
          ...(version.programme.status === 'DRAFT' ? { status: 'PUBLISHED' } : {}),
        },
      });
      return updated;
    });

    await this.logAudit(
      'Foundational Programme Version Published',
      versionId,
      `Published version ${version.versionNumber}`,
      actorName ?? 'Admin',
    );
    return { success: true, data: published };
  }

  private async validateVersionForPublish(versionId: string): Promise<string[]> {
    const version = await this.prisma.foundationalProgrammeVersion.findUnique({
      where: { id: versionId },
      include: {
        programme: {
          include: { options: true },
        },
        sections: {
          orderBy: { sortOrder: 'asc' },
          include: { activities: { orderBy: { sortOrder: 'asc' } } },
        },
        activities: {
          orderBy: { sortOrder: 'asc' },
          include: {
            options: { include: { option: { select: { programmeId: true } } } },
            questions: {
              orderBy: { sortOrder: 'asc' },
              include: { options: true, conditions: true },
            },
          },
        },
        progressionRules: true,
      },
    });
    if (!version) return ['Programme version not found'];

    const errors: string[] = [];
    const programme = version.programme;

    if (programme.status === 'ARCHIVED') {
      errors.push('Programme is archived and cannot be published');
    }
    const activeOptions = programme.options.filter((option) => option.isActive);
    if (activeOptions.length === 0) {
      errors.push('Programme must have at least one active participation option');
    }
    for (const option of activeOptions) {
      if (option.durationDays <= 0) {
        errors.push(`Option "${option.name}" must have a duration greater than zero`);
      }
      if (option.price < 0 || !Number.isFinite(option.price)) {
        errors.push(`Option "${option.name}" must have a non-negative price`);
      }
      if (!option.name.trim()) {
        errors.push('Every active option must have a name');
      }
      if (option.availableFrom && option.availableUntil && option.availableFrom > option.availableUntil) {
        errors.push(`Option "${option.name}" availability window is invalid`);
      }
    }

    const sectionById = new Map(version.sections.map((section) => [section.id, section]));
    const sectionByKey = new Map(version.sections.map((section) => [section.sectionKey, section]));
    const activityById = new Map(version.activities.map((activity) => [activity.id, activity]));
    const activityByKey = new Map(version.activities.map((activity) => [activity.activityKey, activity]));

    const activeSections = version.sections.filter((section) => section.isActive);
    const activeActivities = version.activities.filter(
      (activity) => activity.isActive && sectionById.get(activity.sectionId)?.isActive,
    );
    if (activeSections.length === 0) {
      errors.push('Version must have at least one active section');
    }
    if (activeActivities.length === 0) {
      errors.push('Version must have at least one active activity in an active section');
    }

    for (const section of version.sections) {
      const label = `Section "${section.title}" (${section.sectionKey})`;
      if (section.availabilityRule) {
        const ruleErrors = this.conditions.validate(section.availabilityRule, 'availabilityRule');
        ruleErrors.forEach((error) => errors.push(`${label}: ${error}`));
      }
      if (section.unlockMode === 'AFTER_SECTION') {
        if (!section.dependsOnSectionId) {
          errors.push(`${label}: AFTER_SECTION unlock requires a dependency section`);
        } else if (!sectionById.has(section.dependsOnSectionId)) {
          errors.push(`${label}: dependent section does not exist in this version`);
        } else if (section.dependsOnSectionId === section.id) {
          errors.push(`${label}: a section cannot depend on itself`);
        }
      }
      if (section.unlockMode === 'AFTER_ACTIVITY') {
        if (!section.dependsOnActivityId) {
          errors.push(`${label}: AFTER_ACTIVITY unlock requires a dependency activity`);
        } else if (
          !activityById.has(section.dependsOnActivityId) &&
          !activityByKey.has(section.dependsOnActivityId)
        ) {
          errors.push(`${label}: dependent activity does not exist in this version`);
        }
      }
    }

    // Detect section dependency cycles among active sections.
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const hasCycle = (sectionId: string): boolean => {
      if (visiting.has(sectionId)) return true;
      if (visited.has(sectionId)) return false;
      visiting.add(sectionId);
      const section = sectionById.get(sectionId);
      const dependencyId = section?.dependsOnSectionId;
      if (dependencyId && sectionById.has(dependencyId)) {
        if (hasCycle(dependencyId)) return true;
      }
      visiting.delete(sectionId);
      visited.add(sectionId);
      return false;
    };
    for (const section of activeSections) {
      if (hasCycle(section.id)) {
        errors.push(`Section "${section.title}": section dependencies form a cycle`);
        break;
      }
    }

    for (const activity of version.activities) {
      const label = `Activity "${activity.title}" (${activity.activityKey})`;
      if (activity.isActive) {
        const section = sectionById.get(activity.sectionId);
        if (!section || !section.isActive) {
          errors.push(`${label}: active activity cannot belong to an inactive or missing section`);
        }
      }
      if (activity.availabilityRule) {
        this.conditions.validate(activity.availabilityRule, 'availabilityRule').forEach((error) =>
          errors.push(`${label}: ${error}`),
        );
      }
      for (const optionLink of activity.options) {
        if (optionLink.option.programmeId !== programme.id) {
          errors.push(`${label}: option restriction references another programme's option`);
        }
      }
      if (!activity.isActive) continue;

      if (activity.dueOffsetDays !== null && activity.dueOffsetDays < 0) {
        errors.push(`${label}: due offset cannot be negative`);
      }

      if (QUESTION_DRIVEN_TYPES.includes(activity.activityType) && activity.questions.length === 0) {
        errors.push(`${label}: ${activity.activityType.toLowerCase()} requires at least one question`);
      }

      const questionById = new Map(activity.questions.map((question) => [question.id, question]));
      const questionKeys = new Set<string>();
      for (const question of activity.questions) {
        if (questionKeys.has(question.questionKey)) {
          errors.push(`${label}: duplicate question key "${question.questionKey}"`);
        }
        questionKeys.add(question.questionKey);
        if (
          CHOICE_QUESTION_TYPES.includes(question.questionType) &&
          question.options.length === 0
        ) {
          errors.push(
            `${label} → "${question.questionKey}": choice questions require at least one option`,
          );
        }
        const optionValues = new Set<string>();
        for (const option of question.options) {
          const value = option.value.trim();
          if (!value) {
            errors.push(`${label} → "${question.questionKey}": option value cannot be empty`);
          }
          if (optionValues.has(value)) {
            errors.push(
              `${label} → "${question.questionKey}": duplicate option value "${value}"`,
            );
          }
          optionValues.add(value);
          if (!option.label.trim()) {
            errors.push(`${label} → "${question.questionKey}": option label is required`);
          }
        }
        const validation = question.validation;
        if (validation && typeof validation === 'object' && !Array.isArray(validation)) {
          const record = validation as Record<string, unknown>;
          if (
            typeof record.min === 'number' &&
            typeof record.max === 'number' &&
            record.min > record.max
          ) {
            errors.push(`${label} → "${question.questionKey}": min cannot exceed max`);
          }
          if (
            typeof record.minLength === 'number' &&
            typeof record.maxLength === 'number' &&
            record.minLength > record.maxLength
          ) {
            errors.push(`${label} → "${question.questionKey}": minLength cannot exceed maxLength`);
          }
        }
        for (const condition of question.conditions) {
          if (!['SHOW', 'HIDE', 'REQUIRE'].includes(condition.effect)) {
            errors.push(
              `${label} → "${question.questionKey}": invalid condition effect "${condition.effect}"`,
            );
          }
          this.conditions
            .validate(condition.logic, 'condition')
            .forEach((error) => errors.push(`${label} → "${question.questionKey}": ${error}`));
          if (condition.sourceQuestionId) {
            if (!questionById.has(condition.sourceQuestionId)) {
              errors.push(
                `${label} → "${question.questionKey}": condition source question is missing`,
              );
            } else if (condition.sourceQuestionId === question.id) {
              errors.push(
                `${label} → "${question.questionKey}": condition cannot reference itself`,
              );
            }
          }
        }
      }

      if (
        (EXTERNAL_ACTIVITY_TYPES.includes(activity.activityType) ||
          activity.deliveryLocation !== FoundationalDeliveryLocation.CHS) &&
        activity.completionMethod === FoundationalCompletionMethod.AUTO
      ) {
        errors.push(
          `${label}: external activities cannot use automatic completion — require evidence or external verification`,
        );
      }

      const config =
        activity.config && typeof activity.config === 'object' && !Array.isArray(activity.config)
          ? (activity.config as Record<string, unknown>)
          : {};
      if (
        activity.activityType === FoundationalActivityType.QUIZ &&
        activity.questions.length > 0
      ) {
        const passScore =
          (config.passScore as unknown) ??
          (config.quizMinScore as unknown);
        const assessmentConfig =
          activity.assessmentConfig &&
          typeof activity.assessmentConfig === 'object' &&
          !Array.isArray(activity.assessmentConfig)
            ? (activity.assessmentConfig as Record<string, unknown>)
            : {};
        const minimumPassScore =
          passScore ?? assessmentConfig.minimumPassScore ?? undefined;
        if (typeof minimumPassScore !== 'number' || !Number.isFinite(minimumPassScore)) {
          errors.push(`${label}: quiz requires a pass score (config.passScore)`);
        } else if (minimumPassScore < 0 || minimumPassScore > 100) {
          errors.push(`${label}: quiz pass score must be between 0 and 100`);
        }
      }
      if (
        activity.activityType === FoundationalActivityType.ASSESSMENT ||
        activity.activityType === FoundationalActivityType.FINAL_ASSESSMENT
      ) {
        const assessmentConfig = activity.assessmentConfig;
        if (assessmentConfig && typeof assessmentConfig === 'object' && !Array.isArray(assessmentConfig)) {
          const record = assessmentConfig as Record<string, any>;
          if (record.categories !== undefined) {
            if (!Array.isArray(record.categories)) {
              errors.push(`${label}: assessmentConfig.categories must be an array`);
            } else {
              const keys = new Set<string>();
              for (const category of record.categories) {
                if (!category || typeof category.key !== 'string' || !category.key.trim()) {
                  errors.push(`${label}: assessment category key is required`);
                  continue;
                }
                if (keys.has(category.key)) {
                  errors.push(`${label}: duplicate assessment category "${category.key}"`);
                }
                keys.add(category.key);
              }
            }
          }
          if (record.resultBands !== undefined) {
            if (!Array.isArray(record.resultBands)) {
              errors.push(`${label}: assessmentConfig.resultBands must be an array`);
            } else {
              for (const band of record.resultBands) {
                if (!band || typeof band.id !== 'string' || !band.id.trim()) {
                  errors.push(`${label}: assessment result band requires an id`);
                  continue;
                }
                const min = Number(band.minPercent);
                const max = Number(band.maxPercent);
                if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) {
                  errors.push(`${label}: assessment result band "${band.id}" has invalid bounds`);
                }
              }
            }
          }
        }
      }

      const needsExternalInstruction =
        EXTERNAL_ACTIVITY_TYPES.includes(activity.activityType) ||
        ([FoundationalDeliveryLocation.EXTERNAL, FoundationalDeliveryLocation.HYBRID] as FoundationalDeliveryLocation[]).includes(
          activity.deliveryLocation,
        );
      if (needsExternalInstruction) {
        const rawUrl =
          (typeof config.externalUrl === 'string' && config.externalUrl.trim()) ||
          (typeof config.url === 'string' && config.url.trim()) ||
          '';
        let validUrl = false;
        if (rawUrl) {
          try {
            const parsed = new URL(rawUrl);
            validUrl = ['http:', 'https:'].includes(parsed.protocol);
          } catch {
            validUrl = false;
          }
        }
        const hasInstructions =
          typeof activity.instructions === 'string' && activity.instructions.trim().length >= 10;
        if (!validUrl && !hasInstructions) {
          errors.push(
            `${label}: external activities require a valid external URL or clear instructions`,
          );
        }
      }
    }

    for (const rule of version.progressionRules) {
      const label = `Progression rule "${rule.name}"`;
      this.conditions
        .validate(rule.conditions, 'conditions')
        .forEach((error) => errors.push(`${label}: ${error}`));
      if (!rule.isActive) continue;

      if (rule.outcomeType === FoundationalProgressionOutcomeType.ACCESS_PASS) {
        if (!rule.targetAccessPlanId) {
          errors.push(`${label}: select a target access pass`);
        } else {
          const plan = await this.prisma.accessPlan.findFirst({
            where: { id: rule.targetAccessPlanId, deletedAt: null },
            select: { id: true, name: true, archived: true },
          });
          if (!plan) errors.push(`${label}: target access pass no longer exists`);
          else if (plan.archived) errors.push(`${label}: target access pass is archived`);
        }
      } else if (rule.outcomeType === FoundationalProgressionOutcomeType.MEMBERSHIP) {
        if (!rule.targetMembershipPlanId) {
          errors.push(`${label}: select a target membership plan`);
        } else {
          const plan = await this.prisma.membershipPlan.findFirst({
            where: { id: rule.targetMembershipPlanId, deletedAt: null },
            select: { id: true, name: true, archived: true, tiers: { select: { tier: true } } },
          });
          if (!plan) errors.push(`${label}: target membership plan no longer exists`);
          else {
            if (plan.archived) errors.push(`${label}: target membership plan is archived`);
            if (
              rule.targetMembershipPlanTier &&
              !plan.tiers.some((tier) => tier.tier === rule.targetMembershipPlanTier)
            ) {
              errors.push(`${label}: membership plan does not offer the selected tier`);
            }
          }
        }
      }
    }

    return errors;
  }

  // ─── Options ──────────────────────────────────────────────────────────────

  async listOptions(programmeId: string) {
    const programme = await this.prisma.foundationalProgramme.findUnique({
      where: { id: programmeId },
      select: { id: true },
    });
    if (!programme) throw new NotFoundException('Programme not found');
    const options = await this.prisma.foundationalProgrammeOption.findMany({
      where: { programmeId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: { _count: { select: { enrolments: true, activities: true } } },
    });
    return { success: true, data: options };
  }

  async createOption(programmeId: string, dto: CreateProgrammeOptionDto) {
    const programme = await this.prisma.foundationalProgramme.findUnique({
      where: { id: programmeId },
      select: { id: true },
    });
    if (!programme) throw new NotFoundException('Programme not found');
    if (dto.availableFrom && dto.availableUntil && new Date(dto.availableFrom) > new Date(dto.availableUntil)) {
      throw new BadRequestException('availableFrom must be before availableUntil');
    }
    const option = await this.prisma.foundationalProgrammeOption.create({
      data: {
        programmeId,
        name: dto.name.trim(),
        durationDays: dto.durationDays,
        price: dto.price,
        currency: (dto.currency ?? 'GBP').toUpperCase(),
        isActive: dto.isActive ?? true,
        availableFrom: dto.availableFrom ? new Date(dto.availableFrom) : null,
        availableUntil: dto.availableUntil ? new Date(dto.availableUntil) : null,
        sortOrder: dto.sortOrder ?? 0,
        optionsConfig: jsonOrUndefined(dto.optionsConfig),
      },
    });
    return { success: true, data: option };
  }

  async updateOption(optionId: string, dto: UpdateProgrammeOptionDto) {
    const existing = await this.prisma.foundationalProgrammeOption.findUnique({
      where: { id: optionId },
    });
    if (!existing) throw new NotFoundException('Programme option not found');
    const from = dto.availableFrom !== undefined ? (dto.availableFrom ? new Date(dto.availableFrom) : null) : existing.availableFrom;
    const until = dto.availableUntil !== undefined ? (dto.availableUntil ? new Date(dto.availableUntil) : null) : existing.availableUntil;
    if (from && until && from > until) {
      throw new BadRequestException('availableFrom must be before availableUntil');
    }
    const updated = await this.prisma.foundationalProgrammeOption.update({
      where: { id: optionId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.durationDays !== undefined ? { durationDays: dto.durationDays } : {}),
        ...(dto.price !== undefined ? { price: dto.price } : {}),
        ...(dto.currency !== undefined ? { currency: dto.currency.toUpperCase() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.optionsConfig !== undefined
          ? { optionsConfig: jsonOrUndefined(dto.optionsConfig) }
          : {}),
        availableFrom: from,
        availableUntil: until,
      },
    });
    return { success: true, data: updated };
  }

  async deleteOption(optionId: string) {
    const existing = await this.prisma.foundationalProgrammeOption.findUnique({
      where: { id: optionId },
      select: { id: true, _count: { select: { enrolments: true } } },
    });
    if (!existing) throw new NotFoundException('Programme option not found');
    if (existing._count.enrolments > 0) {
      throw new ConflictException(
        'Option has enrolments and cannot be deleted — deactivate it instead',
      );
    }
    await this.prisma.foundationalProgrammeOption.delete({ where: { id: optionId } });
    return { success: true, message: 'Programme option deleted' };
  }

  // ─── Sections ─────────────────────────────────────────────────────────────

  private async assertDraftVersion(versionId: string) {
    const version = await this.prisma.foundationalProgrammeVersion.findUnique({
      where: { id: versionId },
      select: { id: true, status: true, programmeId: true },
    });
    if (!version) throw new NotFoundException('Programme version not found');
    if (version.status !== 'DRAFT') {
      throw new ConflictException(
        'Published and archived versions are immutable — create a new draft version to edit content',
      );
    }
    return version;
  }

  async listSections(versionId: string) {
    const version = await this.prisma.foundationalProgrammeVersion.findUnique({
      where: { id: versionId },
      select: { id: true },
    });
    if (!version) throw new NotFoundException('Programme version not found');
    const sections = await this.prisma.foundationalSection.findMany({
      where: { versionId },
      orderBy: { sortOrder: 'asc' },
      include: {
        activities: {
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            activityKey: true,
            title: true,
            activityType: true,
            isActive: true,
            isMandatory: true,
            sortOrder: true,
            _count: { select: { questions: true } },
          },
        },
      },
    });
    return { success: true, data: sections };
  }

  async createSection(versionId: string, dto: CreateFoundationalSectionDto) {
    const version = await this.assertDraftVersion(versionId);
    const sectionKey =
      dto.sectionKey?.trim() || slugify(dto.title).replace(/-/g, '_') || `section_${Date.now()}`;
    const existing = await this.prisma.foundationalSection.findUnique({
      where: { versionId_sectionKey: { versionId, sectionKey } },
      select: { id: true },
    });
    if (existing) {
      throw new BadRequestException(`Section key "${sectionKey}" already exists in this version`);
    }
    if (dto.availabilityRule) {
      const errors = this.conditions.validate(dto.availabilityRule, 'availabilityRule');
      if (errors.length > 0) throw new BadRequestException(errors);
    }
    if (dto.dependsOnSectionId) {
      const dependency = await this.prisma.foundationalSection.findFirst({
        where: { id: dto.dependsOnSectionId, versionId },
        select: { id: true },
      });
      if (!dependency) {
        throw new BadRequestException('Dependent section must belong to the same version');
      }
    }
    if (dto.dependsOnActivityId) {
      const dependency = await this.prisma.foundationalActivity.findFirst({
        where: {
          versionId,
          OR: [{ id: dto.dependsOnActivityId }, { activityKey: dto.dependsOnActivityId }],
        },
        select: { id: true },
      });
      if (!dependency) {
        throw new BadRequestException('Dependent activity must belong to the same version');
      }
    }
    const maxSort = await this.prisma.foundationalSection.aggregate({
      where: { versionId },
      _max: { sortOrder: true },
    });
    const section = await this.prisma.foundationalSection.create({
      data: {
        versionId,
        sectionKey,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        sortOrder: dto.sortOrder ?? (maxSort._max.sortOrder ?? -1) + 1,
        isMandatory: dto.isMandatory ?? true,
        isActive: dto.isActive ?? true,
        unlockMode: dto.unlockMode ?? 'ALWAYS',
        dependsOnSectionId: dto.dependsOnSectionId ?? null,
        dependsOnActivityId: dto.dependsOnActivityId ?? null,
        availabilityRule: jsonOrUndefined(dto.availabilityRule),
      },
    });
    void version;
    return { success: true, data: section };
  }

  async updateSection(sectionId: string, dto: UpdateFoundationalSectionDto) {
    const existing = await this.prisma.foundationalSection.findUnique({
      where: { id: sectionId },
      select: { id: true, versionId: true, sectionKey: true },
    });
    if (!existing) throw new NotFoundException('Section not found');
    await this.assertDraftVersion(existing.versionId);

    if (dto.sectionKey && dto.sectionKey !== existing.sectionKey) {
      const clash = await this.prisma.foundationalSection.findUnique({
        where: {
          versionId_sectionKey: {
            versionId: existing.versionId,
            sectionKey: dto.sectionKey,
          },
        },
        select: { id: true },
      });
      if (clash) throw new BadRequestException('Section key already exists in this version');
    }
    if (dto.availabilityRule !== undefined) {
      const errors = this.conditions.validate(dto.availabilityRule, 'availabilityRule');
      if (errors.length > 0) throw new BadRequestException(errors);
    }
    if (dto.dependsOnSectionId) {
      if (dto.dependsOnSectionId === sectionId) {
        throw new BadRequestException('A section cannot depend on itself');
      }
      const dependency = await this.prisma.foundationalSection.findFirst({
        where: { id: dto.dependsOnSectionId, versionId: existing.versionId },
        select: { id: true },
      });
      if (!dependency) {
        throw new BadRequestException('Dependent section must belong to the same version');
      }
    }
    if (dto.dependsOnActivityId) {
      const dependency = await this.prisma.foundationalActivity.findFirst({
        where: {
          versionId: existing.versionId,
          OR: [{ id: dto.dependsOnActivityId }, { activityKey: dto.dependsOnActivityId }],
        },
        select: { id: true },
      });
      if (!dependency) {
        throw new BadRequestException('Dependent activity must belong to the same version');
      }
    }

    const updated = await this.prisma.foundationalSection.update({
      where: { id: sectionId },
      data: {
        ...(dto.sectionKey !== undefined ? { sectionKey: dto.sectionKey } : {}),
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.isMandatory !== undefined ? { isMandatory: dto.isMandatory } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.unlockMode !== undefined ? { unlockMode: dto.unlockMode } : {}),
        ...(dto.dependsOnSectionId !== undefined
          ? { dependsOnSectionId: dto.dependsOnSectionId || null }
          : {}),
        ...(dto.dependsOnActivityId !== undefined
          ? { dependsOnActivityId: dto.dependsOnActivityId || null }
          : {}),
        ...(dto.availabilityRule !== undefined
          ? { availabilityRule: jsonOrUndefined(dto.availabilityRule) ?? Prisma.JsonNull }
          : {}),
      },
    });
    return { success: true, data: updated };
  }

  async deleteSection(sectionId: string) {
    const existing = await this.prisma.foundationalSection.findUnique({
      where: { id: sectionId },
      select: { id: true, versionId: true },
    });
    if (!existing) throw new NotFoundException('Section not found');
    await this.assertDraftVersion(existing.versionId);
    await this.prisma.foundationalSection.delete({ where: { id: sectionId } });
    return { success: true, message: 'Section deleted' };
  }

  async duplicateSection(sectionId: string, dto: DuplicateSectionDto) {
    const source = await this.prisma.foundationalSection.findUnique({
      where: { id: sectionId },
      include: {
        activities: {
          orderBy: { sortOrder: 'asc' },
          include: {
            options: true,
            questions: {
              orderBy: { sortOrder: 'asc' },
              include: { options: { orderBy: { sortOrder: 'asc' } }, conditions: true },
            },
          },
        },
      },
    });
    if (!source) throw new NotFoundException('Section not found');
    await this.assertDraftVersion(source.versionId);

    let sectionKey = dto.sectionKey?.trim() || `${source.sectionKey}_copy`;
    while (
      await this.prisma.foundationalSection.findUnique({
        where: { versionId_sectionKey: { versionId: source.versionId, sectionKey } },
        select: { id: true },
      })
    ) {
      sectionKey = `${sectionKey}_${Math.random().toString(36).slice(2, 5)}`;
    }
    const maxSort = await this.prisma.foundationalSection.aggregate({
      where: { versionId: source.versionId },
      _max: { sortOrder: true },
    });

    const duplicated = await this.prisma.$transaction(async (tx) => {
      const newSection = await tx.foundationalSection.create({
        data: {
          versionId: source.versionId,
          sectionKey,
          title: dto.title?.trim() || `${source.title} (copy)`,
          description: source.description,
          sortOrder: (maxSort._max.sortOrder ?? source.sortOrder) + 1,
          isMandatory: source.isMandatory,
          isActive: source.isActive,
          unlockMode: source.unlockMode,
          dependsOnSectionId:
            source.unlockMode === 'AFTER_SECTION' ? source.dependsOnSectionId ?? null : null,
          availabilityRule: jsonOrUndefined(source.availabilityRule),
        },
      });
      const activityIdMap = new Map<string, string>();
      const questionIdMap = new Map<string, string>();
      const pendingConditions: Array<{
        newQuestionId: string;
        sourceOldQuestionId: string | null;
        logic: unknown;
        effect: string;
      }> = [];
      for (const activity of source.activities) {
        let activityKey = `${activity.activityKey}_copy`;
        while (
          await tx.foundationalActivity.findUnique({
            where: {
              versionId_activityKey: { versionId: source.versionId, activityKey },
            },
            select: { id: true },
          })
        ) {
          activityKey = `${activityKey}_${Math.random().toString(36).slice(2, 5)}`;
        }
        const newActivity = await tx.foundationalActivity.create({
          data: {
            versionId: source.versionId,
            sectionId: newSection.id,
            activityKey,
            title: activity.title,
            description: activity.description,
            instructions: activity.instructions,
            activityType: activity.activityType,
            deliveryLocation: activity.deliveryLocation,
            sortOrder: activity.sortOrder,
            isMandatory: activity.isMandatory,
            isActive: activity.isActive,
            dueOffsetDays: activity.dueOffsetDays,
            estimatedMinutes: activity.estimatedMinutes,
            allowLateSubmission: activity.allowLateSubmission,
            points: activity.points,
            affectsProgression: activity.affectsProgression,
            completionMethod: activity.completionMethod,
            verificationMethod: activity.verificationMethod,
            requiresReview: activity.requiresReview,
            config: jsonOrUndefined(activity.config),
            availabilityRule: jsonOrUndefined(activity.availabilityRule),
            assessmentConfig: jsonOrUndefined(activity.assessmentConfig),
            ...(activity.options.length > 0
              ? { options: { create: activity.options.map((option) => ({ optionId: option.optionId })) } }
              : {}),
          },
        });
        activityIdMap.set(activity.id, newActivity.id);
        for (const question of activity.questions) {
          let questionKey = question.questionKey;
          const clash = await tx.foundationalActivityQuestion.findUnique({
            where: {
              activityId_questionKey: { activityId: newActivity.id, questionKey },
            },
            select: { id: true },
          });
          if (clash) questionKey = `${questionKey}_copy`;
          const newQuestion = await tx.foundationalActivityQuestion.create({
            data: {
              activityId: newActivity.id,
              sortOrder: question.sortOrder,
              questionKey,
              label: question.label,
              helpText: question.helpText,
              placeholder: question.placeholder,
              questionType: question.questionType,
              isRequired: question.isRequired,
              validation: jsonOrUndefined(question.validation),
              scoring: jsonOrUndefined(question.scoring),
              ...(question.options.length > 0
                ? {
                    options: {
                      create: question.options.map((option) => ({
                        label: option.label,
                        value: option.value,
                        sortOrder: option.sortOrder,
                        score: option.score,
                        metadata: jsonOrUndefined(option.metadata),
                      })),
                    },
                  }
                : {}),
            },
          });
          questionIdMap.set(question.id, newQuestion.id);
          for (const condition of question.conditions) {
            pendingConditions.push({
              newQuestionId: newQuestion.id,
              sourceOldQuestionId: condition.sourceQuestionId,
              logic: condition.logic,
              effect: condition.effect,
            });
          }
        }
      }
      for (const condition of pendingConditions) {
        await tx.foundationalQuestionCondition.create({
          data: {
            questionId: condition.newQuestionId,
            sourceQuestionId: condition.sourceOldQuestionId
              ? questionIdMap.get(condition.sourceOldQuestionId) ?? null
              : null,
            logic: condition.logic as Prisma.InputJsonValue,
            effect: condition.effect,
          },
        });
      }
      let finalSection = newSection;
      if (source.unlockMode === 'AFTER_ACTIVITY') {
        const mappedDependsOnActivityId = source.dependsOnActivityId
          ? activityIdMap.get(source.dependsOnActivityId) ??
            (source.activities.some((activity) => activity.activityKey === source.dependsOnActivityId)
              ? source.dependsOnActivityId
              : source.dependsOnActivityId)
          : null;
        finalSection = await tx.foundationalSection.update({
          where: { id: newSection.id },
          data: { dependsOnActivityId: mappedDependsOnActivityId },
        });
      }
      return finalSection;
    });

    return { success: true, data: duplicated };
  }

  // ─── Activities ───────────────────────────────────────────────────────────

  async listActivities(versionId: string) {
    const version = await this.prisma.foundationalProgrammeVersion.findUnique({
      where: { id: versionId },
      select: { id: true },
    });
    if (!version) throw new NotFoundException('Programme version not found');
    const activities = await this.prisma.foundationalActivity.findMany({
      where: { versionId },
      orderBy: [{ section: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
      include: {
        section: { select: { id: true, title: true, sectionKey: true } },
        options: { select: { optionId: true } },
        _count: { select: { questions: true } },
      },
    });
    return { success: true, data: activities };
  }

  async getActivity(activityId: string) {
    const activity = await this.prisma.foundationalActivity.findUnique({
      where: { id: activityId },
      include: {
        section: true,
        options: { select: { optionId: true } },
        questions: {
          orderBy: { sortOrder: 'asc' },
          include: {
            options: { orderBy: { sortOrder: 'asc' } },
            conditions: true,
          },
        },
      },
    });
    if (!activity) throw new NotFoundException('Activity not found');
    return { success: true, data: activity };
  }

  private async resolveOptionLinks(programmeId: string, optionIds: string[]) {
    const unique = [...new Set(optionIds.filter((id) => typeof id === 'string' && id.trim()))];
    if (unique.length === 0) return [];
    const count = await this.prisma.foundationalProgrammeOption.count({
      where: { id: { in: unique }, programmeId },
    });
    if (count !== unique.length) {
      throw new BadRequestException('One or more option restrictions do not belong to this programme');
    }
    return unique.map((optionId) => ({ optionId }));
  }

  async createActivity(versionId: string, dto: CreateActivityDto) {
    const version = await this.assertDraftVersion(versionId);
    const section = await this.prisma.foundationalSection.findFirst({
      where: { id: dto.sectionId, versionId },
      select: { id: true },
    });
    if (!section) {
      throw new BadRequestException('Section must belong to this programme version');
    }
    const clash = await this.prisma.foundationalActivity.findUnique({
      where: { versionId_activityKey: { versionId, activityKey: dto.activityKey } },
      select: { id: true },
    });
    if (clash) {
      throw new BadRequestException(`Activity key "${dto.activityKey}" already exists in this version`);
    }
    if (dto.availabilityRule) {
      const errors = this.conditions.validate(dto.availabilityRule, 'availabilityRule');
      if (errors.length > 0) throw new BadRequestException(errors);
    }
    const optionLinks = await this.resolveOptionLinks(version.programmeId, dto.optionIds ?? []);
    const defaults = defaultActivityBehavior(dto.activityType);
    const maxSort = await this.prisma.foundationalActivity.aggregate({
      where: { sectionId: dto.sectionId },
      _max: { sortOrder: true },
    });

    const activity = await this.prisma.foundationalActivity.create({
      data: {
        versionId,
        sectionId: dto.sectionId,
        activityKey: dto.activityKey,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        instructions: dto.instructions ?? null,
        activityType: dto.activityType,
        deliveryLocation: dto.deliveryLocation ?? defaults.deliveryLocation,
        sortOrder: dto.sortOrder ?? (maxSort._max.sortOrder ?? -1) + 1,
        isMandatory: dto.isMandatory ?? true,
        isActive: dto.isActive ?? true,
        dueOffsetDays: dto.dueOffsetDays ?? null,
        estimatedMinutes: dto.estimatedMinutes ?? null,
        allowLateSubmission: dto.allowLateSubmission ?? true,
        points: dto.points ?? 0,
        affectsProgression: dto.affectsProgression ?? false,
        completionMethod: dto.completionMethod ?? defaults.completionMethod,
        verificationMethod: dto.verificationMethod ?? defaults.verificationMethod,
        requiresReview: dto.requiresReview ?? defaults.requiresReview,
        config: jsonOrUndefined(dto.config),
        availabilityRule: jsonOrUndefined(dto.availabilityRule),
        assessmentConfig: jsonOrUndefined(dto.assessmentConfig),
        ...(optionLinks.length > 0 ? { options: { create: optionLinks } } : {}),
      },
      include: { options: { select: { optionId: true } }, questions: true },
    });
    return { success: true, data: activity };
  }

  async updateActivity(activityId: string, dto: UpdateActivityDto) {
    const existing = await this.prisma.foundationalActivity.findUnique({
      where: { id: activityId },
      select: {
        id: true,
        versionId: true,
        activityKey: true,
        sectionId: true,
        activityType: true,
        version: { select: { programmeId: true } },
      },
    });
    if (!existing) throw new NotFoundException('Activity not found');
    await this.assertDraftVersion(existing.versionId);

    if (dto.sectionId && dto.sectionId !== existing.sectionId) {
      const section = await this.prisma.foundationalSection.findFirst({
        where: { id: dto.sectionId, versionId: existing.versionId },
        select: { id: true },
      });
      if (!section) {
        throw new BadRequestException('Section must belong to the same programme version');
      }
    }
    if (dto.activityKey && dto.activityKey !== existing.activityKey) {
      const clash = await this.prisma.foundationalActivity.findUnique({
        where: {
          versionId_activityKey: {
            versionId: existing.versionId,
            activityKey: dto.activityKey,
          },
        },
        select: { id: true },
      });
      if (clash) throw new BadRequestException('Activity key already exists in this version');
    }
    if (dto.availabilityRule !== undefined) {
      const errors = this.conditions.validate(dto.availabilityRule, 'availabilityRule');
      if (errors.length > 0) throw new BadRequestException(errors);
    }
    const optionLinks =
      dto.optionIds !== undefined
        ? await this.resolveOptionLinks(existing.version.programmeId, dto.optionIds)
        : null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const activity = await tx.foundationalActivity.update({
        where: { id: activityId },
        data: {
          ...(dto.sectionId !== undefined ? { sectionId: dto.sectionId } : {}),
          ...(dto.activityKey !== undefined ? { activityKey: dto.activityKey } : {}),
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(dto.instructions !== undefined ? { instructions: dto.instructions } : {}),
          ...(dto.activityType !== undefined ? { activityType: dto.activityType } : {}),
          ...(dto.deliveryLocation !== undefined
            ? { deliveryLocation: dto.deliveryLocation }
            : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          ...(dto.isMandatory !== undefined ? { isMandatory: dto.isMandatory } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.dueOffsetDays !== undefined ? { dueOffsetDays: dto.dueOffsetDays } : {}),
          ...(dto.estimatedMinutes !== undefined
            ? { estimatedMinutes: dto.estimatedMinutes }
            : {}),
          ...(dto.allowLateSubmission !== undefined
            ? { allowLateSubmission: dto.allowLateSubmission }
            : {}),
          ...(dto.points !== undefined ? { points: dto.points } : {}),
          ...(dto.affectsProgression !== undefined
            ? { affectsProgression: dto.affectsProgression }
            : {}),
          ...(dto.completionMethod !== undefined
            ? { completionMethod: dto.completionMethod }
            : {}),
          ...(dto.verificationMethod !== undefined
            ? { verificationMethod: dto.verificationMethod }
            : {}),
          ...(dto.requiresReview !== undefined ? { requiresReview: dto.requiresReview } : {}),
          ...(dto.config !== undefined ? { config: jsonOrUndefined(dto.config) ?? Prisma.JsonNull } : {}),
          ...(dto.availabilityRule !== undefined
            ? { availabilityRule: jsonOrUndefined(dto.availabilityRule) ?? Prisma.JsonNull }
            : {}),
          ...(dto.assessmentConfig !== undefined
            ? { assessmentConfig: jsonOrUndefined(dto.assessmentConfig) ?? Prisma.JsonNull }
            : {}),
        },
      });
      if (optionLinks !== null) {
        await tx.foundationalActivityOption.deleteMany({ where: { activityId } });
        if (optionLinks.length > 0) {
          await tx.foundationalActivityOption.createMany({
            data: optionLinks.map((link) => ({ activityId, optionId: link.optionId })),
          });
        }
      }
      return activity;
    });
    return { success: true, data: updated };
  }

  async deleteActivity(activityId: string) {
    const existing = await this.prisma.foundationalActivity.findUnique({
      where: { id: activityId },
      select: { id: true, versionId: true },
    });
    if (!existing) throw new NotFoundException('Activity not found');
    await this.assertDraftVersion(existing.versionId);
    await this.prisma.foundationalActivity.delete({ where: { id: activityId } });
    return { success: true, message: 'Activity deleted' };
  }

  // ─── Questions ────────────────────────────────────────────────────────────

  private validateQuestionCondition(
    condition: QuestionConditionInputDto,
    activityQuestionIds: Set<string>,
    targetQuestionId?: string,
  ) {
    const errors = this.conditions.validate(condition.logic, 'condition');
    if (errors.length > 0) throw new BadRequestException(errors);
    if (condition.sourceQuestionId) {
      if (!activityQuestionIds.has(condition.sourceQuestionId)) {
        throw new BadRequestException('Condition source question must belong to the same activity');
      }
      if (targetQuestionId && condition.sourceQuestionId === targetQuestionId) {
        throw new BadRequestException('A question condition cannot reference itself');
      }
    }
    const effect = condition.effect ?? 'SHOW';
    if (!['SHOW', 'HIDE', 'REQUIRE'].includes(effect)) {
      throw new BadRequestException('Condition effect must be SHOW, HIDE or REQUIRE');
    }
  }

  private validateQuestionOptions(
    questionType: FoundationalQuestionType,
    options: Array<{ value: string; label: string }> | undefined,
  ) {
    const list = options ?? [];
    if (CHOICE_QUESTION_TYPES.includes(questionType) && list.length === 0) {
      throw new BadRequestException('Choice questions require at least one option');
    }
    const seen = new Set<string>();
    for (const option of list) {
      const value = option.value.trim();
      if (!value) throw new BadRequestException('Option value cannot be empty');
      if (seen.has(value)) throw new BadRequestException(`Duplicate option value "${value}"`);
      seen.add(value);
    }
  }

  async createQuestion(activityId: string, dto: CreateQuestionDto) {
    const activity = await this.prisma.foundationalActivity.findUnique({
      where: { id: activityId },
      select: {
        id: true,
        versionId: true,
        questions: { select: { id: true, questionKey: true } },
      },
    });
    if (!activity) throw new NotFoundException('Activity not found');
    await this.assertDraftVersion(activity.versionId);

    if (activity.questions.some((question) => question.questionKey === dto.questionKey)) {
      throw new BadRequestException(`Question key "${dto.questionKey}" already exists in this activity`);
    }
    this.validateQuestionOptions(dto.questionType, dto.options);
    const questionIds = new Set(activity.questions.map((question) => question.id));
    for (const condition of dto.conditions ?? []) {
      this.validateQuestionCondition(condition, questionIds);
    }

    const maxSort = await this.prisma.foundationalActivityQuestion.aggregate({
      where: { activityId },
      _max: { sortOrder: true },
    });
    const question = await this.prisma.foundationalActivityQuestion.create({
      data: {
        activityId,
        questionKey: dto.questionKey,
        label: dto.label.trim(),
        helpText: dto.helpText?.trim() || null,
        placeholder: dto.placeholder?.trim() || null,
        questionType: dto.questionType,
        isRequired: dto.isRequired ?? true,
        sortOrder: dto.sortOrder ?? (maxSort._max.sortOrder ?? -1) + 1,
        validation: jsonOrUndefined(dto.validation),
        scoring: jsonOrUndefined(dto.scoring),
        ...(dto.options && dto.options.length > 0
          ? {
              options: {
                create: dto.options.map((option, index) => ({
                  label: option.label.trim(),
                  value: option.value.trim(),
                  sortOrder: option.sortOrder ?? index,
                  score: option.score ?? null,
                  metadata: jsonOrUndefined(option.metadata),
                })),
              },
            }
          : {}),
        ...(dto.conditions && dto.conditions.length > 0
          ? {
              conditions: {
                create: dto.conditions.map((condition) => ({
                  sourceQuestionId: condition.sourceQuestionId ?? null,
                  logic: condition.logic as Prisma.InputJsonValue,
                  effect: condition.effect ?? 'SHOW',
                })),
              },
            }
          : {}),
      },
      include: { options: { orderBy: { sortOrder: 'asc' } }, conditions: true },
    });
    return { success: true, data: question };
  }

  async updateQuestion(questionId: string, dto: UpdateQuestionDto) {
    const question = await this.prisma.foundationalActivityQuestion.findUnique({
      where: { id: questionId },
      include: {
        activity: {
          select: {
            id: true,
            versionId: true,
            questions: { select: { id: true, questionKey: true } },
          },
        },
        options: true,
      },
    });
    if (!question) throw new NotFoundException('Question not found');
    await this.assertDraftVersion(question.activity.versionId);

    const nextKey = dto.questionKey ?? question.questionKey;
    if (
      nextKey !== question.questionKey &&
      question.activity.questions.some((other) => other.questionKey === nextKey)
    ) {
      throw new BadRequestException(`Question key "${nextKey}" already exists in this activity`);
    }
    const nextType = dto.questionType ?? question.questionType;
    if (dto.options !== undefined || dto.questionType !== undefined) {
      this.validateQuestionOptions(
        nextType,
        dto.options ?? question.options.map((option) => ({ value: option.value, label: option.label })),
      );
    }
    if (dto.conditions !== undefined) {
      const questionIds = new Set(question.activity.questions.map((item) => item.id));
      for (const condition of dto.conditions) {
        this.validateQuestionCondition(condition, questionIds, questionId);
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.foundationalActivityQuestion.update({
        where: { id: questionId },
        data: {
          ...(dto.questionKey !== undefined ? { questionKey: dto.questionKey } : {}),
          ...(dto.label !== undefined ? { label: dto.label.trim() } : {}),
          ...(dto.helpText !== undefined ? { helpText: dto.helpText?.trim() || null } : {}),
          ...(dto.placeholder !== undefined
            ? { placeholder: dto.placeholder?.trim() || null }
            : {}),
          ...(dto.questionType !== undefined ? { questionType: dto.questionType } : {}),
          ...(dto.isRequired !== undefined ? { isRequired: dto.isRequired } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          ...(dto.validation !== undefined
            ? { validation: jsonOrUndefined(dto.validation) ?? Prisma.JsonNull }
            : {}),
          ...(dto.scoring !== undefined
            ? { scoring: jsonOrUndefined(dto.scoring) ?? Prisma.JsonNull }
            : {}),
        },
      });
      if (dto.options !== undefined) {
        await tx.foundationalQuestionOption.deleteMany({ where: { questionId } });
        if (dto.options.length > 0) {
          await tx.foundationalQuestionOption.createMany({
            data: dto.options.map((option, index) => ({
              questionId,
              label: option.label.trim(),
              value: option.value.trim(),
              sortOrder: option.sortOrder ?? index,
              score: option.score ?? null,
              metadata: jsonOrUndefined(option.metadata),
            })),
          });
        }
      }
      if (dto.conditions !== undefined) {
        await tx.foundationalQuestionCondition.deleteMany({ where: { questionId } });
        if (dto.conditions.length > 0) {
          await tx.foundationalQuestionCondition.createMany({
            data: dto.conditions.map((condition) => ({
              questionId,
              sourceQuestionId: condition.sourceQuestionId ?? null,
              logic: condition.logic as Prisma.InputJsonValue,
              effect: condition.effect ?? 'SHOW',
            })),
          });
        }
      }
      return saved;
    });

    return { success: true, data: updated };
  }

  async deleteQuestion(questionId: string) {
    const question = await this.prisma.foundationalActivityQuestion.findUnique({
      where: { id: questionId },
      include: { activity: { select: { versionId: true } } },
    });
    if (!question) throw new NotFoundException('Question not found');
    await this.assertDraftVersion(question.activity.versionId);
    await this.prisma.foundationalActivityQuestion.delete({ where: { id: questionId } });
    return { success: true, message: 'Question deleted' };
  }

  // ─── Progression rules ────────────────────────────────────────────────────

  async listRules(versionId: string) {
    const version = await this.prisma.foundationalProgrammeVersion.findUnique({
      where: { id: versionId },
      select: { id: true },
    });
    if (!version) throw new NotFoundException('Programme version not found');
    const rules = await this.prisma.foundationalProgressionRule.findMany({
      where: { versionId },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      include: {
        targetAccessPlan: { select: { id: true, name: true, archived: true } },
        targetMembershipPlan: { select: { id: true, name: true, archived: true } },
      },
    });
    return { success: true, data: rules };
  }

  private async validateRuleTargets(input: {
    outcomeType: FoundationalProgressionOutcomeType;
    targetAccessPlanId?: string | null;
    targetMembershipPlanId?: string | null;
    targetMembershipPlanTier?: Prisma.FoundationalProgressionRuleCreateInput['targetMembershipPlanTier'];
  }) {
    if (input.outcomeType === FoundationalProgressionOutcomeType.ACCESS_PASS) {
      if (!input.targetAccessPlanId) {
        throw new BadRequestException('ACCESS_PASS outcome requires targetAccessPlanId');
      }
      const plan = await this.prisma.accessPlan.findFirst({
        where: { id: input.targetAccessPlanId, deletedAt: null },
        select: { id: true, archived: true },
      });
      if (!plan) throw new BadRequestException('Target access pass does not exist');
      if (plan.archived) throw new BadRequestException('Target access pass is archived');
    }
    if (input.outcomeType === FoundationalProgressionOutcomeType.MEMBERSHIP) {
      if (!input.targetMembershipPlanId) {
        throw new BadRequestException('MEMBERSHIP outcome requires targetMembershipPlanId');
      }
      const plan = await this.prisma.membershipPlan.findFirst({
        where: { id: input.targetMembershipPlanId, deletedAt: null },
        select: { id: true, archived: true, tiers: { select: { tier: true } } },
      });
      if (!plan) throw new BadRequestException('Target membership plan does not exist');
      if (plan.archived) throw new BadRequestException('Target membership plan is archived');
      if (
        input.targetMembershipPlanTier &&
        !plan.tiers.some((tier) => tier.tier === input.targetMembershipPlanTier)
      ) {
        throw new BadRequestException('Target membership plan does not offer the selected tier');
      }
    }
  }

  async createRule(versionId: string, dto: CreateProgressionRuleDto) {
    await this.assertDraftVersion(versionId);
    const errors = this.conditions.validate(dto.conditions, 'conditions');
    if (errors.length > 0) throw new BadRequestException(errors);
    await this.validateRuleTargets({
      outcomeType: dto.outcomeType,
      targetAccessPlanId: dto.targetAccessPlanId ?? null,
      targetMembershipPlanId: dto.targetMembershipPlanId ?? null,
      targetMembershipPlanTier: dto.targetMembershipPlanTier ?? null,
    });

    const rule = await this.prisma.foundationalProgressionRule.create({
      data: {
        versionId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        priority: dto.priority ?? 0,
        isActive: dto.isActive ?? true,
        conditions: dto.conditions as Prisma.InputJsonValue,
        outcomeType: dto.outcomeType,
        targetAccessPlanId:
          dto.outcomeType === FoundationalProgressionOutcomeType.ACCESS_PASS
            ? dto.targetAccessPlanId ?? null
            : null,
        targetMembershipPlanId:
          dto.outcomeType === FoundationalProgressionOutcomeType.MEMBERSHIP
            ? dto.targetMembershipPlanId ?? null
            : null,
        targetMembershipPlanTier:
          dto.outcomeType === FoundationalProgressionOutcomeType.MEMBERSHIP
            ? dto.targetMembershipPlanTier ?? null
            : null,
        targetMembershipDurationDays: dto.targetMembershipDurationDays ?? null,
        recommendationMessage: dto.recommendationMessage?.trim() || null,
        requiresApproval: dto.requiresApproval ?? false,
        config: jsonOrUndefined(dto.config),
      },
    });
    return { success: true, data: rule };
  }

  async updateRule(ruleId: string, dto: UpdateProgressionRuleDto) {
    const existing = await this.prisma.foundationalProgressionRule.findUnique({
      where: { id: ruleId },
    });
    if (!existing) throw new NotFoundException('Progression rule not found');
    await this.assertDraftVersion(existing.versionId);
    if (dto.conditions !== undefined) {
      const errors = this.conditions.validate(dto.conditions, 'conditions');
      if (errors.length > 0) throw new BadRequestException(errors);
    }
    const nextOutcome = dto.outcomeType ?? existing.outcomeType;
    const nextAccessPlanId =
      dto.targetAccessPlanId !== undefined
        ? dto.targetAccessPlanId || null
        : existing.targetAccessPlanId;
    const nextMembershipPlanId =
      dto.targetMembershipPlanId !== undefined
        ? dto.targetMembershipPlanId || null
        : existing.targetMembershipPlanId;
    const nextTier =
      dto.targetMembershipPlanTier !== undefined
        ? dto.targetMembershipPlanTier ?? null
        : existing.targetMembershipPlanTier;
    await this.validateRuleTargets({
      outcomeType: nextOutcome,
      targetAccessPlanId:
        nextOutcome === FoundationalProgressionOutcomeType.ACCESS_PASS ? nextAccessPlanId : null,
      targetMembershipPlanId:
        nextOutcome === FoundationalProgressionOutcomeType.MEMBERSHIP
          ? nextMembershipPlanId
          : null,
      targetMembershipPlanTier:
        nextOutcome === FoundationalProgressionOutcomeType.MEMBERSHIP ? nextTier : null,
    });

    const updated = await this.prisma.foundationalProgressionRule.update({
      where: { id: ruleId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.conditions !== undefined
          ? { conditions: dto.conditions as Prisma.InputJsonValue }
          : {}),
        ...(dto.outcomeType !== undefined ? { outcomeType: dto.outcomeType } : {}),
        targetAccessPlanId:
          nextOutcome === FoundationalProgressionOutcomeType.ACCESS_PASS
            ? nextAccessPlanId
            : null,
        targetMembershipPlanId:
          nextOutcome === FoundationalProgressionOutcomeType.MEMBERSHIP
            ? nextMembershipPlanId
            : null,
        targetMembershipPlanTier:
          nextOutcome === FoundationalProgressionOutcomeType.MEMBERSHIP ? nextTier : null,
        ...(dto.targetMembershipDurationDays !== undefined
          ? { targetMembershipDurationDays: dto.targetMembershipDurationDays ?? null }
          : {}),
        ...(dto.recommendationMessage !== undefined
          ? { recommendationMessage: dto.recommendationMessage?.trim() || null }
          : {}),
        ...(dto.requiresApproval !== undefined
          ? { requiresApproval: dto.requiresApproval }
          : {}),
        ...(dto.config !== undefined
          ? { config: jsonOrUndefined(dto.config) ?? Prisma.JsonNull }
          : {}),
      },
    });
    return { success: true, data: updated };
  }

  async deleteRule(ruleId: string) {
    const existing = await this.prisma.foundationalProgressionRule.findUnique({
      where: { id: ruleId },
      select: { id: true, versionId: true },
    });
    if (!existing) throw new NotFoundException('Progression rule not found');
    await this.assertDraftVersion(existing.versionId);
    await this.prisma.foundationalProgressionRule.delete({ where: { id: ruleId } });
    return { success: true, message: 'Progression rule deleted' };
  }

  // ─── Public catalog ───────────────────────────────────────────────────────

  async getPublicCatalog() {
    const now = new Date();
    const programmes = await this.prisma.foundationalProgramme.findMany({
      where: {
        status: 'PUBLISHED',
        currentVersionId: { not: null },
        AND: [
          { OR: [{ availableFrom: null }, { availableFrom: { lte: now } }] },
          { OR: [{ availableUntil: null }, { availableUntil: { gte: now } }] },
        ],
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        slug: true,
        name: true,
        shortDescription: true,
        description: true,
        imageUrl: true,
        objectives: true,
        deliveryMode: true,
        availableFrom: true,
        availableUntil: true,
        options: {
          where: {
            isActive: true,
            AND: [
              { OR: [{ availableFrom: null }, { availableFrom: { lte: now } }] },
              { OR: [{ availableUntil: null }, { availableUntil: { gte: now } }] },
            ],
          },
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            name: true,
            durationDays: true,
            price: true,
            currency: true,
            availableFrom: true,
            availableUntil: true,
            sortOrder: true,
            optionsConfig: true,
          },
        },
        currentVersion: { select: { settings: true } },
      },
    });
    const publicProgrammes: Array<Record<string, unknown>> = [];
    for (const programme of programmes as Array<any>) {
      const settings = mergeVersionSettings(programme.currentVersion?.settings);
      if (settings.invitationOnly || settings.externalEnrolment) continue;
      if (!programme.options || programme.options.length === 0) continue;
      const { currentVersion: _currentVersion, ...rest } = programme;
      publicProgrammes.push({
        ...rest,
        requiresPayment: settings.requiresPayment !== false,
      });
    }
    return {
      success: true,
      data: publicProgrammes,
    };
  }

  async getPublicProgramme(identifier: string) {
    const now = new Date();
    const programme = await this.prisma.foundationalProgramme.findFirst({
      where: {
        status: 'PUBLISHED',
        currentVersionId: { not: null },
        OR: [{ id: identifier }, { slug: identifier }],
        AND: [
          { OR: [{ availableFrom: null }, { availableFrom: { lte: now } }] },
          { OR: [{ availableUntil: null }, { availableUntil: { gte: now } }] },
        ],
      },
      select: {
        id: true,
        slug: true,
        name: true,
        shortDescription: true,
        description: true,
        imageUrl: true,
        objectives: true,
        deliveryMode: true,
        availableFrom: true,
        availableUntil: true,
        options: {
          where: {
            isActive: true,
            AND: [
              { OR: [{ availableFrom: null }, { availableFrom: { lte: now } }] },
              { OR: [{ availableUntil: null }, { availableUntil: { gte: now } }] },
            ],
          },
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            name: true,
            durationDays: true,
            price: true,
            currency: true,
            availableFrom: true,
            availableUntil: true,
            sortOrder: true,
            optionsConfig: true,
          },
        },
        currentVersion: {
          select: {
            versionNumber: true,
            settings: true,
            sections: {
              where: { isActive: true },
              orderBy: { sortOrder: 'asc' },
              select: {
                id: true,
                title: true,
                description: true,
                isMandatory: true,
                sortOrder: true,
                activities: {
                  where: { isActive: true },
                  orderBy: { sortOrder: 'asc' },
                  select: {
                    id: true,
                    title: true,
                    description: true,
                    activityType: true,
                    deliveryLocation: true,
                    isMandatory: true,
                    estimatedMinutes: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!programme || programme.options.length === 0) {
      throw new NotFoundException('Programme not found');
    }
    const settings = mergeVersionSettings(programme.currentVersion?.settings);
    if (settings.invitationOnly || settings.externalEnrolment) {
      throw new NotFoundException('Programme not found');
    }
    const { settings: _settings, ...publicVersion } = (programme.currentVersion ?? {}) as any;
    return {
      success: true,
      data: {
        ...programme,
        currentVersion: programme.currentVersion ? publicVersion : null,
        requiresPayment: settings.requiresPayment !== false,
      },
    };
  }

  private async logAudit(
    action: string,
    targetName: string,
    details: string,
    adminName: string,
  ) {
    try {
      await this.prisma.auditLog.create({
        data: {
          action,
          adminName,
          targetType: 'FoundationalProgrammeVersion',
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
