import {
  Injectable,
  BadRequestException,
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
  InternalServerErrorException,
  ServiceUnavailableException,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import Stripe from 'stripe';
import axios from 'axios';
import { Role, Prisma, MembershipPaymentPlan, CouponProductType, RecurringScope, MembershipStatus, GlIntent } from '@prisma/client';
import { PlatformSalesService } from '../ledger/platform-sales.service';
import { toMinorUnits } from '../ledger/money';
import { PricingService } from '../pricing/pricing.service';
import { CouponService } from '../coupon/coupon.service';
import { AccessService, type AccessEntitlementChoice } from '../access/access.service';
import { normalizePaymentPlan } from '../pricing/payment-option.util';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { ServiceConnectorsService } from '../service-connectors/service-connectors.service';
import { WebhookDispatcherService } from '../webhook-dispatcher/webhook-dispatcher.service';
import { ExternalPlan } from '../service-connectors/connectors/connector.interface';
import { RecurringService } from '../recurring/recurring.service';
import { WalletService } from '../wallet/wallet.service';
import { BusinessAcquisitionService } from '../affiliate/business-acquisition.service';
import { FoundationalEnrolmentService } from '../foundational-programme/services/foundational-enrolment.service';

/** Authenticated caller attempting a payment operation. */
export interface PaymentCaller {
  userId: string;
  businessId?: string;
  role?: Role;
}

/**
 * MCOM Central acts as the wallet partner for first-party purchases so debits
 * are attributed to MCOM itself rather than a third-party platform.
 */
const MCOM_WALLET_PARTNER = {
  clientId: 'mcom-central',
  name: 'MCOM Central',
  platformSlug: 'mcom-central',
};

/**
 * Parse a PayPal custom_id of `businessId|level|tier|billing|paymentPlan` with
 * an optional 6th `couponCode` segment. Legacy 4/5-segment ids remain valid.
 */
function parseMembershipCustomId(customId: string): {
  businessId: string;
  level: string;
  tier: string;
  billing: 'monthly' | 'quarterly' | 'yearly';
  paymentPlan: string;
  couponCode?: string;
} {
  const parts = (customId || '').split('|');
  const [businessId, level, tier, billing, fifth, sixth] = parts;
  if (!businessId || !level || !tier) {
    throw new BadRequestException('PayPal order metadata is missing. Cannot activate subscription.');
  }
  let paymentPlan = 'full';
  let couponCode: string | undefined;
  if (parts.length >= 5) {
    const slug = (fifth || '').toLowerCase().replace(/[^a-z]/g, '');
    if (['full', 'monthly', 'quarterly', 'halfyearly'].includes(slug)) {
      paymentPlan = slug === 'halfyearly' ? 'halfYearly' : slug;
    } else {
      // Legacy 5-segment references carried a trial flag — trials are discontinued.
      throw new BadRequestException('Trial orders are no longer supported. Please create a new paid order.');
    }
  }
  if (parts.length >= 6 && sixth && sixth.trim()) {
    couponCode = sixth.trim().toUpperCase();
  }
  const cycle = (['monthly', 'quarterly', 'yearly'].includes(billing) ? billing : 'monthly') as
    'monthly' | 'quarterly' | 'yearly';
  return { businessId, level, tier, billing: cycle, paymentPlan };
}

function parsePlatformCustomId(customId: string): {
  businessId: string;
  platform: string;
  externalPlanId: string;
  billingCycle: string;
} {
  const [businessId, platform, externalPlanId, billingCycle] = (customId || '').split('|');
  if (!businessId || !platform || !externalPlanId) {
    throw new BadRequestException('PayPal order metadata is missing. Cannot activate platform subscription.');
  }
  return { businessId, platform, externalPlanId, billingCycle: billingCycle || 'monthly' };
}

/**
 * Parse `ACCESS|businessId|accessPlanId|couponCode?` for self purchases and
 * `ACCESS_GIFT|businessId|accessPlanId|accessPassCodeId` for gift/code
 * purchases. IDs never contain `|`.
 */
function parseAccessCustomId(customId: string): {
  kind: 'ACCESS' | 'ACCESS_GIFT';
  businessId: string;
  accessPlanId: string;
  couponCode?: string;
  accessPassCodeId?: string;
  entitlementChoice?: AccessEntitlementChoice;
} {
  const [kind, businessId, accessPlanId, fourth, fifth] = (customId || '').split('|');
  if (
    (kind !== 'ACCESS' && kind !== 'ACCESS_GIFT') ||
    !businessId ||
    !accessPlanId
  ) {
    throw new BadRequestException('PayPal order metadata is missing. Cannot activate access pass.');
  }
  if (kind === 'ACCESS_GIFT') {
    if (!fourth) {
      throw new BadRequestException('PayPal order metadata is missing the access pass code.');
    }
    return { kind, businessId, accessPlanId, accessPassCodeId: fourth };
  }
  return {
    kind,
    businessId,
    accessPlanId,
    couponCode: fourth?.trim() ? fourth.trim().toUpperCase() : undefined,
    entitlementChoice:
      fifth === 'access_pass' || fifth === 'membership' ? fifth : undefined,
  };
}

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);
  private stripe: Stripe;
  private paypalBaseUrl: string;

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
    private pricingService: PricingService,
    private couponService: CouponService,
    private accessService: AccessService,
    private walletService: WalletService,
    private connectorsService: ServiceConnectorsService,
    private webhookDispatcher: WebhookDispatcherService,
    private recurringService: RecurringService,
    @Optional() private redis?: RedisService,
    @Optional() private businessAcquisition?: BusinessAcquisitionService,
    @Optional() private readonly platformSales?: PlatformSalesService,
    @Optional() private readonly foundationalEnrolments?: FoundationalEnrolmentService,
  ) {
    const stripeKey = this.config.get<string>('STRIPE_SECRET_KEY');
    if (stripeKey) {
      this.stripe = new Stripe(stripeKey);
    }

    const paypalEnv = this.config.get<string>('PAYPAL_ENV');
    const isProduction = this.config.get<string>('NODE_ENV') === 'production';
    // Fail fast in production: never silently run against PayPal sandbox.
    if (isProduction && paypalEnv !== 'live') {
      throw new Error('PAYPAL_ENV must be "live" in production — refusing to run against PayPal sandbox.');
    }
    if (paypalEnv && !['sandbox', 'live'].includes(paypalEnv)) {
      throw new Error(`Invalid PAYPAL_ENV "${paypalEnv}" — expected "sandbox" or "live".`);
    }
    if (!paypalEnv && !isProduction) {
      this.logger.warn('PAYPAL_ENV not set — defaulting to sandbox (development only).');
    }
    this.paypalBaseUrl =
      paypalEnv === 'live'
        ? 'https://api-m.paypal.com'
        : 'https://api-m.sandbox.paypal.com';
  }

  // ─── HELPERS ──────────────────────────────────────────────────────────────────

  private async getPayPalAccessToken(): Promise<string> {
    const cacheKey = 'paypal:access_token';
    if (this.redis) {
      try {
        const cached = await this.redis.get<string>(cacheKey);
        if (cached) {
          return cached;
        }
      } catch (err: any) {
        this.logger.warn(`Redis error retrieving PayPal access token: ${err.message}`);
      }
    }

    const clientId = this.config.get<string>('PAYPAL_CLIENT_ID');
    const clientSecret = this.config.get<string>('PAYPAL_CLIENT_SECRET');

    if (!clientId || !clientSecret) {
      throw new InternalServerErrorException('PayPal credentials are not configured.');
    }

    const response = await axios.post(
      `${this.paypalBaseUrl}/v1/oauth2/token`,
      'grant_type=client_credentials',
      {
        auth: { username: clientId, password: clientSecret },
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      },
    );

    const accessToken = response.data?.access_token;
    const expiresIn = response.data?.expires_in || 3600;
    if (accessToken && this.redis) {
      try {
        const ttl = Math.max(60, expiresIn - 300);
        await this.redis.set(cacheKey, accessToken, ttl);
      } catch (err: any) {
        this.logger.warn(`Redis error caching PayPal access token: ${err.message}`);
      }
    }

    return accessToken;
  }

  async getBusinessProfileByUserId(userId: string) {
    return this.prisma.businessProfile.findFirst({
      where: { userId, deletedAt: null },
    });
  }

  /**
   * Phase 2: captures bind to the caller's business. An order approved for one
   * business can never be captured into another — mismatch is 403 + security log.
   */
  private assertCaptureOwnership(orderBusinessId: string, caller: PaymentCaller | undefined, providerRef: string): void {
    const isOwner = !!caller && caller.businessId === orderBusinessId;
    const isAdmin = caller?.role === Role.ADMIN;
    if (!isOwner && !isAdmin) {
      this.logger.warn(
        `Payment capture forbidden: user ${caller?.userId ?? 'anonymous'} attempted to capture ${providerRef} for business ${orderBusinessId}`,
      );
      throw new ForbiddenException('This order belongs to a different business.');
    }
  }

  private async resolvePlanPrice(
    level: string,
    tier: string,
    billing: 'monthly' | 'quarterly' | 'yearly',
  ): Promise<number> {
    return this.pricingService.resolveMembershipPrice(level, tier, billing);
  }

  /**
   * Amount to charge for one payment step. Outright (`full`) uses the legacy
   * single-charge price; instalment steps use the server-computed per-charge
   * price from the relational payment option (never client-supplied).
   */
  private async resolveChargePrice(
    level: string,
    tier: string,
    billing: 'monthly' | 'quarterly' | 'yearly',
    paymentPlan: string = 'full',
  ): Promise<number> {
    if (normalizePaymentPlan(paymentPlan) === MembershipPaymentPlan.full) {
      return this.resolvePlanPrice(level, tier, billing);
    }
    const quote = await this.pricingService.resolvePaymentQuote(level, tier, paymentPlan);
    return quote.perChargePrice;
  }

  private async resolveMembershipQuote(
    level: string,
    tier: string,
    billing: 'monthly' | 'quarterly' | 'yearly',
    paymentPlan: string,
    couponCode?: string,
    userId?: string,
  ) {
    return this.pricingService.resolveMembershipCharge(
      level,
      tier,
      billing,
      paymentPlan,
      couponCode,
      userId,
    );
  }

  private couponMetadata(quote: {
    coupon: { id: string; code: string } | null;
    planId: string;
    planName: string;
    originalAmount: number;
    discountAmount: number;
    finalAmount: number;
  }): Record<string, string> {
    if (!quote.coupon) return {};
    return {
      couponId: quote.coupon.id,
      couponCode: quote.coupon.code,
      planId: quote.planId,
      planName: quote.planName,
      originalAmountPence: String(Math.round(quote.originalAmount * 100)),
      discountPence: String(Math.round(quote.discountAmount * 100)),
      expectedAmountPence: String(Math.round(quote.finalAmount * 100)),
    };
  }

  private paymentPlanLabel(paymentPlan: string): string {
    switch (normalizePaymentPlan(paymentPlan)) {
      case MembershipPaymentPlan.monthly:
        return 'monthly instalment';
      case MembershipPaymentPlan.quarterly:
        return 'quarterly instalment';
      case MembershipPaymentPlan.halfYearly:
        return 'half-yearly instalment';
      default:
        return 'outright payment';
    }
  }

  // ─── G1: PayPal capture outbox (PayPal-success/DB-fail reconciliation) ──

  /** True when PayPal refuses capture because the order was already captured. */
  private isAlreadyCapturedError(err: any): boolean {
    if (err?.response?.status !== 422) return false;
    const body = JSON.stringify(err?.response?.data ?? '');
    return /ORDER_ALREADY_CAPTURED/i.test(body);
  }

  /**
   * Park a captured-but-unactivated payment for cron retry. The ledger row
   * does not exist yet, so a later replay would 404 — the outbox is the
   * source of truth until the cron drains it to DONE.
   */
  private async parkForReconcile(
    kind: 'membership' | 'platform' | 'access',
    providerPaymentId: string,
    businessId: string,
    payload: Record<string, unknown>,
    err: unknown,
  ): Promise<never> {
    const message = err instanceof Error ? err.message : 'Activation write failed';
    await this.prisma.paymentOutbox.upsert({
      where: { providerPaymentId },
      create: {
        kind,
        providerPaymentId,
        businessId,
        payload: payload as Prisma.InputJsonValue,
        status: 'PENDING',
        lastError: message,
      },
      update: { status: 'PENDING', lastError: message },
    });
    this.logger.error(
      `PayPal capture ${providerPaymentId} succeeded upstream but activation failed — parked for reconcile: ${message}`,
    );
    throw new ServiceUnavailableException(
      'Payment captured upstream; activation pending reconciliation. Please retry in a minute.',
    );
  }

  // ─── STRIPE ───────────────────────────────────────────────────────────────────

  async stripeInitiate(
    businessId: string,
    level: string,
    tier: string,
    billing: 'monthly' | 'quarterly' | 'yearly',
    paymentPlan: string = 'full',
    couponCode?: string,
    userId?: string,
    autoRenew = false,
  ) {
    if (!this.stripe) {
      throw new InternalServerErrorException('Stripe is not configured on this server.');
    }
    if (couponCode && !userId) {
      throw new BadRequestException('A signed-in user is required to use a coupon.');
    }

    // Phase 2: trials removed — every initiation is a real charge.
    const plan = normalizePaymentPlan(paymentPlan);
    if (autoRenew) {
      if (plan !== MembershipPaymentPlan.full) {
        throw new BadRequestException('Auto-renew is only available for full-term membership plans.');
      }
      if (couponCode) {
        throw new BadRequestException('Coupons cannot be combined with auto-renew yet.');
      }
      const quote = await this.resolveMembershipQuote(level, tier, billing, 'full', undefined, userId);
      const result = await this.recurringService.createMembershipStripeSubscription({
        businessId,
        userId,
        level,
        tier,
        planId: quote.planId,
        planName: quote.planName,
        amount: quote.finalAmount,
        durationDays: quote.sliceDays,
        billingCycle: billing,
      });
      if (!result.clientSecret) {
        throw new BadGatewayException('Stripe did not return a payment secret for this subscription.');
      }
      return {
        clientSecret: result.clientSecret,
        type: 'subscription',
        subscriptionId: result.subscriptionId,
        pricing: {
          originalAmount: quote.originalAmount,
          discountAmount: quote.discountAmount,
          finalAmount: quote.finalAmount,
          couponCode: quote.coupon?.code ?? null,
          currency: quote.currency,
          walletCredits: (quote as any).walletCredits,
          walletCurrency: (quote as any).walletCurrency,
          autoRenew: true,
        },
      };
    }
    const quote = await this.resolveMembershipQuote(
      level,
      tier,
      billing,
      paymentPlan,
      couponCode,
      userId,
    );
    if (quote.finalAmount === 0) {
      throw new BadRequestException(
        'This coupon covers the full amount. Choose MCOM Wallet to activate it for £0.',
      );
    }
    const amountPence = Math.round(quote.finalAmount * 100);

    // One charge per step: outright, or a single instalment (access extends per payment).
    const paymentIntent = await this.stripe.paymentIntents.create({
      amount: amountPence,
      currency: 'gbp',
      automatic_payment_methods: { enabled: true },
      metadata: {
        businessId,
        level,
        tier,
        billing,
        paymentPlan: plan === MembershipPaymentPlan.halfYearly ? 'halfYearly' : plan,
        ...this.couponMetadata(quote),
      },
      description: `MCOM ${level} ${tier} Membership (${this.paymentPlanLabel(paymentPlan)})${
        quote.coupon ? ` · coupon ${quote.coupon.code}` : ''
      }`,
    });

    if (quote.coupon) {
      await this.couponService.reserveForCharge({
        code: quote.coupon.code,
        userId: userId!,
        planId: quote.planId,
        planName: quote.planName,
        amount: quote.originalAmount,
        businessId,
        provider: 'stripe',
        providerPaymentId: paymentIntent.id,
      });
    }

    return {
      clientSecret: paymentIntent.client_secret,
      type: 'payment',
      pricing: {
        originalAmount: quote.originalAmount,
        discountAmount: quote.discountAmount,
        finalAmount: quote.finalAmount,
        couponCode: quote.coupon?.code ?? null,
        currency: quote.currency,
      },
    };
  }

  async stripeConfirm(
    businessId: string,
    level: string,
    tier: string,
    billing: 'monthly' | 'quarterly' | 'yearly',
    paymentIntentId: string,
    caller?: PaymentCaller,
    paymentPlan: string = 'full',
  ) {
    if (!this.stripe) {
      throw new InternalServerErrorException('Stripe is not configured.');
    }

    // Verify the payment intent is succeeded before activating subscription
    const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
    if (intent.status !== 'succeeded') {
      throw new BadRequestException(`Payment not completed. Status: ${intent.status}`);
    }

    // Recurring opt-in: the first invoice's PaymentIntent is linked to a
    // RecurringSubscription. Confirm through the recurring engine instead of
    // the one-time activation path.
    const recurring = await this.recurringService.findByPaymentIntent(paymentIntentId);
    if (recurring) {
      if (intent.metadata?.businessId && intent.metadata.businessId !== businessId) {
        throw new ForbiddenException('This payment belongs to a different business.');
      }
      if (caller) this.assertCaptureOwnership(businessId, caller, paymentIntentId);
      return this.recurringService.confirmStripeSubscription(paymentIntentId, businessId, {
        scope: RecurringScope.MEMBERSHIP,
      });
    }

    // Phase 2: bind the intent to this business + expected amount (fail closed).
    if (intent.metadata?.businessId && intent.metadata.businessId !== businessId) {
      this.logger.warn(
        `Stripe confirm forbidden: intent ${paymentIntentId} belongs to business ${intent.metadata.businessId}, confirm attempted for ${businessId}`,
      );
      throw new ForbiddenException('This payment belongs to a different business.');
    }
    if (!intent.metadata?.businessId) {
      throw new BadRequestException('Payment is missing business metadata. Cannot activate subscription.');
    }
    // The intent's own metadata is authoritative for which step was charged.
    const meta = intent.metadata ?? {};
    const effectiveLevel = meta.level || level;
    const effectiveTier = meta.tier || tier;
    const effectiveBilling = (['monthly', 'quarterly', 'yearly'].includes(meta.billing)
      ? meta.billing
      : billing) as 'monthly' | 'quarterly' | 'yearly';
    const effectivePlan = meta.paymentPlan ?? paymentPlan;
    const couponCode = meta.couponCode?.toUpperCase();
    let expectedPence = Number(meta.expectedAmountPence);
    if (!Number.isFinite(expectedPence) || expectedPence <= 0) {
      const quote = await this.resolveMembershipQuote(
        effectiveLevel,
        effectiveTier,
        effectiveBilling,
        effectivePlan,
        couponCode,
        caller?.userId,
      );
      expectedPence = Math.round(quote.finalAmount * 100);
    }
    if (intent.currency?.toLowerCase() !== 'gbp' || intent.amount !== expectedPence) {
      this.logger.warn(
        `Stripe confirm amount mismatch: intent ${paymentIntentId} is ${intent.amount} ${intent.currency}, expected ${expectedPence} gbp`,
      );
      throw new BadRequestException('Paid amount does not match the plan price. Cannot activate subscription.');
    }
    if (caller) {
      this.assertCaptureOwnership(businessId, caller, paymentIntentId);
    }

    let redemptionId: string | undefined;
    let originalAmount = Number(meta.originalAmountPence) / 100;
    let discountAmount = Number(meta.discountPence) / 100;
    if (couponCode) {
      const reservation = await this.couponService.findReservationForPayment(
        'stripe',
        paymentIntentId,
      );
      if (reservation) {
        redemptionId = reservation.id;
        originalAmount = Number(reservation.originalAmount);
        discountAmount = Number(reservation.discountAmount);
      } else if (caller?.userId) {
        // Extremely defensive: re-reserve if the initiation hold was lost.
        try {
          const quote = await this.resolveMembershipQuote(
            effectiveLevel,
            effectiveTier,
            effectiveBilling,
            effectivePlan,
            couponCode,
            caller.userId,
          );
          const fresh = await this.couponService.reserveForCharge({
            code: couponCode,
            userId: caller.userId,
            planId: quote.planId,
            planName: quote.planName,
            amount: quote.originalAmount,
            businessId,
            provider: 'stripe',
            providerPaymentId: paymentIntentId,
          });
          redemptionId = fresh.redemptionId;
          originalAmount = fresh.originalAmount;
          discountAmount = fresh.discountAmount;
        } catch (err) {
          this.logger.warn(
            `Could not re-reserve coupon ${couponCode} for paid intent ${paymentIntentId}: ${
              err instanceof Error ? err.message : err
            }`,
          );
        }
      }
    }

    const plan = normalizePaymentPlan(effectivePlan);
    const chargedAmount = intent.amount / 100;
    const result = await this.pricingService.subscribeMembership(
      businessId,
      effectiveLevel,
      effectiveTier,
      effectiveBilling,
      {
        provider: 'stripe',
        providerPaymentId: paymentIntentId,
        ...(plan === MembershipPaymentPlan.full ? {} : { paymentPlan: effectivePlan }),
        ...(couponCode
          ? {
              chargedAmount,
              couponCode,
              couponRedemptionId: redemptionId,
              originalAmount: Number.isFinite(originalAmount) ? originalAmount : chargedAmount,
              discountAmount: Number.isFinite(discountAmount) ? discountAmount : 0,
            }
          : {}),
      },
    );

    if (couponCode && !redemptionId) {
      await this.couponService
        .recordPaidRedemption({
          couponCode,
          userId: caller?.userId,
          businessId,
          planId: meta.planId,
          planName: meta.planName,
          originalAmount: Number.isFinite(originalAmount) ? originalAmount : chargedAmount,
          discountAmount: Number.isFinite(discountAmount) ? discountAmount : 0,
          finalAmount: chargedAmount,
          provider: 'stripe',
          providerPaymentId: paymentIntentId,
        })
        .catch((err) =>
          this.logger.warn(
            `Failed to record paid coupon redemption for ${paymentIntentId}: ${
              err instanceof Error ? err.message : err
            }`,
          ),
        );
    }

    return result;
  }

  // ─── PAYPAL ───────────────────────────────────────────────────────────────────

  async paypalInitiate(
    businessId: string,
    level: string,
    tier: string,
    billing: 'monthly' | 'quarterly' | 'yearly',
    returnUrl: string,
    cancelUrl: string,
    paymentPlan: string = 'full',
    couponCode?: string,
    userId?: string,
    autoRenew = false,
  ) {
    if (couponCode && !userId) {
      throw new BadRequestException('A signed-in user is required to use a coupon.');
    }
    // Phase 2: trials removed — always a real charge (outright or one instalment).
    const plan = normalizePaymentPlan(paymentPlan);
    if (autoRenew) {
      if (plan !== MembershipPaymentPlan.full) {
        throw new BadRequestException('Auto-renew is only available for full-term membership plans.');
      }
      if (couponCode) {
        throw new BadRequestException('Coupons cannot be combined with auto-renew yet.');
      }
      const recurringQuote = await this.resolveMembershipQuote(
        level,
        tier,
        billing,
        'full',
        undefined,
        userId,
      );
      const result = await this.recurringService.createMembershipPayPalSubscription({
        businessId,
        userId,
        level,
        tier,
        planId: recurringQuote.planId,
        planName: recurringQuote.planName,
        amount: recurringQuote.finalAmount,
        durationDays: recurringQuote.sliceDays,
        billingCycle: billing,
        returnUrl,
        cancelUrl,
      });
      return {
        subscriptionId: result.subscriptionId,
        approvalUrl: result.approvalUrl,
        type: 'subscription',
        pricing: {
          originalAmount: recurringQuote.originalAmount,
          discountAmount: recurringQuote.discountAmount,
          finalAmount: recurringQuote.finalAmount,
          couponCode: null,
          currency: recurringQuote.currency,
          autoRenew: true,
        },
      };
    }
    const token = await this.getPayPalAccessToken();
    const quote = await this.resolveMembershipQuote(
      level,
      tier,
      billing,
      paymentPlan,
      couponCode,
      userId,
    );
    if (quote.finalAmount === 0) {
      throw new BadRequestException(
        'This coupon covers the full amount. Choose MCOM Wallet to activate it for £0.',
      );
    }
    const planSlug = plan === MembershipPaymentPlan.halfYearly ? 'halfYearly' : plan;
    const customIdParts = [businessId, level, tier, billing];
    if (plan !== MembershipPaymentPlan.full || quote.coupon) {
      customIdParts.push(planSlug);
    }
    if (quote.coupon) {
      customIdParts.push(quote.coupon.code);
    }
    const customId = customIdParts.join('|');

    const order = await axios.post(
      `${this.paypalBaseUrl}/v2/checkout/orders`,
      {
        intent: 'CAPTURE',
        purchase_units: [
          {
            amount: {
              currency_code: 'GBP',
              value: quote.finalAmount.toFixed(2),
            },
            description: `MCOM ${level} ${tier} Membership (${this.paymentPlanLabel(paymentPlan)})${
              quote.coupon ? ` · coupon ${quote.coupon.code}` : ''
            }`,
            custom_id: customId,
          },
        ],
        application_context: {
          return_url: returnUrl,
          cancel_url: cancelUrl,
          brand_name: 'MCOM Solutions',
          landing_page: 'BILLING',
          user_action: 'PAY_NOW',
        },
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      },
    );

    if (quote.coupon) {
      await this.couponService.reserveForCharge({
        code: quote.coupon.code,
        userId: userId!,
        planId: quote.planId,
        planName: quote.planName,
        amount: quote.originalAmount,
        businessId,
        provider: 'paypal',
        providerPaymentId: order.data.id,
      });
    }

    const approveLink = order.data.links?.find((l: any) => l.rel === 'approve')?.href;

    return {
      orderId: order.data.id,
      approvalUrl: approveLink,
      pricing: {
        originalAmount: quote.originalAmount,
        discountAmount: quote.discountAmount,
        finalAmount: quote.finalAmount,
        couponCode: quote.coupon?.code ?? null,
        currency: quote.currency,
      },
    };
  }

  /**
   * Phase 2: authenticated, ownership-checked, amount-validated, idempotent.
   * - Order details are read BEFORE capture so a foreign order is never captured.
   * - Same orderId replay → current state (200); different business/amount → 409.
   */
  async paypalCapture(orderId: string, caller?: PaymentCaller) {
    // Fast path: already processed (DB is the source of truth — survives Redis flush).
    const replay = await this.findMembershipReplay(orderId);
    if (replay) {
      return this.resolvePaypalReplay(replay, caller);
    }

    // Recurring subscriptions use PayPal's Subscriptions API (IDs start with
    // I-). Their activation is verified against the provider, not captured.
    const recurringMandate = await this.recurringService.findByProviderSubscription(orderId);
    if (recurringMandate) {
      let businessId = caller?.businessId;
      if (!businessId && caller?.userId) {
        businessId = await this.resolveBusinessId(caller.userId);
      }
      if (!businessId && caller?.role !== Role.ADMIN) {
        throw new ForbiddenException('A signed-in business is required to confirm this subscription.');
      }
      return this.recurringService.confirmPayPalSubscription(orderId, businessId);
    }

    const token = await this.getPayPalAccessToken();

    // Read-before-capture: verify ownership + amount without moving money.
    let order: any;
    try {
      const res = await axios.get(`${this.paypalBaseUrl}/v2/checkout/orders/${orderId}`, {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      order = res.data;
    } catch (err: any) {
      if (err?.response?.status === 404) {
        throw new BadRequestException(`PayPal order ${orderId} does not exist.`);
      }
      throw err;
    }

    const unit = order.purchase_units?.[0];
    const { businessId, level, tier, billing, paymentPlan, couponCode } = parseMembershipCustomId(unit?.custom_id || '');
    this.assertCaptureOwnership(businessId, caller, orderId);

    // Re-validate the approved amount against the server-side step price.
    let expectedGBP: number;
    let originalAmount: number;
    let discountAmount: number;
    let redemptionId: string | undefined;
    let reservation = couponCode
      ? await this.couponService.findReservationForPayment('paypal', orderId)
      : null;

    if (couponCode) {
      if (!caller?.userId) {
        throw new BadRequestException('A signed-in user is required to capture a coupon payment.');
      }
      if (reservation) {
        expectedGBP = Number(reservation.finalAmount);
        originalAmount = Number(reservation.originalAmount);
        discountAmount = Number(reservation.discountAmount);
        redemptionId = reservation.id;
      } else {
        const quote = await this.resolveMembershipQuote(
          level,
          tier,
          billing,
          paymentPlan,
          couponCode,
          caller.userId,
        );
        expectedGBP = quote.finalAmount;
        originalAmount = quote.originalAmount;
        discountAmount = quote.discountAmount;
        const reserved = await this.couponService.reserveForCharge({
          code: couponCode,
          userId: caller.userId,
          planId: quote.planId,
          planName: quote.planName,
          amount: quote.originalAmount,
          businessId,
          provider: 'paypal',
          providerPaymentId: orderId,
        });
        redemptionId = reserved.redemptionId;
        originalAmount = reserved.originalAmount;
        discountAmount = reserved.discountAmount;
      }
    } else {
      expectedGBP = await this.resolveChargePrice(level, tier, billing, paymentPlan);
      originalAmount = expectedGBP;
      discountAmount = 0;
    }

    const approvedValue = Number(unit?.amount?.value);
    const approvedCurrency = (unit?.amount?.currency_code || '').toUpperCase();
    if (approvedCurrency !== 'GBP' || !Number.isFinite(approvedValue) || Math.abs(approvedValue - expectedGBP) > 0.005) {
      this.logger.warn(
        `PayPal capture amount mismatch: order ${orderId} approved ${unit?.amount?.value} ${approvedCurrency}, expected ${expectedGBP.toFixed(2)} GBP`,
      );
      throw new BadRequestException('Approved amount does not match the plan price. Cannot activate subscription.');
    }

    const capture = await axios.post(
      `${this.paypalBaseUrl}/v2/checkout/orders/${orderId}/capture`,
      {},
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      },
    ).catch(async (err: any) => {
      // A retry after a crash lands here: money already moved, no ledger row
      // yet. The pre-capture GET above already verified ownership + amount,
      // so attempt activation directly instead of failing the customer.
      if (this.isAlreadyCapturedError(err)) {
        this.logger.warn(`PayPal order ${orderId} already captured upstream — activating from read data`);
        return { data: { purchase_units: [{ custom_id: unit?.custom_id }] } };
      }
      throw err;
    });

    const capturedUnit = capture.data.purchase_units?.[0];
    if (capturedUnit?.custom_id && capturedUnit.custom_id !== unit?.custom_id) {
      this.logger.warn(`PayPal capture metadata drift on order ${orderId} — refusing to activate.`);
      throw new BadRequestException('PayPal order metadata changed during capture. Cannot activate subscription.');
    }

    const membershipPayload = {
      level,
      tier,
      billing,
      paymentPlan,
      expectedGBP,
      ...(couponCode
        ? {
            couponCode,
            couponRedemptionId: redemptionId,
            originalAmount,
            discountAmount,
          }
        : {}),
    };
    const plan = normalizePaymentPlan(paymentPlan);
    let result: Awaited<ReturnType<PricingService['subscribeMembership']>>;
    try {
      result = await this.pricingService.subscribeMembership(businessId, level, tier, billing, {
        provider: 'paypal',
        providerPaymentId: orderId,
        ...(plan === MembershipPaymentPlan.full ? {} : { paymentPlan }),
        ...(couponCode
          ? {
              chargedAmount: approvedValue,
              couponCode,
              couponRedemptionId: redemptionId,
              originalAmount,
              discountAmount,
            }
          : {}),
      });
    } catch (dbErr) {
      await this.parkForReconcile('membership', orderId, businessId, membershipPayload, dbErr);
    }

    if (couponCode && !redemptionId) {
      await this.couponService
        .recordPaidRedemption({
          couponCode,
          userId: caller?.userId,
          businessId,
          originalAmount,
          discountAmount,
          finalAmount: approvedValue,
          provider: 'paypal',
          providerPaymentId: orderId,
        })
        .catch((err) =>
          this.logger.warn(
            `Failed to record paid coupon redemption for ${orderId}: ${
              err instanceof Error ? err.message : err
            }`,
          ),
        );
    }

    if (this.redis) {
      try {
        await this.redis.set(`paypal:captured:${orderId}`, true, 86400 * 7);
      } catch (err: any) {
        this.logger.warn(`Redis error flagging captured order ${orderId}: ${err.message}`);
      }
    }

    return result;
  }

  /** DB idempotency pre-check shared by membership capture paths. */
  private async findMembershipReplay(providerPaymentId: string) {
    return this.prisma.billingTransaction.findUnique({
      where: { providerPaymentId },
    });
  }

  /**
   * Resolve a replayed reference: same business → current state (200);
   * different business → 409 Conflict + security log (per Phase 2 decision).
   */
  private async resolvePaypalReplay(
    existing: { businessId: string; amount: number },
    caller: PaymentCaller | undefined,
  ) {
    const isOwner = !!caller && caller.businessId === existing.businessId;
    if (!isOwner && caller?.role !== Role.ADMIN) {
      this.logger.warn(
        `Payment replay conflict: processed reference for business ${existing.businessId} replayed by user ${caller?.userId ?? 'anonymous'}`,
      );
      throw new ConflictException('This payment has already been processed for a different business.');
    }
    const current = await this.prisma.businessProfile.findFirst({
      where: { id: existing.businessId, deletedAt: null },
    });
    return { ...(current ?? { id: existing.businessId }), replayed: true, price: existing.amount };
  }

  // ─── MCOM WALLET (Membership) ────────────────────────────────────────────────

  /**
   * Pay for a membership with the MCOM Wallet. The wallet is debited in MCOM
   * credits (FX-converted server-side) and the membership is activated
   * synchronously. The idempotency key is the payment reference, so retries
   * replay instead of charging twice. If activation fails after the debit the
   * credits are refunded with a deterministic key.
   */
  async membershipWalletPurchase(
    businessId: string,
    userId: string,
    level: string,
    tier: string,
    billing: 'monthly' | 'quarterly' | 'yearly',
    paymentPlan: string = 'full',
    couponCode?: string,
    idempotencyKey?: string,
    autoRenew = false,
  ) {
    if (!idempotencyKey || idempotencyKey.trim().length < 8) {
      throw new BadRequestException('A valid X-Idempotency-Key header is required.');
    }
    if (!userId) {
      throw new BadRequestException('A signed-in user is required to pay with the MCOM Wallet.');
    }
    const plan = normalizePaymentPlan(paymentPlan);
    if (autoRenew) {
      if (plan !== MembershipPaymentPlan.full) {
        throw new BadRequestException('Auto-renew is only available for full-term membership plans.');
      }
      if (couponCode) {
        throw new BadRequestException('Coupons cannot be combined with auto-renew yet.');
      }
    }

    const key = idempotencyKey.trim();
    const providerPaymentId = `wallet:${key}`;

    const existing = await this.findMembershipReplay(providerPaymentId);
    if (existing) {
      return this.resolvePaypalReplay(existing, { userId, businessId });
    }

    const quote = await this.resolveMembershipQuote(
      level,
      tier,
      billing,
      paymentPlan,
      couponCode,
      userId,
    );
    // The wallet is GBP, so the amount charged is the quoted GBP amount.
    const walletCredits = quote.finalAmount;
    if (walletCredits < 0) {
      throw new BadRequestException('This plan has no payable amount.');
    }
    const isFreeCheckout = walletCredits === 0;

    let redemptionId: string | undefined;
    if (couponCode) {
      const reservation = await this.couponService.reserveForCharge({
        code: couponCode,
        userId,
        planId: quote.planId,
        planName: quote.planName,
        amount: quote.originalAmount,
        businessId,
        provider: 'wallet',
        providerPaymentId,
      });
      redemptionId = reservation.redemptionId;
    }

    let walletReceipt: Awaited<ReturnType<WalletService['debitWallet']>> | null =
      null;
    if (!isFreeCheckout) {
      try {
        walletReceipt = await this.walletService.debitWallet(
          MCOM_WALLET_PARTNER as any,
          {
            userId,
            amount: walletCredits,
            category: 'SUBSCRIPTION' as any,
            description: `MCOM Membership — ${quote.planName} (${quote.tier}, ${billing})`,
            reference: providerPaymentId,
            metadata: {
              level,
              tier,
              billing,
              paymentPlan,
              businessId,
              couponCode: couponCode ?? null,
              providerPaymentId,
            },
          } as any,
          `membership:${key}`,
        );
      } catch (err) {
        if (redemptionId) {
          await this.couponService.releaseReservation(redemptionId).catch(() => undefined);
        }
        throw err;
      }
    }

    try {
      const result = await this.pricingService.subscribeMembership(
        businessId,
        level,
        tier,
        billing,
        {
          provider: 'wallet',
          providerPaymentId,
          chargedAmount: quote.finalAmount,
          ...(plan === MembershipPaymentPlan.full ? {} : { paymentPlan }),
          ...(couponCode
            ? {
                couponCode,
                couponRedemptionId: redemptionId,
                originalAmount: quote.originalAmount,
                discountAmount: quote.discountAmount,
              }
            : {}),
        },
      );

      let autoRenewEnabled = false;
      if (autoRenew) {
        try {
          await this.recurringService.enableWalletAutoRenew(businessId, userId, {
            scope: RecurringScope.MEMBERSHIP,
            billingCycle: billing,
          });
          autoRenewEnabled = true;
        } catch (err) {
          this.logger.warn(
            `Wallet membership ${providerPaymentId} paid but auto-renew mandate failed for ${businessId}: ${
              err instanceof Error ? err.message : err
            }`,
          );
        }
      }

      return {
        ...result,
        pricing: {
          originalAmount: quote.originalAmount,
          discountAmount: quote.discountAmount,
          finalAmount: quote.finalAmount,
          currency: 'GBP' as const,
          walletDebited: walletReceipt?.amount ?? 0,
          walletCurrency: walletReceipt?.currency ?? 'GBP',
          walletTransactionId: walletReceipt?.transactionId ?? null,
          autoRenew: autoRenewEnabled,
        },
      };
    } catch (err) {
      // The wallet was already debited but activation failed. Refund with a
      // deterministic key so retries cannot double-refund.
      if (walletReceipt) {
        await this.walletService
          .creditWallet(
            MCOM_WALLET_PARTNER as any,
            {
              userId,
              amount: walletReceipt.amount,
              category: 'REFUND' as any,
              description: `Refund — MCOM Membership ${quote.planName}`,
              reference: providerPaymentId,
              metadata: {
                level,
                tier,
                billing,
                businessId,
                providerPaymentId,
                reason: 'membership_activation_failed',
              },
            } as any,
            `membership-refund:${key}`,
          )
          .catch((refundErr: any) => {
            this.logger.error(
              `Wallet refund failed for ${providerPaymentId}: ${refundErr?.message ?? refundErr}`,
            );
          });
      }
      if (redemptionId) {
        await this.couponService.releaseReservation(redemptionId).catch(() => undefined);
      }
      throw err;
    }
  }

  // ─── ACCESS PASS PURCHASES ──────────────────────────────────────────────────

  /**
   * Stops an active membership immediately when the buyer explicitly chooses to
   * switch to an access pass. Cancels the provider mandate (best effort) and
   * marks the membership inactive so entitlement resolution falls through to
   * the newly provisioned access pass.
   */
  private async stopActiveMembershipForAccessPass(businessId: string): Promise<void> {
    const business = await this.prisma.businessProfile.findUnique({
      where: { id: businessId },
      select: {
        membershipRecurringId: true,
        membershipStatus: true,
        membershipPlanName: true,
        membershipExpiresAt: true,
      },
    });
    if (!business) return;

    const status = String(business.membershipStatus || '').toLowerCase();
    const isActive =
      ['active', 'trial', 'past_due'].includes(status) &&
      Boolean(business.membershipPlanName) &&
      (!business.membershipExpiresAt ||
        new Date(business.membershipExpiresAt).getTime() > Date.now());
    if (!isActive) return;

    if (business.membershipRecurringId) {
      try {
        await this.recurringService.cancel(
          business.membershipRecurringId,
          businessId,
          true,
          true,
        );
      } catch (err) {
        this.logger.warn(
          `Could not cancel membership mandate ${business.membershipRecurringId} for business ${businessId}: ${
            err instanceof Error ? err.message : err
          }`,
        );
      }
    }

    await this.prisma.businessProfile.updateMany({
      where: { id: businessId },
      data: { membershipStatus: MembershipStatus.inactive },
    });
  }

  async accessStripeInitiate(
    businessId: string,
    accessPlanId: string,
    couponCode?: string,
    userId?: string,
    purchaseMode: 'SELF' | 'GIFT' | 'CODE' = 'SELF',
    recipientEmail?: string,
    entitlementChoice?: AccessEntitlementChoice,
  ) {
    if (!this.stripe) {
      throw new InternalServerErrorException('Stripe is not configured on this server.');
    }
    const mode = purchaseMode ?? 'SELF';

    if (mode !== 'SELF') {
      if (couponCode) {
        throw new BadRequestException('Coupons cannot be used when buying a gift or access code.');
      }
      if (mode === 'GIFT' && !recipientEmail?.trim()) {
        throw new BadRequestException('A recipient email is required for a gifted access pass.');
      }

      const quote = await this.accessService.resolveQuote(accessPlanId);
      const pending = await this.accessService.createPendingAccessCode({
        businessId,
        userId,
        accessPlanId: quote.accessPlan.id,
        mode,
        recipientEmail,
        amount: quote.finalAmount,
        currency: quote.currency,
        provider: 'stripe',
      });

      try {
        const paymentIntent = await this.stripe.paymentIntents.create({
          amount: Math.round(quote.finalAmount * 100),
          currency: 'gbp',
          automatic_payment_methods: { enabled: true },
          metadata: {
            kind: 'access',
            businessId,
            accessPlanId: quote.accessPlan.id,
            purchaseMode: mode,
            accessPassCodeId: pending.code.id,
          },
          description: `MCOM Access Pass ${mode === 'GIFT' ? 'gift' : 'code'} — ${quote.accessPlan.name}`,
        });

        await this.accessService.attachProviderPaymentToCode(pending.code.id, paymentIntent.id);

        return {
          clientSecret: paymentIntent.client_secret,
          type: 'payment',
          purchaseMode: mode,
          pricing: {
            originalAmount: quote.originalAmount,
            discountAmount: quote.discountAmount,
            finalAmount: quote.finalAmount,
            couponCode: null,
            currency: quote.currency,
            walletCredits: quote.walletCredits,
            walletCurrency: quote.walletCurrency,
          },
        };
      } catch (err) {
        await this.accessService.cancelPendingAccessCode(pending.code.id);
        throw err;
      }
    }

    if (couponCode && !userId) {
      throw new BadRequestException('A signed-in user is required to use a coupon.');
    }

    const quote = await this.accessService.resolveQuote(accessPlanId, couponCode, userId);
    if (quote.finalAmount === 0) {
      throw new BadRequestException(
        'This coupon covers the full amount. Choose MCOM Wallet to activate it for £0.',
      );
    }
    const paymentIntent = await this.stripe.paymentIntents.create({
      amount: Math.round(quote.finalAmount * 100),
      currency: 'gbp',
      automatic_payment_methods: { enabled: true },
      metadata: {
        kind: 'access',
        businessId,
        accessPlanId: quote.accessPlan.id,
        purchaseMode: 'SELF',
        planName: quote.accessPlan.name,
        ...(entitlementChoice ? { entitlementChoice } : {}),
        ...(quote.coupon
          ? {
              couponId: quote.coupon.id,
              couponCode: quote.coupon.code,
              originalAmountPence: String(Math.round(quote.originalAmount * 100)),
              discountPence: String(Math.round(quote.discountAmount * 100)),
              expectedAmountPence: String(Math.round(quote.finalAmount * 100)),
            }
          : {}),
      },
      description: `MCOM Access Pass — ${quote.accessPlan.name} (${quote.accessPlan.durationDays} days)${
        quote.coupon ? ` · coupon ${quote.coupon.code}` : ''
      }`,
    });

    if (quote.coupon) {
      await this.couponService.reserveForCharge({
        code: quote.coupon.code,
        userId: userId!,
        planId: quote.accessPlan.id,
        planName: quote.accessPlan.name,
        amount: quote.originalAmount,
        businessId,
        provider: 'stripe',
        providerPaymentId: paymentIntent.id,
        productType: CouponProductType.ACCESS,
      });
    }

    return {
      clientSecret: paymentIntent.client_secret,
      type: 'payment',
      purchaseMode: 'SELF',
      pricing: {
        originalAmount: quote.originalAmount,
        discountAmount: quote.discountAmount,
        finalAmount: quote.finalAmount,
        couponCode: quote.coupon?.code ?? null,
        currency: quote.currency,
        walletCredits: quote.walletCredits,
        walletCurrency: quote.walletCurrency,
      },
    };
  }

  async accessStripeConfirm(
    businessId: string,
    accessPlanId: string,
    paymentIntentId: string,
    caller?: PaymentCaller,
  ) {
    if (!this.stripe) {
      throw new InternalServerErrorException('Stripe is not configured.');
    }

    const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
    if (intent.status !== 'succeeded') {
      throw new BadRequestException(`Payment not completed. Status: ${intent.status}`);
    }
    if (intent.metadata?.kind !== 'access') {
      throw new BadRequestException('This payment is not an access pass payment.');
    }
    if (intent.metadata?.businessId && intent.metadata.businessId !== businessId) {
      this.logger.warn(
        `Stripe access confirm forbidden: intent ${paymentIntentId} belongs to business ${intent.metadata.businessId}, confirm attempted for ${businessId}`,
      );
      throw new ForbiddenException('This payment belongs to a different business.');
    }
    if (!intent.metadata?.businessId) {
      throw new BadRequestException('Payment is missing business metadata.');
    }
    if (caller) {
      this.assertCaptureOwnership(businessId, caller, paymentIntentId);
    }

    const meta = intent.metadata ?? {};
    const entitlementChoice: AccessEntitlementChoice | undefined =
      meta.entitlementChoice === 'access_pass' || meta.entitlementChoice === 'membership'
        ? meta.entitlementChoice
        : undefined;
    const effectiveAccessPlanId = meta.accessPlanId || accessPlanId;
    if (!effectiveAccessPlanId) {
      throw new BadRequestException('Payment is missing access plan metadata.');
    }

    if (meta.accessPassCodeId) {
      const code = await this.accessService.getAccessCode(meta.accessPassCodeId);
      if (code.purchaserBusinessId !== businessId) {
        throw new ForbiddenException('This payment belongs to a different business.');
      }
      if (code.providerPaymentId && code.providerPaymentId !== paymentIntentId) {
        throw new ConflictException('This access pass code payment has already been processed.');
      }
      if (
        intent.currency?.toLowerCase() !== 'gbp' ||
        intent.amount !== Math.round(Number(code.amount) * 100)
      ) {
        throw new BadRequestException('Paid amount does not match the access pass price.');
      }
      return this.accessService.completeAccessCode(code.id, {
        provider: 'stripe',
        providerPaymentId: paymentIntentId,
      });
    }

    const couponCode = meta.couponCode?.toUpperCase();
    const reservation = couponCode
      ? await this.couponService.findReservationForPayment('stripe', paymentIntentId)
      : null;

    let expectedGBP: number;
    let originalAmount = Number(meta.originalAmountPence) / 100;
    let discountAmount = Number(meta.discountPence) / 100;
    let redemptionId: string | undefined = reservation?.id;

    if (reservation) {
      expectedGBP = Number(reservation.finalAmount);
      originalAmount = Number(reservation.originalAmount);
      discountAmount = Number(reservation.discountAmount);
    } else if (couponCode && caller?.userId) {
      const quote = await this.accessService.resolveQuote(
        effectiveAccessPlanId,
        couponCode,
        caller.userId,
      );
      expectedGBP = quote.finalAmount;
      originalAmount = quote.originalAmount;
      discountAmount = quote.discountAmount;
      const fresh = await this.couponService.reserveForCharge({
        code: couponCode,
        userId: caller.userId,
        planId: quote.accessPlan.id,
        planName: quote.accessPlan.name,
        amount: quote.originalAmount,
        businessId,
        provider: 'stripe',
        providerPaymentId: paymentIntentId,
        productType: CouponProductType.ACCESS,
      });
      redemptionId = fresh.redemptionId;
    } else {
      const quote = await this.accessService.resolveQuote(effectiveAccessPlanId);
      expectedGBP = quote.finalAmount;
      originalAmount = quote.originalAmount;
      discountAmount = quote.discountAmount;
    }

    if (intent.currency?.toLowerCase() !== 'gbp' || intent.amount !== Math.round(expectedGBP * 100)) {
      this.logger.warn(
        `Stripe access confirm amount mismatch: intent ${paymentIntentId} is ${intent.amount} ${intent.currency}, expected ${Math.round(expectedGBP * 100)} gbp`,
      );
      throw new BadRequestException('Paid amount does not match the access pass price.');
    }

    const chargedAmount = intent.amount / 100;
    const result = await this.accessService.activateAccess(businessId, effectiveAccessPlanId, {
      provider: 'stripe',
      providerPaymentId: paymentIntentId,
      userId: caller?.userId,
      chargedAmount,
      originalAmount,
      discountAmount,
      couponCode,
      couponRedemptionId: redemptionId,
      entitlementChoice,
    });

    if (entitlementChoice === 'access_pass') {
      try {
        await this.stopActiveMembershipForAccessPass(businessId);
      } catch (err) {
        this.logger.warn(
          `Access pass activated for ${businessId} but membership stop failed: ${
            err instanceof Error ? err.message : err
          }`,
        );
      }
    }

    if (couponCode && !redemptionId) {
      await this.couponService
        .recordPaidRedemption({
          couponCode,
          userId: caller?.userId,
          businessId,
          productType: CouponProductType.ACCESS,
          accessPlanId: effectiveAccessPlanId,
          accessPlanName: meta.planName ?? undefined,
          originalAmount,
          discountAmount,
          finalAmount: chargedAmount,
          provider: 'stripe',
          providerPaymentId: paymentIntentId,
        })
        .catch((err) =>
          this.logger.warn(
            `Failed to record paid access coupon redemption for ${paymentIntentId}: ${
              err instanceof Error ? err.message : err
            }`,
          ),
        );
    }

    return result;
  }

  async accessPaypalInitiate(
    businessId: string,
    accessPlanId: string,
    returnUrl: string,
    cancelUrl: string,
    couponCode?: string,
    userId?: string,
    purchaseMode: 'SELF' | 'GIFT' | 'CODE' = 'SELF',
    recipientEmail?: string,
    entitlementChoice?: AccessEntitlementChoice,
  ) {
    const mode = purchaseMode ?? 'SELF';
    const token = await this.getPayPalAccessToken();

    if (mode !== 'SELF') {
      if (couponCode) {
        throw new BadRequestException('Coupons cannot be used when buying a gift or access code.');
      }
      if (mode === 'GIFT' && !recipientEmail?.trim()) {
        throw new BadRequestException('A recipient email is required for a gifted access pass.');
      }

      const quote = await this.accessService.resolveQuote(accessPlanId);
      const pending = await this.accessService.createPendingAccessCode({
        businessId,
        userId,
        accessPlanId: quote.accessPlan.id,
        mode,
        recipientEmail,
        amount: quote.finalAmount,
        currency: quote.currency,
        provider: 'paypal',
      });
      const customId = `ACCESS_GIFT|${businessId}|${quote.accessPlan.id}|${pending.code.id}`;

      try {
        const order = await axios.post(
          `${this.paypalBaseUrl}/v2/checkout/orders`,
          {
            intent: 'CAPTURE',
            purchase_units: [
              {
                amount: {
                  currency_code: 'GBP',
                  value: quote.finalAmount.toFixed(2),
                },
                description: `MCOM Access Pass ${mode === 'GIFT' ? 'gift' : 'code'} — ${quote.accessPlan.name}`,
                custom_id: customId,
              },
            ],
            application_context: {
              return_url: returnUrl,
              cancel_url: cancelUrl,
              brand_name: 'MCOM Solutions',
              landing_page: 'BILLING',
              user_action: 'PAY_NOW',
            },
          },
          {
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          },
        );

        await this.accessService.attachProviderPaymentToCode(pending.code.id, order.data.id);
        const approveLink = order.data.links?.find((l: any) => l.rel === 'approve')?.href;
        return {
          orderId: order.data.id,
          approvalUrl: approveLink,
          purchaseMode: mode,
          pricing: {
            originalAmount: quote.originalAmount,
            discountAmount: quote.discountAmount,
            finalAmount: quote.finalAmount,
            couponCode: null,
            currency: quote.currency,
            walletCredits: quote.walletCredits,
            walletCurrency: quote.walletCurrency,
          },
        };
      } catch (err) {
        await this.accessService.cancelPendingAccessCode(pending.code.id);
        throw err;
      }
    }

    if (couponCode && !userId) {
      throw new BadRequestException('A signed-in user is required to use a coupon.');
    }
    const quote = await this.accessService.resolveQuote(accessPlanId, couponCode, userId);
    if (quote.finalAmount === 0) {
      throw new BadRequestException(
        'This coupon covers the full amount. Choose MCOM Wallet to activate it for £0.',
      );
    }

    const customIdParts = ['ACCESS', businessId, quote.accessPlan.id];
    if (quote.coupon || entitlementChoice) {
      customIdParts.push(quote.coupon?.code ?? '');
    }
    if (entitlementChoice) customIdParts.push(entitlementChoice);
    const customId = customIdParts.join('|');

    const order = await axios.post(
      `${this.paypalBaseUrl}/v2/checkout/orders`,
      {
        intent: 'CAPTURE',
        purchase_units: [
          {
            amount: {
              currency_code: 'GBP',
              value: quote.finalAmount.toFixed(2),
            },
            description: `MCOM Access Pass — ${quote.accessPlan.name} (${quote.accessPlan.durationDays} days)${
              quote.coupon ? ` · coupon ${quote.coupon.code}` : ''
            }`,
            custom_id: customId,
          },
        ],
        application_context: {
          return_url: returnUrl,
          cancel_url: cancelUrl,
          brand_name: 'MCOM Solutions',
          landing_page: 'BILLING',
          user_action: 'PAY_NOW',
        },
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      },
    );

    if (quote.coupon) {
      await this.couponService.reserveForCharge({
        code: quote.coupon.code,
        userId: userId!,
        planId: quote.accessPlan.id,
        planName: quote.accessPlan.name,
        amount: quote.originalAmount,
        businessId,
        provider: 'paypal',
        providerPaymentId: order.data.id,
        productType: CouponProductType.ACCESS,
      });
    }

    const approveLink = order.data.links?.find((l: any) => l.rel === 'approve')?.href;
    return {
      orderId: order.data.id,
      approvalUrl: approveLink,
      purchaseMode: 'SELF',
      pricing: {
        originalAmount: quote.originalAmount,
        discountAmount: quote.discountAmount,
        finalAmount: quote.finalAmount,
        couponCode: quote.coupon?.code ?? null,
        currency: quote.currency,
        walletCredits: quote.walletCredits,
        walletCurrency: quote.walletCurrency,
      },
    };
  }

  async accessPaypalCapture(orderId: string, caller?: PaymentCaller) {
    const existingPurchase = await this.prisma.accessPurchase.findUnique({
      where: { providerPaymentId: orderId },
    });
    if (existingPurchase) {
      this.assertCaptureOwnership(existingPurchase.businessId, caller, orderId);
      return this.accessService.activateAccess(
        existingPurchase.businessId,
        existingPurchase.accessPlanId,
        {
          provider: 'paypal',
          providerPaymentId: orderId,
          chargedAmount: existingPurchase.amount,
        },
      );
    }

    const token = await this.getPayPalAccessToken();
    let order: any;
    try {
      const res = await axios.get(`${this.paypalBaseUrl}/v2/checkout/orders/${orderId}`, {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      order = res.data;
    } catch (err: any) {
      if (err?.response?.status === 404) {
        throw new BadRequestException(`PayPal order ${orderId} does not exist.`);
      }
      throw err;
    }

    const unit = order.purchase_units?.[0];
    const {
      kind,
      businessId,
      accessPlanId,
      couponCode,
      accessPassCodeId,
      entitlementChoice,
    } = parseAccessCustomId(unit?.custom_id || '');
    this.assertCaptureOwnership(businessId, caller, orderId);

    if (kind === 'ACCESS_GIFT') {
      if (!accessPassCodeId) {
        throw new BadRequestException('PayPal order metadata is missing the access pass code.');
      }
      const code = await this.accessService.getAccessCode(accessPassCodeId);
      if (code.purchaserBusinessId !== businessId) {
        throw new ForbiddenException('This payment belongs to a different business.');
      }
      if (code.providerPaymentId && code.providerPaymentId !== orderId) {
        throw new ConflictException('This access pass code payment has already been processed.');
      }

      const approvedValue = Number(unit?.amount?.value);
      const approvedCurrency = (unit?.amount?.currency_code || '').toUpperCase();
      if (
        approvedCurrency !== 'GBP' ||
        !Number.isFinite(approvedValue) ||
        Math.abs(approvedValue - Number(code.amount)) > 0.005
      ) {
        this.logger.warn(
          `PayPal access code capture amount mismatch: order ${orderId} approved ${unit?.amount?.value} ${approvedCurrency}, expected ${Number(code.amount).toFixed(2)} GBP`,
        );
        throw new BadRequestException('Approved amount does not match the access pass price.');
      }

      const codeCapture = await axios
        .post(
          `${this.paypalBaseUrl}/v2/checkout/orders/${orderId}/capture`,
          {},
          {
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          },
        )
        .catch(async (err: any) => {
          if (this.isAlreadyCapturedError(err)) {
            this.logger.warn(
              `PayPal access code order ${orderId} already captured upstream — completing from read data`,
            );
            return { data: { purchase_units: [{ custom_id: unit?.custom_id }] } };
          }
          throw err;
        });

      const capturedCodeUnit = codeCapture.data.purchase_units?.[0];
      if (capturedCodeUnit?.custom_id && capturedCodeUnit.custom_id !== unit?.custom_id) {
        this.logger.warn(
          `PayPal access code capture metadata drift on order ${orderId} — refusing to complete.`,
        );
        throw new BadRequestException('PayPal order metadata changed during capture.');
      }

      try {
        return await this.accessService.completeAccessCode(code.id, {
          provider: 'paypal',
          providerPaymentId: orderId,
        });
      } catch (dbErr) {
        await this.parkForReconcile(
          'access',
          orderId,
          businessId,
          { accessPassCodeId: code.id },
          dbErr,
        );
      }
    }

    const reservation = couponCode
      ? await this.couponService.findReservationForPayment('paypal', orderId)
      : null;

    let expectedGBP: number;
    let originalAmount: number;
    let discountAmount: number;
    let redemptionId: string | undefined = reservation?.id;

    if (reservation) {
      expectedGBP = Number(reservation.finalAmount);
      originalAmount = Number(reservation.originalAmount);
      discountAmount = Number(reservation.discountAmount);
    } else if (couponCode && caller?.userId) {
      const quote = await this.accessService.resolveQuote(accessPlanId, couponCode, caller.userId);
      expectedGBP = quote.finalAmount;
      originalAmount = quote.originalAmount;
      discountAmount = quote.discountAmount;
      const fresh = await this.couponService.reserveForCharge({
        code: couponCode,
        userId: caller.userId,
        planId: quote.accessPlan.id,
        planName: quote.accessPlan.name,
        amount: quote.originalAmount,
        businessId,
        provider: 'paypal',
        providerPaymentId: orderId,
        productType: CouponProductType.ACCESS,
      });
      redemptionId = fresh.redemptionId;
    } else {
      const quote = await this.accessService.resolveQuote(accessPlanId);
      expectedGBP = quote.finalAmount;
      originalAmount = quote.originalAmount;
      discountAmount = quote.discountAmount;
    }

    const approvedValue = Number(unit?.amount?.value);
    const approvedCurrency = (unit?.amount?.currency_code || '').toUpperCase();
    if (
      approvedCurrency !== 'GBP' ||
      !Number.isFinite(approvedValue) ||
      Math.abs(approvedValue - expectedGBP) > 0.005
    ) {
      this.logger.warn(
        `PayPal access capture amount mismatch: order ${orderId} approved ${unit?.amount?.value} ${approvedCurrency}, expected ${expectedGBP.toFixed(2)} GBP`,
      );
      throw new BadRequestException('Approved amount does not match the access pass price.');
    }

    const capture = await axios
      .post(
        `${this.paypalBaseUrl}/v2/checkout/orders/${orderId}/capture`,
        {},
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        },
      )
      .catch(async (err: any) => {
        if (this.isAlreadyCapturedError(err)) {
          this.logger.warn(
            `PayPal access order ${orderId} already captured upstream — activating from read data`,
          );
          return { data: { purchase_units: [{ custom_id: unit?.custom_id }] } };
        }
        throw err;
      });

    const capturedUnit = capture.data.purchase_units?.[0];
    if (capturedUnit?.custom_id && capturedUnit.custom_id !== unit?.custom_id) {
      this.logger.warn(`PayPal access capture metadata drift on order ${orderId} — refusing to activate.`);
      throw new BadRequestException('PayPal order metadata changed during capture.');
    }

    const payload = {
      accessPlanId,
      expectedGBP,
      ...(entitlementChoice ? { entitlementChoice } : {}),
      ...(couponCode
        ? {
            couponCode,
            couponRedemptionId: redemptionId,
            originalAmount,
            discountAmount,
          }
        : {}),
    };

    let result: Awaited<ReturnType<AccessService['activateAccess']>>;
    try {
      result = await this.accessService.activateAccess(businessId, accessPlanId, {
        provider: 'paypal',
        providerPaymentId: orderId,
        userId: caller?.userId,
        chargedAmount: approvedValue,
        originalAmount,
        discountAmount,
        couponCode,
        couponRedemptionId: redemptionId,
        entitlementChoice,
      });

      if (entitlementChoice === 'access_pass') {
        try {
          await this.stopActiveMembershipForAccessPass(businessId);
        } catch (err) {
          this.logger.warn(
            `Access pass activated for ${businessId} but membership stop failed: ${
              err instanceof Error ? err.message : err
            }`,
          );
        }
      }
    } catch (dbErr) {
      await this.parkForReconcile('access', orderId, businessId, payload, dbErr);
    }

    if (couponCode && !redemptionId) {
      await this.couponService
        .recordPaidRedemption({
          couponCode,
          userId: caller?.userId,
          businessId,
          productType: CouponProductType.ACCESS,
          accessPlanId,
          originalAmount,
          discountAmount,
          finalAmount: approvedValue,
          provider: 'paypal',
          providerPaymentId: orderId,
        })
        .catch((err) =>
          this.logger.warn(
            `Failed to record paid access coupon redemption for ${orderId}: ${
              err instanceof Error ? err.message : err
            }`,
          ),
        );
    }

    if (this.redis) {
      try {
        await this.redis.set(`paypal:captured:${orderId}`, true, 86400 * 7);
      } catch (err: any) {
        this.logger.warn(`Redis error flagging captured order ${orderId}: ${err.message}`);
      }
    }

    return result;
  }

  async accessWalletPurchase(
    businessId: string,
    userId: string,
    accessPlanId: string,
    couponCode: string | undefined,
    idempotencyKey: string,
    purchaseMode: 'SELF' | 'GIFT' | 'CODE' = 'SELF',
    recipientEmail?: string,
    entitlementChoice?: AccessEntitlementChoice,
  ) {
    const mode = purchaseMode ?? 'SELF';
    if (mode !== 'SELF') {
      if (couponCode) {
        throw new BadRequestException('Coupons cannot be used when buying a gift or access code.');
      }
      if (mode === 'GIFT' && !recipientEmail?.trim()) {
        throw new BadRequestException('A recipient email is required for a gifted access pass.');
      }
      return this.accessService.purchaseAccessCodeWithWallet(
        businessId,
        userId,
        accessPlanId,
        mode,
        recipientEmail,
        idempotencyKey,
      );
    }

    const purchase = await this.accessService.purchaseWithWallet(
      businessId,
      userId,
      accessPlanId,
      couponCode,
      idempotencyKey,
      entitlementChoice,
    );

    if (entitlementChoice === 'access_pass') {
      try {
        await this.stopActiveMembershipForAccessPass(businessId);
      } catch (err) {
        this.logger.warn(
          `Access pass activated for ${businessId} but membership stop failed: ${
            err instanceof Error ? err.message : err
          }`,
        );
      }
    }

    return purchase;
  }

  // ─── PLATFORM PLAN PURCHASES ──────────────────────────────────────────────────

  private resolvePlatformPlanPrice(
    monthlyPrice?: any,
    quarterlyPrice?: any,
    annualPrice?: any,
    billingCycle: string = 'monthly',
  ): number {
    let price: any = 0;
    switch (billingCycle) {
      case 'monthly':
        price = monthlyPrice ?? 0;
        break;
      case 'quarterly':
        price = quarterlyPrice ?? 0;
        break;
      case 'annual':
        price = annualPrice ?? 0;
        break;
      default:
        price = monthlyPrice ?? 0;
        break;
    }
    return typeof price === 'string' ? parseFloat(price) : Number(price);
  }

  private calculateExpiry(billingCycle: string): Date {
    const now = new Date();
    switch (billingCycle) {
      case 'monthly':
        now.setMonth(now.getMonth() + 1);
        break;
      case 'quarterly':
        now.setMonth(now.getMonth() + 3);
        break;
      case 'annual':
        now.setFullYear(now.getFullYear() + 1);
        break;
    }
    return now;
  }

  private async resolveBusinessId(userId: string): Promise<string> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        businessProfile: { select: { id: true, deletedAt: true } },
      },
    });
    if (!user) {
      throw new UnauthorizedException('Session expired. Please log in again.');
    }
    if (!user.businessProfile?.id || user.businessProfile.deletedAt) {
      throw new UnprocessableEntityException('Business profile is required before initiating payments.');
    }
    return user.businessProfile.id;
  }

  private validatePlatformPlan(plan: any, platform: string) {
    if (!plan || typeof plan !== 'object' || !plan.id || !plan.name) {
      throw new BadGatewayException(
        `Received invalid plan details from ${platform}. Missing required plan information.`,
      );
    }
  }

  async platformStripeInitiate(
    userId: string,
    platform: string,
    externalPlanId: string,
    billingCycle: string,
    returnUrl?: string,
    cancelUrl?: string,
    autoRenew = false,
  ) {
    if (!this.stripe) {
      throw new InternalServerErrorException('Stripe is not configured on this server.');
    }

    const businessId = await this.resolveBusinessId(userId);
    const plan = await this.connectorsService.getPlanById(platform, externalPlanId);
    this.validatePlatformPlan(plan, platform);
    // Phase 2: trials removed — TRIAL plans cannot be purchased.
    if (plan.type === 'TRIAL') {
      throw new BadRequestException('Trial plans are no longer supported. Please choose a paid plan.');
    }
    const amountGBP = this.resolvePlatformPlanPrice(plan.monthlyPrice, plan.quarterlyPrice, plan.annualPrice, billingCycle);
    if (!Number.isFinite(amountGBP) || amountGBP <= 0) {
      throw new BadRequestException('This plan has no chargeable price. Cannot initiate payment.');
    }

    if (autoRenew) {
      const stripePriceId =
        billingCycle === 'monthly'
          ? plan.stripeMonthlyPriceId
          : billingCycle === 'quarterly'
            ? plan.stripeQuarterlyPriceId
            : plan.stripeAnnualPriceId;
      const result = await this.recurringService.createPlatformStripeSubscription({
        businessId,
        userId,
        platform,
        externalPlanId,
        planName: plan.name,
        amount: amountGBP,
        billingCycle,
        stripePriceId,
      });
      if (!result.clientSecret) {
        throw new BadGatewayException('Stripe did not return a payment secret for this subscription.');
      }
      return {
        clientSecret: result.clientSecret,
        type: 'subscription',
        subscriptionId: result.subscriptionId,
        plan,
      };
    }

    const amountPence = Math.round(amountGBP * 100);
    const paymentIntent = await this.stripe.paymentIntents.create({
      amount: amountPence,
      currency: 'gbp',
      automatic_payment_methods: { enabled: true },
      metadata: { businessId, platform, externalPlanId, billingCycle, planType: plan.type || 'STANDARD' },
      description: `MCOM ${platform} — ${plan.name} (${billingCycle})`,
    });

    return { clientSecret: paymentIntent.client_secret, type: 'payment', plan };
  }

  async platformStripeConfirm(
    userId: string,
    platform: string,
    externalPlanId: string,
    billingCycle: string,
    intentId: string,
    caller?: PaymentCaller,
  ) {
    if (!this.stripe) {
      throw new InternalServerErrorException('Stripe is not configured.');
    }

    if (!intentId) {
      throw new BadRequestException('paymentIntentId or setupIntentId is required.');
    }

    // Recurring opt-in: first invoice PaymentIntent is linked to a mandate.
    const recurring = await this.recurringService.findByPaymentIntent(intentId);
    if (recurring) {
      const businessId = await this.resolveBusinessId(userId);
      if (caller) this.assertCaptureOwnership(businessId, caller, intentId);
      return this.recurringService.confirmStripeSubscription(intentId, businessId, {
        scope: RecurringScope.PLATFORM,
        platform,
        externalPlanId,
      });
    }

    const businessId = await this.resolveBusinessId(userId);
    const plan = await this.connectorsService.getPlanById(platform, externalPlanId);
    this.validatePlatformPlan(plan, platform);
    // Phase 2: trials removed.
    if (plan.type === 'TRIAL') {
      throw new BadRequestException('Trial plans are no longer supported. Please choose a paid plan.');
    }
    const amountGBP = this.resolvePlatformPlanPrice(plan.monthlyPrice, plan.quarterlyPrice, plan.annualPrice, billingCycle);
    if (!Number.isFinite(amountGBP) || amountGBP <= 0) {
      throw new BadRequestException('This plan has no chargeable price. Cannot activate.');
    }

    // Verify SetupIntent or PaymentIntent depending on ID format
    if (intentId.startsWith('seti_')) {
      const setupIntent = await this.stripe.setupIntents.retrieve(intentId);
      if (setupIntent.status !== 'succeeded') {
        throw new BadRequestException(`Card setup not completed. Status: ${setupIntent.status}`);
      }
    } else {
      const intent = await this.stripe.paymentIntents.retrieve(intentId);
      if (intent.status !== 'succeeded') {
        throw new BadRequestException(`Payment not completed. Status: ${intent.status}`);
      }
      // Phase 2: bind the intent to this business + expected amount.
      if (intent.metadata?.businessId && intent.metadata.businessId !== businessId) {
        this.logger.warn(
          `Platform Stripe confirm forbidden: intent ${intentId} belongs to business ${intent.metadata.businessId}, confirm attempted for ${businessId}`,
        );
        throw new ForbiddenException('This payment belongs to a different business.');
      }
      const expectedPence = Math.round(amountGBP * 100);
      if (intent.currency?.toLowerCase() !== 'gbp' || intent.amount !== expectedPence) {
        this.logger.warn(
          `Platform Stripe confirm amount mismatch: intent ${intentId} is ${intent.amount} ${intent.currency}, expected ${expectedPence} gbp`,
        );
        throw new BadRequestException('Paid amount does not match the plan price. Cannot activate.');
      }
    }
    if (caller) {
      this.assertCaptureOwnership(businessId, caller, intentId);
    }

    return this.activatePlatformPackage({
      businessId,
      platform,
      externalPlanId,
      plan,
      billingCycle,
      amountGBP,
      provider: 'stripe',
      providerPaymentId: intentId,
      userId,
    });
  }

  async platformPaypalInitiate(
    userId: string,
    platform: string,
    externalPlanId: string,
    billingCycle: string,
    returnUrl: string,
    cancelUrl: string,
    autoRenew = false,
  ) {
    const token = await this.getPayPalAccessToken();
    const businessId = await this.resolveBusinessId(userId);
    const plan = await this.connectorsService.getPlanById(platform, externalPlanId);
    this.validatePlatformPlan(plan, platform);
    // Phase 2: trials removed.
    if (plan.type === 'TRIAL') {
      throw new BadRequestException('Trial plans are no longer supported. Please choose a paid plan.');
    }
    const amountGBP = this.resolvePlatformPlanPrice(plan.monthlyPrice, plan.quarterlyPrice, plan.annualPrice, billingCycle);
    if (!Number.isFinite(amountGBP) || amountGBP <= 0) {
      throw new BadRequestException('This plan has no chargeable price. Cannot initiate payment.');
    }
    const finalAmount = amountGBP;

    if (autoRenew) {
      const paypalPlanId =
        billingCycle === 'monthly'
          ? plan.paypalMonthlyPlanId
          : billingCycle === 'quarterly'
            ? plan.paypalQuarterlyPlanId
            : plan.paypalAnnualPlanId;
      const result = await this.recurringService.createPlatformPayPalSubscription({
        businessId,
        userId,
        platform,
        externalPlanId,
        planName: plan.name,
        amount: amountGBP,
        billingCycle,
        paypalPlanId,
        returnUrl,
        cancelUrl,
      });
      return {
        subscriptionId: result.subscriptionId,
        approvalUrl: result.approvalUrl,
        type: 'subscription',
        plan,
      };
    }

    const order = await axios.post(
      `${this.paypalBaseUrl}/v2/checkout/orders`,
      {
        intent: 'CAPTURE',
        purchase_units: [
          {
            amount: {
              currency_code: 'GBP',
              value: finalAmount.toFixed(2),
            },
            description: `MCOM ${platform} — ${plan.name} (${billingCycle})`,
            custom_id: `${businessId}|${platform}|${externalPlanId}|${billingCycle}`,
          },
        ],
        application_context: {
          return_url: returnUrl,
          cancel_url: cancelUrl,
          brand_name: 'MCOM Solutions',
          landing_page: 'BILLING',
          user_action: 'PAY_NOW',
        },
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      },
    );

    const approveLink = order.data.links?.find((l: any) => l.rel === 'approve')?.href;

    return {
      orderId: order.data.id,
      approvalUrl: approveLink,
      plan,
    };
  }

  /**
   * Phase 2: authenticated, ownership-checked, amount-validated, idempotent.
   * Same orderId replay → current package (200); different business/amount → 409.
   */
  async platformPaypalCapture(orderId: string, caller?: PaymentCaller) {
    // Fast path: already processed (DB is the source of truth).
    const replay = await this.prisma.billingTransaction.findUnique({
      where: { providerPaymentId: orderId },
    });
    if (replay) {
      return this.resolvePlatformReplay(replay, caller);
    }

    // PayPal Subscriptions (I-...) are activated after provider verification.
    const recurringMandate = await this.recurringService.findByProviderSubscription(orderId);
    if (recurringMandate) {
      let businessId = caller?.businessId;
      if (!businessId && caller?.userId) {
        businessId = await this.resolveBusinessId(caller.userId);
      }
      if (!businessId && caller?.role !== Role.ADMIN) {
        throw new ForbiddenException('A signed-in business is required to confirm this subscription.');
      }
      return this.recurringService.confirmPayPalSubscription(orderId, businessId);
    }

    const token = await this.getPayPalAccessToken();

    // Read-before-capture: verify ownership + amount without moving money.
    let order: any;
    try {
      const res = await axios.get(`${this.paypalBaseUrl}/v2/checkout/orders/${orderId}`, {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      order = res.data;
    } catch (err: any) {
      if (err?.response?.status === 404) {
        throw new BadRequestException(`PayPal order ${orderId} does not exist.`);
      }
      throw err;
    }

    const unit = order.purchase_units?.[0];
    const { businessId, platform, externalPlanId, billingCycle } = parsePlatformCustomId(unit?.custom_id || '');
    this.assertCaptureOwnership(businessId, caller, orderId);

    const plan = await this.connectorsService.getPlanById(platform, externalPlanId);
    this.validatePlatformPlan(plan, platform);
    if (plan.type === 'TRIAL') {
      throw new BadRequestException('Trial plans are no longer supported. Please choose a paid plan.');
    }
    const amountGBP = this.resolvePlatformPlanPrice(plan.monthlyPrice, plan.quarterlyPrice, plan.annualPrice, billingCycle);
    if (!Number.isFinite(amountGBP) || amountGBP <= 0) {
      throw new BadRequestException('This plan has no chargeable price. Cannot activate.');
    }
    const approvedValue = Number(unit?.amount?.value);
    const approvedCurrency = (unit?.amount?.currency_code || '').toUpperCase();
    if (approvedCurrency !== 'GBP' || !Number.isFinite(approvedValue) || Math.abs(approvedValue - amountGBP) > 0.005) {
      this.logger.warn(
        `Platform PayPal capture amount mismatch: order ${orderId} approved ${unit?.amount?.value} ${approvedCurrency}, expected ${amountGBP.toFixed(2)} GBP`,
      );
      throw new BadRequestException('Approved amount does not match the plan price. Cannot activate.');
    }

    const capture = await axios.post(
      `${this.paypalBaseUrl}/v2/checkout/orders/${orderId}/capture`,
      {},
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      },
    ).catch(async (err: any) => {
      if (this.isAlreadyCapturedError(err)) {
        this.logger.warn(`Platform PayPal order ${orderId} already captured upstream — activating from read data`);
        return { data: { purchase_units: [{ custom_id: unit?.custom_id, payments: { captures: [] } }] } };
      }
      throw err;
    });

    // Validate the captured amount too — the order may have changed between read and capture.
    const capturedAmount = capture.data.purchase_units?.[0]?.payments?.captures?.[0]?.amount;
    const capturedValue = Number(capturedAmount?.value);
    const capturedCurrency = (capturedAmount?.currency_code || '').toUpperCase();
    // Skipped when the capture response is reconstructed from an
    // ORDER_ALREADY_CAPTURED retry (no captures array to re-validate —
    // the approved amount was already validated against the plan price above).
    if (capturedAmount) {
      if (capturedCurrency !== 'GBP' || !Number.isFinite(capturedValue) || Math.abs(capturedValue - amountGBP) > 0.005) {
        this.logger.warn(
          `Platform PayPal captured amount mismatch: order ${orderId} captured ${capturedAmount?.value} ${capturedCurrency}, expected ${amountGBP.toFixed(2)} GBP`,
        );
        throw new BadRequestException('Captured amount does not match the plan price. Manual reconciliation required.');
      }
    }

    const platformPayload = { platform, externalPlanId, billingCycle, amountGBP };
    let result: Awaited<ReturnType<PaymentService['activatePlatformPackage']>>;
    try {
      result = await this.activatePlatformPackage({
        businessId,
        platform,
        externalPlanId,
        plan,
        billingCycle,
        amountGBP,
        provider: 'paypal',
        providerPaymentId: orderId,
      });
    } catch (dbErr) {
      await this.parkForReconcile('platform', orderId, businessId, platformPayload, dbErr);
    }

    if (this.redis) {
      try {
        await this.redis.set(`paypal:captured:${orderId}`, true, 86400 * 7);
      } catch (err: any) {
        this.logger.warn(`Redis error flagging captured order ${orderId}: ${err.message}`);
      }
    }

    return result;
  }

  /**
   * Resolve a replayed platform payment reference: same business → current
   * package (200); different business → 409 Conflict + security log.
   */
  private async resolvePlatformReplay(
    existing: { businessId: string; amount: number },
    caller: PaymentCaller | undefined,
  ) {
    const isOwner = !!caller && caller.businessId === existing.businessId;
    if (!isOwner && caller?.role !== Role.ADMIN) {
      this.logger.warn(
        `Platform payment replay conflict: processed reference for business ${existing.businessId} replayed by user ${caller?.userId ?? 'anonymous'}`,
      );
      throw new ConflictException('This payment has already been processed for a different business.');
    }
    const pkg = await this.prisma.platformPackage.findFirst({
      where: { businessId: existing.businessId },
      orderBy: { createdAt: 'desc' },
    });
    return { ...(pkg ?? { businessId: existing.businessId }), replayed: true };
  }

  // ─── G1: outbox drain cron ─────────────────────────────────────────────
  // Retries parked PayPal activations until the ledger row exists. Skips rows
  // whose ledger row appeared via another path (marks DONE without double
  // activation). Failures stay PENDING with attempts/lastError; after
  // MAX_ATTEMPTS they flip to FAILED for manual triage (never silently dropped).
  @Cron(CronExpression.EVERY_5_MINUTES)
  async drainPaymentOutbox(): Promise<void> {
    const lockKey = 'cron:payment-outbox';
    let acquired = false;
    if (this.redis) {
      try {
        acquired = await this.redis.setNx(lockKey, '1', 280);
      } catch {
        acquired = true; // Redis down — single-instance drain still progresses.
      }
      if (!acquired) {
        this.logger.debug('Payment outbox drain already running elsewhere — skipping');
        return;
      }
    }

    const MAX_ATTEMPTS = 25;
    try {
      const pending = await this.prisma.paymentOutbox.findMany({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'asc' },
        take: 100,
      });
      for (const row of pending) {
        const ledger = await this.prisma.billingTransaction.findUnique({
          where: { providerPaymentId: row.providerPaymentId },
        });
        if (ledger) {
          await this.prisma.paymentOutbox.update({
            where: { id: row.id },
            data: { status: 'DONE', lastError: null },
          });
          continue;
        }
        try {
          await this.activateOutboxRow(row as {
            kind: string;
            providerPaymentId: string;
            businessId: string;
            payload: Record<string, unknown>;
          });
          await this.prisma.paymentOutbox.update({
            where: { id: row.id },
            data: { status: 'DONE', attempts: { increment: 1 }, lastError: null },
          });
          this.logger.log(`Payment outbox reconciled ${row.providerPaymentId} (${row.kind})`);
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Reconcile failed';
          const attempts = row.attempts + 1;
          await this.prisma.paymentOutbox.update({
            where: { id: row.id },
            data: {
              attempts,
              lastError: message.slice(0, 500),
              ...(attempts >= MAX_ATTEMPTS ? { status: 'FAILED' } : {}),
            },
          });
          this.logger.warn(`Payment outbox retry ${row.providerPaymentId} failed (attempt ${attempts}): ${message}`);
        }
      }
    } finally {
      if (this.redis && acquired) {
        await this.redis.del(lockKey).catch(() => {});
      }
    }
  }

  private async activateOutboxRow(row: {
    kind: string;
    providerPaymentId: string;
    businessId: string;
    payload: Record<string, unknown>;
  }): Promise<void> {
    if (row.kind === 'foundational') {
      if (!this.foundationalEnrolments) {
        throw new ServiceUnavailableException('Foundational payment handler is unavailable.');
      }
      const { enrolmentId, amountPaid, userId } = row.payload as {
        enrolmentId?: string;
        amountPaid?: number;
        userId?: string;
      };
      if (!enrolmentId) {
        throw new BadRequestException('Foundational outbox row is missing enrolmentId');
      }
      await this.foundationalEnrolments.activateEnrolment(String(enrolmentId), {
        provider: 'paypal',
        providerPaymentId: row.providerPaymentId,
        paymentStatus: 'PAID',
        amountPaid: Number(amountPaid ?? 0),
        actor: { userId: userId ? String(userId) : null, role: 'SYSTEM' },
        createBillingTransaction: true,
      });
      return;
    }

    if (row.kind === 'access') {
      const {
        accessPlanId,
        expectedGBP,
        couponCode,
        couponRedemptionId,
        originalAmount,
        discountAmount,
        accessPassCodeId,
        entitlementChoice,
      } = row.payload as {
        accessPlanId: string;
        expectedGBP?: number;
        couponCode?: string;
        couponRedemptionId?: string;
        originalAmount?: number;
        discountAmount?: number;
        accessPassCodeId?: string;
        entitlementChoice?: AccessEntitlementChoice;
      };
      if (accessPassCodeId) {
        await this.accessService.completeAccessCode(String(accessPassCodeId), {
          provider: 'paypal',
          providerPaymentId: row.providerPaymentId,
        });
        return;
      }
      await this.accessService.activateAccess(row.businessId, String(accessPlanId), {
        provider: 'paypal',
        providerPaymentId: row.providerPaymentId,
        chargedAmount: Number(expectedGBP ?? 0),
        entitlementChoice,
        ...(couponCode
          ? {
              couponCode: String(couponCode),
              couponRedemptionId: couponRedemptionId ? String(couponRedemptionId) : undefined,
              originalAmount,
              discountAmount,
            }
          : {}),
      });

      if (entitlementChoice === 'access_pass') {
        try {
          await this.stopActiveMembershipForAccessPass(row.businessId);
        } catch (err) {
          this.logger.warn(
            `Access pass activated for ${row.businessId} but membership stop failed: ${
              err instanceof Error ? err.message : err
            }`,
          );
        }
      }
      if (couponCode && !couponRedemptionId) {
        await this.couponService
          .recordPaidRedemption({
            couponCode: String(couponCode),
            businessId: row.businessId,
            productType: CouponProductType.ACCESS,
            accessPlanId: String(accessPlanId),
            originalAmount: Number(originalAmount ?? expectedGBP ?? 0),
            discountAmount: Number(discountAmount ?? 0),
            finalAmount: Number(expectedGBP ?? 0),
            provider: 'paypal',
            providerPaymentId: row.providerPaymentId,
          })
          .catch((err) =>
            this.logger.warn(
              `Outbox could not record paid access coupon ${couponCode}: ${
                err instanceof Error ? err.message : err
              }`,
            ),
          );
      }
      return;
    }

    if (row.kind === 'membership') {
      const {
        level,
        tier,
        billing,
        paymentPlan,
        expectedGBP,
        couponCode,
        couponRedemptionId,
        originalAmount,
        discountAmount,
      } = row.payload as {
        level: string;
        tier: string;
        billing: 'monthly' | 'quarterly' | 'yearly';
        paymentPlan?: string;
        expectedGBP?: number;
        couponCode?: string;
        couponRedemptionId?: string;
        originalAmount?: number;
        discountAmount?: number;
      };
      const rowPlan = normalizePaymentPlan(String(paymentPlan ?? 'full'));
      await this.pricingService.subscribeMembership(
        row.businessId,
        String(level),
        String(tier),
        String(billing) as 'monthly' | 'quarterly' | 'yearly',
        {
          provider: 'paypal',
          providerPaymentId: row.providerPaymentId,
          ...(rowPlan === MembershipPaymentPlan.full ? {} : { paymentPlan: String(paymentPlan) }),
          ...(typeof expectedGBP === 'number' ? { chargedAmount: expectedGBP } : {}),
          ...(couponCode
            ? {
                couponCode: String(couponCode),
                couponRedemptionId: couponRedemptionId ? String(couponRedemptionId) : undefined,
                originalAmount,
                discountAmount,
              }
            : {}),
        },
      );
      if (couponCode && !couponRedemptionId) {
        await this.couponService
          .recordPaidRedemption({
            couponCode: String(couponCode),
            businessId: row.businessId,
            originalAmount: Number(originalAmount ?? expectedGBP ?? 0),
            discountAmount: Number(discountAmount ?? 0),
            finalAmount: Number(expectedGBP ?? 0),
            provider: 'paypal',
            providerPaymentId: row.providerPaymentId,
          })
          .catch((err) =>
            this.logger.warn(
              `Outbox could not record paid coupon ${couponCode}: ${
                err instanceof Error ? err.message : err
              }`,
            ),
          );
      }
      return;
    }
    const { platform, externalPlanId, billingCycle, amountGBP } = row.payload as {
      platform: string;
      externalPlanId: string;
      billingCycle: string;
      amountGBP: number;
    };
    const plan = await this.connectorsService.getPlanById(String(platform), String(externalPlanId));
    this.validatePlatformPlan(plan, String(platform));
    await this.activatePlatformPackage({
      businessId: row.businessId,
      platform: String(platform),
      externalPlanId: String(externalPlanId),
      plan,
      billingCycle: String(billingCycle || 'monthly'),
      amountGBP: Number(amountGBP),
      provider: 'paypal',
      providerPaymentId: row.providerPaymentId,
    });
  }

  // ─── SHARED PACKAGE ACTIVATION HELPER ─────────────────────────────────────────
  // Phase 2: idempotent on providerPaymentId (unique). Package upsert + ledger
  // write run in one transaction; P2002 races resolve to replay (200) / 409.

  private async activatePlatformPackage(params: {
    businessId: string;
    platform: string;
    externalPlanId: string;
    plan: ExternalPlan;
    billingCycle: string;
    amountGBP: number;
    provider: 'stripe' | 'paypal';
    providerPaymentId: string;
    userId?: string;
  }) {
    const {
      businessId,
      platform,
      externalPlanId,
      plan,
      billingCycle,
      amountGBP,
      provider,
      providerPaymentId,
    } = params;

    const replayLedger = await this.prisma.billingTransaction.findUnique({
      where: { providerPaymentId },
    });
    if (replayLedger) {
      // Internal pre-check (caller already ownership-verified upstream):
      // same business → current package (200); anything else → 409.
      if (replayLedger.businessId !== businessId) {
        this.logger.warn(
          `Platform activation conflict: reference ${providerPaymentId} already processed for business ${replayLedger.businessId}, attempted for ${businessId}`,
        );
        throw new ConflictException('This payment has already been processed for a different business.');
      }
      if (Math.abs(replayLedger.amount - amountGBP) > 0.005) {
        this.logger.warn(
          `Platform activation conflict: reference ${providerPaymentId} amount ${replayLedger.amount} does not match ${amountGBP}`,
        );
        throw new ConflictException('This payment has already been processed for a different amount.');
      }
      const current = await this.prisma.platformPackage.findUnique({
        where: { businessId_platform: { businessId, platform } },
      });
      return { ...(current ?? { businessId, platform }), replayed: true };
    }

    const existingPackage = await this.prisma.platformPackage.findUnique({
      where: { businessId_platform: { businessId, platform } },
    });
    const eventType =
      existingPackage && existingPackage.status === 'active'
        ? 'package.renewed'
        : 'package.created';

    const expiresAt = this.calculateExpiry(billingCycle);

    const packageData = {
      packageName: plan.name,
      externalPlanId,
      planName: plan.name,
      planType: plan.type || 'STANDARD',
      status: 'active',
      expiresAt,
      provider,
      providerSubscriptionId: providerPaymentId,
      amount: amountGBP,
      currency: 'GBP',
      billingCycle,
      limits: plan.configuration?.quotas || {},
    };

    let package_: any;
    try {
      package_ = await this.prisma.$transaction(async (tx) => {
        const pkg = await tx.platformPackage.upsert({
          where: { businessId_platform: { businessId, platform } },
          update: packageData,
          create: {
            businessId,
            platform,
            ...packageData,
          },
        });

        const billing = await tx.billingTransaction.create({
          data: {
            businessId,
            amount: amountGBP,
            description: `MCOM ${platform} — ${plan.name} (${billingCycle})`,
            status: 'paid',
            provider,
            providerPaymentId,
          },
        });

        await this.platformSales?.recordSale(tx, {
          provider,
          amountMinor: toMinorUnits(amountGBP),
          idempotencyKey: `billing:${billing.id}`,
          reference: providerPaymentId,
          description: billing.description ?? undefined,
          intent: GlIntent.PURCHASE,
          metadata: { billingTransactionId: billing.id, businessId },
        });

        return pkg;
      });
    } catch (err) {
      // Lost a race with a concurrent activation on the same reference.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const existing = await this.prisma.billingTransaction.findUnique({
          where: { providerPaymentId },
        });
        if (existing) {
          if (existing.businessId !== businessId) {
            throw new ConflictException('This payment has already been processed for a different business.');
          }
          const current = await this.prisma.platformPackage.findUnique({
            where: { businessId_platform: { businessId, platform } },
          });
          return { ...(current ?? { businessId, platform }), replayed: true };
        }
      }
      throw err;
    }

    // Link the ledger row to the package (best-effort; activation is already committed).
    try {
      await this.prisma.billingTransaction.updateMany({
        where: { providerPaymentId, platformPackageId: null },
        data: { platformPackageId: package_.id },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to link ledger row for ${providerPaymentId}: ${err.message}`);
    }

    // Resolve mcomUserId to dispatch package lifecycle webhook
    let resolvedUserId = params.userId;
    if (!resolvedUserId) {
      const business = await this.prisma.businessProfile.findFirst({
        where: { id: businessId, deletedAt: null },
        select: { userId: true },
      });
      resolvedUserId = business?.userId || '';
    }

    if (resolvedUserId) {
      this.webhookDispatcher.dispatchPackageEvent(eventType, {
        platform,
        userId: resolvedUserId,
        package: package_,
      });
    }

    return package_;
  }

  // ─── STRIPE WEBHOOK (memberships + platform) ────────────────────────────────
  // Phase 2: server-truth activation for close-tab-after-charge. The frontend
  // `confirm` endpoints remain as fallback; the ledger unique key keeps both
  // paths idempotent. Hidden from Swagger per payment-rules.

  async handleStripeWebhook(rawBody: string | Buffer, signature: string): Promise<{ received: boolean }> {
    if (!this.stripe) {
      throw new InternalServerErrorException('Stripe is not configured.');
    }
    const webhookSecret = this.config.get<string>('STRIPE_WEBHOOK_SECRET');
    if (!webhookSecret) {
      this.logger.error('STRIPE_WEBHOOK_SECRET is not configured — refusing to process Stripe webhook.');
      throw new ServiceUnavailableException('Stripe webhook is not configured.');
    }

    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch (err: any) {
      this.logger.warn(`Invalid Stripe webhook signature: ${err?.message}`);
      throw new BadRequestException('Invalid webhook signature.');
    }

    try {
      if (event.type === 'payment_intent.succeeded') {
        await this.handleSucceededPaymentIntent(event.data.object as Stripe.PaymentIntent);
      } else if (
        event.type === 'invoice.paid' ||
        event.type === 'invoice.payment_failed' ||
        event.type === 'customer.subscription.updated' ||
        event.type === 'customer.subscription.deleted'
      ) {
        await this.recurringService.handleStripeEvent(event);
      }
      // setup_intent.succeeded and all other types: no trials exist, so card
      // setups alone never activate anything — acknowledge and ignore.
    } catch (err) {
      // Poison events (bad metadata, unknown business, hijack conflicts) are
      // acked + logged so Stripe stops retrying them; transient failures
      // rethrow so Stripe redelivers.
      if (
        err instanceof BadRequestException ||
        err instanceof NotFoundException ||
        err instanceof ConflictException ||
        err instanceof ForbiddenException
      ) {
        this.logger.warn(`Stripe webhook ${event.id} (${event.type}) ignored: ${(err as Error).message}`);
        return { received: true };
      }
      throw err;
    }
    return { received: true };
  }

  private async handleSucceededPaymentIntent(intent: Stripe.PaymentIntent): Promise<void> {
    const meta = intent.metadata || {};
    const businessId = meta.businessId;
    if (!businessId) {
      throw new BadRequestException('Payment intent is missing business metadata.');
    }

    if (meta.kind === 'foundational') {
      if (!this.foundationalEnrolments) {
        throw new ServiceUnavailableException('Foundational payment handler is unavailable.');
      }
      const enrolmentId = meta.enrolmentId;
      if (!enrolmentId) {
        throw new BadRequestException('Payment intent is missing enrolment metadata.');
      }
      const enrolment = await this.prisma.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
        select: {
          id: true,
          businessId: true,
          price: true,
          currency: true,
          paymentStatus: true,
          status: true,
        },
      });
      if (!enrolment) {
        throw new NotFoundException('Foundational enrolment not found.');
      }
      if (enrolment.businessId !== businessId) {
        throw new ForbiddenException('Payment intent business does not own this enrolment.');
      }
      const currencyMatches =
        intent.currency?.toLowerCase() === (enrolment.currency || 'GBP').toLowerCase();
      const amountMatches = intent.amount === Math.round(enrolment.price * 100);
      if (!currencyMatches || !amountMatches) {
        this.logger.warn(
          `Stripe foundational webhook mismatch: intent ${intent.id} is ${intent.amount} ${intent.currency}, expected ${Math.round(enrolment.price * 100)} ${enrolment.currency}`,
        );
        throw new BadRequestException('Paid amount does not match the programme price.');
      }
      await this.foundationalEnrolments.activateEnrolment(enrolment.id, {
        provider: 'stripe',
        providerPaymentId: intent.id,
        paymentStatus: 'PAID',
        amountPaid: intent.amount / 100,
        actor: { userId: meta.userId ?? null, role: 'SYSTEM' },
        createBillingTransaction: true,
      });
      return;
    }

    if (meta.kind === 'access') {
      const accessPlanId = meta.accessPlanId;
      if (!accessPlanId) {
        throw new BadRequestException('Payment intent is missing access plan metadata.');
      }
      const couponCode = meta.couponCode?.toUpperCase();
      const reservation = couponCode
        ? await this.couponService.findReservationForPayment('stripe', intent.id)
        : null;

      let expectedGBP: number;
      let originalAmount = Number(meta.originalAmountPence) / 100;
      let discountAmount = Number(meta.discountPence) / 100;
      let redemptionId: string | undefined = reservation?.id;

      if (reservation) {
        expectedGBP = Number(reservation.finalAmount);
        originalAmount = Number(reservation.originalAmount);
        discountAmount = Number(reservation.discountAmount);
      } else {
        const metaExpected = Number(meta.expectedAmountPence) / 100;
        if (Number.isFinite(metaExpected) && metaExpected > 0) {
          expectedGBP = metaExpected;
        } else {
          const quote = await this.accessService.resolveQuote(accessPlanId);
          expectedGBP = quote.finalAmount;
          originalAmount = quote.originalAmount;
          discountAmount = quote.discountAmount;
        }
      }
      this.assertStripeIntentAmount(intent, expectedGBP);

      const chargedAmount = intent.amount / 100;
      const entitlementChoice: AccessEntitlementChoice | undefined =
        meta.entitlementChoice === 'access_pass' || meta.entitlementChoice === 'membership'
          ? meta.entitlementChoice
          : undefined;
      await this.accessService.activateAccess(businessId, accessPlanId, {
        provider: 'stripe',
        providerPaymentId: intent.id,
        chargedAmount,
        originalAmount,
        discountAmount,
        couponCode,
        couponRedemptionId: redemptionId,
        entitlementChoice,
      });

      if (entitlementChoice === 'access_pass') {
        try {
          await this.stopActiveMembershipForAccessPass(businessId);
        } catch (err) {
          this.logger.warn(
            `Access pass activated for ${businessId} but membership stop failed: ${
              err instanceof Error ? err.message : err
            }`,
          );
        }
      }

      if (couponCode && !redemptionId) {
        await this.couponService
          .recordPaidRedemption({
            couponCode,
            businessId,
            productType: CouponProductType.ACCESS,
            accessPlanId,
            accessPlanName: meta.planName,
            originalAmount,
            discountAmount,
            finalAmount: expectedGBP,
            provider: 'stripe',
            providerPaymentId: intent.id,
          })
          .catch((err) =>
            this.logger.warn(
              `Webhook could not record paid access coupon ${couponCode} for ${intent.id}: ${
                err instanceof Error ? err.message : err
              }`,
            ),
          );
      }
      return;
    }

    if (meta.platform) {
      // Platform purchase.
      const platform = meta.platform;
      const externalPlanId = meta.externalPlanId;
      const billingCycle = meta.billingCycle || 'monthly';
      if (!externalPlanId) {
        throw new BadRequestException('Payment intent is missing platform plan metadata.');
      }
      const plan = await this.connectorsService.getPlanById(platform, externalPlanId);
      this.validatePlatformPlan(plan, platform);
      if (plan.type === 'TRIAL') {
        throw new BadRequestException('Trial plans are no longer supported.');
      }
      const amountGBP = this.resolvePlatformPlanPrice(plan.monthlyPrice, plan.quarterlyPrice, plan.annualPrice, billingCycle);
      this.assertStripeIntentAmount(intent, amountGBP);
      await this.activatePlatformPackage({
        businessId,
        platform,
        externalPlanId,
        plan,
        billingCycle,
        amountGBP,
        provider: 'stripe',
        providerPaymentId: intent.id,
      });
      return;
    }

    // Membership purchase.
    const { level, tier, billing } = meta;
    if (!level || !tier) {
      throw new BadRequestException('Payment intent is missing membership metadata.');
    }
    const cycle = (['monthly', 'quarterly', 'yearly'].includes(billing) ? billing : 'monthly') as
      'monthly' | 'quarterly' | 'yearly';
    const webhookPlan = normalizePaymentPlan(String(meta.paymentPlan ?? 'full'));
    const couponCode = meta.couponCode?.toUpperCase();
    let expectedGBP: number;
    let originalAmount = Number(meta.originalAmountPence) / 100;
    let discountAmount = Number(meta.discountPence) / 100;
    let redemptionId: string | undefined;
    if (couponCode) {
      const reservation = await this.couponService.findReservationForPayment('stripe', intent.id);
      if (reservation) {
        redemptionId = reservation.id;
        expectedGBP = Number(reservation.finalAmount);
        originalAmount = Number(reservation.originalAmount);
        discountAmount = Number(reservation.discountAmount);
      } else {
        // The intent was created by this server with a coupon discount. Trust
        // its own metadata rather than failing a completed charge if the hold
        // expired between initiation and the webhook.
        const metaExpected = Number(meta.expectedAmountPence) / 100;
        if (Number.isFinite(metaExpected) && metaExpected > 0) {
          expectedGBP = metaExpected;
        } else {
          const quote = await this.resolveMembershipQuote(
            level,
            tier,
            cycle,
            String(meta.paymentPlan ?? 'full'),
            couponCode,
          );
          expectedGBP = quote.finalAmount;
          originalAmount = quote.originalAmount;
          discountAmount = quote.discountAmount;
        }
      }
    } else {
      expectedGBP = await this.resolveChargePrice(level, tier, cycle, String(meta.paymentPlan ?? 'full'));
      originalAmount = expectedGBP;
    }
    this.assertStripeIntentAmount(intent, expectedGBP);
    await this.pricingService.subscribeMembership(businessId, level, tier, cycle, {
      provider: 'stripe',
      providerPaymentId: intent.id,
      ...(webhookPlan === MembershipPaymentPlan.full ? {} : { paymentPlan: String(meta.paymentPlan) }),
      ...(couponCode
        ? {
            chargedAmount: expectedGBP,
            couponCode,
            couponRedemptionId: redemptionId,
            originalAmount,
            discountAmount,
          }
        : {}),
    });
    if (couponCode && !redemptionId) {
      await this.couponService
        .recordPaidRedemption({
          couponCode,
          businessId,
          planId: meta.planId,
          planName: meta.planName,
          originalAmount,
          discountAmount,
          finalAmount: expectedGBP,
          provider: 'stripe',
          providerPaymentId: intent.id,
        })
        .catch((err) =>
          this.logger.warn(
            `Webhook could not record paid coupon ${couponCode} for ${intent.id}: ${
              err instanceof Error ? err.message : err
            }`,
          ),
        );
    }
  }

  private assertStripeIntentAmount(intent: Stripe.PaymentIntent, expectedGBP: number): void {
    const expectedPence = Math.round(expectedGBP * 100);
    if (intent.currency?.toLowerCase() !== 'gbp' || intent.amount !== expectedPence) {
      this.logger.warn(
        `Stripe webhook amount mismatch: intent ${intent.id} is ${intent.amount} ${intent.currency}, expected ${expectedPence} gbp`,
      );
      throw new BadRequestException('Paid amount does not match the plan price.');
    }
  }

  // ─── VERIFICATION FEE (£1.00) ─────────────────────────────────────────────

  async verificationStripeInitiate(businessId: string) {
    if (!this.stripe) {
      throw new ServiceUnavailableException('Stripe is not configured');
    }
    const [setting, trialFreeSetting] = await Promise.all([
      this.prisma.programmeSetting.findUnique({ where: { key: 'verification_fee_amount' } }),
      this.prisma.programmeSetting.findUnique({ where: { key: 'trial_free' } }),
    ]);
    if (trialFreeSetting?.value === 'true') {
      throw new BadRequestException('Trial access is currently free — no verification fee is required.');
    }
    const feeGBP = setting ? parseFloat(setting.value) : 1.00;
    if (!Number.isFinite(feeGBP) || feeGBP <= 0) {
      throw new BadRequestException('No verification fee is currently configured.');
    }
    const amountPence = Math.round(feeGBP * 100);

    const paymentIntent = await this.stripe.paymentIntents.create({
      amount: amountPence,
      currency: 'gbp',
      metadata: {
        type: 'VERIFICATION_FEE',
        businessId,
      },
    });

    return {
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      amount: feeGBP,
      currency: 'GBP',
    };
  }

  async verificationStripeConfirm(businessId: string, paymentIntentId: string, caller?: PaymentCaller) {
    if (!this.stripe) {
      throw new ServiceUnavailableException('Stripe is not configured');
    }
    const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
    if (intent.status !== 'succeeded') {
      throw new BadRequestException(`Payment has not succeeded (current status: ${intent.status})`);
    }
    if (intent.metadata?.businessId && intent.metadata.businessId !== businessId) {
      throw new ForbiddenException('Payment intent does not belong to this business');
    }

    return this.applyVerificationSuccess(businessId, 'stripe', intent.id, (intent.amount || 100) / 100);
  }

  async verificationPaypalInitiate(businessId: string, returnUrl: string, cancelUrl: string) {
    const token = await this.getPayPalAccessToken();
    const [setting, trialFreeSetting] = await Promise.all([
      this.prisma.programmeSetting.findUnique({ where: { key: 'verification_fee_amount' } }),
      this.prisma.programmeSetting.findUnique({ where: { key: 'trial_free' } }),
    ]);
    if (trialFreeSetting?.value === 'true') {
      throw new BadRequestException('Trial access is currently free — no verification fee is required.');
    }
    const feeGBP = setting ? parseFloat(setting.value) : 1.00;
    if (!Number.isFinite(feeGBP) || feeGBP <= 0) {
      throw new BadRequestException('No verification fee is currently configured.');
    }

    const order = await axios.post(
      `${this.paypalBaseUrl}/v2/checkout/orders`,
      {
        intent: 'CAPTURE',
        purchase_units: [
          {
            amount: {
              currency_code: 'GBP',
              value: feeGBP.toFixed(2),
            },
            description: `MCOM Business Verification Fee (£${feeGBP.toFixed(2)})`,
            custom_id: `VERIFICATION_FEE|${businessId}`,
          },
        ],
        application_context: {
          return_url: returnUrl,
          cancel_url: cancelUrl,
          brand_name: 'MCOM Solutions',
          landing_page: 'BILLING',
          user_action: 'PAY_NOW',
        },
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      },
    );

    const approveLink = order.data.links?.find((l: any) => l.rel === 'approve')?.href;

    return {
      orderId: order.data.id,
      approvalUrl: approveLink,
    };
  }

  async verificationPaypalCapture(orderId: string, caller?: PaymentCaller) {
    const token = await this.getPayPalAccessToken();
    let order: any;
    try {
      const res = await axios.get(`${this.paypalBaseUrl}/v2/checkout/orders/${orderId}`, {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      order = res.data;
    } catch (err: any) {
      if (err?.response?.status === 404) {
        throw new BadRequestException(`PayPal order ${orderId} does not exist.`);
      }
      throw err;
    }

    const unit = order.purchase_units?.[0];
    const customId = unit?.custom_id || '';
    if (!customId.startsWith('VERIFICATION_FEE|')) {
      throw new BadRequestException('Invalid PayPal order for verification fee');
    }
    const businessId = customId.split('|')[1];
    this.assertCaptureOwnership(businessId, caller, orderId);

    if (order.status !== 'COMPLETED') {
      try {
        await axios.post(
          `${this.paypalBaseUrl}/v2/checkout/orders/${orderId}/capture`,
          {},
          { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } },
        );
      } catch (captureErr: any) {
        if (!this.isAlreadyCapturedError(captureErr)) {
          throw captureErr;
        }
      }
    }

    const value = parseFloat(unit?.amount?.value || '1.00');
    return this.applyVerificationSuccess(businessId, 'paypal', orderId, value);
  }

  async applyVerificationSuccess(
    businessId: string,
    provider: 'stripe' | 'paypal',
    providerPaymentId: string,
    amountGBP: number,
  ) {
    const setting = await this.prisma.programmeSetting.findUnique({
      where: { key: 'trial_access_days' },
    });
    const trialAccessDays = setting ? parseInt(setting.value, 10) : 14;
    const days = isNaN(trialAccessDays) ? 14 : trialAccessDays;
    const now = new Date();
    const trialAccessExpiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    const profile = await this.prisma.businessProfile.update({
      where: { id: businessId },
      data: {
        hasPaidVerificationFee: true,
        verificationFeePaidAt: now,
        trialAccessDays: days,
        trialAccessExpiresAt,
      },
      include: { user: true },
    });

    // Record billing transaction
    try {
      await this.prisma.$transaction(async (tx) => {
        const billing = await tx.billingTransaction.create({
          data: {
            businessId,
            amount: amountGBP,
            description: `Business Verification Fee (${provider.toUpperCase()}) - ${days} Days Access Granted`,
            provider,
            providerPaymentId,
            status: 'paid',
          },
        });
        await this.platformSales?.recordSale(tx, {
          provider,
          amountMinor: toMinorUnits(amountGBP),
          idempotencyKey: `billing:${billing.id}`,
          reference: providerPaymentId,
          description: billing.description ?? undefined,
          intent: GlIntent.PURCHASE,
          metadata: { billingTransactionId: billing.id, businessId },
        });
      });
    } catch (txErr) {
      this.logger.warn(`Failed to record verification fee billing transaction: ${txErr}`);
    }

    // Verification fee paid → the invited business has converted into a trial.
    void this.businessAcquisition?.notifyBusinessConversion({
      businessId,
      conversionType: 'trial',
      planName: `${days}-day trial access`,
      amount: amountGBP,
      currency: 'GBP',
      provider,
      providerPaymentId,
    });

    // Dispatch entitlement.trial_started to all console platforms with active tasks in programme
    try {
      const activeExternalTasks = await this.prisma.taskDefinition.findMany({
        where: {
          isActive: true,
          taskSource: 'EXTERNAL',
          targetAudience: { in: ['BUSINESS', 'BOTH'] },
        },
        select: {
          id: true,
          title: true,
          externalClientId: true,
          externalPlatformSlug: true,
          externalAppName: true,
        },
      });

      const targets = new Set<string>();
      for (const t of activeExternalTasks) {
        if (t.externalPlatformSlug) targets.add(t.externalPlatformSlug);
        else if (t.externalClientId) targets.add(t.externalClientId);
        else if (t.externalAppName) targets.add(t.externalAppName);
      }

      for (const target of targets) {
        this.webhookDispatcher.dispatchAsync(target, 'entitlement.trial_started', {
          businessId,
          businessName: profile.businessName,
          trialAccessDays: days,
          trialAccessExpiresAt: trialAccessExpiresAt.toISOString(),
          verifiedAt: now.toISOString(),
          tasks: activeExternalTasks
            .filter(
              (t) =>
                t.externalPlatformSlug === target ||
                t.externalClientId === target ||
                t.externalAppName === target,
            )
            .map((t) => ({ id: t.id, title: t.title })),
        });
      }
    } catch (whErr: unknown) {
      this.logger.warn(`Failed to dispatch trial entitlement webhooks: ${whErr}`);
    }

    return {
      success: true,
      hasPaidVerificationFee: true,
      verificationFeePaidAt: now,
      trialAccessDays: days,
      trialAccessExpiresAt,
      businessProfile: profile,
    };
  }

}
