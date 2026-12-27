import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateBusinessProgrammeDto,
  CreateProgrammePhaseDto,
  CreateReadinessGateDto,
  CreateSupportAgentDto,
  UpdateBusinessProgrammeDto,
  UpdateProgrammePhaseDto,
  UpdateReadinessGateDto,
  UpdateSupportAgentDto,
  UpdateTaskStatusDto,
  UpdateProgrammeSettingsDto,
} from './dto/programme.dto';
import { Prisma, TaskAudience } from '@prisma/client';

@Injectable()
export class ProgrammeService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Audit Logger ──────────────────────────────────────
  private async logAudit(
    action: string,
    targetType: string,
    targetName: string,
    details: string,
    adminName = 'System',
    category = 'Programme',
  ) {
    await this.prisma.auditLog.create({
      data: { action, adminName, targetType, targetName, details, category },
    });
  }

  // ─── Phases ───────────────────────────────────────────
  async getPhases() {
    const phases = await this.prisma.programmePhase.findMany({
      orderBy: { order: 'asc' },
    });
    return { success: true, data: phases };
  }

  async getPhase(id: string) {
    const phase = await this.prisma.programmePhase.findUnique({ where: { id } });
    if (!phase) throw new NotFoundException('Programme phase not found');
    return { success: true, data: phase };
  }

  async createPhase(dto: CreateProgrammePhaseDto) {
    const phase = await this.prisma.programmePhase.create({
      data: {
        name: dto.name,
        dayStart: dto.dayStart,
        dayEnd: dto.dayEnd,
        description: dto.description,
        color: dto.color ?? 'sky',
        order: dto.order ?? 0,
        missions: (dto.missions ?? []) as Prisma.InputJsonValue,
      },
    });
    await this.logAudit('Programme Phase Created', 'ProgrammePhase', dto.name, `Created programme phase "${dto.name}"`);
    return { success: true, data: phase };
  }

  async updatePhase(id: string, dto: UpdateProgrammePhaseDto) {
    await this.ensurePhase(id);
    const data: Prisma.ProgrammePhaseUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.dayStart !== undefined) data.dayStart = dto.dayStart;
    if (dto.dayEnd !== undefined) data.dayEnd = dto.dayEnd;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.color !== undefined) data.color = dto.color;
    if (dto.order !== undefined) data.order = dto.order;
    if (dto.missions !== undefined) data.missions = dto.missions as Prisma.InputJsonValue;

    const phase = await this.prisma.programmePhase.update({ where: { id }, data });
    await this.logAudit('Programme Phase Updated', 'ProgrammePhase', id, `Updated programme phase "${dto.name ?? id}"`);
    return { success: true, data: phase };
  }

  async deletePhase(id: string) {
    const phase = await this.ensurePhase(id);
    await this.prisma.programmePhase.delete({ where: { id } });
    await this.logAudit('Programme Phase Deleted', 'ProgrammePhase', phase.name, `Deleted programme phase "${phase.name}"`);
    return { success: true };
  }

  // ─── Readiness Gates ──────────────────────────────────
  async getGates() {
    const gates = await this.prisma.readinessGate.findMany({
      orderBy: { minProgressPercent: 'desc' },
    });
    return { success: true, data: gates };
  }

  async createGate(dto: CreateReadinessGateDto) {
    const gate = await this.prisma.readinessGate.create({
      data: {
        name: dto.name,
        minProgressPercent: dto.minProgressPercent,
        isEnabled: dto.isEnabled ?? true,
      },
    });
    await this.logAudit('Readiness Gate Created', 'ReadinessGate', dto.name, `Created readiness gate "${dto.name}"`);
    return { success: true, data: gate };
  }

  async updateGate(id: string, dto: UpdateReadinessGateDto) {
    await this.ensureGate(id);
    const data: Prisma.ReadinessGateUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.minProgressPercent !== undefined) data.minProgressPercent = dto.minProgressPercent;
    if (dto.isEnabled !== undefined) data.isEnabled = dto.isEnabled;

    const gate = await this.prisma.readinessGate.update({ where: { id }, data });
    await this.logAudit('Readiness Gate Updated', 'ReadinessGate', id, `Updated readiness gate "${dto.name ?? id}"`);
    return { success: true, data: gate };
  }

  async deleteGate(id: string) {
    const gate = await this.ensureGate(id);
    await this.prisma.readinessGate.delete({ where: { id } });
    await this.logAudit('Readiness Gate Deleted', 'ReadinessGate', gate.name, `Deleted readiness gate "${gate.name}"`);
    return { success: true };
  }

  // ─── Support Agents ───────────────────────────────────
  async getAgents() {
    const agents = await this.prisma.supportAgent.findMany({
      orderBy: { name: 'asc' },
    });
    return { success: true, data: agents };
  }

  async createAgent(dto: CreateSupportAgentDto) {
    try {
      const agent = await this.prisma.supportAgent.create({
        data: { name: dto.name, role: dto.role, email: dto.email },
      });
      await this.logAudit('Support Agent Created', 'SupportAgent', dto.name, `Created support agent "${dto.name}"`);
      return { success: true, data: agent };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A support agent with this email already exists');
      }
      throw error;
    }
  }

  async updateAgent(id: string, dto: UpdateSupportAgentDto) {
    await this.ensureAgent(id);
    try {
      const agent = await this.prisma.supportAgent.update({
        where: { id },
        data: {
          name: dto.name,
          role: dto.role,
          email: dto.email,
        },
      });
      await this.logAudit('Support Agent Updated', 'SupportAgent', id, `Updated support agent "${dto.name ?? id}"`);
      return { success: true, data: agent };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A support agent with this email already exists');
      }
      throw error;
    }
  }

  async deleteAgent(id: string) {
    const agent = await this.ensureAgent(id);
    await this.prisma.supportAgent.delete({ where: { id } });
    await this.logAudit('Support Agent Deleted', 'SupportAgent', agent.name, `Deleted support agent "${agent.name}"`);
    return { success: true };
  }

  // ─── Business Programmes ──────────────────────────────
  async getBusinesses() {
    const businesses = await this.prisma.businessProgramme.findMany({
      include: { phase: true },
      orderBy: { createdAt: 'desc' },
    });
    return { success: true, data: businesses };
  }

  async createBusiness(dto: CreateBusinessProgrammeDto) {
    const data: Prisma.BusinessProgrammeCreateInput = {
      businessId: dto.businessId ?? null,
      businessName: dto.businessName,
      sector: dto.sector ?? '',
      currentDay: dto.currentDay ?? 1,
      status: dto.status ?? 'active',
      agentId: dto.agentId ?? null,
      agentName: dto.agentName ?? '',
      accountManagerId: dto.accountManagerId ?? null,
      accountManagerName: dto.accountManagerName ?? '',
      consultantId: dto.consultantId ?? null,
      consultantName: dto.consultantName ?? '',
      completedMissions: dto.completedMissions ?? [],
      extendedBy: dto.extendedBy ?? 0,
      startedAt: dto.startedAt ? new Date(dto.startedAt) : new Date(),
    };
    if (dto.phaseId) {
      data.phase = { connect: { id: dto.phaseId } };
    }
    const business = await this.prisma.businessProgramme.create({ data });
    await this.logAudit('Business Programme Created', 'BusinessProgramme', dto.businessName, `Created business programme for "${dto.businessName}"`);
    return { success: true, data: business };
  }

  async updateBusiness(id: string, dto: UpdateBusinessProgrammeDto) {
    await this.ensureBusiness(id);
    const data: Prisma.BusinessProgrammeUpdateInput = {};
    if (dto.businessId !== undefined) data.businessId = dto.businessId;
    if (dto.businessName !== undefined) data.businessName = dto.businessName;
    if (dto.sector !== undefined) data.sector = dto.sector;
    if (dto.currentDay !== undefined) data.currentDay = dto.currentDay;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.agentId !== undefined) data.agentId = dto.agentId;
    if (dto.agentName !== undefined) data.agentName = dto.agentName;
    if (dto.accountManagerId !== undefined) data.accountManagerId = dto.accountManagerId;
    if (dto.accountManagerName !== undefined) data.accountManagerName = dto.accountManagerName;
    if (dto.consultantId !== undefined) data.consultantId = dto.consultantId;
    if (dto.consultantName !== undefined) data.consultantName = dto.consultantName;
    if (dto.completedMissions !== undefined) data.completedMissions = dto.completedMissions;
    if (dto.extendedBy !== undefined) data.extendedBy = dto.extendedBy;
    if (dto.startedAt !== undefined) data.startedAt = new Date(dto.startedAt);
    if (dto.phaseId !== undefined) {
      data.phase = dto.phaseId ? { connect: { id: dto.phaseId } } : { disconnect: true };
    }

    const business = await this.prisma.businessProgramme.update({ where: { id }, data });
    await this.logAudit('Business Programme Updated', 'BusinessProgramme', id, `Updated business programme "${dto.businessName ?? id}"`);
    return { success: true, data: business };
  }

  async deleteBusiness(id: string) {
    const business = await this.ensureBusiness(id);
    // G5: soft-delete — enrolment history outlives the row; the extension
    // hides it from lists while the audit trail is preserved.
    await this.prisma.businessProgramme.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.logAudit('Business Programme Deleted', 'BusinessProgramme', business.businessName, `Soft-deleted business programme "${business.businessName}"`);
    return { success: true };
  }

  // ─── Business Actions ─────────────────────────────────
  async performAction(id: string, action: string, days?: number) {
    const business = await this.ensureBusiness(id);

    // Pause/resume are clock operations, not plain status flips: the shared
    // helpers record `pausedAt`, shift task deadlines on resume and write the
    // audit trail, so admin and user actions behave identically.
    if (action === 'pause' || action === 'resume') {
      if (business.status === 'completed') {
        throw new BadRequestException('Completed programmes cannot be paused');
      }
      return action === 'pause'
        ? this.pauseProgrammeById(business.id, 'Admin')
        : this.resumeProgrammeById(business.id, 'Admin');
    }

    let data: Prisma.BusinessProgrammeUpdateInput = {};

    switch (action) {
      case 'fastTrack':
        // `days` is used as the target day when provided; otherwise advance +7
        data = { currentDay: Math.min(90, days ?? business.currentDay + 7) };
        break;
      case 'extend':
        data = {
          extendedBy: (business.extendedBy ?? 0) + (days ?? 7),
          status: business.status === 'completed' ? 'active' : business.status,
        };
        break;
      case 'skipPhase':
        data = { currentDay: Math.min(90, business.currentDay + 14) };
        break;
      case 'reset':
        data = {
          currentDay: 1,
          status: 'active',
          extendedBy: 0,
          completedMissions: [],
        };
        break;
      default:
        throw new BadRequestException(`Unsupported action: ${action}`);
    }

    const updated = await this.prisma.businessProgramme.update({ where: { id }, data });
    await this.logAudit('Business Programme Action', 'BusinessProgramme', id, `Applied "${action}" to business programme "${business.businessName}"`);
    return { success: true, data: updated };
  }

  // ─── Pause / Resume (programme clock) ─────────────────
  //
  // Pausing freezes the programme: the clock stops, open task deadlines stop
  // counting down (nothing expires) and task start/submission is rejected
  // until the owner resumes. Resuming shifts every assignment deadline
  // forward by the paused duration so no time is lost.

  /** Pause state used by the dashboard, the task engine and the SSO gate. */
  async getPauseState(businessId: string) {
    const programme = await this.prisma.businessProgramme.findFirst({
      where: { businessId, deletedAt: null },
      select: { id: true, status: true, pausedAt: true, pausedSeconds: true },
    });
    return {
      exists: Boolean(programme),
      paused: programme?.status === 'paused',
      pausedAt: programme?.pausedAt ?? null,
      pausedSeconds: programme?.pausedSeconds ?? 0,
    };
  }

  async getPauseStateForUser(userId: string) {
    const profile = await this.prisma.businessProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile) {
      return {
        businessId: null as string | null,
        exists: false,
        paused: false,
        pausedAt: null as Date | null,
        pausedSeconds: 0,
      };
    }
    return { businessId: profile.id, ...(await this.getPauseState(profile.id)) };
  }

  async pauseBusinessProgramme(businessId: string, actorName = 'Business owner') {
    const programme = await this.prisma.businessProgramme.findFirst({
      where: { businessId, deletedAt: null },
      select: { id: true },
    });
    if (!programme) {
      throw new NotFoundException('Business programme not found');
    }
    return this.pauseProgrammeById(programme.id, actorName);
  }

  async resumeBusinessProgramme(businessId: string, actorName = 'Business owner') {
    const programme = await this.prisma.businessProgramme.findFirst({
      where: { businessId, deletedAt: null },
      select: { id: true },
    });
    if (!programme) {
      throw new NotFoundException('Business programme not found');
    }
    return this.resumeProgrammeById(programme.id, actorName);
  }

  private async pauseProgrammeById(id: string, actorName: string) {
    const programme = await this.prisma.businessProgramme.findUnique({ where: { id } });
    if (!programme) throw new NotFoundException('Business programme not found');
    if (programme.status === 'completed') {
      throw new BadRequestException('Completed programmes cannot be paused');
    }
    if (!(await this.hasProgrammeTasks(programme))) {
      throw new BadRequestException('Cannot pause a programme with no tasks');
    }
    // Idempotent: pausing an already-paused programme keeps the original clock
    // stop point so the paused duration is never double counted.
    if (programme.status === 'paused') {
      return { success: true, data: programme };
    }

    const updated = await this.prisma.businessProgramme.update({
      where: { id },
      data: { status: 'paused', pausedAt: new Date() },
    });
    await this.logAudit(
      'Business Programme Paused',
      'BusinessProgramme',
      programme.businessName,
      'Programme clock paused — task deadlines frozen',
      actorName,
    );
    return { success: true, data: updated };
  }

  /**
   * Pausing only makes sense while the business has programme work: either
   * task assignments for its owner or active business-facing task definitions.
   * Once admin deletes every programme task, the pause endpoint must reject.
   */
  private async hasProgrammeTasks(programme: {
    businessId?: string | null;
  }): Promise<boolean> {
    const owner = programme.businessId
      ? await this.prisma.businessProfile.findUnique({
          where: { id: programme.businessId },
          select: { userId: true },
        })
      : null;

    const [assignmentCount, definitionCount] = await Promise.all([
      owner?.userId
        ? this.prisma.userTaskAssignment.count({ where: { userId: owner.userId } })
        : Promise.resolve(0),
      this.prisma.taskDefinition.count({
        where: {
          isActive: true,
          targetAudience: { in: [TaskAudience.BUSINESS, TaskAudience.BOTH] },
        },
      }),
    ]);

    return assignmentCount > 0 || definitionCount > 0;
  }

  private async resumeProgrammeById(id: string, actorName: string) {
    const programme = await this.prisma.businessProgramme.findUnique({ where: { id } });
    if (!programme) throw new NotFoundException('Business programme not found');
    if (programme.status !== 'paused') {
      return { success: true, data: programme };
    }

    const now = new Date();
    const pausedAt = programme.pausedAt ?? now;
    const pausedMs = Math.max(0, now.getTime() - pausedAt.getTime());
    const pausedSeconds = Math.floor(pausedMs / 1000);
    const shift = (value: Date) => new Date(value.getTime() + pausedMs);

    // Every assignment attached to this business shifts forward, so neither
    // the programme countdown nor a single task deadline "counts" the pause.
    const owner = programme.businessId
      ? await this.prisma.businessProfile.findUnique({
          where: { id: programme.businessId },
          select: { userId: true },
        })
      : null;

    const assignments = owner?.userId
      ? await this.prisma.userTaskAssignment.findMany({
          where: { userId: owner.userId },
          select: { id: true, assignedAt: true, deadlineAt: true },
        })
      : [];

    const operations: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.businessProgramme.update({
        where: { id },
        data: {
          status: 'active',
          pausedAt: null,
          pausedSeconds: { increment: pausedSeconds },
          startedAt: shift(programme.startedAt),
        },
      }),
      ...assignments.map((assignment) =>
        this.prisma.userTaskAssignment.update({
          where: { id: assignment.id },
          data: {
            assignedAt: shift(assignment.assignedAt),
            deadlineAt: shift(assignment.deadlineAt),
          },
        }),
      ),
    ];

    const results = await this.prisma.$transaction(operations);
    const updated = results[0];

    await this.logAudit(
      'Business Programme Resumed',
      'BusinessProgramme',
      programme.businessName,
      `Programme clock resumed after ${pausedSeconds}s paused — task deadlines shifted forward`,
      actorName,
    );
    return { success: true, data: updated };
  }

  /** Blocks task work while the owner has the programme paused. */
  async assertProgrammeActiveForBusiness(businessId: string) {
    const state = await this.getPauseState(businessId);
    if (state.paused) {
      throw new ForbiddenException(
        'Your programme is paused. Resume it to continue with tasks.',
      );
    }
  }

  async assertProgrammeActiveForUser(userId: string) {
    const profile = await this.prisma.businessProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile) return;
    await this.assertProgrammeActiveForBusiness(profile.id);
  }

  // ─── Task Statuses ────────────────────────────────────
  async getTaskStatuses(id: string) {
    await this.ensureBusiness(id);
    const statuses = await this.prisma.programmeTaskStatus.findMany({
      where: { businessProgrammeId: id },
    });
    const map: Record<string, string> = {};
    for (const s of statuses) map[s.missionId] = s.status;
    return { success: true, data: map };
  }

  async setTaskStatus(id: string, dto: UpdateTaskStatusDto) {
    const { status, business } = await this.prisma.$transaction(async (tx) => {
      const businessProgramme = await tx.businessProgramme.findUnique({ where: { id } });
      if (!businessProgramme) {
        throw new NotFoundException('Business programme not found');
      }

      const taskStatus = await tx.programmeTaskStatus.upsert({
        where: {
          businessProgrammeId_missionId: {
            businessProgrammeId: id,
            missionId: dto.missionId,
          },
        },
        update: {
          status: dto.status,
        },
        create: {
          businessProgrammeId: id,
          missionId: dto.missionId,
          status: dto.status,
        },
      });

      const missions = new Set(businessProgramme.completedMissions);
      if (dto.status === 'completed') {
        missions.add(dto.missionId);
      } else {
        missions.delete(dto.missionId);
      }

      const updatedBusiness = await tx.businessProgramme.update({
        where: { id },
        data: { completedMissions: Array.from(missions) },
      });

      return { status: taskStatus, business: updatedBusiness };
    });

    await this.logAudit(
      'Business Programme Task Updated',
      'BusinessProgramme',
      id,
      `Set task "${dto.missionId}" to "${dto.status}" for "${business.businessName}"`,
    );
    return { success: true, data: status };
  }

  // ─── User Dashboard (business-facing) ───────────────
  async getBusinessProgrammeByBusinessId(businessId: string) {
    let prog = await this.prisma.businessProgramme.findFirst({
      where: { businessId },
      include: { phase: true, taskStatuses: true },
    });

    // Auto-enroll if missing
    if (!prog) {
      const biz = await this.prisma.businessProfile.findUnique({ where: { id: businessId } });
      if (!biz) {
        throw new NotFoundException('Business profile not found');
      }
      prog = await this.prisma.businessProgramme.create({
        data: {
          businessId: biz.id,
          businessName: biz.businessName,
          sector: biz.category || biz.industry || '',
          currentDay: 1,
          status: 'active',
          agentName: 'MCOM Onboarding Specialist',
          accountManagerName: 'Dedicated Manager',
          consultantName: 'Business Growth Advisor',
          completedMissions: [],
        },
        include: { phase: true, taskStatuses: true },
      });
    }

    return { success: true, data: { ...prog, paused: prog.status === 'paused' } };
  }

  async completeMissionForBusiness(businessId: string, missionId: string) {
    await this.assertProgrammeActiveForBusiness(businessId);

    const prog = await this.prisma.businessProgramme.findFirst({
      where: { businessId },
    });

    if (!prog) {
      throw new NotFoundException('Business programme not found');
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Upsert task status
      await tx.programmeTaskStatus.upsert({
        where: {
          businessProgrammeId_missionId: {
            businessProgrammeId: prog.id,
            missionId,
          },
        },
        create: {
          businessProgrammeId: prog.id,
          missionId,
          status: 'completed',
        },
        update: {
          status: 'completed',
        },
      });

      // 2. Add to completedMissions array if not already present
      if (!prog.completedMissions.includes(missionId)) {
        await tx.businessProgramme.update({
          where: { id: prog.id },
          data: {
            completedMissions: { push: missionId },
          },
        });
      }

      return { success: true, missionId, status: 'completed' };
    });
  }

  // ─── Settings & Trial Access Config ───────────────────
  async getSettings() {
    const settings = await this.prisma.programmeSetting.findMany();
    const map = new Map(settings.map((s) => [s.key, s]));

    const trialSetting = map.get('trial_access_days');
    const feeSetting = map.get('verification_fee_amount');
    const trialFreeSetting = map.get('trial_free');

    const trialAccessDays = trialSetting ? parseInt(trialSetting.value, 10) : 14;
    const verificationFeeAmount = feeSetting ? parseFloat(feeSetting.value) : 1.00;
    const trialFree = trialFreeSetting ? trialFreeSetting.value === 'true' : false;
    // When the trial is free it starts from signup, or from the moment the
    // trial was made free for businesses that already existed. The setting's
    // updatedAt is preserved while the value is unchanged (see updateSettings)
    // so unrelated saves do not reset trials.
    const trialFreeSince =
      trialFree && trialFreeSetting?.updatedAt
        ? trialFreeSetting.updatedAt.toISOString()
        : null;

    return {
      success: true,
      data: {
        trialAccessDays: isNaN(trialAccessDays) ? 14 : trialAccessDays,
        verificationFeeAmount: isNaN(verificationFeeAmount) ? 1.00 : verificationFeeAmount,
        trialFree,
        trialFreeSince,
      },
    };
  }

  async getDefaultTrialDays(): Promise<number> {
    const setting = await this.prisma.programmeSetting.findUnique({
      where: { key: 'trial_access_days' },
    });
    if (!setting) return 14;
    const parsed = parseInt(setting.value, 10);
    return isNaN(parsed) ? 14 : parsed;
  }

  async updateSettings(dto: UpdateProgrammeSettingsDto, adminName = 'Admin') {
    const updates: Promise<any>[] = [];

    // A paid trial needs a positive verification fee; otherwise the admin must
    // tick "Make it free" so trial access costs nothing.
    if (dto.trialFree !== undefined || dto.verificationFeeAmount !== undefined) {
      const current = await this.prisma.programmeSetting.findMany({
        where: { key: { in: ['trial_free', 'verification_fee_amount'] } },
      });
      const currentMap = new Map(current.map((row) => [row.key, row.value]));
      const effectiveFree =
        dto.trialFree !== undefined
          ? dto.trialFree
          : currentMap.get('trial_free') === 'true';
      const effectiveFee =
        dto.verificationFeeAmount !== undefined
          ? dto.verificationFeeAmount
          : currentMap.has('verification_fee_amount')
            ? parseFloat(currentMap.get('verification_fee_amount') as string)
            : 1;
      if (!effectiveFree && !(Number.isFinite(effectiveFee) && effectiveFee > 0)) {
        throw new BadRequestException(
          'Set a verification fee above 0 or enable "Make it free" for the trial.',
        );
      }
    }

    if (dto.trialAccessDays !== undefined) {
      updates.push(
        this.prisma.programmeSetting.upsert({
          where: { key: 'trial_access_days' },
          create: {
            key: 'trial_access_days',
            value: String(dto.trialAccessDays),
            description: 'Default days of trial access granted',
            updatedBy: adminName,
          },
          update: {
            value: String(dto.trialAccessDays),
            updatedBy: adminName,
          },
        }),
      );
    }

    if (dto.verificationFeeAmount !== undefined) {
      updates.push(
        this.prisma.programmeSetting.upsert({
          where: { key: 'verification_fee_amount' },
          create: {
            key: 'verification_fee_amount',
            value: String(dto.verificationFeeAmount),
            description: 'Verification fee amount in GBP',
            updatedBy: adminName,
          },
          update: {
            value: String(dto.verificationFeeAmount),
            updatedBy: adminName,
          },
        }),
      );
    }

    if (dto.trialFree !== undefined) {
      // Only touch the row when the value actually changes so updatedAt keeps
      // marking the moment the trial was made free (the free-trial start).
      const existingTrialFreeSetting = await this.prisma.programmeSetting.findUnique({
        where: { key: 'trial_free' },
      });
      if (!existingTrialFreeSetting || existingTrialFreeSetting.value !== String(dto.trialFree)) {
        updates.push(
          this.prisma.programmeSetting.upsert({
            where: { key: 'trial_free' },
            create: {
              key: 'trial_free',
              value: String(dto.trialFree),
              description: 'Whether trial access is free (no verification fee required)',
              updatedBy: adminName,
            },
            update: {
              value: String(dto.trialFree),
              updatedBy: adminName,
            },
          }),
        );
      }
    }

    await Promise.all(updates);
    await this.logAudit(
      'Programme Settings Updated',
      'ProgrammeSetting',
      'trial_access_days',
      `Updated programme settings: trialDays=${dto.trialAccessDays ?? 'unchanged'}, fee=${dto.verificationFeeAmount ?? 'unchanged'}, trialFree=${dto.trialFree ?? 'unchanged'}`,
      adminName,
    );

    return this.getSettings();
  }

  // ─── Helpers ──────────────────────────────────────────
  private async ensurePhase(id: string) {
    const phase = await this.prisma.programmePhase.findUnique({ where: { id } });
    if (!phase) throw new NotFoundException('Programme phase not found');
    return phase;
  }

  private async ensureGate(id: string) {
    const gate = await this.prisma.readinessGate.findUnique({ where: { id } });
    if (!gate) throw new NotFoundException('Readiness gate not found');
    return gate;
  }

  private async ensureAgent(id: string) {
    const agent = await this.prisma.supportAgent.findUnique({ where: { id } });
    if (!agent) throw new NotFoundException('Support agent not found');
    return agent;
  }

  private async ensureBusiness(id: string) {
    const business = await this.prisma.businessProgramme.findUnique({ where: { id } });
    if (!business) throw new NotFoundException('Business programme not found');
    return business;
  }
}

