import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { MeetingParticipantRole, MeetingType, Role } from '@prisma/client';
import { MeetingPolicyService, ActorContext } from './meeting-policy.service';
import { MeetingCounterpartyType } from './dto/create-meeting.dto';

function buildHarness() {
  const prisma = {
    user: { findFirst: jest.fn() },
    businessProfile: { findFirst: jest.fn() },
  };
  const service = new MeetingPolicyService(prisma as never);
  return { service, prisma };
}

const businessActor = (overrides: Partial<ActorContext> = {}): ActorContext => ({
  userId: 'owner-1',
  email: 'owner@acme.test',
  role: Role.BUSINESS,
  firstName: 'Acme',
  lastName: 'Owner',
  displayName: 'Acme Owner',
  businessProfile: {
    id: 'biz-1',
    businessName: 'Acme Ltd',
    accountManagerId: 'am-1',
  },
  ...overrides,
});

const amActor = (): ActorContext => ({
  userId: 'am-1',
  email: 'am@test',
  role: Role.ACCOUNT_MANAGER,
  firstName: 'Ada',
  lastName: 'Manager',
  displayName: 'Ada Manager',
  businessProfile: null,
});

const consultantActor = (): ActorContext => ({
  userId: 'cons-1',
  email: 'cons@test',
  role: Role.CONSULTANT,
  firstName: 'Cleo',
  lastName: 'Consultant',
  displayName: 'Cleo Consultant',
  businessProfile: null,
});

function activeTarget(role: Role, id = role === Role.CONSULTANT ? 'cons-1' : 'am-1') {
  return {
    id,
    email: `${id}@test`,
    firstName: role === Role.CONSULTANT ? 'Cleo' : 'Ada',
    lastName: role === Role.CONSULTANT ? 'Consultant' : 'Manager',
    consultantProfile:
      role === Role.CONSULTANT ? { status: 'Active', deletedAt: null } : null,
    accountManagerProfile:
      role === Role.ACCOUNT_MANAGER ? { status: 'Active', deletedAt: null } : null,
  };
}

function businessRow() {
  return {
    id: 'biz-1',
    businessName: 'Acme Ltd',
    accountManagerId: 'am-1',
    userId: 'owner-1',
    user: {
      id: 'owner-1',
      email: 'owner@acme.test',
      firstName: 'Acme',
      lastName: 'Owner',
      deletedAt: null,
    },
  };
}

describe('MeetingPolicyService', () => {
  it('allows a business to schedule with its assigned account manager', async () => {
    const { service, prisma } = buildHarness();
    prisma.user.findFirst.mockResolvedValue(activeTarget(Role.ACCOUNT_MANAGER));

    const setup = await service.resolveMeetingSetup(businessActor(), {
      counterpartyType: MeetingCounterpartyType.ACCOUNT_MANAGER,
      counterpartyUserId: 'am-1',
    });

    expect(setup.type).toBe(MeetingType.BUSINESS_ACCOUNT_MANAGER);
    expect(setup.businessId).toBe('biz-1');
    expect(setup.participants.map((p) => p.role)).toEqual([
      MeetingParticipantRole.BUSINESS_OWNER,
      MeetingParticipantRole.ACCOUNT_MANAGER,
    ]);
    expect(setup.counterpartyUserId).toBe('am-1');
  });

  it('rejects a business scheduling with a different account manager', async () => {
    const { service, prisma } = buildHarness();
    prisma.user.findFirst.mockResolvedValue(activeTarget(Role.ACCOUNT_MANAGER, 'am-2'));

    await expect(
      service.resolveMeetingSetup(businessActor(), {
        counterpartyType: MeetingCounterpartyType.ACCOUNT_MANAGER,
        counterpartyUserId: 'am-2',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows a business to schedule with an active consultant', async () => {
    const { service, prisma } = buildHarness();
    prisma.user.findFirst.mockResolvedValue(activeTarget(Role.CONSULTANT));

    const setup = await service.resolveMeetingSetup(businessActor(), {
      counterpartyType: MeetingCounterpartyType.CONSULTANT,
      counterpartyUserId: 'cons-1',
    });

    expect(setup.type).toBe(MeetingType.BUSINESS_CONSULTANT);
    expect(setup.participants[1].role).toBe(MeetingParticipantRole.CONSULTANT);
  });

  it('rejects inactive consultants and agents as counterparties', async () => {
    const { service, prisma } = buildHarness();
    prisma.user.findFirst.mockResolvedValue({
      ...activeTarget(Role.CONSULTANT),
      consultantProfile: { status: 'Inactive', deletedAt: null },
    });

    await expect(
      service.resolveMeetingSetup(businessActor(), {
        counterpartyType: MeetingCounterpartyType.CONSULTANT,
        counterpartyUserId: 'cons-1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.user.findFirst.mockResolvedValue(null);
    await expect(
      service.resolveMeetingSetup(businessActor(), {
        counterpartyType: MeetingCounterpartyType.CONSULTANT,
        counterpartyUserId: 'agent-1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('allows an account manager to schedule with an assigned business', async () => {
    const { service, prisma } = buildHarness();
    prisma.businessProfile.findFirst.mockResolvedValue(businessRow());

    const setup = await service.resolveMeetingSetup(amActor(), {
      counterpartyType: MeetingCounterpartyType.BUSINESS,
      businessId: 'biz-1',
    });

    expect(setup.type).toBe(MeetingType.BUSINESS_ACCOUNT_MANAGER);
    expect(setup.counterpartyUserId).toBe('owner-1');
    expect(setup.participants[1].role).toBe(MeetingParticipantRole.BUSINESS_OWNER);
  });

  it('rejects an account manager scheduling with an unassigned business', async () => {
    const { service, prisma } = buildHarness();
    prisma.businessProfile.findFirst.mockResolvedValue({
      ...businessRow(),
      accountManagerId: 'am-other',
    });

    await expect(
      service.resolveMeetingSetup(amActor(), {
        counterpartyType: MeetingCounterpartyType.BUSINESS,
        businessId: 'biz-1',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows an account manager to schedule with an active consultant', async () => {
    const { service, prisma } = buildHarness();
    prisma.user.findFirst.mockResolvedValue(activeTarget(Role.CONSULTANT));

    const setup = await service.resolveMeetingSetup(amActor(), {
      counterpartyType: MeetingCounterpartyType.CONSULTANT,
      counterpartyUserId: 'cons-1',
    });

    expect(setup.type).toBe(MeetingType.ACCOUNT_MANAGER_CONSULTANT);
    expect(setup.businessId).toBeNull();
    expect(setup.participants.map((p) => p.role)).toEqual([
      MeetingParticipantRole.ACCOUNT_MANAGER,
      MeetingParticipantRole.CONSULTANT,
    ]);
  });

  it('allows a consultant to schedule with an account manager and validates business context', async () => {
    const { service, prisma } = buildHarness();
    prisma.user.findFirst.mockResolvedValue(activeTarget(Role.ACCOUNT_MANAGER));
    prisma.businessProfile.findFirst.mockResolvedValue(businessRow());

    const setup = await service.resolveMeetingSetup(consultantActor(), {
      counterpartyType: MeetingCounterpartyType.ACCOUNT_MANAGER,
      counterpartyUserId: 'am-1',
      businessId: 'biz-1',
    });

    expect(setup.type).toBe(MeetingType.ACCOUNT_MANAGER_CONSULTANT);
    expect(setup.businessId).toBe('biz-1');

    prisma.businessProfile.findFirst.mockResolvedValue({
      ...businessRow(),
      accountManagerId: 'am-other',
    });
    await expect(
      service.resolveMeetingSetup(consultantActor(), {
        counterpartyType: MeetingCounterpartyType.ACCOUNT_MANAGER,
        counterpartyUserId: 'am-1',
        businessId: 'biz-1',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows a consultant to schedule with a business and rejects self-targeting', async () => {
    const { service, prisma } = buildHarness();
    prisma.businessProfile.findFirst.mockResolvedValue(businessRow());

    const setup = await service.resolveMeetingSetup(consultantActor(), {
      counterpartyType: MeetingCounterpartyType.BUSINESS,
      businessId: 'biz-1',
    });
    expect(setup.type).toBe(MeetingType.BUSINESS_CONSULTANT);
    expect(setup.counterpartyUserId).toBe('owner-1');

    await expect(
      service.resolveMeetingSetup(businessActor(), {
        counterpartyType: MeetingCounterpartyType.BUSINESS,
        businessId: 'biz-1',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
