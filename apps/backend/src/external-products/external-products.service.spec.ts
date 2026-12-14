import { MembershipTier, PlanTier } from '@prisma/client';
import { ExternalProductsService, planTierFromMembershipTier } from './external-products.service';

describe('ExternalProductsService', () => {
  const prisma: any = {
    externalProduct: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
    businessProfile: { findFirst: jest.fn() },
    membershipPlan: { findFirst: jest.fn() },
    accessPurchase: { findMany: jest.fn() },
  };

  let service: ExternalProductsService;

  const baseBusiness = {
    id: 'business-1',
    membershipPlanName: 'Gold',
    membershipTier: 'Pro',
    membershipStatus: 'active',
    membershipExpiresAt: new Date(Date.now() + 86_400_000),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ExternalProductsService(prisma);
    prisma.businessProfile.findFirst.mockResolvedValue(baseBusiness);
    prisma.membershipPlan.findFirst.mockResolvedValue({ id: 'gold' });
    prisma.accessPurchase.findMany.mockResolvedValue([]);
  });

  it('maps purchased membership tiers onto plan variants', () => {
    expect(planTierFromMembershipTier(MembershipTier.Normal)).toBe(PlanTier.Standard);
    expect(planTierFromMembershipTier(MembershipTier.Pro)).toBe(PlanTier.Pro);
    expect(planTierFromMembershipTier(MembershipTier.ProPlus)).toBe(PlanTier.ProPlus);
  });

  it('shows ALL-business products to every business', async () => {
    prisma.externalProduct.findMany.mockResolvedValue([
      {
        id: 'product-1',
        audienceScope: 'ALL',
        membershipMode: 'ALL',
        accessPassMode: 'ALL',
        membershipAudiences: [],
        accessPassAudiences: [],
      },
    ]);

    const result: any = await service.listVisible('user-1', 'BUSINESS');

    expect(result.data).toHaveLength(1);
    expect(result.data[0].id).toBe('product-1');
  });

  it('matches a SPECIFIC membership variant', async () => {
    prisma.externalProduct.findMany.mockResolvedValue([
      {
        id: 'product-2',
        audienceScope: 'SPECIFIC',
        membershipMode: 'SPECIFIC',
        accessPassMode: 'ALL',
        membershipAudiences: [{ membershipPlanId: 'gold', tier: PlanTier.Pro }],
        accessPassAudiences: [],
      },
    ]);

    const result: any = await service.listVisible('user-1', 'BUSINESS');

    expect(result.data).toHaveLength(1);
    expect(result.data[0].id).toBe('product-2');
  });

  it('hides a SPECIFIC membership variant that does not match', async () => {
    prisma.externalProduct.findMany.mockResolvedValue([
      {
        id: 'product-3',
        audienceScope: 'SPECIFIC',
        membershipMode: 'SPECIFIC',
        accessPassMode: 'SPECIFIC',
        membershipAudiences: [{ membershipPlanId: 'gold', tier: PlanTier.Standard }],
        accessPassAudiences: [{ accessPlanId: 'pass-1' }],
      },
    ]);

    const result: any = await service.listVisible('user-1', 'BUSINESS');

    expect(result.data).toHaveLength(0);
  });

  it('matches a SPECIFIC access pass when the business holds one', async () => {
    prisma.externalProduct.findMany.mockResolvedValue([
      {
        id: 'product-4',
        audienceScope: 'SPECIFIC',
        membershipMode: 'SPECIFIC',
        accessPassMode: 'SPECIFIC',
        membershipAudiences: [{ membershipPlanId: 'gold', tier: PlanTier.Standard }],
        accessPassAudiences: [{ accessPlanId: 'pass-1' }],
      },
    ]);
    prisma.accessPurchase.findMany.mockResolvedValue([{ accessPlanId: 'pass-1' }]);

    const result: any = await service.listVisible('user-1', 'BUSINESS');

    expect(result.data).toHaveLength(1);
    expect(result.data[0].id).toBe('product-4');
  });

  it('returns nothing for users without a business profile', async () => {
    prisma.businessProfile.findFirst.mockResolvedValue(null);

    const result: any = await service.listVisible('user-1', 'CUSTOMER');

    expect(result.data).toEqual([]);
    expect(prisma.externalProduct.findMany).not.toHaveBeenCalled();
  });

  it('gives admins every published product', async () => {
    prisma.externalProduct.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);

    const result: any = await service.listVisible('admin-1', 'ADMIN');

    expect(result.data).toHaveLength(2);
    expect(prisma.businessProfile.findFirst).not.toHaveBeenCalled();
    expect(prisma.externalProduct.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'PUBLISHED' } }),
    );
  });
});
