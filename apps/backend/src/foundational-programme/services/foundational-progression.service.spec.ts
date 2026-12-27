import {
  FoundationalProgressionOutcomeType,
  FoundationalProgressionStatus,
} from '@prisma/client';
import { FoundationalProgressionService } from './foundational-progression.service';

describe('FoundationalProgressionService conversion tracking', () => {
  function createHarness() {
    const prisma: any = {
      foundationalEnrolment: {
        findMany: jest.fn(),
      },
      foundationalProgressionResult: {
        findMany: jest.fn(),
        update: jest.fn(async ({ where, data }: any) => ({ id: where.id, ...data })),
      },
    };
    const context: any = {};
    const conditions: any = {};
    const notifications: any = {};
    const service = new FoundationalProgressionService(
      prisma,
      context,
      conditions,
      notifications,
    );
    return { prisma, service };
  }

  it('prefers APPROVED exact membership plan + tier match and stores conversionReference', async () => {
    const { prisma, service } = createHarness();
    prisma.foundationalEnrolment.findMany.mockResolvedValue([{ id: 'enrol-1' }]);
    prisma.foundationalProgressionResult.findMany.mockResolvedValue([
      {
        id: 'res-gen',
        enrolmentId: 'enrol-1',
        outcomeType: FoundationalProgressionOutcomeType.MEMBERSHIP,
        status: FoundationalProgressionStatus.GENERATED,
        targetMembershipPlanId: 'plan-gold',
        targetMembershipPlanTier: 'STANDARD',
        targetAccessPlanId: null,
      },
      {
        id: 'res-app',
        enrolmentId: 'enrol-1',
        outcomeType: FoundationalProgressionOutcomeType.MEMBERSHIP,
        status: FoundationalProgressionStatus.APPROVED,
        targetMembershipPlanId: 'plan-gold',
        targetMembershipPlanTier: 'PRO',
        targetAccessPlanId: null,
      },
    ]);

    const converted = await service.markConvertedForBusiness('biz-1', {
      outcomeType: FoundationalProgressionOutcomeType.MEMBERSHIP,
      membershipPlanId: 'plan-gold',
      membershipTier: 'Pro',
      reference: 'pi_123',
    });

    expect(converted).toMatchObject({
      id: 'res-app',
      status: FoundationalProgressionStatus.CONVERTED,
      conversionReference: 'pi_123',
    });
    expect(prisma.foundationalProgressionResult.update).toHaveBeenCalledWith({
      where: { id: 'res-app' },
      data: {
        status: FoundationalProgressionStatus.CONVERTED,
        conversionReference: 'pi_123',
      },
    });
  });

  it('converts matching ACCESS_PASS recommendation by accessPlanId', async () => {
    const { prisma, service } = createHarness();
    prisma.foundationalEnrolment.findMany.mockResolvedValue([{ id: 'enrol-2' }]);
    prisma.foundationalProgressionResult.findMany.mockResolvedValue([
      {
        id: 'res-pass',
        enrolmentId: 'enrol-2',
        outcomeType: FoundationalProgressionOutcomeType.ACCESS_PASS,
        status: FoundationalProgressionStatus.GENERATED,
        targetAccessPlanId: 'access-60',
        targetMembershipPlanId: null,
        targetMembershipPlanTier: null,
      },
    ]);

    const converted = await service.markConvertedForBusiness('biz-2', {
      outcomeType: FoundationalProgressionOutcomeType.ACCESS_PASS,
      accessPlanId: 'access-60',
      reference: 'ap_999',
    });

    expect(converted?.id).toBe('res-pass');
    expect(converted?.status).toBe(FoundationalProgressionStatus.CONVERTED);
  });

  it('falls back to outcomeType match and returns null when no open recommendation exists', async () => {
    const { prisma, service } = createHarness();
    prisma.foundationalEnrolment.findMany.mockResolvedValue([]);

    const result = await service.markConvertedForBusiness('biz-none', {
      outcomeType: FoundationalProgressionOutcomeType.MEMBERSHIP,
      membershipPlanId: 'plan-silver',
    });

    expect(result).toBeNull();
    expect(prisma.foundationalProgressionResult.update).not.toHaveBeenCalled();
  });

  it('excludes current enrolment id when converting prior FURTHER_DEVELOPMENT recommendation', async () => {
    const { prisma, service } = createHarness();
    prisma.foundationalEnrolment.findMany.mockResolvedValue([{ id: 'enrol-old' }]);
    prisma.foundationalProgressionResult.findMany.mockResolvedValue([
      {
        id: 'res-dev',
        enrolmentId: 'enrol-old',
        outcomeType: FoundationalProgressionOutcomeType.FURTHER_DEVELOPMENT,
        status: FoundationalProgressionStatus.APPROVED,
        targetAccessPlanId: null,
        targetMembershipPlanId: null,
        targetMembershipPlanTier: null,
      },
    ]);

    const converted = await service.markConvertedForBusiness('biz-3', {
      outcomeType: FoundationalProgressionOutcomeType.FURTHER_DEVELOPMENT,
      reference: 'enrol-new',
      excludeEnrolmentId: 'enrol-new',
    });

    expect(prisma.foundationalEnrolment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          businessId: 'biz-3',
          id: { not: 'enrol-new' },
        }),
      }),
    );
    expect(converted?.id).toBe('res-dev');
  });
});
