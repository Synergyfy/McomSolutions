import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  MeetingBusyHoldSource,
  MeetingBusyHoldStatus,
  MeetingEventType,
  MeetingParticipantRole,
  MeetingRescheduleStatus,
  MeetingStatus,
  MeetingType,
  Role,
} from '@prisma/client';
import { MeetingsService } from './meetings.service';
import { RescheduleDecision } from './dto/meeting-action.dto';

const future = (hours = 1) => new Date(Date.now() + hours * 60 * 60 * 1000);

const USER_OWNER = {
  id: 'owner-1',
  email: 'owner@acme.test',
  firstName: 'Acme',
  lastName: 'Owner',
  role: Role.BUSINESS,
};
const USER_AM = {
  id: 'am-1',
  email: 'am@acme.test',
  firstName: 'Ada',
  lastName: 'Manager',
  role: Role.ACCOUNT_MANAGER,
};

function makeMeeting(overrides: Record<string, any> = {}) {
  const startAt = overrides.startAt ?? future(24);
  const endAt = overrides.endAt ?? new Date(startAt.getTime() + 60 * 60 * 1000);
  return {
    id: 'meeting-1',
    type: MeetingType.BUSINESS_ACCOUNT_MANAGER,
    businessId: 'biz-1',
    business: { id: 'biz-1', businessName: 'Acme Ltd' },
    title: 'Account review',
    description: 'Review progress',
    meetingUrl: 'https://meet.google.com/abc-defg-hij',
    startAt,
    endAt,
    timezone: 'Europe/London',
    reserveSlot: true,
    status: MeetingStatus.PENDING,
    createdByUserId: 'owner-1',
    acceptedAt: null,
    rejectedAt: null,
    rejectionReason: null,
    cancelledAt: null,
    cancelledByUserId: null,
    cancellationReason: null,
    completedAt: null,
    completedByUserId: null,
    externalRef: null,
    participants: [
      {
        id: 'p-1',
        meetingId: 'meeting-1',
        userId: 'owner-1',
        role: MeetingParticipantRole.BUSINESS_OWNER,
        user: USER_OWNER,
      },
      {
        id: 'p-2',
        meetingId: 'meeting-1',
        userId: 'am-1',
        role: MeetingParticipantRole.ACCOUNT_MANAGER,
        role_: undefined,
        user: USER_AM,
      },
    ],
    rescheduleProposals: [],
    events: [],
    busyHolds: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function buildHarness() {
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    meeting: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    meetingBusyHold: {
      findFirst: jest.fn().mockResolvedValue(null),
      createMany: jest.fn().mockResolvedValue({ count: 2 }),
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
    meetingRescheduleProposal: {
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findFirst: jest.fn(),
    },
    meetingEvent: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    $transaction: jest.fn((arg: any) =>
      Array.isArray(arg) ? Promise.all(arg) : arg(tx),
    ),
    meeting: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
    },
    meetingBusyHold: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const policy = {
    loadActor: jest.fn(),
    resolveMeetingSetup: jest.fn(),
  };
  const notifications = { notify: jest.fn().mockResolvedValue(undefined) };
  const service = new MeetingsService(
    prisma as never,
    policy as never,
    notifications as never,
  );
  return { service, prisma, tx, policy, notifications };
}

function mockSetup(policy: any) {
  policy.loadActor.mockResolvedValue({
    userId: 'owner-1',
    email: 'owner@acme.test',
    role: Role.BUSINESS,
    firstName: 'Acme',
    lastName: 'Owner',
    displayName: 'Acme Owner',
    businessProfile: { id: 'biz-1', businessName: 'Acme Ltd', accountManagerId: 'am-1' },
  });
  policy.resolveMeetingSetup.mockResolvedValue({
    type: MeetingType.BUSINESS_ACCOUNT_MANAGER,
    businessId: 'biz-1',
    businessName: 'Acme Ltd',
    counterpartyUserId: 'am-1',
    participants: [
      {
        userId: 'owner-1',
        role: MeetingParticipantRole.BUSINESS_OWNER,
        name: 'Acme Owner',
        email: 'owner@acme.test',
      },
      {
        userId: 'am-1',
        role: MeetingParticipantRole.ACCOUNT_MANAGER,
        name: 'Ada Manager',
        email: 'am@acme.test',
      },
    ],
  });
}

function mockMeetingSequence(
  tx: any,
  detail: ReturnType<typeof makeMeeting>,
  beforeStatus: MeetingStatus = MeetingStatus.PENDING,
) {
  const initial = {
    id: detail.id,
    participants: detail.participants.map((p: any) => ({ userId: p.userId })),
  };
  const withParticipants = {
    ...detail,
    status: beforeStatus,
    rescheduleProposals: undefined,
    events: undefined,
    busyHolds: undefined,
    business: undefined,
  };
  tx.meeting.findUnique.mockReset();
  tx.meeting.findUnique
    .mockResolvedValueOnce(initial)
    .mockResolvedValueOnce(withParticipants)
    .mockResolvedValueOnce(detail);
}

describe('MeetingsService', () => {
  describe('create', () => {
    it('creates a reserved meeting and busy holds for both participants atomically', async () => {
      const { service, tx, policy, notifications } = buildHarness();
      mockSetup(policy);
      const startAt = future(24);
      const endAt = new Date(startAt.getTime() + 60 * 60 * 1000);
      const detail = makeMeeting({ startAt, endAt });
      tx.meeting.create.mockResolvedValue(detail);

      const result = await service.create('owner-1', {
        counterpartyType: 'ACCOUNT_MANAGER' as any,
        counterpartyUserId: 'am-1',
        title: '  Account review  ',
        description: '  Review progress ',
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        reserveSlot: true,
      });

      expect(result.title).toBe('Account review');
      expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
      expect(tx.meetingBusyHold.findFirst).toHaveBeenCalled();
      expect(tx.meeting.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: MeetingStatus.PENDING,
            reserveSlot: true,
            type: MeetingType.BUSINESS_ACCOUNT_MANAGER,
          }),
        }),
      );
      expect(tx.meetingBusyHold.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            meetingId: 'meeting-1',
            userId: 'owner-1',
            source: MeetingBusyHoldSource.MEETING,
          }),
          expect.objectContaining({
            meetingId: 'meeting-1',
            userId: 'am-1',
            source: MeetingBusyHoldSource.MEETING,
          }),
        ]),
      });
      expect(notifications.notify).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'CREATED', actorUserId: 'owner-1' }),
      );
    });

    it('does not create holds when reserveSlot is false but still blocks reserved slots', async () => {
      const { service, tx, policy } = buildHarness();
      mockSetup(policy);
      const startAt = future(24);
      const endAt = new Date(startAt.getTime() + 30 * 60 * 1000);
      tx.meeting.create.mockResolvedValue(makeMeeting({ startAt, endAt, reserveSlot: false }));

      await service.create('owner-1', {
        counterpartyType: 'ACCOUNT_MANAGER' as any,
        counterpartyUserId: 'am-1',
        title: 'Quick catch-up',
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        reserveSlot: false,
      });

      expect(tx.meetingBusyHold.findFirst).toHaveBeenCalled();
      expect(tx.meetingBusyHold.createMany).not.toHaveBeenCalled();
    });

    it('rejects overlapping reserved slots with MEETING_SLOT_UNAVAILABLE', async () => {
      const { service, tx, policy } = buildHarness();
      mockSetup(policy);
      tx.meetingBusyHold.findFirst.mockResolvedValue({ id: 'hold-1' });
      const startAt = future(24);
      const endAt = new Date(startAt.getTime() + 30 * 60 * 1000);

      await expect(
        service.create('owner-1', {
          counterpartyType: 'ACCOUNT_MANAGER' as any,
          counterpartyUserId: 'am-1',
          title: 'Clash',
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          reserveSlot: true,
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'MEETING_SLOT_UNAVAILABLE' }),
      });
      expect(tx.meeting.create).not.toHaveBeenCalled();
    });

    it('validates time range and duration', async () => {
      const { service, policy } = buildHarness();
      mockSetup(policy);
      const startAt = future(24);
      const endAt = new Date(startAt.getTime() + 5 * 60 * 1000);

      await expect(
        service.create('owner-1', {
          counterpartyType: 'ACCOUNT_MANAGER' as any,
          counterpartyUserId: 'am-1',
          title: 'Too short',
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.create('owner-1', {
          counterpartyType: 'ACCOUNT_MANAGER' as any,
          counterpartyUserId: 'am-1',
          title: 'In the past',
          startAt: new Date(Date.now() - 3600_000).toISOString(),
          endAt: new Date(Date.now() - 1800_000).toISOString(),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('accept / reject', () => {
    it('lets the invited participant accept a pending meeting', async () => {
      const { service, tx, notifications } = buildHarness();
      const detail = makeMeeting({ status: MeetingStatus.ACCEPTED });
      mockMeetingSequence(tx, detail, MeetingStatus.PENDING);
      tx.meeting.update.mockResolvedValue(detail);

      const result = await service.accept('meeting-1', 'am-1');

      expect(result.status).toBe(MeetingStatus.ACCEPTED);
      expect(tx.meeting.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: MeetingStatus.ACCEPTED }),
        }),
      );
      expect(notifications.notify).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'ACCEPTED', actorUserId: 'am-1' }),
      );
    });

    it('forbids the creator from accepting their own invitation', async () => {
      const { service, tx } = buildHarness();
      mockMeetingSequence(tx, makeMeeting());

      await expect(service.accept('meeting-1', 'owner-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('requires a reason when rejecting and releases held slots', async () => {
      const { service, tx } = buildHarness();
      await expect(
        service.reject('meeting-1', 'am-1', { reason: '  ' }),
      ).rejects.toBeInstanceOf(BadRequestException);

      const detail = makeMeeting({ status: MeetingStatus.REJECTED });
      mockMeetingSequence(tx, detail, MeetingStatus.PENDING);
      tx.meeting.update.mockResolvedValue(detail);

      const result = await service.reject('meeting-1', 'am-1', {
        reason: 'Not available',
      });
      expect(result.status).toBe(MeetingStatus.REJECTED);
      expect(tx.meetingBusyHold.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { meetingId: 'meeting-1', status: MeetingBusyHoldStatus.ACTIVE },
        }),
      );
    });

    it('rejects invalid transitions on terminal meetings', async () => {
      const { service, tx } = buildHarness();
      const cancelled = makeMeeting({ status: MeetingStatus.CANCELLED });
      mockMeetingSequence(tx, cancelled, MeetingStatus.CANCELLED);

      await expect(service.accept('meeting-1', 'am-1')).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'INVALID_MEETING_TRANSITION' }),
      });
    });
  });

  describe('reschedule', () => {
    it('creates a pending proposal with tentative reserved holds', async () => {
      const { service, tx } = buildHarness();
      const detail = makeMeeting({ status: MeetingStatus.RESCHEDULE_PENDING });
      const initial = {
        id: 'meeting-1',
        participants: detail.participants.map((p: any) => ({ userId: p.userId })),
      };
      const meetingForTx = {
        ...detail,
        business: undefined,
        events: undefined,
        busyHolds: undefined,
        status: MeetingStatus.ACCEPTED,
        rescheduleProposals: [],
      };
      tx.meeting.findUnique
        .mockResolvedValueOnce(initial)
        .mockResolvedValueOnce(meetingForTx)
        .mockResolvedValueOnce(detail);
      const newStart = future(48);
      const newEnd = new Date(newStart.getTime() + 60 * 60 * 1000);
      tx.meetingRescheduleProposal.create.mockResolvedValue({
        id: 'proposal-1',
        status: MeetingRescheduleStatus.PENDING,
      });

      const result = await service.proposeReschedule('meeting-1', 'owner-1', {
        startAt: newStart.toISOString(),
        endAt: newEnd.toISOString(),
        reason: 'Need a later slot',
        reserveSlot: true,
      });

      expect(result.id).toBe('meeting-1');
      expect(tx.meetingRescheduleProposal.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          meetingId: 'meeting-1',
          proposedByUserId: 'owner-1',
          previousStatus: MeetingStatus.ACCEPTED,
          reserveSlot: true,
        }),
      });
      expect(tx.meetingBusyHold.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            rescheduleProposalId: 'proposal-1',
            source: MeetingBusyHoldSource.RESCHEDULE_PROPOSAL,
          }),
        ]),
      });
      expect(tx.meeting.update).toHaveBeenCalledWith({
        where: { id: 'meeting-1' },
        data: { status: MeetingStatus.RESCHEDULE_PENDING },
      });
    });

    it('refuses to override another participant pending proposal', async () => {
      const { service, tx } = buildHarness();
      const detail = makeMeeting({ status: MeetingStatus.RESCHEDULE_PENDING });
      const initial = {
        id: 'meeting-1',
        participants: detail.participants.map((p: any) => ({ userId: p.userId })),
      };
      const meetingForTx = {
        ...detail,
        status: MeetingStatus.RESCHEDULE_PENDING,
        rescheduleProposals: [
          {
            id: 'proposal-other',
            proposedByUserId: 'am-1',
            previousStatus: MeetingStatus.ACCEPTED,
            status: MeetingRescheduleStatus.PENDING,
          },
        ],
      };
      tx.meeting.findUnique
        .mockResolvedValueOnce(initial)
        .mockResolvedValueOnce(meetingForTx);
      const newStart = future(48);
      const newEnd = new Date(newStart.getTime() + 30 * 60 * 1000);

      await expect(
        service.proposeReschedule('meeting-1', 'owner-1', {
          startAt: newStart.toISOString(),
          endAt: newEnd.toISOString(),
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'RESCHEDULE_ALREADY_PENDING' }),
      });
    });

    it('accepts a counterproposal, swaps holds and moves the meeting', async () => {
      const { service, tx } = buildHarness();
      const oldStart = future(24);
      const oldEnd = new Date(oldStart.getTime() + 60 * 60 * 1000);
      const newStart = future(48);
      const newEnd = new Date(newStart.getTime() + 60 * 60 * 1000);
      const detail = makeMeeting({
        status: MeetingStatus.ACCEPTED,
        startAt: newStart,
        endAt: newEnd,
      });
      const initial = {
        id: 'meeting-1',
        participants: detail.participants.map((p: any) => ({ userId: p.userId })),
      };
      const meetingForTx = {
        ...detail,
        startAt: oldStart,
        endAt: oldEnd,
        status: MeetingStatus.RESCHEDULE_PENDING,
        business: undefined,
        events: undefined,
        busyHolds: undefined,
        rescheduleProposals: undefined,
      };
      tx.meeting.findUnique
        .mockResolvedValueOnce(initial)
        .mockResolvedValueOnce(meetingForTx)
        .mockResolvedValueOnce(detail);
      tx.meetingRescheduleProposal.findFirst.mockResolvedValue({
        id: 'proposal-1',
        meetingId: 'meeting-1',
        proposedByUserId: 'am-1',
        proposedStartAt: newStart,
        proposedEndAt: newEnd,
        proposedMeetingUrl: null,
        reason: null,
        reserveSlot: true,
        previousStatus: MeetingStatus.ACCEPTED,
        status: MeetingRescheduleStatus.PENDING,
      });

      const result = await service.respondReschedule(
        'meeting-1',
        'proposal-1',
        'owner-1',
        { decision: RescheduleDecision.ACCEPT },
      );

      expect(result.status).toBe(MeetingStatus.ACCEPTED);
      expect(tx.meeting.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            startAt: newStart,
            endAt: newEnd,
            status: MeetingStatus.ACCEPTED,
          }),
        }),
      );
      expect(tx.meetingBusyHold.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            meetingId: 'meeting-1',
            source: MeetingBusyHoldSource.MEETING,
            status: MeetingBusyHoldStatus.ACTIVE,
          }),
        }),
      );
      expect(tx.meetingBusyHold.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            rescheduleProposalId: 'proposal-1',
          }),
        }),
      );
      expect(tx.meetingRescheduleProposal.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: MeetingRescheduleStatus.ACCEPTED }),
        }),
      );
    });

    it('requires a reason to reject a counterproposal and restores the previous status', async () => {
      const { service, tx } = buildHarness();
      const newStart = future(48);
      const newEnd = new Date(newStart.getTime() + 60 * 60 * 1000);
      const detail = makeMeeting({ status: MeetingStatus.ACCEPTED });
      const initial = {
        id: 'meeting-1',
        participants: detail.participants.map((p: any) => ({ userId: p.userId })),
      };
      const meetingForTx = {
        ...detail,
        status: MeetingStatus.RESCHEDULE_PENDING,
        business: undefined,
        events: undefined,
        busyHolds: undefined,
        rescheduleProposals: undefined,
      };
      tx.meeting.findUnique
        .mockResolvedValueOnce(initial)
        .mockResolvedValueOnce(meetingForTx)
        .mockResolvedValueOnce(detail);
      tx.meetingRescheduleProposal.findFirst.mockResolvedValue({
        id: 'proposal-1',
        meetingId: 'meeting-1',
        proposedByUserId: 'owner-1',
        proposedStartAt: newStart,
        proposedEndAt: newEnd,
        proposedMeetingUrl: null,
        reason: null,
        reserveSlot: true,
        previousStatus: MeetingStatus.PENDING,
        status: MeetingRescheduleStatus.PENDING,
      });

      await expect(
        service.respondReschedule('meeting-1', 'proposal-1', 'am-1', {
          decision: RescheduleDecision.REJECT,
          reason: '',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      // Retry with a valid reason using fresh mocks.
      tx.meeting.findUnique.mockReset();
      tx.meeting.findUnique
        .mockResolvedValueOnce(initial)
        .mockResolvedValueOnce(meetingForTx)
        .mockResolvedValueOnce(detail);
      tx.meetingRescheduleProposal.findFirst.mockResolvedValue({
        id: 'proposal-1',
        meetingId: 'meeting-1',
        proposedByUserId: 'owner-1',
        proposedStartAt: newStart,
        proposedEndAt: newEnd,
        proposedMeetingUrl: null,
        reason: null,
        reserveSlot: true,
        previousStatus: MeetingStatus.PENDING,
        status: MeetingRescheduleStatus.PENDING,
      });

      const result = await service.respondReschedule(
        'meeting-1',
        'proposal-1',
        'am-1',
        { decision: RescheduleDecision.REJECT, reason: 'Still unavailable' },
      );
      expect(result.status).toBe(MeetingStatus.ACCEPTED);
      expect(tx.meeting.update).toHaveBeenCalledWith({
        where: { id: 'meeting-1' },
        data: { status: MeetingStatus.PENDING },
      });
      expect(tx.meetingRescheduleProposal.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: MeetingRescheduleStatus.REJECTED,
            responseReason: 'Still unavailable',
          }),
        }),
      );
    });
  });

  describe('cancel / complete', () => {
    it('cancels an active meeting, releases holds and supersedes pending proposals', async () => {
      const { service, tx } = buildHarness();
      const detail = makeMeeting({ status: MeetingStatus.CANCELLED });
      mockMeetingSequence(tx, detail, MeetingStatus.ACCEPTED);
      tx.meeting.update.mockResolvedValue(detail);

      const result = await service.cancel('meeting-1', 'owner-1', { reason: 'No longer needed' });

      expect(result.status).toBe(MeetingStatus.CANCELLED);
      expect(tx.meetingRescheduleProposal.updateMany).toHaveBeenCalledWith({
        where: { meetingId: 'meeting-1', status: MeetingRescheduleStatus.PENDING },
        data: { status: MeetingRescheduleStatus.SUPERSEDED },
      });
      expect(tx.meetingBusyHold.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { meetingId: 'meeting-1', status: MeetingBusyHoldStatus.ACTIVE },
        }),
      );
    });

    it('only completes accepted meetings', async () => {
      const { service, tx } = buildHarness();
      mockMeetingSequence(tx, makeMeeting({ status: MeetingStatus.PENDING }));
      await expect(service.complete('meeting-1', 'owner-1')).rejects.toBeInstanceOf(
        ConflictException,
      );

      const detail = makeMeeting({ status: MeetingStatus.COMPLETED });
      mockMeetingSequence(tx, detail, MeetingStatus.ACCEPTED);
      tx.meeting.update.mockResolvedValue(detail);
      const result = await service.complete('meeting-1', 'am-1');
      expect(result.status).toBe(MeetingStatus.COMPLETED);
    });
  });

  describe('reads', () => {
    it('lists meetings scoped to the actor with pagination metadata', async () => {
      const { service, prisma, policy } = buildHarness();
      policy.loadActor.mockResolvedValue({ userId: 'owner-1', role: Role.BUSINESS });
      prisma.meeting.findMany.mockResolvedValue([makeMeeting()]);
      prisma.meeting.count.mockResolvedValue(1);

      const result = await service.listForActor('owner-1', { page: 1, limit: 20 });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].participants).toEqual([
        expect.objectContaining({ userId: 'owner-1', role: MeetingParticipantRole.BUSINESS_OWNER }),
        expect.objectContaining({ userId: 'am-1', role: MeetingParticipantRole.ACCOUNT_MANAGER }),
      ]);
      expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, lastPage: 1 });
      expect(prisma.meeting.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { participants: { some: { userId: 'owner-1' } } },
        }),
      );
    });

    it('returns summary counts and pending response count', async () => {
      const { service, prisma, policy } = buildHarness();
      policy.loadActor.mockResolvedValue({ userId: 'owner-1', role: Role.BUSINESS });
      prisma.meeting.groupBy.mockResolvedValue([
        { status: MeetingStatus.PENDING, _count: { _all: 2 } },
        { status: MeetingStatus.ACCEPTED, _count: { _all: 3 } },
      ]);
      prisma.meeting.count.mockResolvedValueOnce(1).mockResolvedValueOnce(4);

      const result = await service.summaryForActor('owner-1');
      expect(result.counts.PENDING).toBe(2);
      expect(result.counts.ACCEPTED).toBe(3);
      expect(result.counts.CANCELLED).toBe(0);
      expect(result.needsResponse).toBe(1);
      expect(result.upcoming).toBe(4);
    });

    it('merges overlapping busy ranges for availability', async () => {
      const { service, prisma, policy } = buildHarness();
      policy.loadActor.mockResolvedValue({
        userId: 'owner-1',
        role: Role.BUSINESS,
        businessProfile: { id: 'biz-1', businessName: 'Acme Ltd', accountManagerId: 'am-1' },
      });
      const start = future(24);
      const mid = new Date(start.getTime() + 30 * 60 * 1000);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const later = new Date(start.getTime() + 3 * 60 * 60 * 1000);
      const laterEnd = new Date(later.getTime() + 60 * 60 * 1000);
      prisma.meetingBusyHold.findMany.mockResolvedValue([
        { startAt: start, endAt: mid },
        { startAt: mid, endAt: end },
        { startAt: later, endAt: laterEnd },
      ]);

      const result = await service.availabilityForActor('owner-1', {
        from: new Date(start.getTime() - 60_000).toISOString(),
        to: new Date(laterEnd.getTime() + 60_000).toISOString(),
      });

      expect(result.busy).toEqual([
        { startAt: start.toISOString(), endAt: end.toISOString() },
        { startAt: later.toISOString(), endAt: laterEnd.toISOString() },
      ]);
    });
  });
});
