import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  AffiliateOfferStatus,
  AffiliateRedemptionFulfillment,
  AffiliateRedemptionProduct,
  AffiliateRedemptionStatus,
  AffiliateVoucherStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AffiliateConversionService } from './affiliate-conversion.service';
import { AffiliateRewardService } from './affiliate-reward.service';
import { AccessService } from '../access/access.service';
import {
  appendQueryParam,
  generateVoucherCode,
  hashIp,
  identityKey,
  isHttpUrl,
  uniqueSlug,
} from './local-affiliate.util';
import { IssueVoucherDto } from './dto/affiliate-admin.dto';
import { ValidateVoucherDto } from './dto/affiliate-redemption.dto';
import {
  CreateRedemptionOfferDto,
  RewardRedemptionQueryDto,
  RedemptionOfferQueryDto,
  UpdateRedemptionOfferDto,
} from './dto/affiliate-redemption-offer.dto';
import * as crypto from 'crypto';

export interface RedemptionActor {
  /** JWT-authenticated user, if any. */
  userId?: string | null;
  /** Business the actor is validating on behalf of, if any. */
  businessId?: string | null;
  channel: 'ONLINE' | 'POS' | 'MANUAL' | 'API';
  ip?: string;
}

/**
 * Voucher issuance and validation.
 *
 * Two beneficiaries, deliberately separate (FR-10.1):
 *   • the referred CUSTOMER receives `benefit` by presenting the code;
 *   • the AFFILIATE earns a reward when the redemption is verified.
 * One redemption can therefore produce exactly one conversion.
 */
@Injectable()
export class AffiliateRedemptionService {
  private readonly logger = new Logger(AffiliateRedemptionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly conversions: AffiliateConversionService,
    private readonly rewards: AffiliateRewardService,
    private readonly access: AccessService,
  ) {}

  // ── Issuance ───────────────────────────────────────────────────────────

  async issueVoucher(dto: IssueVoucherDto, opts?: { localAffiliateId?: string }) {
    const offer = await this.prisma.affiliateOffer.findUnique({
      where: { id: dto.offerId },
      select: { id: true, status: true },
    });
    if (!offer) throw new NotFoundException('Offer not found');

    let trackingLinkCode: string | null = null;
    if (opts?.localAffiliateId) {
      const link = await this.prisma.affiliateTrackingLink.findFirst({
        where: { localAffiliateId: opts.localAffiliateId, offerId: offer.id },
        orderBy: { createdAt: 'desc' },
        select: { code: true },
      });
      trackingLinkCode = link?.code ?? null;
    }

    const voucher = await this.prisma.affiliateVoucher.create({
      data: {
        code: await this.allocateCode(),
        offerId: offer.id,
        localAffiliateId: opts?.localAffiliateId ?? null,
        trackingLinkCode,
        benefit: dto.benefit as Prisma.InputJsonValue,
        maxUses: dto.maxUses ?? 1,
        maxUsesPerCustomer: dto.maxUsesPerCustomer ?? 1,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
    });

    return { success: true, data: voucher };
  }

  async revokeVoucher(id: string, reason?: string) {
    const voucher = await this.prisma.affiliateVoucher.findUnique({
      where: { id },
    });
    if (!voucher) throw new NotFoundException('Voucher not found');

    const updated = await this.prisma.affiliateVoucher.update({
      where: { id },
      data: {
        status: AffiliateVoucherStatus.REVOKED,
        revokedAt: new Date(),
        revokeReason: reason ?? 'Revoked by admin',
      },
    });
    return { success: true, data: updated };
  }

  private async allocateCode(): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = generateVoucherCode();
      const clash = await this.prisma.affiliateVoucher.findUnique({
        where: { code: candidate },
        select: { id: true },
      });
      if (!clash) return candidate;
    }
    throw new Error('Could not allocate a unique voucher code');
  }

  // ── Validation ─────────────────────────────────────────────────────────

  /**
   * Validates and consumes one use of a voucher.
   *
   * Idempotent per (voucher, customer): a second presentation by the same
   * customer returns `ALREADY_REDEEMED` with the original timestamp instead of
   * throwing, so a double-tap at a POS is harmless.
   */
  async validate(dto: ValidateVoucherDto, actor: RedemptionActor) {
    const code = dto.code.trim().toUpperCase();

    const voucher = await this.prisma.affiliateVoucher.findUnique({
      where: { code },
      include: {
        offer: {
          select: {
            id: true,
            businessId: true,
            status: true,
            title: true,
          },
        },
      },
    });
    if (!voucher) {
      throw new NotFoundException({
        statusCode: 404,
        message: 'VOUCHER_NOT_FOUND',
        errors: ['No voucher matches this code.'],
      });
    }

    if (
      voucher.offer?.businessId &&
      actor.businessId &&
      voucher.offer.businessId !== actor.businessId
    ) {
      throw new ForbiddenException({
        statusCode: 403,
        message: 'NOT_YOUR_OFFER',
        errors: ['This voucher belongs to another business.'],
      });
    }

    if (voucher.status === AffiliateVoucherStatus.REVOKED) {
      throw new ConflictException({
        statusCode: 409,
        message: 'VOUCHER_REVOKED',
        errors: ['This voucher was cancelled.'],
      });
    }
    if (
      voucher.expiresAt &&
      voucher.expiresAt.getTime() < Date.now()
    ) {
      await this.prisma.affiliateVoucher
        .update({
          where: { id: voucher.id },
          data: { status: AffiliateVoucherStatus.EXPIRED },
        })
        .catch(() => undefined);
      throw new GoneException({
        statusCode: 410,
        message: 'VOUCHER_EXPIRED',
        errors: ['This voucher has expired.'],
      });
    }
    // Order matters: the per-customer replay lookup must run BEFORE the
    // overall usage guard, so a second presentation by the same customer is
    // idempotent even after the voucher is exhausted. A different customer
    // then correctly receives VOUCHER_USE_LIMIT_REACHED.
    const customerKey = dto.customerRef
      ? identityKey(dto.customerRef)
      : `anon:${(globalThis as any).crypto?.randomUUID?.() ?? Date.now()}`;

    const existing = await this.prisma.affiliateRedemption.findUnique({
      where: {
        voucherId_customerKey: { voucherId: voucher.id, customerKey },
      },
    });
    if (existing) {
      return {
        success: true,
        data: {
          status: 'ALREADY_REDEEMED',
          redemptionId: existing.id,
          voucherCode: voucher.code,
          validatedAt: existing.validatedAt,
          benefit: voucher.benefit,
          message: 'This voucher has already been used for this customer.',
        },
      };
    }

    // Per-customer limit for multi-use vouchers.
    if (voucher.maxUsesPerCustomer > 0) {
      const usedByCustomer = await this.prisma.affiliateRedemption.count({
        where: {
          voucherId: voucher.id,
          customerUserId: dto.customerRef ?? undefined,
        },
      });
      if (usedByCustomer >= voucher.maxUsesPerCustomer) {
        return {
          success: true,
          data: {
            status: 'ALREADY_REDEEMED',
            voucherCode: voucher.code,
            benefit: voucher.benefit,
            message: 'This customer has reached the per-customer limit.',
          },
        };
      }
    }

    if (voucher.usedCount >= voucher.maxUses) {
      throw new ConflictException({
        statusCode: 409,
        message: 'VOUCHER_USE_LIMIT_REACHED',
        errors: ['This voucher has reached its usage limit.'],
      });
    }

    const redemption = await this.prisma.$transaction(async (tx) => {
      // Serialise concurrent validations of the same voucher.
      await tx.$queryRawUnsafe(
        `SELECT id FROM affiliate_vouchers WHERE id = $1 FOR UPDATE`,
        voucher.id,
      );

      const fresh = await tx.affiliateVoucher.findUnique({
        where: { id: voucher.id },
      });
      if (!fresh || fresh.usedCount >= fresh.maxUses) {
        throw new ConflictException({
          statusCode: 409,
          message: 'VOUCHER_USE_LIMIT_REACHED',
          errors: ['This voucher has reached its usage limit.'],
        });
      }

      const created = await tx.affiliateRedemption.create({
        data: {
          voucherId: voucher.id,
          customerUserId: dto.customerRef ?? null,
          customerKey,
          status: AffiliateRedemptionStatus.VALIDATED,
          channel: actor.channel,
          validatedByUserId: actor.userId ?? null,
          validatedByBusinessId: actor.businessId ?? null,
          amountMinor: dto.amountMinor ?? null,
          posReference: dto.posReference ?? null,
          ipHash: hashIp(actor.ip),
        },
      });

      const newCount = fresh.usedCount + 1;
      await tx.affiliateVoucher.update({
        where: { id: voucher.id },
        data: {
          usedCount: newCount,
          status:
            newCount >= fresh.maxUses
              ? AffiliateVoucherStatus.REDEEMED
              : AffiliateVoucherStatus.PARTIALLY_REDEEMED,
        },
      });

      return created;
    });

    // The affiliate reward is driven by the redemption, not by the customer.
    //
    // The voucher's OWNER is authoritative. The stored tracking code is only a
    // pointer, and a stale or mismatched pointer must never credit a different
    // affiliate — so the code is re-resolved from (owner, offer) at validation
    // time. If the owner has no link for this offer there is nothing to
    // attribute, and no reward is created.
    if (voucher.localAffiliateId && voucher.offer) {
      const ownerLink = await this.prisma.affiliateTrackingLink.findFirst({
        where: {
          localAffiliateId: voucher.localAffiliateId,
          offerId: voucher.offer.id,
          isActive: true,
        },
        orderBy: { createdAt: 'desc' },
        select: { code: true },
      });

      if (!ownerLink) {
        this.logger.warn(
          `Voucher ${voucher.code} redeemed but the owning affiliate has no active link for offer ${voucher.offer.id}; no reward will be created.`,
        );
      }

      try {
        await this.conversions.createRedemptionConversion({
          source: 'platform',
          redemptionId: redemption.id,
          offerId: voucher.offer.id,
          trackingCode: ownerLink?.code ?? null,
          amountMinor: dto.amountMinor ?? null,
          customerUserId: dto.customerRef ?? null,
          occurredAt: redemption.validatedAt,
        });
      } catch (error) {
        this.logger.error(
          `Reward attribution failed for redemption ${redemption.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return {
      success: true,
      data: {
        status: 'VALIDATED',
        redemptionId: redemption.id,
        voucherCode: voucher.code,
        validatedAt: redemption.validatedAt,
        benefit: voucher.benefit,
        remainingUses: Math.max(0, voucher.maxUses - (voucher.usedCount + 1)),
      },
    };
  }

  // ── Reversal ───────────────────────────────────────────────────────────

  /**
   * Reverses a redemption inside the allowed window. The voucher usage is
   * released and the affiliate reward is clawed back.
   */
  async reverse(redemptionId: string, actor: RedemptionActor, reason?: string) {
    const redemption = await this.prisma.affiliateRedemption.findUnique({
      where: { id: redemptionId },
      include: { voucher: { include: { offer: true } } },
    });
    if (!redemption) throw new NotFoundException('Redemption not found');
    if (redemption.status === AffiliateRedemptionStatus.REVERSED) {
      return { success: true, data: redemption };
    }

    if (
      redemption.voucher.offer?.businessId &&
      actor.businessId &&
      redemption.voucher.offer.businessId !== actor.businessId
    ) {
      throw new ForbiddenException('This redemption belongs to another business');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(
        `SELECT id FROM affiliate_vouchers WHERE id = $1 FOR UPDATE`,
        redemption.voucherId,
      );

      const voucher = await tx.affiliateVoucher.findUnique({
        where: { id: redemption.voucherId },
      });

      await tx.affiliateVoucher.update({
        where: { id: redemption.voucherId },
        data: {
          usedCount: Math.max(0, (voucher?.usedCount ?? 1) - 1),
          status: AffiliateVoucherStatus.ISSUED,
        },
      });

      return tx.affiliateRedemption.update({
        where: { id: redemptionId },
        data: {
          status: AffiliateRedemptionStatus.REVERSED,
          reversedAt: new Date(),
          rejectionReason: reason ?? 'Reversed',
        },
      });
    });

    const conversion = await this.prisma.affiliateConversion.findFirst({
      where: {
        externalTransactionId: `redemption:${redemptionId}`,
      },
    });
    if (conversion) {
      try {
        await this.conversions.reverseConversion(
          conversion.id,
          actor.userId ?? 'system',
          'REFUNDED',
        );
      } catch (error) {
        this.logger.error(
          `Reward reversal failed for redemption ${redemptionId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return { success: true, data: updated };
  }

  // ── Reads ──────────────────────────────────────────────────────────────

  async listVouchers(query: {
    page?: number;
    limit?: number;
    status?: string;
    offerId?: string;
  }) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const where: Prisma.AffiliateVoucherWhereInput = {
      ...(query.status ? { status: query.status as any } : {}),
      ...(query.offerId ? { offerId: query.offerId } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.affiliateVoucher.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { offer: { select: { id: true, title: true, slug: true } } },
      }),
      this.prisma.affiliateVoucher.count({ where }),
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

  async listRedemptions(query: {
    page?: number;
    limit?: number;
    status?: string;
    businessId?: string | null;
  }) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const where: Prisma.AffiliateRedemptionWhereInput = {
      ...(query.status ? { status: query.status as any } : {}),
      ...(query.businessId
        ? { validatedByBusinessId: query.businessId }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.affiliateRedemption.findMany({
        where,
        orderBy: { validatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          voucher: {
            select: {
              code: true,
              benefit: true,
              offer: { select: { id: true, title: true } },
            },
          },
        },
      }),
      this.prisma.affiliateRedemption.count({ where }),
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

  // ── Redemption offers (admin + affiliate catalogue) ────────────────────

  async listOffersAdmin(query: RedemptionOfferQueryDto) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const where: Prisma.AffiliateRedemptionOfferWhereInput = {
      ...(query.status
        ? { status: query.status as AffiliateOfferStatus }
        : {}),
      ...(query.fulfillmentType ? { fulfillmentType: query.fulfillmentType } : {}),
      ...(query.search
        ? { title: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.affiliateRedemptionOffer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { _count: { select: { redemptions: true } } },
      }),
      this.prisma.affiliateRedemptionOffer.count({ where }),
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

  async getOfferAdmin(id: string) {
    const offer = await this.prisma.affiliateRedemptionOffer.findUnique({
      where: { id },
      include: { _count: { select: { redemptions: true } } },
    });
    if (!offer) throw new NotFoundException('Redemption offer not found');
    return { success: true, data: offer };
  }

  async createOffer(dto: CreateRedemptionOfferDto, adminUserId: string) {
    this.validateOfferShape(dto);
    await this.assertPlanReferences(dto);

    const steps = this.serializeInstructionSteps(dto.instructionSteps);

    const created = await this.prisma.affiliateRedemptionOffer.create({
      data: {
        slug: uniqueSlug(dto.title, 'redemption-offer'),
        title: dto.title,
        subtitle: dto.subtitle ?? null,
        description: dto.description ?? null,
        imageUrl: dto.imageUrl ?? null,
        pointsCost: dto.pointsCost,
        fulfillmentType: dto.fulfillmentType,
        destinationUrl: dto.destinationUrl ?? null,
        instructions:
          dto.instructionSteps !== undefined ? steps.text : dto.instructions ?? null,
        instructionSteps: steps.json,
        productType:
          dto.productType ??
          (dto.fulfillmentType === AffiliateRedemptionFulfillment.ACCESS_PASS_CODE
            ? AffiliateRedemptionProduct.ACCESS_PASS
            : null),
        membershipPlanId: dto.membershipPlanId ?? null,
        accessPlanId: dto.accessPlanId ?? null,
        discountPercent: dto.discountPercent ?? null,
        codePrefix: dto.codePrefix?.trim().toUpperCase() || null,
        perAffiliateLimit: dto.perAffiliateLimit ?? null,
        totalRedemptionLimit: dto.totalRedemptionLimit ?? null,
        status: dto.status ?? AffiliateOfferStatus.DRAFT,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
        createdByUserId: adminUserId,
      },
    });

    return { success: true, data: created };
  }

  async updateOffer(id: string, dto: UpdateRedemptionOfferDto) {
    const offer = await this.prisma.affiliateRedemptionOffer.findUnique({
      where: { id },
    });
    if (!offer) throw new NotFoundException('Redemption offer not found');

    const merged = {
      fulfillmentType: dto.fulfillmentType ?? offer.fulfillmentType,
      destinationUrl:
        dto.destinationUrl !== undefined ? dto.destinationUrl : offer.destinationUrl,
      accessPlanId:
        dto.accessPlanId !== undefined ? dto.accessPlanId : offer.accessPlanId,
      productType: dto.productType ?? offer.productType,
      discountPercent:
        dto.discountPercent !== undefined
          ? dto.discountPercent
          : offer.discountPercent,
    };
    this.validateOfferShape(merged);
    await this.assertPlanReferences({
      membershipPlanId:
        dto.membershipPlanId !== undefined
          ? dto.membershipPlanId
          : offer.membershipPlanId,
      accessPlanId: merged.accessPlanId,
    });

    let instructionPatch: Prisma.AffiliateRedemptionOfferUpdateInput = {};
    if (dto.instructionSteps !== undefined) {
      const steps = this.serializeInstructionSteps(dto.instructionSteps);
      instructionPatch = {
        instructionSteps: steps.json,
        instructions: steps.text,
      };
    } else if (dto.instructions !== undefined) {
      instructionPatch = { instructions: dto.instructions };
    }

    const updated = await this.prisma.affiliateRedemptionOffer.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.subtitle !== undefined ? { subtitle: dto.subtitle } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl } : {}),
        ...(dto.pointsCost !== undefined ? { pointsCost: dto.pointsCost } : {}),
        ...(dto.fulfillmentType !== undefined
          ? { fulfillmentType: dto.fulfillmentType }
          : {}),
        ...(dto.destinationUrl !== undefined
          ? { destinationUrl: dto.destinationUrl }
          : {}),
        ...instructionPatch,
        ...(dto.productType !== undefined ? { productType: dto.productType } : {}),
        ...(dto.membershipPlanId !== undefined
          ? { membershipPlanId: dto.membershipPlanId }
          : {}),
        ...(dto.accessPlanId !== undefined ? { accessPlanId: dto.accessPlanId } : {}),
        ...(dto.discountPercent !== undefined
          ? { discountPercent: dto.discountPercent }
          : {}),
        ...(dto.codePrefix !== undefined
          ? { codePrefix: dto.codePrefix?.trim().toUpperCase() || null }
          : {}),
        ...(dto.perAffiliateLimit !== undefined
          ? { perAffiliateLimit: dto.perAffiliateLimit }
          : {}),
        ...(dto.totalRedemptionLimit !== undefined
          ? { totalRedemptionLimit: dto.totalRedemptionLimit }
          : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.startsAt !== undefined
          ? { startsAt: dto.startsAt ? new Date(dto.startsAt) : null }
          : {}),
        ...(dto.endsAt !== undefined
          ? { endsAt: dto.endsAt ? new Date(dto.endsAt) : null }
          : {}),
      },
    });

    return { success: true, data: updated };
  }

  async setOfferStatus(id: string, status: AffiliateOfferStatus) {
    const offer = await this.prisma.affiliateRedemptionOffer.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!offer) throw new NotFoundException('Redemption offer not found');
    const updated = await this.prisma.affiliateRedemptionOffer.update({
      where: { id },
      data: { status },
    });
    return { success: true, data: updated };
  }

  /** Active offers an affiliate can redeem, annotated with their own usage. */
  async listAvailableOffers(localAffiliateId: string) {
    const now = new Date();
    const offers = await this.prisma.affiliateRedemptionOffer.findMany({
      where: {
        status: AffiliateOfferStatus.ACTIVE,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
        ],
      },
      orderBy: [{ pointsCost: 'asc' }, { createdAt: 'desc' }],
    });

    const counts = await this.prisma.affiliateRewardRedemption.groupBy({
      by: ['offerId'],
      where: {
        localAffiliateId,
        offerId: { in: offers.map((o) => o.id) },
        status: { notIn: ['FAILED', 'CANCELLED'] },
      },
      _count: { _all: true },
    });
    const usedByMe = new Map(
      counts.map((row) => [row.offerId, row._count._all]),
    );

    return {
      success: true,
      data: offers.map((offer) => {
        const mine = usedByMe.get(offer.id) ?? 0;
        const remainingForMe =
          offer.perAffiliateLimit === null
            ? null
            : Math.max(0, offer.perAffiliateLimit - mine);
        const totalRemaining =
          offer.totalRedemptionLimit === null
            ? null
            : Math.max(0, offer.totalRedemptionLimit - offer.redemptionCount);
        return {
          ...offer,
          redeemedByMe: mine,
          remainingForMe,
          totalRemaining,
          available:
            (remainingForMe === null || remainingForMe > 0) &&
            (totalRemaining === null || totalRemaining > 0),
        };
      }),
    };
  }

  /** The affiliate's own reward redemptions (what they spent). */
  async listOwnRedemptions(
    localAffiliateId: string,
    query: { page?: number; limit?: number } = {},
  ) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const [items, total] = await Promise.all([
      this.prisma.affiliateRewardRedemption.findMany({
        where: { localAffiliateId },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          offer: {
            select: {
              id: true,
              title: true,
              imageUrl: true,
              fulfillmentType: true,
              pointsCost: true,
            },
          },
        },
      }),
      this.prisma.affiliateRewardRedemption.count({
        where: { localAffiliateId },
      }),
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

  /** Admin view: every points-for-offer redemption, newest first. */
  async listRewardRedemptions(query: RewardRedemptionQueryDto) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const where: Prisma.AffiliateRewardRedemptionWhereInput = {
      ...(query.offerId ? { offerId: query.offerId } : {}),
      ...(query.localAffiliateId
        ? { localAffiliateId: query.localAffiliateId }
        : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.affiliateRewardRedemption.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          offer: {
            select: {
              id: true,
              title: true,
              fulfillmentType: true,
              pointsCost: true,
            },
          },
          localAffiliate: {
            select: {
              id: true,
              affiliateCode: true,
              displayName: true,
              user: { select: { email: true, firstName: true, lastName: true } },
            },
          },
        },
      }),
      this.prisma.affiliateRewardRedemption.count({ where }),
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

  /** Affiliate-facing redemption of points for a redemption offer. */
  async redeemOffer(localAffiliateId: string, input: { offerId: string }) {
    const offer = await this.prisma.affiliateRedemptionOffer.findUnique({
      where: { id: input.offerId },
    });
    if (!offer || offer.status !== AffiliateOfferStatus.ACTIVE) {
      throw new UnprocessableEntityException(
        'This reward offer is not available right now.',
      );
    }

    const now = new Date();
    if (offer.startsAt && offer.startsAt > now) {
      throw new UnprocessableEntityException('This reward offer has not started yet.');
    }
    if (offer.endsAt && offer.endsAt < now) {
      throw new UnprocessableEntityException('This reward offer has ended.');
    }
    if (
      offer.totalRedemptionLimit !== null &&
      offer.redemptionCount >= offer.totalRedemptionLimit
    ) {
      throw new ConflictException({
        statusCode: 409,
        message: 'REDEMPTION_OFFER_FULLY_REDEEMED',
        errors: ['This reward offer has no redemptions left.'],
      });
    }

    const profile = await this.prisma.localAffiliateProfile.findUnique({
      where: { id: localAffiliateId },
      select: { id: true, userId: true, status: true },
    });
    if (!profile) throw new NotFoundException('Affiliate profile not found');
    if (profile.status !== 'ACTIVE') {
      throw new ForbiddenException('Only active affiliates can redeem rewards.');
    }

    if (offer.perAffiliateLimit !== null) {
      const usedByMe = await this.prisma.affiliateRewardRedemption.count({
        where: {
          localAffiliateId,
          offerId: offer.id,
          status: { notIn: ['FAILED', 'CANCELLED'] },
        },
      });
      if (usedByMe >= offer.perAffiliateLimit) {
        throw new ConflictException({
          statusCode: 409,
          message: 'REDEMPTION_LIMIT_REACHED',
          errors: ['You have already redeemed this reward the maximum number of times.'],
        });
      }
    }

    const balances = await this.rewards.getBalances(localAffiliateId, 'POINTS');
    if (balances.available < offer.pointsCost) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        message: 'INSUFFICIENT_REWARD_BALANCE',
        errors: [
          `This reward costs ${offer.pointsCost} points; you have ${balances.available} available.`,
        ],
      });
    }

    // Pre-allocate the id so access-pass issuance can use it as the
    // idempotency key (`sourceApp` + `externalRef`).
    const redemptionId = crypto.randomUUID();
    await this.prisma.affiliateRewardRedemption.create({
      data: {
        id: redemptionId,
        localAffiliateId,
        offerId: offer.id,
        rewardType: 'POINTS',
        unit: 'POINTS',
        unitsSpent: new Prisma.Decimal(offer.pointsCost),
        status: 'PENDING',
      },
    });

    let fulfillment: { code: string | null; redemptionUrl: string | null } | null =
      null;
    try {
      fulfillment = await this.fulfillOffer(offer, redemptionId, profile.userId);

      const debit = await this.rewards.debit(
        localAffiliateId,
        'POINTS',
        offer.pointsCost,
        {
          description: `Redeemed ${offer.pointsCost} points — ${offer.title}`,
          idempotencyKey: `redeem-offer:${redemptionId}`,
          metadata: { offerId: offer.id, fulfillmentType: offer.fulfillmentType },
        },
      );

      const redeemedAt = new Date();
      const updated = await this.prisma.affiliateRewardRedemption.update({
        where: { id: redemptionId },
        data: {
          status: 'FULFILLED',
          code: fulfillment.code,
          redemptionUrl: fulfillment.redemptionUrl,
          instructions: offer.instructions,
          instructionSteps: offer.instructionSteps
            ? (offer.instructionSteps as Prisma.InputJsonValue)
            : Prisma.DbNull,
          allocation: {
            ledgerId: debit.ledgerId,
            balanceAfter: debit.balanceAfter,
          },
          fulfilledAt: redeemedAt,
        },
      });

      await this.prisma.affiliateRedemptionOffer
        .update({
          where: { id: offer.id },
          data: { redemptionCount: { increment: 1 } },
        })
        .catch(() => undefined);

      return {
        success: true,
        data: {
          redemptionId,
          offerId: offer.id,
          offerTitle: offer.title,
          fulfillmentType: offer.fulfillmentType,
          code: fulfillment.code,
          redemptionUrl: fulfillment.redemptionUrl,
          instructions: updated.instructions,
          instructionSteps: updated.instructionSteps ?? null,
          pointsSpent: offer.pointsCost,
          balanceAfter: debit.balanceAfter,
          redeemedAt,
        },
      };
    } catch (error) {
      // Never leave a half-issued coupon or access code behind.
      await this.cleanupFulfillment(redemptionId);
      await this.prisma.affiliateRewardRedemption
        .delete({ where: { id: redemptionId } })
        .catch(async () => {
          await this.prisma.affiliateRewardRedemption
            .update({
              where: { id: redemptionId },
              data: {
                status: 'FAILED',
                allocation: {
                  error: error instanceof Error ? error.message : String(error),
                },
              },
            })
            .catch(() => undefined);
        });
      throw error;
    }
  }

  // ── Fulfilment helpers ─────────────────────────────────────────────────

  /**
   * Stores the structured steps and regenerates the legacy text field so old
   * readers and notifications keep working.
   */
  private serializeInstructionSteps(
    steps?: Array<{ title: string; description?: string | null }> | null,
  ): { json: Prisma.InputJsonValue | typeof Prisma.DbNull; text: string | null } {
    const cleaned = (steps ?? [])
      .map((step) => ({
        title: step.title.trim(),
        description: step.description?.trim() || null,
      }))
      .filter((step) => step.title.length > 0);

    if (cleaned.length === 0) {
      return { json: Prisma.DbNull, text: null };
    }

    return {
      json: cleaned as Prisma.InputJsonValue,
      text: cleaned
        .map(
          (step, index) =>
            `${index + 1}. ${step.title}${
              step.description ? `\n   ${step.description}` : ''
            }`,
        )
        .join('\n'),
    };
  }

  private validateOfferShape(input: {
    fulfillmentType: AffiliateRedemptionFulfillment;
    destinationUrl?: string | null;
    accessPlanId?: string | null;
    productType?: AffiliateRedemptionProduct | null;
    discountPercent?: number | null;
  }) {
    const type = input.fulfillmentType;
    const destinationUrl = input.destinationUrl ?? null;

    if (
      (type === AffiliateRedemptionFulfillment.EXTERNAL_LINK ||
        type === AffiliateRedemptionFulfillment.DISCOUNT_LINK) &&
      !destinationUrl
    ) {
      throw new BadRequestException('destinationUrl is required for this fulfilment type');
    }
    if (destinationUrl && !isHttpUrl(destinationUrl)) {
      throw new BadRequestException('destinationUrl must be an absolute http(s) URL');
    }

    if (
      type === AffiliateRedemptionFulfillment.ACCESS_PASS_CODE &&
      !input.accessPlanId
    ) {
      throw new BadRequestException('accessPlanId is required for an access-pass code');
    }

    if (
      type === AffiliateRedemptionFulfillment.COUPON_CODE ||
      type === AffiliateRedemptionFulfillment.DISCOUNT_LINK
    ) {
      if (!input.productType) {
        throw new BadRequestException(
          'productType is required for coupon and discount rewards',
        );
      }
      if (input.discountPercent === null || input.discountPercent === undefined) {
        throw new BadRequestException(
          'discountPercent is required for coupon and discount rewards',
        );
      }
    }

    if (
      input.discountPercent !== null &&
      input.discountPercent !== undefined &&
      (input.discountPercent < 1 || input.discountPercent > 100)
    ) {
      throw new BadRequestException(
        'discountPercent must be between 1 and 100. A 0% discount is not allowed.',
      );
    }
  }

  private async assertPlanReferences(input: {
    membershipPlanId?: string | null;
    accessPlanId?: string | null;
  }) {
    if (input.membershipPlanId) {
      const plan = await this.prisma.membershipPlan.findUnique({
        where: { id: input.membershipPlanId },
        select: { id: true },
      });
      if (!plan) throw new BadRequestException('Membership plan not found');
    }
    if (input.accessPlanId) {
      const plan = await this.prisma.accessPlan.findUnique({
        where: { id: input.accessPlanId },
        select: { id: true },
      });
      if (!plan) throw new BadRequestException('Access plan not found');
    }
  }

  private async fulfillOffer(
    offer: {
      id: string;
      title: string;
      fulfillmentType: AffiliateRedemptionFulfillment;
      destinationUrl: string | null;
      accessPlanId: string | null;
      membershipPlanId: string | null;
      productType: AffiliateRedemptionProduct | null;
      discountPercent: number | null;
      codePrefix: string | null;
    },
    redemptionId: string,
    userId: string,
  ): Promise<{ code: string | null; redemptionUrl: string | null }> {
    switch (offer.fulfillmentType) {
      case AffiliateRedemptionFulfillment.EXTERNAL_LINK:
        return { code: null, redemptionUrl: offer.destinationUrl };

      case AffiliateRedemptionFulfillment.COUPON_CODE:
      case AffiliateRedemptionFulfillment.DISCOUNT_LINK: {
        const code = await this.allocateRewardCode(offer.codePrefix);
        await this.createRewardCoupon(offer, redemptionId, userId, code);
        const redemptionUrl =
          offer.fulfillmentType === AffiliateRedemptionFulfillment.DISCOUNT_LINK &&
          offer.destinationUrl
            ? appendQueryParam(offer.destinationUrl, 'coupon', code)
            : offer.destinationUrl;
        return { code, redemptionUrl };
      }

      case AffiliateRedemptionFulfillment.ACCESS_PASS_CODE: {
        if (!offer.accessPlanId) {
          throw new BadRequestException('This reward has no access plan configured.');
        }
        const result = await this.access.issuePartnerAccessCode({
          issuanceId: redemptionId,
          accessPlanId: offer.accessPlanId,
          mode: 'CODE',
          sendEmail: false,
          sourceApp: 'local-affiliate',
          note: `Local Affiliate reward — ${offer.title}`,
        });
        return {
          code: result.code,
          redemptionUrl: offer.destinationUrl,
        };
      }

      default:
        throw new BadRequestException('Unsupported fulfilment type');
    }
  }

  private async allocateRewardCode(prefix?: string | null): Promise<string> {
    const cleanPrefix = (prefix ?? '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 12);
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = `${cleanPrefix ? `${cleanPrefix}-` : ''}${generateVoucherCode()}`
        .slice(0, 40)
        .toUpperCase();
      const clash = await this.prisma.coupon.findUnique({
        where: { code: candidate },
        select: { id: true },
      });
      if (!clash) return candidate;
    }
    throw new Error('Could not allocate a unique reward code');
  }

  /**
   * Creates the CHS coupon directly so a 100% discount is representable.
   * Coupons are locked to the affiliate and single-use.
   */
  private async createRewardCoupon(
    offer: {
      title: string;
      membershipPlanId: string | null;
      accessPlanId: string | null;
      productType: AffiliateRedemptionProduct | null;
      discountPercent: number | null;
    },
    redemptionId: string,
    userId: string,
    code: string,
  ) {
    const productType = offer.productType;
    if (!productType) {
      throw new BadRequestException('This reward has no product type configured.');
    }
    if (offer.discountPercent === null) {
      throw new BadRequestException('This reward has no discount configured.');
    }

    const appliesToAllMemberships =
      productType === AffiliateRedemptionProduct.MEMBERSHIP &&
      !offer.membershipPlanId;
    const appliesToAllAccess =
      productType === AffiliateRedemptionProduct.ACCESS_PASS &&
      !offer.accessPlanId;

    await this.prisma.coupon.create({
      data: {
        code,
        description: `Local Affiliate reward — ${offer.title}`,
        discountType: 'PERCENTAGE',
        discountValue: offer.discountPercent,
        appliesToAllMemberships,
        appliesToAllAccess,
        maxUses: 1,
        maxUsesPerUser: 1,
        isActive: true,
        source: 'ADMIN',
        sourceApp: 'local-affiliate',
        externalRef: redemptionId,
        lockedToUserId: userId,
        createdByName: 'Local Affiliate programme',
        ...(offer.membershipPlanId
          ? { membershipPlans: { create: { planId: offer.membershipPlanId } } }
          : {}),
        ...(offer.accessPlanId
          ? { accessPlans: { create: { accessPlanId: offer.accessPlanId } } }
          : {}),
      },
    });
  }

  private async cleanupFulfillment(redemptionId: string) {
    await this.prisma.coupon
      .deleteMany({
        where: { sourceApp: 'local-affiliate', externalRef: redemptionId },
      })
      .catch(() => undefined);
    await this.prisma.accessPassCode
      .deleteMany({
        where: { sourceApp: 'local-affiliate', externalRef: redemptionId },
      })
      .catch(() => undefined);
  }
}
