import { AffiliateAdminService } from './affiliate-admin.service';
import { Prisma, AffiliateRewardUnit } from '@prisma/client';

describe('AffiliateAdminService', () => {
  const prisma: any = {
    affiliateOffer: {
      create: jest.fn(),
      update: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    affiliateCampaign: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    affiliateCampaignOffer: { createMany: jest.fn() },
    affiliateRewardRule: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    affiliateConversion: {
      findMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
    },
    affiliateRewardLedger: { groupBy: jest.fn(), aggregate: jest.fn() },
    $transaction: jest.fn(),
  };

  const rewards = {
    assertVerifiable: jest.fn(),
    calculate: jest.fn(),
    getBalances: jest.fn(),
  } as any;

  let service: AffiliateAdminService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AffiliateAdminService(prisma, rewards);
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
    prisma.affiliateOffer.create.mockImplementation(async ({ data }: any) => ({ id: 'offer-1', ...data }));
    prisma.affiliateOffer.findUnique.mockResolvedValue({
      id: 'offer-1',
      destinationUrl: 'https://tamina.test/x',
      rewardRuleId: null,
      status: 'DRAFT',
    });
    prisma.affiliateRewardRule.findFirst.mockResolvedValue({ version: 4 });
    prisma.affiliateRewardRule.updateMany.mockResolvedValue({ count: 1 });
    prisma.affiliateRewardRule.create.mockImplementation(async ({ data }: any) => ({ id: 'rule-5', ...data }));
  });

  // ── Offer creation and the verifiability gate ──────────────────────────

  describe('createOffer', () => {
    const dto: any = {
      title: 'Restaurant Meal',
      destinationUrl: 'https://tamina.test/offer',
    };

    it('rejects a reward rule the integration cannot verify', async () => {
      prisma.affiliateRewardRule.findUnique.mockResolvedValue({
        id: 'rule-1',
        qualifyingEvent: 'APPROVED_PURCHASE',
      });
      rewards.assertVerifiable.mockImplementation(() => {
        throw new Error('REWARD_EVENT_NOT_VERIFIABLE');
      });

      await expect(
        service.createOffer({ ...dto, rewardRuleId: 'rule-1' }, 'admin-1'),
      ).rejects.toThrow(/REWARD_EVENT_NOT_VERIFIABLE/);
      expect(prisma.affiliateOffer.create).not.toHaveBeenCalled();
    });

    it('rejects a non-http destination (open-redirect and JS-URL protection)', async () => {
      await expect(
        service.createOffer({ ...dto, destinationUrl: 'javascript:alert(1)' }, 'admin-1'),
      ).rejects.toMatchObject({ response: { message: 'INVALID_DESTINATION_URL' } });
      expect(prisma.affiliateOffer.create).not.toHaveBeenCalled();
    });

    it('creates a link-only external offer', async () => {
      await service.createOffer(dto, 'admin-1');
      const created = prisma.affiliateOffer.create.mock.calls[0][0].data;
      expect(created.integrationLevel).toBe('LINK_ONLY');
      expect(created.type).toBe('EXTERNAL');
      expect(created.status).toBe('DRAFT');
      expect(created.createdByUserId).toBe('admin-1');
    });

    it('flags external offers as identity-unverifiable for reconciliation', async () => {
      await service.createOffer(dto, 'admin-1');
      const created = prisma.affiliateOffer.create.mock.calls[0][0].data;
      expect(created.identityUnverifiable).toBe(true);
      expect(created.rewardRuleId ?? null).toBeNull();
    });

    it('derives a title from the pasted link when none is supplied', async () => {
      await service.createOffer(
        { destinationUrl: 'https://mall.test/product/barber-premium-cut' },
        'admin-1',
      );
      const created = prisma.affiliateOffer.create.mock.calls[0][0].data;
      expect(created.title).toBe('Barber Premium Cut');
      expect(created.slug).toMatch(/^barber-premium-cut-[0-9a-f]{6}$/);
    });

    it('generates a unique slug', async () => {
      await service.createOffer(dto, 'admin-1');
      const created = prisma.affiliateOffer.create.mock.calls[0][0].data;
      expect(created.slug).toMatch(/^restaurant-meal-[0-9a-f]{6}$/);
    });
  });

  describe('approveOffer', () => {
    it('re-checks verifiability before publishing', async () => {
      prisma.affiliateOffer.findUnique.mockResolvedValue({
        id: 'offer-1',
        destinationUrl: 'https://tamina.test/x',
        rewardRuleId: 'rule-1',
        status: 'DRAFT',
      });
      prisma.affiliateRewardRule.findUnique.mockResolvedValue({
        id: 'rule-1',
        qualifyingEvent: 'APPROVED_PURCHASE',
      });
      rewards.assertVerifiable.mockImplementation(() => {
        throw new Error('REWARD_EVENT_NOT_VERIFIABLE');
      });

      await expect(service.approveOffer('offer-1', 'admin-1')).rejects.toThrow();
      expect(prisma.affiliateOffer.update).not.toHaveBeenCalled();
    });

    it('publishes a valid offer and records the approver', async () => {
      prisma.affiliateRewardRule.findUnique.mockResolvedValue(null);
      await service.approveOffer('offer-1', 'admin-1');
      const update = prisma.affiliateOffer.update.mock.calls[0][0];
      expect(update.data.status).toBe('ACTIVE');
      expect(update.data.approvedByUserId).toBe('admin-1');
    });
  });

  // ── Reward rule versioning (FR-8.3) ────────────────────────────────────

  describe('createRewardRule', () => {
    const dto: any = {
      name: 'Link click — 2 points',
      qualifyingEvent: 'LINK_CLICK',
      rewardType: 'POINTS',
      calculation: 'FIXED',
      unit: 'POINTS',
      fixedUnits: 2,
    };

    it('publishes a new version and clears isCurrent on the previous one', async () => {
      await service.createRewardRule(dto, 'admin-1');

      const created = prisma.affiliateRewardRule.create.mock.calls[0][0].data;
      expect(created.version).toBe(5);
      expect(created.isCurrent).toBe(true);
      expect(created.qualifyingEvent).toBe('LINK_CLICK');
      expect(created.approvalMode).toBe('AUTOMATIC');
      expect(prisma.affiliateRewardRule.updateMany).toHaveBeenCalledWith({
        where: { isCurrent: true },
        data: { isCurrent: false },
      });
    });

    it('rejects unsupported qualifying events', async () => {
      await expect(
        service.createRewardRule(
          { ...dto, qualifyingEvent: 'VERIFIED_REDEMPTION' },
          'admin-1',
        ),
      ).rejects.toMatchObject({
        response: { message: 'UNSUPPORTED_REWARD_EVENT' },
      });
    });

    it('allows onboarding-completion and purchase rules', async () => {
      await service.createRewardRule(
        { ...dto, qualifyingEvent: 'ONBOARDING_COMPLETED' },
        'admin-1',
      );
      await service.createRewardRule(
        { ...dto, qualifyingEvent: 'APPROVED_PURCHASE' },
        'admin-1',
      );
      const events = prisma.affiliateRewardRule.create.mock.calls.map(
        (call: any[]) => call[0].data.qualifyingEvent,
      );
      expect(events).toEqual(
        expect.arrayContaining(['ONBOARDING_COMPLETED', 'APPROVED_PURCHASE']),
      );
    });

    it('rejects a non-points reward type', async () => {
      await expect(
        service.createRewardRule({ ...dto, rewardType: 'CREDIT' }, 'admin-1'),
      ).rejects.toMatchObject({
        response: { message: 'ONLY_POINTS_REWARDS_SUPPORTED' },
      });
    });

    it('rejects a non-fixed calculation', async () => {
      await expect(
        service.createRewardRule({ ...dto, calculation: 'PERCENTAGE' }, 'admin-1'),
      ).rejects.toMatchObject({
        response: { message: 'ONLY_FIXED_POINTS_SUPPORTED' },
      });
    });

    it('requires a positive fixedUnits value', async () => {
      await expect(
        service.createRewardRule({ ...dto, fixedUnits: 0 }, 'admin-1'),
      ).rejects.toThrow(/fixedUnits must be greater than zero/);
    });
  });

  describe('previewRule', () => {
    it('returns the calculated units without writing anything', async () => {
      prisma.affiliateRewardRule.findUnique.mockResolvedValue({ id: 'rule-1', unit: 'POINTS' });
      rewards.calculate.mockReturnValue({
        units: new Prisma.Decimal(25),
        meta: { calculation: 'PERCENTAGE' },
      });

      const result: any = await service.previewRule('rule-1', 5000);
      expect(result.data.units).toBe(25);
      expect(rewards.calculate).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'rule-1' }),
        5000,
      );
    });
  });

  // ── Campaigns ──────────────────────────────────────────────────────────

  describe('createCampaign', () => {
    it('allocates a sequential CAM- code', async () => {
      prisma.affiliateCampaign.findFirst.mockResolvedValue({ code: 'CAM-00044' });
      prisma.affiliateCampaign.findUnique.mockResolvedValue(null);
      prisma.affiliateCampaign.create.mockImplementation(async ({ data }: any) => ({ id: 'camp-1', ...data }));

      await service.createCampaign({ name: 'Black Friday' } as any, 'admin-1');

      const created = prisma.affiliateCampaign.create.mock.calls[0][0].data;
      expect(created.code).toBe('CAM-00045');
    });

    it('attaches offers when supplied', async () => {
      prisma.affiliateCampaign.findFirst.mockResolvedValue(null);
      prisma.affiliateCampaign.findUnique.mockResolvedValue(null);
      prisma.affiliateCampaign.create.mockImplementation(async ({ data }: any) => ({ id: 'camp-1', ...data }));

      await service.createCampaign(
        { name: 'Christmas', offerIds: ['o1', 'o2'] } as any,
        'admin-1',
      );

      expect(prisma.affiliateCampaignOffer.createMany).toHaveBeenCalledWith({
        data: [
          { campaignId: 'camp-1', offerId: 'o1' },
          { campaignId: 'camp-1', offerId: 'o2' },
        ],
        skipDuplicates: true,
      });
    });
  });

  // ── Reconciliation (FR-13) ─────────────────────────────────────────────

  describe('reconciliation', () => {
    it('rejects an unknown queue name', async () => {
      await expect(
        service.reconciliation({ queue: 'nonsense' }),
      ).rejects.toThrow(/Unknown reconciliation queue/);
    });

    it('surfaces affiliates with a negative balance after a reversal', async () => {
      prisma.affiliateRewardLedger.groupBy.mockResolvedValue([
        { localAffiliateId: 'aff-1' },
      ]);
      rewards.getBalances.mockResolvedValue({ available: -150 });

      const result: any = await service.reconciliation({
        queue: 'negative_balances',
      });

      expect(result.data.negative_balances.count).toBe(1);
      expect(result.data.negative_balances.items[0].available).toBe(-150);
    });

    it('does not flag healthy balances', async () => {
      prisma.affiliateRewardLedger.groupBy.mockResolvedValue([
        { localAffiliateId: 'aff-1' },
      ]);
      rewards.getBalances.mockResolvedValue({ available: 40 });
      const result: any = await service.reconciliation({ queue: 'negative_balances' });
      expect(result.data.negative_balances.count).toBe(0);
    });

    it('counts over-budget campaigns', async () => {
      prisma.affiliateCampaign.findMany.mockResolvedValue([
        {
          id: 'c1',
          code: 'CAM-1',
          name: 'BF',
          rewardCapUnits: new Prisma.Decimal(1000),
          budgetUnitsIssued: new Prisma.Decimal(1000),
          status: 'PAUSED',
        },
        {
          id: 'c2',
          code: 'CAM-2',
          name: 'Xmas',
          rewardCapUnits: new Prisma.Decimal(1000),
          budgetUnitsIssued: new Prisma.Decimal(200),
          status: 'ACTIVE',
        },
      ]);

      const result: any = await service.reconciliation({
        queue: 'over_budget_campaigns',
      });

      expect(result.data.over_budget_campaigns.count).toBe(1);
      expect(result.data.over_budget_campaigns.items[0].code).toBe('CAM-1');
    });
  });

  // ── Reports ────────────────────────────────────────────────────────────

  describe('reportOverview', () => {
    it('reports totals and per-source splits', async () => {
      prisma.localAffiliateProfile = { count: jest.fn().mockResolvedValue(4) };
      prisma.affiliateOffer.count.mockResolvedValue(6);
      prisma.affiliateCampaign.count.mockResolvedValue(2);
      prisma.affiliateConversion.count.mockResolvedValue(15);
      prisma.affiliateConversion.groupBy
        .mockResolvedValueOnce([{ source: 'mcom_mall', _count: { _all: 15 }, _sum: { amountMinor: 50000 } }])
        .mockResolvedValueOnce([{ status: 'ATTRIBUTED', _count: { _all: 12 } }]);
      prisma.affiliateRewardLedger.groupBy.mockResolvedValue([
        { status: 'AVAILABLE', _sum: { units: new Prisma.Decimal(1200) } },
      ]);

      const result: any = await service.reportOverview();

      expect(result.data.totals.affiliates).toBe(4);
      expect(result.data.bySource[0].source).toBe('mcom_mall');
      expect(result.data.rewardsByStatus.AVAILABLE).toBe(1200);
    });
  });
});
