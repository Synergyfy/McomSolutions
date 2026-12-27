import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import axios from 'axios';
import Stripe from 'stripe';
import { PrismaService } from '../../prisma/prisma.service';
import { WalletService } from '../../wallet/wallet.service';
import { mergeVersionSettings } from '../foundational.constants';
import { FoundationalEnrolmentService } from './foundational-enrolment.service';

const MCOM_WALLET_PARTNER = {
  clientId: 'mcom-central',
  name: 'MCOM Central',
  platformSlug: 'mcom-central',
};

function parseFoundationalPaypalCustomId(customId: string): {
  businessId: string;
  enrolmentId: string;
} {
  const parts = (customId || '').split('|');
  const [kind, businessId, enrolmentId] = parts;
  if (kind !== 'FOUNDATIONAL' || !businessId || !enrolmentId) {
    throw new BadRequestException('PayPal order metadata is missing foundational enrolment details');
  }
  return { businessId, enrolmentId };
}

@Injectable()
export class FoundationalPaymentService {
  private readonly logger = new Logger(FoundationalPaymentService.name);
  private stripe: Stripe | null = null;
  private readonly paypalBaseUrl: string;
  private paypalTokenCache: { token: string; expiresAt: number } | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly enrolments: FoundationalEnrolmentService,
    private readonly walletService: WalletService,
  ) {
    const stripeKey = this.config.get<string>('STRIPE_SECRET_KEY');
    if (stripeKey) this.stripe = new Stripe(stripeKey);
    const paypalEnv = (this.config.get<string>('PAYPAL_ENV') || '').toLowerCase();
    this.paypalBaseUrl =
      paypalEnv === 'live'
        ? 'https://api-m.paypal.com'
        : 'https://api-m.sandbox.paypal.com';
  }

  private async resolveBusinessId(userId: string): Promise<string> {
    if (!userId) throw new BadRequestException('A signed-in business user is required');
    const profile = await this.prisma.businessProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true },
    });
    if (!profile) throw new BadRequestException('No active business profile found for this user.');
    return profile.id;
  }

  /**
   * A programme version with `requiresPayment=false` joins without a payment
   * provider (fee waived). A £0 option behaves the same way.
   */
  private async shouldBypassPayment(enrolment: {
    programmeVersionId: string;
    price: number;
  }): Promise<boolean> {
    if (!(enrolment.price > 0)) return true;
    const version = await this.prisma.foundationalProgrammeVersion.findUnique({
      where: { id: enrolment.programmeVersionId },
      select: { settings: true },
    });
    const settings = mergeVersionSettings(version?.settings);
    return settings.requiresPayment === false;
  }

  /**
   * PayPal redirect URLs must stay on the configured frontend origin so an
   * open-redirect / token-leak via a crafted returnUrl is not possible.
   */
  private resolvePayPalRedirectUrl(
    candidate: string | undefined,
    fallbackPath: string,
    frontendUrl: string,
  ): string {
    const base = new URL(frontendUrl);
    const fallback = `${base.origin}${fallbackPath}`;
    if (!candidate) return fallback;
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      throw new BadRequestException('Invalid PayPal redirect URL');
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== base.origin) {
      throw new BadRequestException('PayPal redirect URL must match the configured frontend origin');
    }
    return parsed.toString();
  }

  private serialiseEnrolment(enrolment: {
    id: string;
    status: string;
    paymentStatus: string;
    programmeName: string;
    optionName: string;
    durationDays: number;
    price: number;
    currency: string;
    startsAt: Date | null;
    endsAt: Date | null;
  }) {
    return {
      enrolmentId: enrolment.id,
      status: enrolment.status,
      paymentStatus: enrolment.paymentStatus,
      programmeName: enrolment.programmeName,
      optionName: enrolment.optionName,
      durationDays: enrolment.durationDays,
      price: enrolment.price,
      currency: enrolment.currency,
      startsAt: enrolment.startsAt,
      endsAt: enrolment.endsAt,
    };
  }

  // ─── Stripe ───────────────────────────────────────────────────────────────

  async stripeInitiate(
    userId: string,
    input: { programmeId: string; optionId: string; idempotencyKey?: string },
  ) {
    const businessId = await this.resolveBusinessId(userId);
    const enrolment = await this.enrolments.prepareEnrolmentForPayment({
      businessId,
      userId,
      programmeId: input.programmeId,
      optionId: input.optionId,
      provider: 'stripe',
      idempotencyKey: input.idempotencyKey,
      entrySource: 'direct',
    });
    if (
      enrolment.paymentStatus === 'PAID' ||
      enrolment.paymentStatus === 'WAIVED' ||
      enrolment.status !== 'PENDING_PAYMENT'
    ) {
      return {
        success: true,
        data: { alreadyPaid: true, ...this.serialiseEnrolment(enrolment) },
      };
    }
    if (await this.shouldBypassPayment(enrolment)) {
      const activated = await this.enrolments.activateEnrolment(enrolment.id, {
        provider: 'free',
        paymentStatus: 'WAIVED',
        amountPaid: 0,
        actor: { userId, role: Role.BUSINESS },
        createBillingTransaction: true,
      });
      return {
        success: true,
        data: { alreadyPaid: true, ...this.serialiseEnrolment(activated) },
      };
    }

    if (!this.stripe) {
      throw new InternalServerErrorException('Stripe is not configured on this server.');
    }
    const stripeIdempotencyKey = input.idempotencyKey?.trim()
      ? `foundational-pi:${businessId}:${input.idempotencyKey.trim()}`
      : `foundational-pi:${enrolment.id}:${Math.round(enrolment.price * 100)}:${(enrolment.currency || 'GBP').toLowerCase()}`;

    const paymentIntent = await this.stripe.paymentIntents.create(
      {
        amount: Math.round(enrolment.price * 100),
        currency: (enrolment.currency || 'GBP').toLowerCase(),
        automatic_payment_methods: { enabled: true },
        metadata: {
          kind: 'foundational',
          businessId,
          userId,
          enrolmentId: enrolment.id,
          programmeId: enrolment.programmeId,
          optionId: enrolment.optionId,
        },
        description: `Foundational Access Programme — ${enrolment.optionName}`,
      },
      { idempotencyKey: stripeIdempotencyKey },
    );
    await this.prisma.foundationalEnrolment.update({
      where: { id: enrolment.id },
      data: { provider: 'stripe', providerPaymentId: paymentIntent.id },
    });

    return {
      success: true,
      data: {
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id,
        enrolmentId: enrolment.id,
        pricing: {
          originalAmount: enrolment.price,
          finalAmount: enrolment.price,
          currency: enrolment.currency,
          programmeName: enrolment.programmeName,
          optionName: enrolment.optionName,
          durationDays: enrolment.durationDays,
        },
      },
    };
  }

  async stripeConfirm(userId: string, paymentIntentId: string) {
    if (!this.stripe) {
      throw new InternalServerErrorException('Stripe is not configured on this server.');
    }
    const businessId = await this.resolveBusinessId(userId);
    const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
    if (intent.status !== 'succeeded') {
      throw new BadRequestException(`Payment not completed. Status: ${intent.status}`);
    }
    const meta = intent.metadata ?? {};
    if (meta.kind !== 'foundational') {
      throw new BadRequestException('This payment is not a Foundational Access Programme payment.');
    }
    if (!meta.businessId || meta.businessId !== businessId) {
      throw new ForbiddenException('This payment belongs to a different business.');
    }
    const enrolmentId = meta.enrolmentId;
    if (!enrolmentId) {
      throw new BadRequestException('Payment is missing enrolment metadata.');
    }
    const enrolment = await this.prisma.foundationalEnrolment.findUnique({
      where: { id: enrolmentId },
    });
    if (!enrolment) throw new NotFoundException('Enrolment not found');
    if (enrolment.businessId !== businessId) {
      throw new ForbiddenException('This payment belongs to a different business.');
    }
    if (intent.currency?.toLowerCase() !== (enrolment.currency || 'GBP').toLowerCase()) {
      throw new BadRequestException('Paid currency does not match the programme price.');
    }
    if (intent.amount !== Math.round(enrolment.price * 100)) {
      throw new BadRequestException('Paid amount does not match the programme price.');
    }

    const activated = await this.enrolments.activateEnrolment(enrolment.id, {
      provider: 'stripe',
      providerPaymentId: paymentIntentId,
      paymentStatus: 'PAID',
      amountPaid: intent.amount / 100,
      actor: { userId, role: Role.BUSINESS },
      createBillingTransaction: true,
    });
    return { success: true, data: this.serialiseEnrolment(activated) };
  }

  // ─── PayPal ───────────────────────────────────────────────────────────────

  private async getPayPalAccessToken(): Promise<string> {
    if (this.paypalTokenCache && this.paypalTokenCache.expiresAt > Date.now() + 60_000) {
      return this.paypalTokenCache.token;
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
    const token = response.data?.access_token;
    if (!token) throw new InternalServerErrorException('Could not obtain PayPal access token.');
    const expiresIn = Number(response.data?.expires_in) || 3600;
    this.paypalTokenCache = { token, expiresAt: Date.now() + expiresIn * 1000 };
    return token;
  }

  async paypalInitiate(
    userId: string,
    input: {
      programmeId: string;
      optionId: string;
      returnUrl?: string;
      cancelUrl?: string;
      idempotencyKey?: string;
    },
  ) {
    const businessId = await this.resolveBusinessId(userId);
    const enrolment = await this.enrolments.prepareEnrolmentForPayment({
      businessId,
      userId,
      programmeId: input.programmeId,
      optionId: input.optionId,
      provider: 'paypal',
      idempotencyKey: input.idempotencyKey,
      entrySource: 'direct',
    });
    if (
      enrolment.paymentStatus === 'PAID' ||
      enrolment.paymentStatus === 'WAIVED' ||
      enrolment.status !== 'PENDING_PAYMENT'
    ) {
      return {
        success: true,
        data: { alreadyPaid: true, ...this.serialiseEnrolment(enrolment) },
      };
    }
    if (await this.shouldBypassPayment(enrolment)) {
      const activated = await this.enrolments.activateEnrolment(enrolment.id, {
        provider: 'free',
        paymentStatus: 'WAIVED',
        amountPaid: 0,
        actor: { userId, role: Role.BUSINESS },
        createBillingTransaction: true,
      });
      return {
        success: true,
        data: { alreadyPaid: true, ...this.serialiseEnrolment(activated) },
      };
    }

    const token = await this.getPayPalAccessToken();
    const frontendUrl = this.config.get<string>('FRONTEND_URL') || 'http://localhost:3000';
    const returnUrl = this.resolvePayPalRedirectUrl(
      input.returnUrl,
      '/checkout/paypal-return?type=foundational',
      frontendUrl,
    );
    const cancelUrl = this.resolvePayPalRedirectUrl(
      input.cancelUrl,
      '/checkout/paypal-cancel?type=foundational',
      frontendUrl,
    );

    const order = await axios.post(
      `${this.paypalBaseUrl}/v2/checkout/orders`,
      {
        intent: 'CAPTURE',
        purchase_units: [
          {
            amount: {
              currency_code: (enrolment.currency || 'GBP').toUpperCase(),
              value: enrolment.price.toFixed(2),
            },
            description: `Foundational Access Programme — ${enrolment.optionName}`,
            custom_id: `FOUNDATIONAL|${businessId}|${enrolment.id}`,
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

    const orderId = order.data?.id;
    const approvalUrl = order.data?.links?.find((link: any) => link.rel === 'approve')?.href;
    if (!orderId) {
      throw new InternalServerErrorException('PayPal order could not be created.');
    }
    await this.prisma.foundationalEnrolment.update({
      where: { id: enrolment.id },
      data: { provider: 'paypal', providerPaymentId: orderId },
    });

    return {
      success: true,
      data: {
        orderId,
        approvalUrl,
        enrolmentId: enrolment.id,
        pricing: {
          originalAmount: enrolment.price,
          finalAmount: enrolment.price,
          currency: enrolment.currency,
          programmeName: enrolment.programmeName,
          optionName: enrolment.optionName,
          durationDays: enrolment.durationDays,
        },
      },
    };
  }

  private isAlreadyCapturedError(err: any): boolean {
    const details = err?.response?.data?.details;
    if (Array.isArray(details)) {
      return details.some((detail: any) =>
        String(detail?.issue || '').includes('ORDER_ALREADY_CAPTURED'),
      );
    }
    return String(err?.response?.data?.name || '').includes('ORDER_ALREADY_CAPTURED');
  }

  async paypalCapture(userId: string, orderId: string) {
    const businessId = await this.resolveBusinessId(userId);

    const existingByProvider = await this.prisma.foundationalEnrolment.findUnique({
      where: { providerPaymentId: orderId },
      select: { id: true, businessId: true, paymentStatus: true, status: true },
    });
    if (existingByProvider) {
      if (existingByProvider.businessId !== businessId) {
        throw new ForbiddenException('This payment belongs to a different business.');
      }
      if (
        existingByProvider.paymentStatus === 'PAID' ||
        existingByProvider.paymentStatus === 'WAIVED' ||
        existingByProvider.status !== 'PENDING_PAYMENT'
      ) {
        const current = await this.prisma.foundationalEnrolment.findUniqueOrThrow({
          where: { id: existingByProvider.id },
        });
        return { success: true, data: this.serialiseEnrolment(current) };
      }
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
    const { businessId: metaBusinessId, enrolmentId } = parseFoundationalPaypalCustomId(
      unit?.custom_id || '',
    );
    if (metaBusinessId !== businessId) {
      throw new ForbiddenException('This payment belongs to a different business.');
    }
    const enrolment = await this.prisma.foundationalEnrolment.findUnique({
      where: { id: enrolmentId },
    });
    if (!enrolment) throw new NotFoundException('Enrolment not found');
    if (enrolment.businessId !== businessId) {
      throw new ForbiddenException('This payment belongs to a different business.');
    }

    const approvedValue = Number(unit?.amount?.value);
    const approvedCurrency = String(unit?.amount?.currency_code || '').toUpperCase();
    if (
      approvedCurrency !== (enrolment.currency || 'GBP').toUpperCase() ||
      !Number.isFinite(approvedValue) ||
      Math.abs(approvedValue - enrolment.price) > 0.005
    ) {
      throw new BadRequestException('Approved amount does not match the programme price.');
    }

    if (order.status !== 'COMPLETED') {
      if (order.status !== 'APPROVED') {
        throw new BadRequestException(
          `PayPal order is not approved yet (status: ${order.status || 'unknown'}).`,
        );
      }
      try {
        const capture = await axios.post(
          `${this.paypalBaseUrl}/v2/checkout/orders/${orderId}/capture`,
          {},
          {
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          },
        );
        const capturedUnit = capture.data?.purchase_units?.[0];
        const captureStatus =
          capturedUnit?.payments?.captures?.[0]?.status ?? capture.data?.status;
        if (captureStatus && captureStatus !== 'COMPLETED') {
          throw new BadRequestException(`PayPal capture not completed (status: ${captureStatus}).`);
        }
      } catch (err: any) {
        if (!this.isAlreadyCapturedError(err)) throw err;
        this.logger.warn(`PayPal order ${orderId} already captured upstream — reconciling`);
      }
    }

    try {
      const activated = await this.enrolments.activateEnrolment(enrolment.id, {
        provider: 'paypal',
        providerPaymentId: orderId,
        paymentStatus: 'PAID',
        amountPaid: approvedValue,
        actor: { userId, role: Role.BUSINESS },
        createBillingTransaction: true,
      });
      return { success: true, data: this.serialiseEnrolment(activated) };
    } catch (err) {
      // PayPal capture succeeded upstream but local activation failed. Park
      // into PaymentOutbox so the 5-minute drain reconciles without dropping
      // the payment (matches PaymentService PayPal outbox guarantee).
      const errorMessage = err instanceof Error ? err.message : String(err);
      try {
        await this.prisma.paymentOutbox.upsert({
          where: { providerPaymentId: orderId },
          create: {
            provider: 'paypal',
            providerPaymentId: orderId,
            kind: 'foundational',
            businessId,
            payload: {
              enrolmentId: enrolment.id,
              amountPaid: approvedValue,
              userId,
            },
            status: 'PENDING',
            attempts: 1,
            lastError: errorMessage.slice(0, 500),
          },
          update: {
            status: 'PENDING',
            attempts: { increment: 1 },
            lastError: errorMessage.slice(0, 500),
          },
        });
        this.logger.warn(
          `PayPal foundational capture ${orderId} parked in PaymentOutbox for enrolment ${enrolment.id}: ${errorMessage}`,
        );
      } catch (outboxErr) {
        this.logger.error(
          `CRITICAL: PayPal foundational capture ${orderId} activation failed AND outbox write failed: ${
            outboxErr instanceof Error ? outboxErr.message : String(outboxErr)
          }`,
        );
      }
      throw err;
    }
  }

  // ─── Free / waived enrolment ──────────────────────────────────────────────

  async enrolWithoutPayment(
    userId: string,
    input: { programmeId: string; optionId: string; idempotencyKey?: string },
  ) {
    const businessId = await this.resolveBusinessId(userId);
    const idempotencyKey =
      input.idempotencyKey?.trim() ||
      `foundational-free:${businessId}:${input.programmeId}:${input.optionId}`;
    const enrolment = await this.enrolments.prepareEnrolmentForPayment({
      businessId,
      userId,
      programmeId: input.programmeId,
      optionId: input.optionId,
      provider: 'free',
      idempotencyKey,
      entrySource: 'direct',
    });
    if (
      enrolment.paymentStatus === 'PAID' ||
      enrolment.paymentStatus === 'WAIVED' ||
      enrolment.status !== 'PENDING_PAYMENT'
    ) {
      return {
        success: true,
        data: { alreadyPaid: true, ...this.serialiseEnrolment(enrolment) },
      };
    }
    if (!(await this.shouldBypassPayment(enrolment))) {
      throw new BadRequestException(
        'Payment is required for this programme option — use Stripe, PayPal or wallet checkout.',
      );
    }
    const activated = await this.enrolments.activateEnrolment(enrolment.id, {
      provider: 'free',
      paymentStatus: 'WAIVED',
      amountPaid: 0,
      actor: { userId, role: Role.BUSINESS },
      createBillingTransaction: true,
    });
    return {
      success: true,
      data: { alreadyPaid: true, ...this.serialiseEnrolment(activated) },
    };
  }

  // ─── Wallet ───────────────────────────────────────────────────────────────

  async walletPurchase(
    userId: string,
    input: { programmeId: string; optionId: string },
    idempotencyKey: string,
  ) {
    if (!idempotencyKey || idempotencyKey.trim().length < 8) {
      throw new BadRequestException('A valid X-Idempotency-Key header is required.');
    }
    const key = idempotencyKey.trim();
    const businessId = await this.resolveBusinessId(userId);
    const providerPaymentId = `wallet:foundational:${key}`;

    const replay = await this.prisma.foundationalEnrolment.findUnique({
      where: { providerPaymentId },
      select: { id: true, businessId: true, paymentStatus: true, status: true },
    });
    if (replay) {
      if (replay.businessId !== businessId) {
        throw new ConflictException('This payment reference belongs to another business.');
      }
      if (
        replay.paymentStatus === 'PAID' ||
        replay.paymentStatus === 'WAIVED' ||
        replay.status !== 'PENDING_PAYMENT'
      ) {
        const current = await this.prisma.foundationalEnrolment.findUniqueOrThrow({
          where: { id: replay.id },
        });
        return { success: true, data: this.serialiseEnrolment(current) };
      }
    }

    const enrolment = await this.enrolments.prepareEnrolmentForPayment({
      businessId,
      userId,
      programmeId: input.programmeId,
      optionId: input.optionId,
      provider: 'wallet',
      idempotencyKey: `foundational:${key}`,
      entrySource: 'direct',
    });
    if (
      enrolment.paymentStatus === 'PAID' ||
      enrolment.paymentStatus === 'WAIVED' ||
      enrolment.status !== 'PENDING_PAYMENT'
    ) {
      return { success: true, data: this.serialiseEnrolment(enrolment) };
    }

    // Free/waived options need no wallet debit — activate directly as waived.
    if (await this.shouldBypassPayment(enrolment)) {
      const activated = await this.enrolments.activateEnrolment(enrolment.id, {
        provider: 'free',
        providerPaymentId,
        paymentStatus: 'WAIVED',
        amountPaid: 0,
        actor: { userId, role: Role.BUSINESS },
        createBillingTransaction: true,
      });
      return { success: true, data: this.serialiseEnrolment(activated) };
    }

    const receipt = await this.walletService.debitWallet(
      MCOM_WALLET_PARTNER as any,
      {
        userId,
        amount: enrolment.price,
        category: 'PURCHASE' as any,
        description: `Foundational Access Programme — ${enrolment.optionName}`,
        reference: providerPaymentId,
        metadata: {
          kind: 'foundational',
          enrolmentId: enrolment.id,
          programmeId: enrolment.programmeId,
          optionId: enrolment.optionId,
        },
      } as any,
      `foundational:${key}`,
    );

    try {
      const activated = await this.enrolments.activateEnrolment(enrolment.id, {
        provider: 'wallet',
        providerPaymentId,
        paymentStatus: 'PAID',
        amountPaid: enrolment.price,
        actor: { userId, role: Role.BUSINESS },
        createBillingTransaction: true,
      });
      return { success: true, data: this.serialiseEnrolment(activated) };
    } catch (err) {
      // Wallet was debited but activation failed — refund deterministically.
      try {
        await this.walletService.creditWallet(
          MCOM_WALLET_PARTNER as any,
          {
            userId,
            amount: receipt.amount,
            category: 'REFUND' as any,
            description: `Refund — Foundational Access Programme ${enrolment.optionName}`,
            reference: providerPaymentId,
            metadata: {
              kind: 'foundational',
              enrolmentId: enrolment.id,
              reason: 'foundational_activation_failed',
            },
          } as any,
          `foundational-refund:${key}`,
        );
      } catch (refundErr) {
        this.logger.error(
          `Foundational wallet activation failed and refund failed for enrolment ${enrolment.id}: ${
            refundErr instanceof Error ? refundErr.message : String(refundErr)
          }`,
        );
      }
      throw err;
    }
  }
}
