import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  MeetingBusyHoldSource,
  MeetingBusyHoldStatus,
  MeetingEventType,
  MeetingParticipantRole,
  MeetingRescheduleStatus,
  MeetingStatus,
  MeetingType,
  Prisma,
  Role,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MeetingPolicyService } from './meeting-policy.service';
import {
  MeetingNotificationEvent,
  MeetingNotificationsService,
} from './meeting-notifications.service';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { UpdateMeetingDto } from './dto/update-meeting.dto';
import { ImportLegacyMeetingDto } from './dto/import-legacy-meeting.dto';
import {
  AdminFindMeetingsQueryDto,
  FindMeetingsQueryDto,
} from './dto/find-meetings.dto';
import {
  AvailabilityQueryDto,
  CancelMeetingDto,
  CounterpartiesQueryDto,
  ProposeRescheduleDto,
  RejectMeetingDto,
  RespondRescheduleDto,
  RescheduleDecision,
} from './dto/meeting-action.dto';

const MIN_DURATION_MS = 15 * 60_000;
const MAX_DURATION_MS = 12 * 60 * 60_000;
const PAST_START_TOLERANCE_MS = 60_000;
const MAX_AVAILABILITY_RANGE_MS = 366 * 24 * 60 * 60_000;

const ACTIVE_MEETING_STATUSES: MeetingStatus[] = [
  MeetingStatus.PENDING,
  MeetingStatus.ACCEPTED,
  MeetingStatus.RESCHEDULE_PENDING,
];

const USER_SUMMARY_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
} satisfies Prisma.UserSelect;

const MEETING_SUMMARY_INCLUDE = {
  business: { select: { id: true, businessName: true } },
  participants: {
    include: { user: { select: USER_SUMMARY_SELECT } },
    orderBy: { createdAt: 'asc' },
  },
  rescheduleProposals: {
    where: { status: MeetingRescheduleStatus.PENDING },
    orderBy: { createdAt: 'desc' },
    take: 1,
  },
} satisfies Prisma.MeetingInclude;

const MEETING_DETAIL_INCLUDE = {
  business: { select: { id: true, businessName: true } },
  participants: {
    include: { user: { select: USER_SUMMARY_SELECT } },
    orderBy: { createdAt: 'asc' },
  },
  rescheduleProposals: {
    orderBy: { createdAt: 'desc' },
    take: 50,
  },
  events: {
    orderBy: { createdAt: 'desc' },
    take: 100,
  },
  busyHolds: {
    where: { status: MeetingBusyHoldStatus.ACTIVE },
    select: {
      id: true,
      userId: true,
      startAt: true,
      endAt: true,
      source: true,
      rescheduleProposalId: true,
    },
    orderBy: { startAt: 'asc' },
  },
} satisfies Prisma.MeetingInclude;

type SummaryMeeting = Prisma.MeetingGetPayload<{
  include: typeof MEETING_SUMMARY_INCLUDE;
}>;
type DetailMeeting = Prisma.MeetingGetPayload<{
  include: typeof MEETING_DETAIL_INCLUDE;
}>;

type ParticipantSummary = {
  userId: string;
  role: MeetingParticipantRole;
  name: string;
  email: string;
};

function userDisplayName(user: {
  firstName?: string | null;
  lastName?: string | null;
  email: string;
}): string {
  return (
    [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
    user.email
  );
}

@Injectable()
export class MeetingsService {
  private readonly logger = new Logger(MeetingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: MeetingPolicyService,
    private readonly notifications: MeetingNotificationsService,
  ) {}

  // ── Public / internal read APIs ────────────────────────────────────────

  async listForActor(
    actorUserId: string,
    query: FindMeetingsQueryDto,
    opts: { allowedRoles?: Role[] } = {},
  ) {
    await this.policy.loadActor(
      actorUserId,
      opts.allowedRoles ?? [Role.BUSINESS, Role.ACCOUNT_MANAGER, Role.CONSULTANT],
    );
    return this.listMeetings(query, { actorUserId });
  }

  async summaryForActor(
    actorUserId: string,
    opts: { allowedRoles?: Role[] } = {},
  ) {
    const actor = await this.policy.loadActor(
      actorUserId,
      opts.allowedRoles ?? [Role.BUSINESS, Role.ACCOUNT_MANAGER, Role.CONSULTANT],
    );
    const participantFilter: Prisma.MeetingWhereInput = {
      participants: { some: { userId: actor.userId } },
    };
    const now = new Date();
    const [statusRows, needsResponse, upcoming] = await Promise.all([
      this.prisma.meeting.groupBy({
        by: ['status'],
        where: participantFilter,
        _count: { _all: true },
      }),
      this.prisma.meeting.count({
        where: {
          ...participantFilter,
          OR: [
            {
              status: MeetingStatus.PENDING,
              createdByUserId: { not: actor.userId },
            },
            {
              status: MeetingStatus.RESCHEDULE_PENDING,
              rescheduleProposals: {
                some: {
                  status: MeetingRescheduleStatus.PENDING,
                  proposedByUserId: { not: actor.userId },
                },
              },
            },
          ],
        },
      }),
      this.prisma.meeting.count({
        where: {
          ...participantFilter,
          status: { in: ACTIVE_MEETING_STATUSES },
          startAt: { gte: now },
        },
      }),
    ]);

    const counts: Record<string, number> = {};
    for (const status of Object.values(MeetingStatus)) counts[status] = 0;
    for (const row of statusRows) {
      counts[row.status] = row._count._all;
    }
    return { actorUserId: actor.userId, counts, needsResponse, upcoming };
  }

  async findOneForActor(id: string, actorUserId: string) {
    const meeting = await this.prisma.meeting.findUnique({
      where: { id },
      include: MEETING_DETAIL_INCLUDE,
    });
    if (!meeting) {
      throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
    }
    this.assertParticipant(meeting, actorUserId);
    return this.mapMeeting(meeting, true);
  }

  async availabilityForActor(
    actorUserId: string,
    query: AvailabilityQueryDto,
    opts: { allowedRoles?: Role[] } = {},
  ) {
    const actor = await this.policy.loadActor(
      actorUserId,
      opts.allowedRoles ?? [Role.BUSINESS, Role.ACCOUNT_MANAGER, Role.CONSULTANT],
    );
    const from = this.parseDate(query.from, 'from');
    const to = this.parseDate(query.to, 'to');
    if (to.getTime() <= from.getTime()) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_TIME_RANGE',
        message: '`to` must be after `from`.',
      });
    }
    if (to.getTime() - from.getTime() > MAX_AVAILABILITY_RANGE_MS) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_TIME_RANGE',
        message: 'Availability range cannot exceed 366 days.',
      });
    }

    const userIds = new Set<string>([actor.userId]);
    if (query.counterpartyType) {
      const setup = await this.policy.resolveMeetingSetup(actor, {
        counterpartyType: query.counterpartyType,
        counterpartyUserId: query.counterpartyUserId,
        businessId: query.businessId,
      });
      for (const participant of setup.participants) userIds.add(participant.userId);
    }

    const holds = await this.prisma.meetingBusyHold.findMany({
      where: {
        status: MeetingBusyHoldStatus.ACTIVE,
        userId: { in: Array.from(userIds) },
        startAt: { lt: to },
        endAt: { gt: from },
      },
      select: { startAt: true, endAt: true },
      orderBy: { startAt: 'asc' },
    });

    const merged: Array<{ startAt: Date; endAt: Date }> = [];
    for (const hold of holds) {
      const last = merged[merged.length - 1];
      if (last && hold.startAt.getTime() <= last.endAt.getTime()) {
        if (hold.endAt.getTime() > last.endAt.getTime()) last.endAt = hold.endAt;
      } else {
        merged.push({ startAt: hold.startAt, endAt: hold.endAt });
      }
    }

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      busy: merged.map((range) => ({
        startAt: range.startAt.toISOString(),
        endAt: range.endAt.toISOString(),
      })),
    };
  }

  async counterpartiesForActor(
    actorUserId: string,
    query: CounterpartiesQueryDto,
    opts: { allowedRoles?: Role[] } = {},
  ) {
    const actor = await this.policy.loadActor(
      actorUserId,
      opts.allowedRoles ?? [Role.ACCOUNT_MANAGER, Role.CONSULTANT],
    );
    if (actor.role !== Role.ACCOUNT_MANAGER && actor.role !== Role.CONSULTANT) {
      throw new ForbiddenException({
        code: 'MEETING_FORBIDDEN',
        message: 'Only account managers and consultants can query meeting counterparties.',
      });
    }

    const personRole =
      actor.role === Role.ACCOUNT_MANAGER ? Role.CONSULTANT : Role.ACCOUNT_MANAGER;
    const requestedRole = query.role?.trim().toUpperCase();
    const includePeople = !requestedRole || requestedRole === personRole;
    const includeBusinesses = !requestedRole || requestedRole === 'BUSINESS';

    const tokens = (query.search || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 5);

    const userWhere: Prisma.UserWhereInput = {
      deletedAt: null,
      role: personRole,
    };
    if (tokens.length > 0) {
      userWhere.AND = tokens.map((token) => ({
        OR: [
          { firstName: { contains: token, mode: 'insensitive' } },
          { lastName: { contains: token, mode: 'insensitive' } },
          { email: { contains: token, mode: 'insensitive' } },
        ],
      }));
    }
    if (personRole === Role.CONSULTANT) {
      userWhere.consultantProfile = {
        is: { deletedAt: null, status: 'Active' },
      };
    } else {
      userWhere.accountManagerProfile = {
        is: { deletedAt: null, status: 'Active' },
      };
    }

    const businessWhere: Prisma.BusinessProfileWhereInput = {
      accountManagerId: actor.userId,
      deletedAt: null,
    };
    if (tokens.length > 0) {
      businessWhere.AND = tokens.map((token) => ({
        OR: [
          { businessName: { contains: token, mode: 'insensitive' } },
          { email: { contains: token, mode: 'insensitive' } },
        ],
      }));
    }

    const [users, businesses] = await Promise.all([
      includePeople
        ? this.prisma.user.findMany({
            where: userWhere,
            select: { id: true, email: true, firstName: true, lastName: true, role: true },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { email: 'asc' }],
            take: 50,
          })
        : Promise.resolve([]),
      includeBusinesses && actor.role === Role.ACCOUNT_MANAGER
        ? this.prisma.businessProfile.findMany({
            where: businessWhere,
            select: { id: true, businessName: true },
            orderBy: { businessName: 'asc' },
            take: 50,
          })
        : Promise.resolve([]),
    ]);

    return {
      people: users.map((user) => ({
        userId: user.id,
        name: userDisplayName(user),
        email: user.email,
        role: user.role,
      })),
      businesses: businesses.map((business) => ({
        id: business.id,
        businessName: business.businessName,
      })),
    };
  }

  /**
   * Idempotent import for legacy 247GBS consultant appointments. Legacy
   * sessions were effectively accepted events (no acceptance workflow), so
   * they are imported with the closest lifecycle status and no busy holds.
   */
  async importLegacyMeeting(
    actorUserId: string,
    dto: ImportLegacyMeetingDto,
    opts: { allowedRoles?: Role[] } = {},
  ) {
    const actor = await this.policy.loadActor(
      actorUserId,
      opts.allowedRoles ?? [Role.ACCOUNT_MANAGER, Role.CONSULTANT],
    );
    const existing = await this.prisma.meeting.findUnique({
      where: { externalRef: dto.externalRef },
      include: MEETING_DETAIL_INCLUDE,
    });
    if (existing) return this.mapMeeting(existing, true);

    const business = await this.prisma.businessProfile.findFirst({
      where: { id: dto.clientBusinessId, deletedAt: null },
      select: {
        id: true,
        businessName: true,
        user: {
          select: { id: true, email: true, firstName: true, lastName: true, deletedAt: true },
        },
      },
    });
    if (!business || business.user?.deletedAt) {
      throw new NotFoundException({
        code: 'BUSINESS_NOT_FOUND',
        message: 'The legacy appointment business was not found.',
      });
    }
    const startAt = this.parseDate(dto.scheduledAt, 'scheduledAt');
    const durationMinutes = dto.durationMinutes ?? 60;
    const endAt = new Date(startAt.getTime() + durationMinutes * 60_000);
    const legacyStatus = (dto.legacyStatus || 'SCHEDULED').toUpperCase();
    const status =
      legacyStatus === 'CANCELLED'
        ? MeetingStatus.CANCELLED
        : legacyStatus === 'COMPLETED'
          ? MeetingStatus.COMPLETED
          : MeetingStatus.ACCEPTED;
    const type =
      actor.role === Role.CONSULTANT
        ? MeetingType.BUSINESS_CONSULTANT
        : MeetingType.BUSINESS_ACCOUNT_MANAGER;
    const actorParticipantRole =
      actor.role === Role.CONSULTANT
        ? MeetingParticipantRole.CONSULTANT
        : MeetingParticipantRole.ACCOUNT_MANAGER;
    const ownerName =
      [business.user.firstName, business.user.lastName].filter(Boolean).join(' ').trim() ||
      business.user.email;
    const now = new Date();
    const createdAt = dto.createdAt ? new Date(dto.createdAt) : undefined;

    try {
      const created = await this.prisma.meeting.create({
        data: {
          type,
          businessId: business.id,
          title: this.normalizeTitle(dto.title),
          description: this.normalizeOptionalText(dto.notes),
          meetingUrl: this.normalizeOptionalUrl(dto.meetingUrl),
          startAt,
          endAt,
          timezone: 'Europe/London',
          reserveSlot: false,
          status,
          createdByUserId: actor.userId,
          externalRef: dto.externalRef,
          ...(createdAt && !Number.isNaN(createdAt.getTime()) ? { createdAt } : {}),
          ...(status === MeetingStatus.ACCEPTED || status === MeetingStatus.COMPLETED
            ? { acceptedAt: startAt }
            : {}),
          ...(status === MeetingStatus.COMPLETED
            ? { completedAt: startAt, completedByUserId: actor.userId }
            : {}),
          ...(status === MeetingStatus.CANCELLED
            ? {
                cancelledAt: now,
                cancelledByUserId: actor.userId,
                cancellationReason: 'Imported from legacy 247GBS appointment',
              }
            : {}),
          participants: {
            create: [
              { userId: actor.userId, role: actorParticipantRole },
              { userId: business.user.id, role: MeetingParticipantRole.BUSINESS_OWNER },
            ],
          },
          events: {
            create: {
              type: MeetingEventType.CREATED,
              actorUserId: actor.userId,
              metadata: {
                legacySource: '247gbs-appointments',
                legacyStatus,
              },
            },
          },
        },
        include: MEETING_DETAIL_INCLUDE,
      });
      return this.mapMeeting(created, true);
    } catch (error: any) {
      if (error?.code === 'P2002') {
        const raced = await this.prisma.meeting.findUnique({
          where: { externalRef: dto.externalRef },
          include: MEETING_DETAIL_INCLUDE,
        });
        if (raced) return this.mapMeeting(raced, true);
      }
      throw error;
    }
  }

  async adminList(query: AdminFindMeetingsQueryDto) {
    return this.listMeetings(query, {
      userId: query.userId,
      businessId: query.businessId,
    });
  }

  async adminGet(id: string) {
    const meeting = await this.prisma.meeting.findUnique({
      where: { id },
      include: MEETING_DETAIL_INCLUDE,
    });
    if (!meeting) {
      throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
    }
    return this.mapMeeting(meeting, true);
  }

  private async listMeetings(
    query: FindMeetingsQueryDto,
    filters: { actorUserId?: string; userId?: string; businessId?: string },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const where = this.buildListWhere(query, filters);
    const orderBy: Prisma.MeetingOrderByWithRelationInput[] = query.upcoming
      ? [{ startAt: 'asc' }]
      : [{ startAt: 'desc' }];

    const [items, total] = await this.prisma.$transaction([
      this.prisma.meeting.findMany({
        where,
        include: MEETING_SUMMARY_INCLUDE,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.meeting.count({ where }),
    ]);

    return {
      items: items.map((meeting) => this.mapMeeting(meeting, false)),
      meta: { total, page, limit, lastPage: Math.ceil(total / limit) },
    };
  }

  private buildListWhere(
    query: FindMeetingsQueryDto | AdminFindMeetingsQueryDto,
    filters: { actorUserId?: string; userId?: string; businessId?: string },
  ): Prisma.MeetingWhereInput {
    const where: Prisma.MeetingWhereInput = {};
    if (filters.actorUserId) {
      where.participants = { some: { userId: filters.actorUserId } };
    }
    if (filters.userId) {
      where.participants = { some: { userId: filters.userId } };
    }
    if (filters.businessId) {
      where.businessId = filters.businessId;
    }
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;

    let from: Date | null = null;
    let to: Date | null = null;
    if (query.from) from = this.parseDate(query.from, 'from');
    if (query.to) to = this.parseDate(query.to, 'to');
    if (from && to && from.getTime() > to.getTime()) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_TIME_RANGE',
        message: '`from` must be before `to`.',
      });
    }
    const startAtFilter: Prisma.DateTimeFilter = {};
    if (from) startAtFilter.gte = from;
    if (to) startAtFilter.lte = to;
    if (query.upcoming) {
      const now = new Date();
      if (!startAtFilter.gte || (startAtFilter.gte as Date) < now) {
        startAtFilter.gte = now;
      }
      if (!query.status) {
        where.status = { in: ACTIVE_MEETING_STATUSES };
      }
    }
    if (Object.keys(startAtFilter).length > 0) where.startAt = startAtFilter;

    const search = query.search?.trim();
    if (search) {
      where.title = { contains: search, mode: 'insensitive' };
    }
    return where;
  }

  // ── Lifecycle mutations ────────────────────────────────────────────────

  async create(
    actorUserId: string,
    dto: CreateMeetingDto,
    opts: { allowedRoles?: Role[]; externalRef?: string } = {},
  ) {
    const actor = await this.policy.loadActor(
      actorUserId,
      opts.allowedRoles ?? [Role.BUSINESS, Role.ACCOUNT_MANAGER, Role.CONSULTANT],
    );
    const setup = await this.policy.resolveMeetingSetup(actor, dto);
    const { startAt, endAt } = this.validateTimeRange(dto.startAt, dto.endAt, true);
    const title = this.normalizeTitle(dto.title);
    const description = this.normalizeOptionalText(dto.description);
    const meetingUrl = this.normalizeOptionalUrl(dto.meetingUrl);
    const reserveSlot = Boolean(dto.reserveSlot);
    const timezone = dto.timezone?.trim() || 'Europe/London';
    const participantIds = setup.participants.map((participant) => participant.userId);

    const created = await this.prisma.$transaction(async (tx) => {
      await this.lockMeetingKeys(tx, participantIds);
      await this.assertSlotAvailable(tx, participantIds, startAt, endAt);

      const meeting = await tx.meeting.create({
        data: {
          type: setup.type,
          businessId: setup.businessId,
          title,
          description,
          meetingUrl,
          startAt,
          endAt,
          timezone,
          reserveSlot,
          status: MeetingStatus.PENDING,
          createdByUserId: actorUserId,
          ...(opts.externalRef ? { externalRef: opts.externalRef } : {}),
          participants: {
            create: setup.participants.map((participant) => ({
              userId: participant.userId,
              role: participant.role,
            })),
          },
          events: {
            create: {
              type: MeetingEventType.CREATED,
              actorUserId,
              metadata: { reserveSlot },
            },
          },
        },
        include: MEETING_DETAIL_INCLUDE,
      });
      if (reserveSlot) {
        await this.createHolds(
          tx,
          meeting.id,
          participantIds,
          startAt,
          endAt,
          MeetingBusyHoldSource.MEETING,
        );
      }
      return meeting;
    });

    const mapped = this.mapMeeting(created, true);
    this.dispatchNotification({
      event: 'CREATED',
      meeting: mapped,
      actorUserId,
    });
    return mapped;
  }

  async update(id: string, actorUserId: string, dto: UpdateMeetingDto) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockMeeting(tx, id);
      const meeting = await tx.meeting.findUnique({
        where: { id },
        include: { participants: true },
      });
      if (!meeting) {
        throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
      }
      this.assertParticipant(meeting, actorUserId);
      if (!ACTIVE_MEETING_STATUSES.includes(meeting.status)) {
        throw this.invalidTransition(meeting.status);
      }
      const data: Prisma.MeetingUpdateInput = {};
      if (dto.title !== undefined) data.title = this.normalizeTitle(dto.title);
      if (dto.description !== undefined) {
        data.description = this.normalizeOptionalText(dto.description);
      }
      if (dto.meetingUrl !== undefined) {
        data.meetingUrl = this.normalizeOptionalUrl(dto.meetingUrl);
      }
      if (Object.keys(data).length === 0) {
        return tx.meeting.findUnique({ where: { id }, include: MEETING_DETAIL_INCLUDE });
      }
      const saved = await tx.meeting.update({
        where: { id },
        data: {
          ...data,
          events: {
            create: {
              type: MeetingEventType.UPDATED,
              actorUserId,
              metadata: { fields: Object.keys(data) },
            },
          },
        },
        include: MEETING_DETAIL_INCLUDE,
      });
      return saved;
    });

    const mapped = this.mapMeeting(updated, true);
    this.dispatchNotification({ event: 'UPDATED', meeting: mapped, actorUserId });
    return mapped;
  }

  async accept(id: string, actorUserId: string) {
    const accepted = await this.prisma.$transaction(async (tx) => {
      await this.lockMeeting(tx, id);
      const meeting = await tx.meeting.findUnique({
        where: { id },
        include: { participants: true },
      });
      if (!meeting) {
        throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
      }
      this.assertParticipant(meeting, actorUserId);
      if (meeting.status !== MeetingStatus.PENDING) {
        throw this.invalidTransition(meeting.status);
      }
      if (meeting.createdByUserId === actorUserId) {
        throw new ForbiddenException({
          code: 'MEETING_FORBIDDEN',
          message: 'Only the invited participant can accept this meeting.',
        });
      }
      const participantIds = meeting.participants.map((participant) => participant.userId);
      await this.assertSlotAvailable(tx, participantIds, meeting.startAt, meeting.endAt, id);
      const now = new Date();
      await tx.meeting.update({
        where: { id },
        data: {
          status: MeetingStatus.ACCEPTED,
          acceptedAt: now,
          events: {
            create: { type: MeetingEventType.ACCEPTED, actorUserId },
          },
        },
      });
      return tx.meeting.findUnique({ where: { id }, include: MEETING_DETAIL_INCLUDE });
    });

    const mapped = this.mapMeeting(accepted, true);
    this.dispatchNotification({ event: 'ACCEPTED', meeting: mapped, actorUserId });
    return mapped;
  }

  async reject(id: string, actorUserId: string, dto: RejectMeetingDto) {
    const reason = dto.reason?.trim();
    if (!reason || reason.length < 2) {
      throw new BadRequestException({
        code: 'REJECTION_REASON_REQUIRED',
        message: 'A reason is required to reject a meeting.',
      });
    }
    const rejected = await this.prisma.$transaction(async (tx) => {
      await this.lockMeeting(tx, id);
      const meeting = await tx.meeting.findUnique({
        where: { id },
        include: { participants: true },
      });
      if (!meeting) {
        throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
      }
      this.assertParticipant(meeting, actorUserId);
      if (meeting.status !== MeetingStatus.PENDING) {
        throw this.invalidTransition(meeting.status);
      }
      if (meeting.createdByUserId === actorUserId) {
        throw new ForbiddenException({
          code: 'MEETING_FORBIDDEN',
          message: 'Only the invited participant can reject this meeting.',
        });
      }
      const now = new Date();
      await tx.meeting.update({
        where: { id },
        data: {
          status: MeetingStatus.REJECTED,
          rejectedAt: now,
          rejectionReason: reason,
          events: {
            create: { type: MeetingEventType.REJECTED, actorUserId, reason },
          },
        },
      });
      await this.releaseHolds(tx, id, now);
      return tx.meeting.findUnique({ where: { id }, include: MEETING_DETAIL_INCLUDE });
    });

    const mapped = this.mapMeeting(rejected, true);
    this.dispatchNotification({
      event: 'REJECTED',
      meeting: mapped,
      actorUserId,
      reason,
    });
    return mapped;
  }

  async proposeReschedule(
    id: string,
    actorUserId: string,
    dto: ProposeRescheduleDto,
  ) {
    const { startAt, endAt } = this.validateTimeRange(dto.startAt, dto.endAt, true);
    const reason = this.normalizeOptionalText(dto.reason);
    const proposedMeetingUrl = this.normalizeOptionalUrl(dto.meetingUrl);

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockMeeting(tx, id);
      const meeting = await tx.meeting.findUnique({
        where: { id },
        include: {
          participants: true,
          rescheduleProposals: {
            where: { status: MeetingRescheduleStatus.PENDING },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      });
      if (!meeting) {
        throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
      }
      this.assertParticipant(meeting, actorUserId);
      if (!ACTIVE_MEETING_STATUSES.includes(meeting.status)) {
        throw this.invalidTransition(meeting.status);
      }
      const existingPending = meeting.rescheduleProposals[0] ?? null;
      if (existingPending && existingPending.proposedByUserId !== actorUserId) {
        throw new ConflictException({
          code: 'RESCHEDULE_ALREADY_PENDING',
          message:
            'The other participant has already proposed a new time. Accept or reject it first.',
        });
      }
      const previousStatus: MeetingStatus = existingPending
        ? existingPending.previousStatus
        : meeting.status === MeetingStatus.RESCHEDULE_PENDING
          ? MeetingStatus.ACCEPTED
          : meeting.status;
      const reserveSlot = dto.reserveSlot ?? meeting.reserveSlot;
      const now = new Date();

      if (existingPending) {
        await tx.meetingRescheduleProposal.update({
          where: { id: existingPending.id },
          data: { status: MeetingRescheduleStatus.SUPERSEDED },
        });
        await tx.meetingBusyHold.updateMany({
          where: {
            meetingId: id,
            rescheduleProposalId: existingPending.id,
            status: MeetingBusyHoldStatus.ACTIVE,
          },
          data: { status: MeetingBusyHoldStatus.RELEASED, releasedAt: now },
        });
        await tx.meetingEvent.create({
          data: {
            meetingId: id,
            type: MeetingEventType.RESCHEDULE_SUPERSEDED,
            actorUserId,
            metadata: { proposalId: existingPending.id },
          },
        });
      }

      const participantIds = meeting.participants.map((participant) => participant.userId);
      await this.assertSlotAvailable(tx, participantIds, startAt, endAt, id);

      const proposal = await tx.meetingRescheduleProposal.create({
        data: {
          meetingId: id,
          proposedByUserId: actorUserId,
          proposedStartAt: startAt,
          proposedEndAt: endAt,
          proposedMeetingUrl,
          reason,
          reserveSlot,
          previousStatus,
          status: MeetingRescheduleStatus.PENDING,
        },
      });
      if (reserveSlot) {
        await this.createHolds(
          tx,
          id,
          participantIds,
          startAt,
          endAt,
          MeetingBusyHoldSource.RESCHEDULE_PROPOSAL,
          proposal.id,
        );
      }
      await tx.meeting.update({
        where: { id },
        data: { status: MeetingStatus.RESCHEDULE_PENDING },
      });
      await tx.meetingEvent.create({
        data: {
          meetingId: id,
          type: MeetingEventType.RESCHEDULE_PROPOSED,
          actorUserId,
          reason,
          metadata: {
            proposalId: proposal.id,
            startAt: startAt.toISOString(),
            endAt: endAt.toISOString(),
            reserveSlot,
          },
        },
      });
      return tx.meeting.findUnique({ where: { id }, include: MEETING_DETAIL_INCLUDE });
    });

    const mapped = this.mapMeeting(updated, true);
    this.dispatchNotification({
      event: 'RESCHEDULE_PROPOSED',
      meeting: mapped,
      actorUserId,
      reason,
      at: { startAt: startAt.toISOString(), endAt: endAt.toISOString() },
    });
    return mapped;
  }

  async respondReschedule(
    id: string,
    proposalId: string,
    actorUserId: string,
    dto: RespondRescheduleDto,
  ) {
    const outcome = await this.prisma.$transaction(async (tx) => {
      await this.lockMeeting(tx, id);
      const meeting = await tx.meeting.findUnique({
        where: { id },
        include: { participants: true },
      });
      if (!meeting) {
        throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
      }
      this.assertParticipant(meeting, actorUserId);
      if (meeting.status !== MeetingStatus.RESCHEDULE_PENDING) {
        throw this.invalidTransition(meeting.status);
      }
      const proposal = await tx.meetingRescheduleProposal.findFirst({
        where: { id: proposalId, meetingId: id },
      });
      if (!proposal) {
        throw new NotFoundException({
          code: 'RESCHEDULE_NOT_FOUND',
          message: 'Reschedule proposal not found.',
        });
      }
      if (proposal.status !== MeetingRescheduleStatus.PENDING) {
        throw new ConflictException({
          code: 'RESCHEDULE_ALREADY_RESOLVED',
          message: 'This reschedule proposal has already been resolved.',
        });
      }
      if (proposal.proposedByUserId === actorUserId) {
        throw new ForbiddenException({
          code: 'MEETING_FORBIDDEN',
          message: 'You cannot respond to your own reschedule proposal.',
        });
      }
      const now = new Date();
      const participantIds = meeting.participants.map((participant) => participant.userId);

      if (dto.decision === RescheduleDecision.ACCEPT) {
        await this.assertSlotAvailable(
          tx,
          participantIds,
          proposal.proposedStartAt,
          proposal.proposedEndAt,
          id,
        );
        // Release the previous schedule holds first, then promote the proposal
        // holds to become the active meeting holds.
        await tx.meetingBusyHold.updateMany({
          where: {
            meetingId: id,
            status: MeetingBusyHoldStatus.ACTIVE,
            source: MeetingBusyHoldSource.MEETING,
          },
          data: { status: MeetingBusyHoldStatus.RELEASED, releasedAt: now },
        });
        if (proposal.reserveSlot) {
          const promoted = await tx.meetingBusyHold.updateMany({
            where: {
              meetingId: id,
              rescheduleProposalId: proposal.id,
              status: MeetingBusyHoldStatus.ACTIVE,
            },
            data: {
              source: MeetingBusyHoldSource.MEETING,
              rescheduleProposalId: null,
              startAt: proposal.proposedStartAt,
              endAt: proposal.proposedEndAt,
            },
          });
          if (promoted.count === 0) {
            await this.createHolds(
              tx,
              id,
              participantIds,
              proposal.proposedStartAt,
              proposal.proposedEndAt,
              MeetingBusyHoldSource.MEETING,
            );
          }
        } else {
          await tx.meetingBusyHold.updateMany({
            where: {
              meetingId: id,
              rescheduleProposalId: proposal.id,
              status: MeetingBusyHoldStatus.ACTIVE,
            },
            data: { status: MeetingBusyHoldStatus.RELEASED, releasedAt: now },
          });
        }
        await tx.meetingRescheduleProposal.update({
          where: { id: proposal.id },
          data: {
            status: MeetingRescheduleStatus.ACCEPTED,
            respondedByUserId: actorUserId,
            respondedAt: now,
            responseReason: null,
          },
        });
        await tx.meeting.update({
          where: { id },
          data: {
            startAt: proposal.proposedStartAt,
            endAt: proposal.proposedEndAt,
            ...(proposal.proposedMeetingUrl
              ? { meetingUrl: proposal.proposedMeetingUrl }
              : {}),
            reserveSlot: proposal.reserveSlot,
            status: MeetingStatus.ACCEPTED,
            acceptedAt: meeting.acceptedAt ?? now,
          },
        });
        await tx.meetingEvent.create({
          data: {
            meetingId: id,
            type: MeetingEventType.RESCHEDULE_ACCEPTED,
            actorUserId,
            metadata: {
              proposalId: proposal.id,
              startAt: proposal.proposedStartAt.toISOString(),
              endAt: proposal.proposedEndAt.toISOString(),
            },
          },
        });
        const detail = await tx.meeting.findUnique({
          where: { id },
          include: MEETING_DETAIL_INCLUDE,
        });
        return {
          event: 'RESCHEDULE_ACCEPTED' as const,
          reason: null as string | null,
          at: {
            startAt: proposal.proposedStartAt.toISOString(),
            endAt: proposal.proposedEndAt.toISOString(),
          },
          meeting: detail,
        };
      }

      const reason = dto.reason?.trim();
      if (!reason || reason.length < 2) {
        throw new BadRequestException({
          code: 'REJECTION_REASON_REQUIRED',
          message: 'A reason is required to reject the proposed new time.',
        });
      }
      await tx.meetingRescheduleProposal.update({
        where: { id: proposal.id },
        data: {
          status: MeetingRescheduleStatus.REJECTED,
          respondedByUserId: actorUserId,
          respondedAt: now,
          responseReason: reason,
        },
      });
      await tx.meetingBusyHold.updateMany({
        where: {
          meetingId: id,
          rescheduleProposalId: proposal.id,
          status: MeetingBusyHoldStatus.ACTIVE,
        },
        data: { status: MeetingBusyHoldStatus.RELEASED, releasedAt: now },
      });
      await tx.meeting.update({
        where: { id },
        data: { status: proposal.previousStatus },
      });
      await tx.meetingEvent.create({
        data: {
          meetingId: id,
          type: MeetingEventType.RESCHEDULE_REJECTED,
          actorUserId,
          reason,
          metadata: { proposalId: proposal.id },
        },
      });
      const detail = await tx.meeting.findUnique({
        where: { id },
        include: MEETING_DETAIL_INCLUDE,
      });
      return {
        event: 'RESCHEDULE_REJECTED' as const,
        reason,
        at: {
          startAt: proposal.proposedStartAt.toISOString(),
          endAt: proposal.proposedEndAt.toISOString(),
        },
        meeting: detail,
      };
    });

    if (!outcome.meeting) {
      throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
    }
    const mapped = this.mapMeeting(outcome.meeting, true);
    this.dispatchNotification({
      event: outcome.event,
      meeting: mapped,
      actorUserId,
      reason: outcome.reason,
      at: outcome.at,
    });
    return mapped;
  }

  async cancel(id: string, actorUserId: string, dto: CancelMeetingDto) {
    const reason = this.normalizeOptionalText(dto.reason);
    const cancelled = await this.prisma.$transaction(async (tx) => {
      await this.lockMeeting(tx, id);
      const meeting = await tx.meeting.findUnique({
        where: { id },
        include: { participants: true },
      });
      if (!meeting) {
        throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
      }
      this.assertParticipant(meeting, actorUserId);
      if (!ACTIVE_MEETING_STATUSES.includes(meeting.status)) {
        throw this.invalidTransition(meeting.status);
      }
      const now = new Date();
      await tx.meeting.update({
        where: { id },
        data: {
          status: MeetingStatus.CANCELLED,
          cancelledAt: now,
          cancelledByUserId: actorUserId,
          cancellationReason: reason,
          events: {
            create: { type: MeetingEventType.CANCELLED, actorUserId, reason },
          },
        },
      });
      await tx.meetingRescheduleProposal.updateMany({
        where: { meetingId: id, status: MeetingRescheduleStatus.PENDING },
        data: { status: MeetingRescheduleStatus.SUPERSEDED },
      });
      await this.releaseHolds(tx, id, now);
      return tx.meeting.findUnique({ where: { id }, include: MEETING_DETAIL_INCLUDE });
    });

    const mapped = this.mapMeeting(cancelled, true);
    this.dispatchNotification({
      event: 'CANCELLED',
      meeting: mapped,
      actorUserId,
      reason,
    });
    return mapped;
  }

  async complete(id: string, actorUserId: string) {
    const completed = await this.prisma.$transaction(async (tx) => {
      await this.lockMeeting(tx, id);
      const meeting = await tx.meeting.findUnique({
        where: { id },
        include: { participants: true },
      });
      if (!meeting) {
        throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
      }
      this.assertParticipant(meeting, actorUserId);
      if (meeting.status !== MeetingStatus.ACCEPTED) {
        throw this.invalidTransition(meeting.status);
      }
      const now = new Date();
      await tx.meeting.update({
        where: { id },
        data: {
          status: MeetingStatus.COMPLETED,
          completedAt: now,
          completedByUserId: actorUserId,
          events: {
            create: { type: MeetingEventType.COMPLETED, actorUserId },
          },
        },
      });
      await this.releaseHolds(tx, id, now);
      return tx.meeting.findUnique({ where: { id }, include: MEETING_DETAIL_INCLUDE });
    });

    const mapped = this.mapMeeting(completed, true);
    this.dispatchNotification({ event: 'COMPLETED', meeting: mapped, actorUserId });
    return mapped;
  }

  // ── Internal helpers ───────────────────────────────────────────────────

  private assertParticipant(
    meeting: { participants: Array<{ userId: string }> },
    actorUserId: string,
  ) {
    const participant = meeting.participants.find(
      (candidate) => candidate.userId === actorUserId,
    );
    if (!participant) {
      // Do not reveal existence of meetings the caller is not part of.
      throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
    }
    return participant;
  }

  private invalidTransition(status: MeetingStatus) {
    return new ConflictException({
      code: 'INVALID_MEETING_TRANSITION',
      message: `This action is not allowed while the meeting is ${status.toLowerCase().replace(/_/g, ' ')}.`,
      currentStatus: status,
    });
  }

  private parseDate(value: string, field: string): Date {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_TIME_RANGE',
        message: `\`${field}\` must be a valid date.`,
      });
    }
    return date;
  }

  private validateTimeRange(
    startValue: string,
    endValue: string,
    requireFuture: boolean,
  ): { startAt: Date; endAt: Date } {
    const startAt = this.parseDate(startValue, 'startAt');
    const endAt = this.parseDate(endValue, 'endAt');
    if (endAt.getTime() <= startAt.getTime()) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_TIME_RANGE',
        message: 'End time must be after start time.',
      });
    }
    const duration = endAt.getTime() - startAt.getTime();
    if (duration < MIN_DURATION_MS) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_TIME_RANGE',
        message: 'A meeting must be at least 15 minutes long.',
      });
    }
    if (duration > MAX_DURATION_MS) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_TIME_RANGE',
        message: 'A meeting cannot be longer than 12 hours.',
      });
    }
    if (requireFuture && startAt.getTime() < Date.now() - PAST_START_TOLERANCE_MS) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_TIME_RANGE',
        message: 'Meetings must start in the future.',
      });
    }
    return { startAt, endAt };
  }

  private normalizeTitle(value: string): string {
    const title = value?.trim();
    if (!title || title.length < 3) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_TITLE',
        message: 'Meeting title must be at least 3 characters.',
      });
    }
    return title;
  }

  private normalizeOptionalText(value?: string | null): string | null {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  private normalizeOptionalUrl(value?: string | null): string | null {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  private async lockMeetingKeys(
    tx: Prisma.TransactionClient,
    userIds: string[],
    meetingId?: string,
  ) {
    const keys = Array.from(new Set(userIds.filter(Boolean))).sort();
    for (const key of keys) {
      // $executeRaw avoids Prisma trying to deserialize the `void` result of
      // pg_advisory_xact_lock (which makes $queryRaw throw at runtime).
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key})::bigint)`;
    }
    if (meetingId) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`meeting:${meetingId}`})::bigint)`;
    }
  }

  private async lockMeeting(tx: Prisma.TransactionClient, meetingId: string) {
    const initial = await tx.meeting.findUnique({
      where: { id: meetingId },
      select: { id: true, participants: { select: { userId: true } } },
    });
    if (!initial) {
      throw new NotFoundException({ code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' });
    }
    await this.lockMeetingKeys(
      tx,
      initial.participants.map((participant) => participant.userId),
      meetingId,
    );
  }

  private async assertSlotAvailable(
    tx: Prisma.TransactionClient,
    participantIds: string[],
    startAt: Date,
    endAt: Date,
    excludeMeetingId?: string,
  ): Promise<void> {
    const conflict = await tx.meetingBusyHold.findFirst({
      where: {
        status: MeetingBusyHoldStatus.ACTIVE,
        userId: { in: Array.from(new Set(participantIds)) },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
        ...(excludeMeetingId ? { meetingId: { not: excludeMeetingId } } : {}),
      },
      select: { id: true },
    });
    if (conflict) {
      throw new ConflictException({
        code: 'MEETING_SLOT_UNAVAILABLE',
        message:
          'One of the participants already has a reserved meeting during that time. Choose another slot.',
      });
    }
  }

  private async createHolds(
    tx: Prisma.TransactionClient,
    meetingId: string,
    participantIds: string[],
    startAt: Date,
    endAt: Date,
    source: MeetingBusyHoldSource,
    rescheduleProposalId?: string,
  ): Promise<void> {
    const uniqueUserIds = Array.from(new Set(participantIds.filter(Boolean)));
    if (uniqueUserIds.length === 0) return;
    await tx.meetingBusyHold.createMany({
      data: uniqueUserIds.map((userId) => ({
        meetingId,
        userId,
        startAt,
        endAt,
        source,
        rescheduleProposalId: rescheduleProposalId ?? null,
      })),
    });
  }

  private async releaseHolds(
    tx: Prisma.TransactionClient,
    meetingId: string,
    releasedAt: Date,
  ): Promise<void> {
    await tx.meetingBusyHold.updateMany({
      where: { meetingId, status: MeetingBusyHoldStatus.ACTIVE },
      data: { status: MeetingBusyHoldStatus.RELEASED, releasedAt },
    });
  }

  private mapMeeting(meeting: SummaryMeeting | DetailMeeting, includeHistory: boolean) {
    const participants: ParticipantSummary[] = meeting.participants.map((participant) => ({
      userId: participant.userId,
      role: participant.role,
      name: userDisplayName(participant.user),
      email: participant.user.email,
    }));
    const participantByUserId = new Map(participants.map((p) => [p.userId, p]));
    const proposals = meeting.rescheduleProposals ?? [];
    const pending = proposals.find((proposal) => proposal.status === MeetingRescheduleStatus.PENDING) ?? null;

    const mapProposal = (proposal: (typeof proposals)[number]) => {
      const proposer = participantByUserId.get(proposal.proposedByUserId);
      return {
        id: proposal.id,
        proposedByUserId: proposal.proposedByUserId,
        proposedBy: proposer
          ? { userId: proposer.userId, name: proposer.name, role: proposer.role }
          : null,
        proposedStartAt: proposal.proposedStartAt.toISOString(),
        proposedEndAt: proposal.proposedEndAt.toISOString(),
        proposedMeetingUrl: proposal.proposedMeetingUrl,
        reason: proposal.reason,
        reserveSlot: proposal.reserveSlot,
        previousStatus: proposal.previousStatus,
        status: proposal.status,
        respondedByUserId: proposal.respondedByUserId,
        responseReason: proposal.responseReason,
        respondedAt: proposal.respondedAt?.toISOString() ?? null,
        createdAt: proposal.createdAt.toISOString(),
      };
    };

    const response: Record<string, unknown> = {
      id: meeting.id,
      type: meeting.type,
      status: meeting.status,
      title: meeting.title,
      description: meeting.description,
      meetingUrl: meeting.meetingUrl,
      startAt: meeting.startAt.toISOString(),
      endAt: meeting.endAt.toISOString(),
      timezone: meeting.timezone,
      reserveSlot: meeting.reserveSlot,
      business: meeting.business
        ? { id: meeting.business.id, businessName: meeting.business.businessName }
        : null,
      createdByUserId: meeting.createdByUserId,
      participants,
      pendingReschedule: pending ? mapProposal(pending) : null,
      acceptedAt: meeting.acceptedAt?.toISOString() ?? null,
      rejectedAt: meeting.rejectedAt?.toISOString() ?? null,
      rejectionReason: meeting.rejectionReason,
      cancelledAt: meeting.cancelledAt?.toISOString() ?? null,
      cancelledByUserId: meeting.cancelledByUserId,
      cancellationReason: meeting.cancellationReason,
      completedAt: meeting.completedAt?.toISOString() ?? null,
      completedByUserId: meeting.completedByUserId,
      createdAt: meeting.createdAt.toISOString(),
      updatedAt: meeting.updatedAt.toISOString(),
    };

    if (includeHistory) {
      const detail = meeting as DetailMeeting;
      response.rescheduleHistory = (detail.rescheduleProposals ?? []).map(mapProposal);
      response.events = (detail.events ?? []).map((event) => ({
        id: event.id,
        type: event.type,
        actorUserId: event.actorUserId,
        actor: participantByUserId.get(event.actorUserId)
          ? {
              userId: event.actorUserId,
              name: participantByUserId.get(event.actorUserId)?.name,
              role: participantByUserId.get(event.actorUserId)?.role,
            }
          : null,
        reason: event.reason,
        metadata: event.metadata,
        createdAt: event.createdAt.toISOString(),
      }));
      response.busyHolds = (detail.busyHolds ?? []).map((hold) => ({
        id: hold.id,
        userId: hold.userId,
        startAt: hold.startAt.toISOString(),
        endAt: hold.endAt.toISOString(),
        source: hold.source,
        rescheduleProposalId: hold.rescheduleProposalId,
      }));
    }

    return response;
  }

  private dispatchNotification(input: {
    event: MeetingNotificationEvent;
    meeting: any;
    actorUserId: string;
    reason?: string | null;
    at?: { startAt: string; endAt: string };
  }) {
    void this.notifications.notify(input).catch((error: unknown) => {
      this.logger.warn(
        `Meeting notification dispatch failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
  }
}
