import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AffiliateCampaignStatus,
  AffiliateIntegrationLevel,
  AffiliateOfferStatus,
  AffiliateOfferType,
  AffiliateRewardUnit,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AffiliateRewardService } from './affiliate-reward.service';
import {
  isHttpUrl,
  nextAffiliateCode,
  titleFromUrl,
  uniqueSlug,
} from './local-affiliate.util';
import {
  AdminPageQueryDto,
  ConversionQueryDto,
  CreateCampaignDto,
  CreateOfferDto,
  CreateRewardRuleDto,
  ReconciliationQueryDto,
  UpdateOfferDto,
} from './dto/affiliate-admin.dto';

@Injectable()
export class AffiliateAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rewards: AffiliateRewardService,
  ) {}

  // ── Reward rules ───────────────────────────────────────────────────────

  async listRewardRules() {
    const rules = await this.prisma.affiliateRewardRule.findMany({
      orderBy: { version: 'desc' },
    });
    return { success: true, data: rules };
  }

  /**
   * Publishes a new immutable rule version. Existing conversions keep pointing
   * at the version that was current when they happened.
   */
  async createRewardRule(dto: CreateRewardRuleDto, adminUserId: string) {
    if (dto.calculation === 'PERCENTAGE') {
      if (dto.percentage === undefined) {
        throw new BadRequestException('percentage is required for PERCENTAGE rules');
      }
      if (dto.unit === AffiliateRewardUnit.POINTS && dto.pointsPerCurrencyUnit === undefined) {
        throw new BadRequestException(
          'pointsPerCurrencyUnit is required when unit=POINTS and calculation=PERCENTAGE',
        );
      }
    }
    if (dto.calculation === 'FIXED' && dto.fixedUnits === undefined) {
      throw new BadRequestException('fixedUnits is required for FIXED rules');
    }
    if (dto.rewardType === 'CREDIT' && process.env.AFFILIATE_CASHBACK_ENABLED !== 'true') {
      throw new BadRequestException(
        'Cashback rewards are not enabled in this release. Use POINTS or VOUCHER.',
      );
    }

    const latest = await this.prisma.affiliateRewardRule.findFirst({
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const version = (latest?.version ?? 0) + 1;

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.affiliateRewardRule.updateMany({
        where: { isCurrent: true },
        data: { isCurrent: false },
      });
      return tx.affiliateRewardRule.create({
        data: {
          version,
          isCurrent: true,
          name: dto.name,
          qualifyingEvent: dto.qualifyingEvent,
          rewardType: dto.rewardType,
          calculation: dto.calculation ?? 'FIXED',
          unit: dto.unit ?? 'POINTS',
          fixedUnits:
            dto.fixedUnits !== undefined ? new Prisma.Decimal(dto.fixedUnits) : null,
          percentage:
            dto.percentage !== undefined ? new Prisma.Decimal(dto.percentage) : null,
          pointsPerCurrencyUnit:
            dto.pointsPerCurrencyUnit !== undefined
              ? new Prisma.Decimal(dto.pointsPerCurrencyUnit)
              : null,
          tiers: (dto.tiers ?? null) as Prisma.InputJsonValue | null,
          maxRewardUnits:
            dto.maxRewardUnits !== undefined
              ? new Prisma.Decimal(dto.maxRewardUnits)
              : null,
          minPurchaseMinor: dto.minPurchaseMinor ?? null,
          approvalMode: dto.approvalMode ?? 'ADMIN_CONFIRMATION',
          reversalPolicy: dto.reversalPolicy ?? 'REVERSE_ON_REFUND',
          expiryDays: dto.expiryDays ?? null,
          capPerAffiliateUnits:
            dto.capPerAffiliateUnits !== undefined
              ? new Prisma.Decimal(dto.capPerAffiliateUnits)
              : null,
          capPerCampaignUnits:
            dto.capPerCampaignUnits !== undefined
              ? new Prisma.Decimal(dto.capPerCampaignUnits)
              : null,
          createdByUserId: adminUserId,
        },
      });
    });

    return { success: true, data: created };
  }

  /** Preview a rule against a basket amount — used by the admin editor. */
  async previewRule(ruleId: string, amountMinor: number) {
    const rule = await this.prisma.affiliateRewardRule.findUnique({
      where: { id: ruleId },
    });
    if (!rule) throw new NotFoundException('Reward rule not found');
    const result = this.rewards.calculate(rule, amountMinor);
    return {
      success: true,
      data: {
        units: Number(result.units),
        unit: rule.unit,
        meta: result.meta,
      },
    };
  }

  // ── Offers ─────────────────────────────────────────────────────────────

  async listOffersAdmin(query: AdminPageQueryDto) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const where: Prisma.AffiliateOfferWhereInput = {
      ...(query.status ? { status: query.status as AffiliateOfferStatus } : {}),
      ...(query.search
        ? { title: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.affiliateOffer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          category: { select: { slug: true, name: true } },
          _count: { select: { trackingLinks: true } },
        },
      }),
      this.prisma.affiliateOffer.count({ where }),
    ]);
    return {
      success: true,
      data: items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async createOffer(dto: CreateOfferDto, adminUserId: string) {
    const type = dto.type ?? AffiliateOfferType.EXTERNAL;
    if (type === AffiliateOfferType.INTERNAL) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'INTERNAL_OFFERS_NOT_SUPPORTED',
        errors: ['Internal offers are not available yet. Create an external offer from a link.'],
      });
    }

    if (!isHttpUrl(dto.destinationUrl)) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'INVALID_DESTINATION_URL',
        errors: ['destinationUrl must be an absolute http(s) URL'],
      });
    }

    if (dto.rewardRuleId) {
      const rule = await this.prisma.affiliateRewardRule.findUnique({
        where: { id: dto.rewardRuleId },
      });
      if (!rule) throw new NotFoundException('Reward rule not found');
      // External offers are link-only until internal offers exist: a clicked
      // link can be recorded, but a sale cannot be verified.
      this.rewards.assertVerifiable(
        AffiliateIntegrationLevel.LINK_ONLY,
        rule.qualifyingEvent,
      );
    }

    const title = dto.title?.trim() || titleFromUrl(dto.destinationUrl);

    const created = await this.prisma.affiliateOffer.create({
      data: {
        slug: uniqueSlug(title),
        type,
        businessId: dto.businessId ?? null,
        categoryId: dto.categoryId ?? null,
        title,
        subtitle: dto.subtitle ?? null,
        description: dto.description ?? null,
        imageUrl: dto.imageUrl ?? null,
        destinationUrl: dto.destinationUrl,
        integrationLevel: AffiliateIntegrationLevel.LINK_ONLY,
        trackingMethod: dto.trackingMethod ?? 'INTERNAL_REDIRECT',
        eligibilityScope: dto.eligibilityScope ?? 'GLOBAL',
        eligibility: (dto.eligibility ?? null) as Prisma.InputJsonValue | null,
        customerBenefit: (dto.customerBenefit ?? null) as Prisma.InputJsonValue | null,
        rewardRuleId: dto.rewardRuleId ?? null,
        redemptionMethod: dto.redemptionMethod ?? 'NONE',
        holdDays: dto.holdDays ?? 0,
        status: AffiliateOfferStatus.DRAFT,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
        allowOwnerPromotion: dto.allowOwnerPromotion ?? false,
        identityUnverifiable: true,
        createdByUserId: adminUserId,
      },
    });

    return { success: true, data: created };
  }

  async updateOffer(id: string, dto: UpdateOfferDto) {
    const offer = await this.requireOffer(id);

    if (dto.destinationUrl && !isHttpUrl(dto.destinationUrl)) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'INVALID_DESTINATION_URL',
        errors: ['destinationUrl must be an absolute http(s) URL'],
      });
    }

    const ruleId =
      dto.rewardRuleId !== undefined ? dto.rewardRuleId : offer.rewardRuleId;
    if (ruleId) {
      const rule = await this.prisma.affiliateRewardRule.findUnique({
        where: { id: ruleId },
      });
      if (!rule) throw new NotFoundException('Reward rule not found');
      this.rewards.assertVerifiable(offer.integrationLevel, rule.qualifyingEvent);
    }

    const updated = await this.prisma.affiliateOffer.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.subtitle !== undefined ? { subtitle: dto.subtitle } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl } : {}),
        ...(dto.destinationUrl !== undefined
          ? { destinationUrl: dto.destinationUrl }
          : {}),
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.eligibilityScope !== undefined
          ? { eligibilityScope: dto.eligibilityScope }
          : {}),
        ...(dto.eligibility !== undefined
          ? { eligibility: dto.eligibility as Prisma.InputJsonValue }
          : {}),
        ...(dto.customerBenefit !== undefined
          ? { customerBenefit: dto.customerBenefit as Prisma.InputJsonValue }
          : {}),
        ...(dto.rewardRuleId !== undefined ? { rewardRuleId: dto.rewardRuleId } : {}),
        ...(dto.redemptionMethod !== undefined
          ? { redemptionMethod: dto.redemptionMethod }
          : {}),
        ...(dto.holdDays !== undefined ? { holdDays: dto.holdDays } : {}),
        ...(dto.startsAt !== undefined
          ? { startsAt: dto.startsAt ? new Date(dto.startsAt) : null }
          : {}),
        ...(dto.endsAt !== undefined
          ? { endsAt: dto.endsAt ? new Date(dto.endsAt) : null }
          : {}),
        ...(dto.allowOwnerPromotion !== undefined
          ? { allowOwnerPromotion: dto.allowOwnerPromotion }
          : {}),
        ...(dto.status !== undefined
          ? { status: dto.status as AffiliateOfferStatus }
          : {}),
      },
    });

    return { success: true, data: updated };
  }

  async approveOffer(id: string, adminUserId: string) {
    const offer = await this.requireOffer(id);
    if (!isHttpUrl(offer.destinationUrl)) {
      throw new BadRequestException('Offer destination URL is not valid');
    }
    if (offer.rewardRuleId) {
      const rule = await this.prisma.affiliateRewardRule.findUnique({
        where: { id: offer.rewardRuleId },
      });
      if (rule) {
        this.rewards.assertVerifiable(offer.integrationLevel, rule.qualifyingEvent);
      }
    }

    const updated = await this.prisma.affiliateOffer.update({
      where: { id },
      data: {
        status: AffiliateOfferStatus.ACTIVE,
        approvedByUserId: adminUserId,
        approvedAt: new Date(),
      },
    });
    return { success: true, data: updated };
  }

  async setOfferStatus(id: string, status: AffiliateOfferStatus) {
    await this.requireOffer(id);
    const updated = await this.prisma.affiliateOffer.update({
      where: { id },
      data: { status },
    });
    return { success: true, data: updated };
  }

  // ── Campaigns ──────────────────────────────────────────────────────────

  async listCampaigns() {
    const campaigns = await this.prisma.affiliateCampaign.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { offers: true } } },
    });
    return { success: true, data: campaigns };
  }

  async createCampaign(dto: CreateCampaignDto, adminUserId: string) {
    const code = await this.allocateCampaignCode();

    const campaign = await this.prisma.affiliateCampaign.create({
      data: {
        code,
        name: dto.name,
        description: dto.description ?? null,
        status: dto.status ?? AffiliateCampaignStatus.DRAFT,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
        eligibilityScope: dto.eligibilityScope ?? 'GLOBAL',
        eligibility: (dto.eligibility ?? null) as Prisma.InputJsonValue | null,
        rewardCapUnits:
          dto.rewardCapUnits !== undefined
            ? new Prisma.Decimal(dto.rewardCapUnits)
            : null,
        rewardCapUnit: dto.rewardCapUnit ?? AffiliateRewardUnit.POINTS,
        defaultRewardRuleId: dto.defaultRewardRuleId ?? null,
        defaultAttributionWindowDays: dto.defaultAttributionWindowDays ?? null,
        createdByUserId: adminUserId,
      },
    });

    if (dto.offerIds?.length) {
      await this.prisma.affiliateCampaignOffer.createMany({
        data: dto.offerIds.map((offerId) => ({
          campaignId: campaign.id,
          offerId,
        })),
        skipDuplicates: true,
      });
    }

    return { success: true, data: campaign };
  }

  async updateCampaignStatus(id: string, status: AffiliateCampaignStatus) {
    const campaign = await this.prisma.affiliateCampaign.findUnique({
      where: { id },
    });
    if (!campaign) throw new NotFoundException('Campaign not found');
    const updated = await this.prisma.affiliateCampaign.update({
      where: { id },
      data: { status },
    });
    return { success: true, data: updated };
  }

  private async allocateCampaignCode(): Promise<string> {
    const last = await this.prisma.affiliateCampaign.findFirst({
      orderBy: { createdAt: 'desc' },
      select: { code: true },
    });
    let next = 1;
    const match = last?.code?.match(/^CAM-(\d+)$/);
    if (match) next = Number(match[1]) + 1;
    for (let attempt = 0; attempt < 50; attempt++) {
      const candidate = `CAM-${String(next + attempt).padStart(5, '0')}`;
      const clash = await this.prisma.affiliateCampaign.findUnique({
        where: { code: candidate },
        select: { id: true },
      });
      if (!clash) return candidate;
    }
    throw new Error('Could not allocate a campaign code');
  }

  // ── Conversions ────────────────────────────────────────────────────────

  async listConversions(query: ConversionQueryDto) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const where: Prisma.AffiliateConversionWhereInput = {
      ...(query.conversionStatus
        ? { status: query.conversionStatus as any }
        : {}),
      ...(query.offerId ? { offerId: query.offerId } : {}),
      ...(query.from || query.to
        ? {
            occurredAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.affiliateConversion.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          attribution: true,
          ledger: true,
        },
      }),
      this.prisma.affiliateConversion.count({ where }),
    ]);
    return {
      success: true,
      data: items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  // ── Reconciliation ─────────────────────────────────────────────────────

  async reconciliation(query: ReconciliationQueryDto) {
    const queues = [
      'unmatched_conversions',
      'duplicate_transactions',
      'negative_balances',
      'over_budget_campaigns',
      'identity_unverifiable',
    ] as const;

    if (query.queue && !queues.includes(query.queue as any)) {
      throw new BadRequestException(`Unknown reconciliation queue: ${query.queue}`);
    }

    const wanted = query.queue ? [query.queue] : [...queues];
    const result: Record<string, unknown> = {};

    for (const queue of wanted) {
      switch (queue) {
        case 'unmatched_conversions': {
          const items = await this.prisma.affiliateConversion.findMany({
            where: { status: 'UNMATCHED' },
            orderBy: { occurredAt: 'desc' },
            take: 50,
          });
          result[queue] = { count: items.length, items };
          break;
        }
        case 'duplicate_transactions': {
          const items = await this.prisma.affiliateConversion.findMany({
            where: { status: 'DUPLICATE' },
            take: 50,
          });
          result[queue] = { count: items.length, items };
          break;
        }
        case 'negative_balances': {
          const reversalRows = await this.prisma.affiliateRewardLedger.groupBy({
            by: ['localAffiliateId'],
            where: { entryType: 'REVERSAL' },
          });
          const items: Array<{ localAffiliateId: string; available: number }> = [];
          for (const row of reversalRows) {
            const balances = await this.rewards.getBalances(row.localAffiliateId);
            if (balances.available < 0) {
              items.push({
                localAffiliateId: row.localAffiliateId,
                available: balances.available,
              });
            }
          }
          result[queue] = { count: items.length, items };
          break;
        }
        case 'over_budget_campaigns': {
          const campaigns = await this.prisma.affiliateCampaign.findMany({
            where: { rewardCapUnits: { not: null } },
            select: {
              id: true,
              code: true,
              name: true,
              rewardCapUnits: true,
              budgetUnitsIssued: true,
              status: true,
            },
          });
          const items = campaigns.filter(
            (c) =>
              c.rewardCapUnits &&
              new Prisma.Decimal(c.budgetUnitsIssued).greaterThanOrEqualTo(
                c.rewardCapUnits,
              ),
          );
          result[queue] = { count: items.length, items };
          break;
        }
        case 'identity_unverifiable': {
          const items = await this.prisma.affiliateOffer.findMany({
            where: { identityUnverifiable: true, status: 'ACTIVE' },
            select: { id: true, slug: true, title: true, type: true },
            take: 50,
          });
          result[queue] = { count: items.length, items };
          break;
        }
      }
    }

    return { success: true, data: result };
  }

  // ── Reports ────────────────────────────────────────────────────────────

  async reportOverview() {
    const [
      affiliates,
      activeOffers,
      activeCampaigns,
      conversions,
      bySource,
      byStatus,
      ledgers,
    ] = await Promise.all([
      this.prisma.localAffiliateProfile.count(),
      this.prisma.affiliateOffer.count({ where: { status: 'ACTIVE' } }),
      this.prisma.affiliateCampaign.count({
        where: { status: { in: ['ACTIVE', 'SCHEDULED'] } },
      }),
      this.prisma.affiliateConversion.count(),
      this.prisma.affiliateConversion.groupBy({
        by: ['source'],
        _count: { _all: true },
        _sum: { amountMinor: true },
      }),
      this.prisma.affiliateConversion.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.affiliateRewardLedger.groupBy({
        by: ['status'],
        _sum: { units: true },
      }),
    ]);

    return {
      success: true,
      data: {
        totals: { affiliates, activeOffers, activeCampaigns, conversions },
        bySource: bySource.map((row) => ({
          source: row.source,
          count: row._count._all,
          amountMinor: row._sum.amountMinor ?? 0,
        })),
        conversionsByStatus: Object.fromEntries(
          byStatus.map((row) => [row.status, row._count._all]),
        ),
        rewardsByStatus: Object.fromEntries(
          ledgers.map((row) => [row.status, Number(row._sum.units ?? 0)]),
        ),
      },
    };
  }

  // ── Guards ─────────────────────────────────────────────────────────────

  private async requireOffer(id: string) {
    const offer = await this.prisma.affiliateOffer.findUnique({ where: { id } });
    if (!offer) throw new NotFoundException('Offer not found');
    return offer;
  }

  /** Exposed for the seed script and tests. */
  async seedDefaults() {
    return nextAffiliateCode(this.prisma as any);
  }
}
