import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ExternalProductAudienceScope,
  ExternalProductFilterMode,
  ExternalProductStatus,
  MembershipTier,
  PlanTier,
  Prisma,
  Role,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateExternalProductDto,
  ExternalProductAudienceDto,
  UpdateExternalProductDto,
} from './dto/external-product.dto';

/** Map a business's purchased membership tier onto the plan variant it came from. */
export function planTierFromMembershipTier(tier: MembershipTier): PlanTier {
  if (tier === MembershipTier.Pro) return PlanTier.Pro;
  if (tier === MembershipTier.ProPlus) return PlanTier.ProPlus;
  // Normal (and legacy Free) map to the Standard variant.
  return PlanTier.Standard;
}

type MembershipAudienceRow = { membershipPlanId: string; tier: PlanTier };

@Injectable()
export class ExternalProductsService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Admin ─────────────────────────────────────────────────────────────

  async listAdmin() {
    const products = await this.prisma.externalProduct.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      include: {
        membershipAudiences: {
          include: { membershipPlan: { select: { id: true, name: true } } },
          orderBy: { tier: 'asc' },
        },
        accessPassAudiences: {
          include: { accessPlan: { select: { id: true, name: true } } },
        },
      },
    });
    return { success: true, data: products };
  }

  async getAdmin(id: string) {
    const product = await this.prisma.externalProduct.findUnique({
      where: { id },
      include: {
        membershipAudiences: {
          include: { membershipPlan: { select: { id: true, name: true } } },
          orderBy: { tier: 'asc' },
        },
        accessPassAudiences: {
          include: { accessPlan: { select: { id: true, name: true } } },
        },
      },
    });
    if (!product) throw new NotFoundException('External product not found');
    return { success: true, data: product };
  }

  async create(dto: CreateExternalProductDto, adminUserId: string) {
    const targeting = await this.resolveTargeting(dto, null);
    this.assertTargetingComplete(targeting);

    const created = await this.prisma.externalProduct.create({
      data: {
        title: dto.title.trim(),
        subtitle: dto.subtitle?.trim() || null,
        description: dto.description?.trim() || null,
        logoUrl: dto.logoUrl?.trim() || null,
        websiteUrl: dto.websiteUrl?.trim() || null,
        buttonLabel: dto.buttonLabel?.trim() || null,
        howToUse: this.normalizeHowToUse(dto.howToUse),
        status: dto.status ?? ExternalProductStatus.DRAFT,
        sortOrder: dto.sortOrder ?? 0,
        audienceScope: targeting.audienceScope,
        membershipMode: targeting.membershipMode,
        accessPassMode: targeting.accessPassMode,
        createdByUserId: adminUserId,
        membershipAudiences: { create: targeting.membershipAudiences },
        accessPassAudiences: {
          create: targeting.accessPassAudiences.map((accessPlanId) => ({ accessPlanId })),
        },
      },
      include: this.adminInclude(),
    });

    return { success: true, data: created };
  }

  async update(id: string, dto: UpdateExternalProductDto) {
    const existing = await this.prisma.externalProduct.findUnique({
      where: { id },
      include: {
        membershipAudiences: { select: { membershipPlanId: true, tier: true } },
        accessPassAudiences: { select: { accessPlanId: true } },
      },
    });
    if (!existing) throw new NotFoundException('External product not found');

    const targeting = await this.resolveTargeting(dto, existing);
    this.assertTargetingComplete(targeting);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.externalProductMembershipAudience.deleteMany({
        where: { externalProductId: id },
      });
      await tx.externalProductAccessPassAudience.deleteMany({
        where: { externalProductId: id },
      });

      return tx.externalProduct.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.subtitle !== undefined
            ? { subtitle: dto.subtitle?.trim() || null }
            : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(dto.logoUrl !== undefined
            ? { logoUrl: dto.logoUrl?.trim() || null }
            : {}),
          ...(dto.websiteUrl !== undefined
            ? { websiteUrl: dto.websiteUrl?.trim() || null }
            : {}),
          ...(dto.buttonLabel !== undefined
            ? { buttonLabel: dto.buttonLabel?.trim() || null }
            : {}),
          ...(dto.howToUse !== undefined
            ? { howToUse: this.normalizeHowToUse(dto.howToUse) }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          audienceScope: targeting.audienceScope,
          membershipMode: targeting.membershipMode,
          accessPassMode: targeting.accessPassMode,
          membershipAudiences: { create: targeting.membershipAudiences },
          accessPassAudiences: {
            create: targeting.accessPassAudiences.map((accessPlanId) => ({ accessPlanId })),
          },
        },
        include: this.adminInclude(),
      });
    });

    return { success: true, data: updated };
  }

  async setStatus(id: string, status: ExternalProductStatus) {
    const product = await this.prisma.externalProduct.findUnique({
      where: { id },
      include: {
        _count: {
          select: { membershipAudiences: true, accessPassAudiences: true },
        },
      },
    });
    if (!product) throw new NotFoundException('External product not found');

    if (status === ExternalProductStatus.PUBLISHED) {
      if (
        product.audienceScope === ExternalProductAudienceScope.SPECIFIC &&
        product.membershipMode === ExternalProductFilterMode.SPECIFIC &&
        product._count.membershipAudiences === 0
      ) {
        throw new BadRequestException(
          'Choose at least one membership variant, or switch memberships to “All”.',
        );
      }
      if (
        product.audienceScope === ExternalProductAudienceScope.SPECIFIC &&
        product.accessPassMode === ExternalProductFilterMode.SPECIFIC &&
        product._count.accessPassAudiences === 0
      ) {
        throw new BadRequestException(
          'Choose at least one access pass, or switch access passes to “All”.',
        );
      }
    }

    const updated = await this.prisma.externalProduct.update({
      where: { id },
      data: { status },
    });
    return { success: true, data: updated };
  }

  async remove(id: string) {
    const product = await this.prisma.externalProduct.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('External product not found');
    await this.prisma.externalProduct.delete({ where: { id } });
    return { success: true };
  }

  // ── Dashboard ─────────────────────────────────────────────────────────

  /**
   * Published products the signed-in user can actually see. `ALL` products are
   * visible to every business; `SPECIFIC` products match when the business has
   * an active membership variant and/or access pass in the chosen audience.
   * Admins see every published product.
   */
  async listVisible(userId: string, role: Role | string) {
    const publishedWhere: Prisma.ExternalProductWhereInput = {
      status: ExternalProductStatus.PUBLISHED,
    };

    if (role === Role.ADMIN) {
      const data = await this.prisma.externalProduct.findMany({
        where: publishedWhere,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      });
      return { success: true, data };
    }

    const business = await this.prisma.businessProfile.findFirst({
      where: { userId, deletedAt: null },
      select: {
        id: true,
        membershipPlanName: true,
        membershipTier: true,
        membershipStatus: true,
        membershipExpiresAt: true,
      },
    });
    if (!business) return { success: true, data: [] };

    const products = await this.prisma.externalProduct.findMany({
      where: publishedWhere,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      include: {
        membershipAudiences: { select: { membershipPlanId: true, tier: true } },
        accessPassAudiences: { select: { accessPlanId: true } },
      },
    });

    const directMatches = products.filter(
      (product) => product.audienceScope === ExternalProductAudienceScope.ALL,
    );
    const targeted = products.filter(
      (product) => product.audienceScope === ExternalProductAudienceScope.SPECIFIC,
    );
    if (targeted.length === 0) {
      return { success: true, data: directMatches };
    }

    // Membership match is resolved once for every targeted product.
    const membershipStatus = String(business.membershipStatus ?? '').toLowerCase();
    const membershipActive =
      ['active', 'trial', 'past_due'].includes(membershipStatus) &&
      (!business.membershipExpiresAt ||
        business.membershipExpiresAt.getTime() > Date.now()) &&
      Boolean(business.membershipPlanName);

    let currentPlanId: string | null = null;
    let currentTier: PlanTier | null = null;
    if (membershipActive && business.membershipPlanName) {
      const plan = await this.prisma.membershipPlan.findFirst({
        where: { name: business.membershipPlanName, deletedAt: null },
        select: { id: true },
      });
      currentPlanId = plan?.id ?? null;
      currentTier = planTierFromMembershipTier(business.membershipTier);
    }

    const needsPassCheck = targeted.some(
      (product) => product.accessPassAudiences.length > 0,
    );
    const activePasses = needsPassCheck
      ? await this.prisma.accessPurchase.findMany({
          where: {
            businessId: business.id,
            status: 'ACTIVE',
            expiresAt: { gt: new Date() },
          },
          select: { accessPlanId: true },
        })
      : [];

    const visibleTargeted = targeted.filter((product) => {
      const membershipMatch = (() => {
        if (!membershipActive) return false;
        if (product.membershipMode === ExternalProductFilterMode.ALL) return true;
        if (!currentPlanId || !currentTier) return false;
        return product.membershipAudiences.some(
          (audience) =>
            audience.membershipPlanId === currentPlanId && audience.tier === currentTier,
        );
      })();

      if (membershipMatch) return true;

      if (product.accessPassMode === ExternalProductFilterMode.ALL) {
        // "Any access pass" is only meaningful when the business holds one.
        return activePasses.length > 0;
      }
      if (product.accessPassAudiences.length === 0) return false;
      const allowed = new Set(product.accessPassAudiences.map((a) => a.accessPlanId));
      return activePasses.some((purchase) => allowed.has(purchase.accessPlanId));
    });

    const seen = new Set<string>();
    const data = [...directMatches, ...visibleTargeted]
      .filter((product) => {
        if (seen.has(product.id)) return false;
        seen.add(product.id);
        return true;
      })
      .map(({ membershipAudiences, accessPassAudiences, ...product }) => product);

    return { success: true, data };
  }

  // ── Helpers ───────────────────────────────────────────────────────────

  private adminInclude() {
    return {
      membershipAudiences: {
        include: { membershipPlan: { select: { id: true, name: true } } },
        orderBy: { tier: 'asc' as const },
      },
      accessPassAudiences: {
        include: { accessPlan: { select: { id: true, name: true } } },
      },
    } satisfies Prisma.ExternalProductInclude;
  }

  private async resolveTargeting(
    dto: Partial<CreateExternalProductDto>,
    existing:
      | {
          audienceScope: ExternalProductAudienceScope;
          membershipMode: ExternalProductFilterMode;
          accessPassMode: ExternalProductFilterMode;
          membershipAudiences: MembershipAudienceRow[];
          accessPassAudiences: Array<{ accessPlanId: string }>;
        }
      | null,
  ) {
    const audienceScope =
      dto.audienceScope ?? existing?.audienceScope ?? ExternalProductAudienceScope.ALL;

    // Untargeted products keep every filter neutral.
    if (audienceScope === ExternalProductAudienceScope.ALL) {
      return {
        audienceScope,
        membershipMode: ExternalProductFilterMode.ALL,
        accessPassMode: ExternalProductFilterMode.ALL,
        membershipAudiences: [] as MembershipAudienceRow[],
        accessPassAudiences: [] as string[],
      };
    }

    const membershipMode =
      dto.membershipMode ?? existing?.membershipMode ?? ExternalProductFilterMode.ALL;
    const accessPassMode =
      dto.accessPassMode ?? existing?.accessPassMode ?? ExternalProductFilterMode.ALL;

    const membershipAudiences =
      membershipMode === ExternalProductFilterMode.SPECIFIC
        ? dto.membershipAudiences !== undefined
          ? await this.normalizeMembershipAudiences(dto.membershipAudiences)
          : (existing?.membershipAudiences ?? [])
        : [];

    const accessPassAudiences =
      accessPassMode === ExternalProductFilterMode.SPECIFIC
        ? dto.accessPassAudiences !== undefined
          ? await this.normalizeAccessPassAudiences(dto.accessPassAudiences)
          : (existing?.accessPassAudiences ?? []).map((row) => row.accessPlanId)
        : [];

    return {
      audienceScope,
      membershipMode,
      accessPassMode,
      membershipAudiences,
      accessPassAudiences,
    };
  }

  private assertTargetingComplete(targeting: {
    audienceScope: ExternalProductAudienceScope;
    membershipMode: ExternalProductFilterMode;
    accessPassMode: ExternalProductFilterMode;
    membershipAudiences: MembershipAudienceRow[];
    accessPassAudiences: string[];
  }) {
    if (targeting.audienceScope !== ExternalProductAudienceScope.SPECIFIC) return;

    if (
      targeting.membershipMode === ExternalProductFilterMode.SPECIFIC &&
      targeting.membershipAudiences.length === 0
    ) {
      throw new BadRequestException(
        'Choose at least one membership variant, or switch memberships to “All”.',
      );
    }
    if (
      targeting.accessPassMode === ExternalProductFilterMode.SPECIFIC &&
      targeting.accessPassAudiences.length === 0
    ) {
      throw new BadRequestException(
        'Choose at least one access pass, or switch access passes to “All”.',
      );
    }
  }

  private async normalizeMembershipAudiences(
    audiences: ExternalProductAudienceDto[],
  ): Promise<MembershipAudienceRow[]> {
    const seen = new Set<string>();
    const normalized: MembershipAudienceRow[] = [];

    for (const audience of audiences) {
      const key = `${audience.membershipPlanId}:${audience.tier}`;
      if (seen.has(key)) continue;
      seen.add(key);
      normalized.push({ membershipPlanId: audience.membershipPlanId, tier: audience.tier });
    }

    if (normalized.length === 0) return normalized;

    const planIds = [...new Set(normalized.map((entry) => entry.membershipPlanId))];
    const plans = await this.prisma.membershipPlan.findMany({
      where: { id: { in: planIds }, deletedAt: null },
      select: { id: true },
    });
    const validIds = new Set(plans.map((plan) => plan.id));
    const invalid = planIds.filter((id) => !validIds.has(id));
    if (invalid.length > 0) {
      throw new BadRequestException(`Membership plan not found: ${invalid.join(', ')}`);
    }

    return normalized;
  }

  private async normalizeAccessPassAudiences(ids: string[]): Promise<string[]> {
    const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
    if (unique.length === 0) return unique;

    const plans = await this.prisma.accessPlan.findMany({
      where: { id: { in: unique }, deletedAt: null },
      select: { id: true },
    });
    const validIds = new Set(plans.map((plan) => plan.id));
    const invalid = unique.filter((id) => !validIds.has(id));
    if (invalid.length > 0) {
      throw new BadRequestException(`Access plan not found: ${invalid.join(', ')}`);
    }

    return unique;
  }

  private normalizeHowToUse(
    steps?: Array<{ title: string; description?: string }>,
  ): Prisma.InputJsonValue | typeof Prisma.JsonNull {
    if (!steps || steps.length === 0) return Prisma.JsonNull;
    return steps
      .map((step) => ({
        title: step.title?.trim() ?? '',
        description: step.description?.trim() || null,
      }))
      .filter((step) => step.title.length > 0) as unknown as Prisma.InputJsonValue;
  }
}
