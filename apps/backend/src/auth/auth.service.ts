import {
  Injectable,
  Optional,
  BadRequestException,
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import * as nodemailer from 'nodemailer';
import axios from 'axios';
import { OnboardingRoute, Prisma, Role } from '@prisma/client';
import { RegisterDto } from './dto/register.dto';
import { RegisterAccountDto } from '../onboarding/dto/onboarding.dto';
import {
  AuthOnboardingSummary,
  OnboardingService,
} from '../onboarding/onboarding.service';
import { OnboardingStage } from '../onboarding/onboarding-stage';
import { ssoUserInfoSelect } from './profile-selects';
import { buildSsoIdentity } from './sso-identity';
import { hashRefreshToken, parseTtlSeconds } from './refresh-session.util';
import { rethrowAsConflictOnUniqueViolation } from '../common/prisma-errors.util';
import {
  ensureUserReferralCode,
  generateUniqueReferralCode,
} from '../common/referral/referral.util';
import { RedisService } from '../redis/redis.service';
import { LocationAssignmentService } from '../geography/location-assignment.service';
import type { ResolvedPostcode } from '../geography/postcode.service';
import { BusinessAcquisitionService } from '../affiliate/business-acquisition.service';
import { ProfileSyncService } from '../profile-sync/profile-sync.service';
import { AffiliateReferralService } from '../local-affiliate/affiliate-referral.service';
import { appSupportsRole } from '../common/profile-sync/profile-sync.constants';
import {
  OTP_COOLDOWN_SECONDS,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_SECONDS,
  OtpPurpose,
  OtpRecord,
  hashOtp,
  normalizeOtpEmail,
  otpCooldownKey,
  otpKey,
  verifyOtpHash,
} from './otp.util';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private _smtpTransporter: nodemailer.Transporter | null = null;

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private config: ConfigService,
    private redis: RedisService,
    private locationAssignment: LocationAssignmentService,
    private businessAcquisition: BusinessAcquisitionService,
    private profileSync: ProfileSyncService,
    @Optional() private readonly affiliateReferrals?: AffiliateReferralService,
    @Optional() private readonly onboardingService?: OnboardingService,
  ) {}

  private getSmtpTransporter(): nodemailer.Transporter | null {
    if (this._smtpTransporter) {
      return this._smtpTransporter;
    }
    const smtpHost = this.config.get<string>('SMTP_HOST');
    const smtpPort = this.config.get<string>('SMTP_PORT');
    const smtpUser = this.config.get<string>('SMTP_USER');
    const smtpPass = this.config.get<string>('SMTP_PASS')
      ? this.config.get<string>('SMTP_PASS')!.replace(/\s+/g, '')
      : undefined;

    if (!smtpHost || !smtpUser || !smtpPass) {
      return null;
    }

    this._smtpTransporter = nodemailer.createTransport({
      host: smtpHost,
      port: parseInt(smtpPort || '587', 10),
      secure: parseInt(smtpPort || '587', 10) === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });

    return this._smtpTransporter;
  }

  private isMockOtp(): boolean {
    const mockEnabled = this.config.get<string>('MOCK_OTP') === 'true';
    const isProduction = this.config.get<string>('NODE_ENV') === 'production';
    // Mock mode is a development convenience only — never enabled in production.
    return mockEnabled && !isProduction;
  }

  private generateNumericCode(): string {
    return crypto.randomInt(100000, 1000000).toString();
  }

  /**
   * Resolve `?ref=CODE` to a referrer user id. Unknown codes are rejected
   * with 400 so typos surface instead of silently dropping attribution.
   * Soft-deleted accounts are excluded — a deleted account must not receive
   * new referrals.
   */
  private async resolveReferrerId(
    tx: { user: { findUnique: any; findFirst?: any } },
    referredByCode?: string,
  ): Promise<string | null> {
    const code = referredByCode?.trim().toUpperCase();
    if (!code) return null;
    const lookup = tx.user.findFirst
      ? tx.user.findFirst({
          where: { referralCode: code, deletedAt: null },
          select: { id: true },
        })
      : tx.user.findUnique({
          where: { referralCode: code },
          select: { id: true },
        });
    const referrer = await lookup;
    if (!referrer) {
      throw new BadRequestException('Invalid referral code');
    }
    return referrer.id;
  }

  /**
   * Server-side pepper for OTP HMAC hashing. Plain SHA-256 of a 6-digit code
   * is brute-forceable (1M combos) — the pepper makes offline attacks infeasible.
   * Production fails closed when OTP_PEPPER is missing (see AppModule.validateEnv);
   * non-production falls back to JWT_SECRET, then a dev-only constant.
   */
  private getOtpPepper(): string {
    const pepper = this.config.get<string>('OTP_PEPPER') ?? process.env.OTP_PEPPER;
    if (pepper && pepper.trim() !== '') return pepper;
    const isProduction =
      this.config.get<string>('NODE_ENV') === 'production' || process.env.NODE_ENV === 'production';
    if (isProduction) {
      throw new Error('OTP_PEPPER environment variable is required in production.');
    }
    return (
      this.config.get<string>('JWT_SECRET') ?? process.env.JWT_SECRET ?? 'dev-otp-pepper'
    );
  }

  /**
   * Fail-closed in production when Redis is down — an in-memory fallback does
   * not coordinate across instances and must not silently accept OTP traffic.
   * Non-production (dev/test) uses RedisService's in-memory fallback.
   */
  private ensureOtpStoreAvailable(): void {
    if (process.env.NODE_ENV === 'test') return;
    const isProduction =
      this.config.get<string>('NODE_ENV') === 'production' || process.env.NODE_ENV === 'production';
    if (isProduction && !this.redis.isAvailable()) {
      throw new ServiceUnavailableException('Verification service temporarily unavailable');
    }
  }

  private async storeOtpCode(purpose: OtpPurpose, email: string, code: string): Promise<void> {
    const normalizedEmail = normalizeOtpEmail(email);
    const record: OtpRecord = { h: hashOtp(code, this.getOtpPepper()), attempts: 0 };
    await this.redis.set(otpKey(purpose, normalizedEmail), record, OTP_TTL_SECONDS);
    await this.redis.set(
      otpCooldownKey(purpose, normalizedEmail),
      { issuedAt: Date.now() },
      OTP_COOLDOWN_SECONDS,
    );
  }

  private async verifyOtpCode(purpose: OtpPurpose, email: string, code: string): Promise<boolean> {
    const normalizedEmail = normalizeOtpEmail(email);
    this.ensureOtpStoreAvailable();
    const key = otpKey(purpose, normalizedEmail);
    const record = await this.redis.get<OtpRecord>(key);
    if (!record) return false;
    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      await this.redis.del(key);
      return false;
    }
    if (verifyOtpHash(code, record.h, this.getOtpPepper())) {
      await this.redis.del(key);
      return true;
    }
    const nextAttempts = record.attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await this.redis.del(key);
      return false;
    }
    const remainingTtl = await this.redis.ttl(key);
    await this.redis.set(
      key,
      { h: record.h, attempts: nextAttempts } satisfies OtpRecord,
      remainingTtl && remainingTtl > 0 ? remainingTtl : OTP_TTL_SECONDS,
    );
    return false;
  }

  private hashToken(token: string): string {
    return hashRefreshToken(token);
  }

  /**
   * Phase 3: parse a TTL env value into seconds (shared util).
   * Falls back fail-safe on garbage input (never fail-open).
   */
  private parseTtlSeconds(raw: string | undefined, fallbackSeconds: number): number {
    return parseTtlSeconds(raw, fallbackSeconds);
  }

  /**
   * Phase 3 (G4): spec access TTL is 15m. JWT_ACCESS_TTL may override
   * (accepts "15m", "1h", or seconds); default is 15m.
   */
  private accessTtlSeconds(): number {
    return this.parseTtlSeconds(this.config.get<string>('JWT_ACCESS_TTL'), 900);
  }

  private refreshTtlSeconds(): number {
    return this.parseTtlSeconds(this.config.get<string>('JWT_REFRESH_TTL'), 7 * 86400);
  }

  private accessCookieMaxAgeMs(): number {
    return this.accessTtlSeconds() * 1000;
  }

  /**
   * Phase 3: issue a bound access+refresh pair and persist the hashed refresh.
   * Access carries `tv` (User.tokenVersion) so role-change / ban / password
   * reset invalidates outstanding tokens via JwtStrategy.
   */
  private async issueTokenPair(
    user: { id: string; email: string; role: string; tokenVersion?: number | null },
    claims: { name: string; businessId: string | null },
    meta?: { userAgent?: string; ip?: string },
  ) {
    const tokenVersion = user.tokenVersion ?? 0;
    const accessJti = crypto.randomUUID();
    const refreshJti = crypto.randomUUID();
    const accessPayload = {
      jti: accessJti,
      sub: user.id,
      email: user.email,
      role: user.role,
      tv: tokenVersion,
      name: claims.name,
      businessId: claims.businessId,
    };
    const refreshPayload = {
      jti: refreshJti,
      type: 'refresh',
      sub: user.id,
      tv: tokenVersion,
    };
    const accessTtl = this.accessTtlSeconds();
    const refreshTtl = this.refreshTtlSeconds();
    const accessToken = this.jwtService.sign(accessPayload, { expiresIn: accessTtl });
    const refreshToken = this.jwtService.sign(refreshPayload, { expiresIn: refreshTtl });
    const expiresAt = new Date(Date.now() + refreshTtl * 1000);
    await this.prisma.refreshSession.create({
      data: {
        userId: user.id,
        jti: refreshJti,
        hashedToken: this.hashToken(refreshToken),
        accessJti,
        expiresAt,
        userAgent: meta?.userAgent ?? null,
        ip: meta?.ip ?? null,
      },
    });
    return { accessToken, refreshToken, accessJti, refreshJti, accessTtl, expiresAt };
  }

  /**
   * Phase 3: rotate a refresh token. Reuse of an already-rotated token is
   * treated as theft: all of the user's sessions are revoked.
   */
  async refreshTokens(
    refreshToken: string,
    meta?: { userAgent?: string; ip?: string },
  ) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }
    let payload: { jti?: string; sub?: string; tv?: number; type?: string };
    try {
      payload = this.jwtService.verify(refreshToken);
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (payload.type !== 'refresh' || !payload.sub || !payload.jti) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    const hashedToken = this.hashToken(refreshToken);
    const session = await this.prisma.refreshSession.findUnique({
      where: { hashedToken },
    });
    if (!session) {
      // Unknown token — possibly a rotated-out session that was cleaned up.
      // Fail closed without side effects.
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (session.revokedAt || session.replacedById) {
      // Reuse detected: revoke everything for this user.
      await this.prisma.refreshSession.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      this.logger.warn(`[Auth] Refresh token reuse detected for user ${session.userId} — all sessions revoked`);
      throw new UnauthorizedException('Refresh token reuse detected');
    }
    if (session.expiresAt < new Date()) {
      await this.prisma.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token expired');
    }
    const user = await this.prisma.user.findFirst({
      where: { id: session.userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        role: true,
        firstName: true,
        lastName: true,
        tokenVersion: true,
        businessProfile: {
          select: {
            id: true,
            businessName: true,
            postcode: true,
            membershipStatus: true,
            membershipPlanName: true,
            membershipExpiresAt: true,
            hasPaidVerificationFee: true,
            verificationFeePaidAt: true,
            trialAccessDays: true,
            trialAccessExpiresAt: true,
            createdAt: true,
            selectedRoute: true,
            pendingRouteSelection: true,
            profileSetupCompletedAt: true,
            onboardingState: true,
          },
        },
        customerProfile: { select: { postcode: true, membershipStatus: true } },
      },
    });
    if (!user) {
      await this.prisma.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('User not found');
    }
    if ((payload.tv ?? 0) !== user.tokenVersion) {
      await this.prisma.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Session revoked. Please log in again.');
    }
    const businessId = user.businessProfile?.id || null;
    const name =
      user.businessProfile?.businessName ||
      `${user.firstName || ''} ${user.lastName || ''}`.trim() ||
      user.email.split('@')[0];
    const pair = await this.issueTokenPair(user, { name, businessId }, meta);
    await this.prisma.refreshSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date(), replacedById: pair.refreshJti },
    });
    return {
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
      auth: { accessToken: pair.accessToken, refreshToken: pair.refreshToken },
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        name,
        businessId,
        isOnboarded: !!businessId,
      },
    };
  }

  /**
   * Phase 3: revoke sessions. With no `refreshToken`, revokes every session
   * for the user (logout-everywhere). With one, revokes just that session —
   * and its bound access `jti` is rejected by JwtStrategy until it expires.
   */
  async logout(userId: string, refreshToken?: string): Promise<{ success: boolean }> {
    if (refreshToken) {
      const session = await this.prisma.refreshSession.findUnique({
        where: { hashedToken: this.hashToken(refreshToken) },
      });
      if (session && session.userId === userId) {
        await this.prisma.refreshSession.update({
          where: { id: session.id },
          data: { revokedAt: new Date() },
        });
      }
    } else {
      await this.prisma.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { success: true };
  }

  /** Phase 3: bump User.tokenVersion to invalidate outstanding access tokens. */
  async revokeUserSessions(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });
    await this.prisma.refreshSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async sendCodeEmail(
    email: string,
    code: string,
    subject: string,
    intro: string,
  ): Promise<void> {
    const fromAddress =
      this.config.get<string>('SMTP_FROM') ||
      process.env.SMTP_FROM ||
      'Central Hub Solution <no-reply@centralhubsolution.com>';

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 12px;">
        <h2 style="color: #ea580c; text-align: center; margin-bottom: 20px;">Central Hub Solution</h2>
        <p>Hello,</p>
        <p>${intro}</p>
        <div style="background-color: #f9fafb; padding: 15px; border-radius: 8px; text-align: center; margin: 20px 0; border: 1px solid #e5e7eb;">
          <span style="font-size: 32px; font-weight: bold; letter-spacing: 4px; color: #111827;">${code}</span>
        </div>
        <p style="color: #6b7280; font-size: 14px;">This code is valid for 10 minutes. If you did not make this request, you can safely ignore this email.</p>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
        <p style="color: #9ca3af; font-size: 12px; text-align: center;">© 2026 Central Hub Solution. All rights reserved.</p>
      </div>
    `;

    // Preferred path: Resend transactional email API (RESEND_API_KEY configured).
    const isProduction =
      this.config.get<string>('NODE_ENV') === 'production' || process.env.NODE_ENV === 'production';
    const rawResendApiKey = this.config.get<string>('RESEND_API_KEY') || process.env.RESEND_API_KEY;
    const resendApiKey = rawResendApiKey ? rawResendApiKey.replace(/['"\s]+/g, '') : undefined;
    if (resendApiKey) {
      const maskedKey = `${resendApiKey.slice(0, 7)}...${resendApiKey.slice(-4)}`;
      this.logger.log(`[Resend] Sending email to ${email} (key: ${maskedKey})`);
      let lastError: any;
      // Resend occasionally exceeds the 10s budget on a cold connection.
      // Retry transient failures once so a single slow call does not fail the
      // whole signup with "Could not send verification email".
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          const response = await axios.post(
            'https://api.resend.com/emails',
            { from: fromAddress, to: [email], subject, html },
            {
              headers: {
                Authorization: `Bearer ${resendApiKey}`,
                'Content-Type': 'application/json',
              },
              timeout: 12000,
            },
          );
          this.logger.log(`[Resend] Email sent to ${email} (id=${response.data?.id ?? 'n/a'})`);
          return;
        } catch (err: any) {
          lastError = err;
          const status = err.response?.status;
          const retryable = !status || status >= 500 || status === 429;
          if (!retryable || attempt === 2) break;
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
      }

      const errorData = lastError?.response?.data;
      this.logger.error(
        `[Resend] Failed to send email to ${email}: ${JSON.stringify(errorData || lastError?.message)}`,
      );
      // Never leak one-time codes into production logs.
      if (!isProduction) {
        this.logger.warn(`[OTP Fallback] Verification code for ${email}: ${code}`);
      }
    } else {
      this.logger.debug('[Resend] RESEND_API_KEY not set — using SMTP fallback.');
    }

    // Fallback: SMTP via nodemailer (legacy/dev path).
    const transporter = this.getSmtpTransporter();
    if (!transporter) {
      this.logger.error('No email transport is configured — verification code was not emailed.');
      throw new ServiceUnavailableException('Could not send verification email. Please try again later.');
    }

    try {
      await transporter.sendMail({
        from: fromAddress,
        to: email,
        subject,
        text: `Your code is: ${code}. It is valid for 10 minutes.`,
        html,
      });
      this.logger.log(`[SMTP Mailer] Email sent successfully to ${email}`);
    } catch (err) {
      this.logger.error('[SMTP Mailer] Failed to send email:', err as any);
      throw new ServiceUnavailableException('Could not send verification email. Please try again later.');
    }
  }

  async sendOtp(email: string): Promise<{ success: boolean; code?: string; mode: 'mock' | 'email' }> {
    const normalizedEmail = normalizeOtpEmail(email);
    this.ensureOtpStoreAvailable();
    const isMock = this.isMockOtp();

    const cooldown = await this.redis.get(otpCooldownKey('OTP', normalizedEmail));
    if (cooldown) {
      throw new HttpException('Please wait before requesting another code', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = this.generateNumericCode();

    // Pure Redis: hashed code with 10-min TTL. Overwrite invalidates any
    // previously issued, still-open OTP for this email.
    await this.storeOtpCode('OTP', normalizedEmail, code);

    if (isMock) {
      // Dev-only convenience: log the code so it can be read in the terminal.
      this.logger.debug(`[OTP] Verification code for ${normalizedEmail}: ${code}`);
    } else {
      try {
        await this.sendCodeEmail(
          normalizedEmail,
          code,
          'Central Hub Solution - Your Verification Code',
          'We received a request to verify your email address. Please use the following verification code to continue your setup:',
        );
      } catch (err) {
        // Don't leave a live code or cooldown behind if delivery failed.
        await this.redis.del(otpKey('OTP', normalizedEmail));
        await this.redis.del(otpCooldownKey('OTP', normalizedEmail));
        throw err;
      }
    }

    return {
      success: true,
      mode: isMock ? 'mock' : 'email',
      ...(isMock ? { code } : {}),
    };
  }

  async resendOtp(email: string): Promise<{ success: boolean; code?: string; mode: 'mock' | 'email' }> {
    return this.sendOtp(email);
  }

  async verifyOtp(email: string, code: string): Promise<boolean> {
    // Pure Redis: HMAC hash compare, single-use consume, 5-attempt burn.
    return this.verifyOtpCode('OTP', email, code);
  }

  /**
   * Short-lived HMAC proof that an email completed OTP verification. Signed
   * with a dedicated derivation of the OTP pepper so it can never be accepted
   * as an access token by the JWT strategy.
   */
  createEmailVerificationToken(email: string): string {
    const normalizedEmail = normalizeOtpEmail(email);
    const payload = Buffer.from(
      JSON.stringify({
        email: normalizedEmail,
        purpose: 'BUSINESS_ACCOUNT_REGISTER',
        exp: Date.now() + 15 * 60 * 1000,
      }),
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', `${this.getOtpPepper()}:email-verification`)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  /** Verifies the OTP proof token and returns the bound normalised email. */
  verifyEmailVerificationToken(token: string): string {
    if (!token || typeof token !== 'string') {
      throw new BadRequestException('Verify your email before creating an account');
    }
    const separator = token.lastIndexOf('.');
    if (separator <= 0) {
      throw new BadRequestException('Invalid email verification token');
    }
    const payload = token.slice(0, separator);
    const sig = token.slice(separator + 1);
    const expected = crypto
      .createHmac('sha256', `${this.getOtpPepper()}:email-verification`)
      .update(payload)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expected);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      throw new BadRequestException('Invalid email verification token');
    }
    let parsed: { email?: unknown; purpose?: unknown; exp?: unknown };
    try {
      parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      throw new BadRequestException('Invalid email verification token');
    }
    if (
      parsed.purpose !== 'BUSINESS_ACCOUNT_REGISTER' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      throw new BadRequestException(
        'Email verification has expired. Please verify your email again.',
      );
    }
    return normalizeOtpEmail(parsed.email);
  }

  /**
   * Account-first business registration: email + password + OTP proof only.
   * Creates a shell BusinessProfile that is completed later behind the setup
   * gate; legacy POST /auth/register stays untouched.
   */
  async registerBusinessAccount(dto: RegisterAccountDto) {
    if (dto.confirmPassword !== undefined && dto.confirmPassword !== dto.password) {
      throw new BadRequestException('Passwords do not match');
    }
    const email = normalizeOtpEmail(dto.email);
    const tokenEmail = this.verifyEmailVerificationToken(dto.emailVerificationToken);
    if (tokenEmail !== email) {
      throw new BadRequestException('Email verification does not match this email address');
    }
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('Email already registered');
    }
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(dto.password, salt);
    const selection = await this.resolveRegistrationIntent(dto.intent);
    const newUser = await this.createAccountFirstBusiness({
      email,
      passwordHash,
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
      selection,
      referredByCode: dto.referredByCode,
      localAffiliateTrackingCode: dto.localAffiliateTrackingCode,
      affiliateInvite: dto.affiliateInvite,
    });
    return this.login(newUser);
  }

  /**
   * Google account-first registration (mode=register-business). Authentication
   * only — never searches, claims, or imports a Google Business Profile.
   */
  async registerBusinessAccountWithGoogle(input: {
    email: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    intent?: Parameters<OnboardingService['validateRouteSelection']>[0];
    referredByCode?: string;
    localAffiliateTrackingCode?: string;
    affiliateInvite?: string;
  }) {
    const email = normalizeOtpEmail(input.email);
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('Email already registered');
    }
    const randomPassword = crypto.randomBytes(24).toString('hex');
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(randomPassword, salt);
    const selection = await this.resolveRegistrationIntent(input.intent);
    const newUser = await this.createAccountFirstBusiness({
      email,
      passwordHash,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
      selection,
      referredByCode: input.referredByCode,
      localAffiliateTrackingCode: input.localAffiliateTrackingCode,
      affiliateInvite: input.affiliateInvite,
    });
    return this.login(newUser);
  }

  private async resolveRegistrationIntent(
    intent: Parameters<OnboardingService['validateRouteSelection']>[0] | undefined,
  ): Promise<Record<string, unknown> | null> {
    if (!intent) return null;
    const hasValues = Object.values(intent).some(
      (value) => value !== undefined && value !== null && value !== '',
    );
    if (!hasValues) return null;
    if (!this.onboardingService) return null;
    try {
      return await this.onboardingService.validateRouteSelection(intent);
    } catch (err) {
      if (err instanceof BadRequestException) {
        this.logger.warn(`Ignoring invalid registration route intent: ${err.message}`);
        return null;
      }
      throw err;
    }
  }

  private async createAccountFirstBusiness(input: {
    email: string;
    passwordHash: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    selection: Record<string, unknown> | null;
    referredByCode?: string;
    localAffiliateTrackingCode?: string;
    affiliateInvite?: string;
  }) {
    const email = normalizeOtpEmail(input.email);
    const businessName = this.deriveBusinessName(
      { firstName: input.firstName, lastName: input.lastName },
      email,
    );

    const affiliateInvitation = input.affiliateInvite
      ? await this.businessAcquisition.resolveInvitationForRegistration(input.affiliateInvite)
      : null;
    const localReferralLink =
      input.localAffiliateTrackingCode && this.affiliateReferrals
        ? await this.affiliateReferrals.resolveTrackingCode(
            String(input.localAffiliateTrackingCode),
            Role.BUSINESS,
          )
        : null;

    const selection = input.selection;
    const onboardingState = selection ? 'ROUTE_PAYMENT_PENDING' : 'ACCOUNT_ONLY';
    const selectedRoute = selection ? (selection.route as OnboardingRoute) : null;
    const now = new Date();

    let newUser;
    try {
      newUser = await this.prisma.$transaction(async (tx) => {
        const referredById =
          affiliateInvitation?.affiliateUserId ??
          localReferralLink?.localAffiliate.userId ??
          (await this.resolveReferrerId(tx, input.referredByCode));
        const referralCode = await generateUniqueReferralCode(tx);
        return tx.user.create({
          data: {
            email,
            password: input.passwordHash,
            role: Role.BUSINESS,
            referralCode,
            referredById,
            firstName: input.firstName || '',
            lastName: input.lastName || '',
            registrationSource: 'account_first',
            businessProfile: {
              create: {
                businessName,
                businessType: 'pending',
                country: 'United Kingdom',
                phone: input.phone || '',
                email,
                postcode: null,
                sectorId: null,
                profileSetupCompletedAt: null,
                onboardingState,
                selectedRoute,
                selectedRouteAt: selection ? now : null,
                pendingRouteSelection: selection
                  ? (selection as Prisma.InputJsonValue)
                  : undefined,
              },
            },
            wallet: {
              create: { balance: 0, currency: 'GBP', status: 'ACTIVE' },
            },
          },
          include: { businessProfile: true },
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Email already registered');
      }
      throw e;
    }

    if (newUser?.businessProfile?.id) {
      if (affiliateInvitation) {
        try {
          await this.businessAcquisition.applyInvitationToBusiness(affiliateInvitation.id, {
            businessId: newUser.businessProfile.id,
            userId: newUser.id,
            email,
          });
          // Intentionally do NOT mark onboarding complete here — attribution
          // completes only after the business setup gate is finished.
        } catch (error) {
          this.logger.error(
            `Could not apply affiliate invitation ${affiliateInvitation.id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }
      if (localReferralLink) {
        try {
          await this.affiliateReferrals?.linkReferredUser({
            referredUserId: newUser.id,
            trackingLinkId: localReferralLink.id,
            offerId: localReferralLink.offerId,
            localAffiliateId: localReferralLink.localAffiliateId,
          });
        } catch (error) {
          this.logger.error(
            `Could not link local affiliate referral: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }
    }

    return newUser;
  }

  async sendForgotPasswordCode(email: string): Promise<{ success: boolean; resetCode?: string; mode: 'mock' | 'email' }> {
    const normalizedEmail = normalizeOtpEmail(email);
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      throw new ConflictException('User with this email does not exist');
    }

    this.ensureOtpStoreAvailable();
    const cooldown = await this.redis.get(otpCooldownKey('PASSWORD_RESET', normalizedEmail));
    if (cooldown) {
      throw new HttpException('Please wait before requesting another code', HttpStatus.TOO_MANY_REQUESTS);
    }

    const isMock = this.isMockOtp();
    const code = this.generateNumericCode();

    // Pure Redis: hashed code with 10-min TTL. Overwrite invalidates any
    // previously issued, still-open reset code for this user.
    await this.storeOtpCode('PASSWORD_RESET', normalizedEmail, code);

    if (isMock) {
      this.logger.debug(`[Reset Password] Reset code for ${normalizedEmail}: ${code}`);
    } else {
      try {
        await this.sendCodeEmail(
          normalizedEmail,
          code,
          'Central Hub Solution - Reset Your Password',
          'We received a request to reset your password. Please use the following code to continue:',
        );
      } catch (err) {
        await this.redis.del(otpKey('PASSWORD_RESET', normalizedEmail));
        await this.redis.del(otpCooldownKey('PASSWORD_RESET', normalizedEmail));
        throw err;
      }
    }

    return {
      success: true,
      mode: isMock ? 'mock' : 'email',
      ...(isMock ? { resetCode: code } : {}),
    };
  }

  async verifyResetCode(email: string, code: string): Promise<boolean> {
    // Pure Redis: HMAC hash compare, single-use consume, 5-attempt burn.
    return this.verifyOtpCode('PASSWORD_RESET', email, code);
  }

  async resetPassword(data: any): Promise<boolean> {
    const email = data.email ? data.email.toLowerCase().trim() : '';
    const code = data.code;
    const newPassword = data.newPassword;

    const isValid = await this.verifyResetCode(email, code);
    if (!isValid) {
      throw new UnauthorizedException('Invalid or expired reset code');
    }

    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    await this.prisma.user.update({
      where: { email },
      // Phase 3: password change invalidates outstanding access (tv bump)
      // and kills refresh sessions.
      data: { password: passwordHash, tokenVersion: { increment: 1 } },
    });
    const changed = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (changed) {
      await this.prisma.refreshSession.updateMany({
        where: { userId: changed.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    return true;
  }

  /** Phase 3: cookie lifetime for `mcom_session` (mirrors access TTL). */
  getAccessCookieMaxAgeMs(): number {
    return this.accessCookieMaxAgeMs();
  }

  async validateUser(email: string, password?: string): Promise<any> {
    const normalizedEmail = email ? email.toLowerCase().trim() : '';
    // findFirst (not findUnique) so soft-deleted users stay locked out.
    // Phase 6: minimal select — login() reuses the included profile, so the
    // fallback query below only fires for callers passing a bare `{ id }`.
    const user = await this.prisma.user.findFirst({
      where: { email: normalizedEmail, deletedAt: null },
      select: {
        id: true,
        email: true,
        role: true,
        password: true,
        firstName: true,
        lastName: true,
        referralCode: true,
        tokenVersion: true,
        businessProfile: {
          select: {
            id: true,
            businessName: true,
            postcode: true,
            membershipStatus: true,
            membershipPlanName: true,
            membershipExpiresAt: true,
            hasPaidVerificationFee: true,
            verificationFeePaidAt: true,
            trialAccessDays: true,
            trialAccessExpiresAt: true,
            createdAt: true,
            selectedRoute: true,
            pendingRouteSelection: true,
            profileSetupCompletedAt: true,
            onboardingState: true,
          },
        },
        customerProfile: { select: { postcode: true, membershipStatus: true } },
      },
    });

    if (user && password) {
      const isMatch = await bcrypt.compare(password, user.password);
      if (isMatch) {
        const { password, ...result } = user;
        return result;
      }
    }
    return null;
  }

  async login(user: any, meta?: { userAgent?: string; ip?: string }) {
    let businessProfile = user.businessProfile;
    if (businessProfile?.deletedAt) {
      businessProfile = null;
    }
    if (!businessProfile && user.id) {
      businessProfile = await this.prisma.businessProfile.findFirst({
        where: { userId: user.id, deletedAt: null },
      });
    }

    // Customers must have a postcode so they can be placed in their local
    // hierarchy. Callers (e.g. OAuth provisioning) that could not collect one
    // yet get `needsPostcode: true` so the app can prompt for it.
    let customerPostcode: string | null = user.customerProfile?.postcode ?? null;
    if (
      user.role === Role.CUSTOMER &&
      user.customerProfile === undefined &&
      user.id
    ) {
      const customerProfile = await this.prisma.customerProfile.findFirst({
        where: { userId: user.id, deletedAt: null },
        select: { postcode: true },
      });
      customerPostcode = customerProfile?.postcode ?? null;
    }

    const businessId = businessProfile?.id || null;
    const name = businessProfile?.businessName || user.name || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email.split('@')[0];

    // G6: the packages read and the token-pair write are independent once
    // businessId/name are resolved — run them concurrently instead of
    // sequentially to cut one round-trip off the login hot path.
    const packagesPromise = (async () => {
      if (!businessId) return [];
      const now = new Date();
      const packages = await this.prisma.platformPackage.findMany({
        where: {
          businessId,
          status: 'active',
          OR: [
            { expiresAt: null },
            { expiresAt: { gt: now } },
          ],
        },
        select: {
          platform: true,
          externalPlanId: true,
          planName: true,
          planType: true,
          expiresAt: true,
          billingCycle: true,
          amount: true,
          currency: true,
        },
      });
      return packages.map((p) => ({
        platform: p.platform,
        planId: p.externalPlanId,
        planName: p.planName,
        planType: p.planType,
        expiresAt: p.expiresAt,
        billingCycle: p.billingCycle,
        amount: p.amount,
        currency: p.currency,
      }));
    })();

    // Phase 3: bound access+refresh pair, refresh persisted hashed with rotation.
    const pairPromise = this.issueTokenPair(
      { id: user.id, email: user.email, role: user.role, tokenVersion: user.tokenVersion ?? 0 },
      { name, businessId },
      meta,
    );

    const [activePlans, { accessToken, refreshToken }, onboardingSummary] = await Promise.all([
      packagesPromise,
      pairPromise,
      this.buildAuthOnboardingSummary(user, businessProfile),
    ]);

    return {
      accessToken,
      refreshToken,
      auth: {
        accessToken,
        refreshToken,
      },
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        name,
        businessId,
        referralCode: user.referralCode ?? null,
        isOnboarded: !!businessId,
        // Location placement: customers are located by postcode; the app uses
        // `needsPostcode` to force postcode capture when it is missing.
        postcode:
          user.role === Role.CUSTOMER
            ? customerPostcode
            : businessProfile?.postcode ?? null,
        needsPostcode: user.role === Role.CUSTOMER && !customerPostcode,
        activePlans,
        onboardingStage: onboardingSummary.onboardingStage,
        profileSetupCompleted: onboardingSummary.profileSetupCompleted,
        selectedRoute: onboardingSummary.selectedRoute,
        pendingRouteSelection: onboardingSummary.pendingRouteSelection,
        foundationalAccess: onboardingSummary.foundationalAccess,
      },
    };
  }

  /** Backward-compatible auth onboarding additions for login/me responses. */
  async getMeOnboardingSummary(user: {
    id: string;
    role: Role;
    businessProfile?: any;
  }): Promise<AuthOnboardingSummary> {
    return this.buildAuthOnboardingSummary(user, user.businessProfile ?? null);
  }

  private async buildAuthOnboardingSummary(
    user: { id: string; role: Role; customerProfile?: { membershipStatus: string } | null },
    businessProfile: any,
  ): Promise<AuthOnboardingSummary> {
    if (this.onboardingService) {
      try {
        return await this.onboardingService.getAuthSummary({
          id: user.id,
          role: user.role,
          businessProfile: businessProfile ?? null,
          customerProfile: user.customerProfile ?? null,
        });
      } catch (err) {
        this.logger.warn(
          `Could not compute onboarding summary: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return this.fallbackOnboardingSummary(user.role, businessProfile);
  }

  private fallbackOnboardingSummary(
    role: Role,
    profile: any,
  ): AuthOnboardingSummary {
    const empty: AuthOnboardingSummary = {
      onboardingStage: null,
      profileSetupCompleted: false,
      selectedRoute: null,
      pendingRouteSelection: null,
      foundationalAccess: { active: false },
    };
    if (role !== Role.BUSINESS || !profile) return empty;
    // Legacy fixtures missing the new fields are treated as completed setup
    // (mirrors the migration backfill for pre-existing profiles).
    const profileSetupCompleted = profile.profileSetupCompletedAt !== null;
    const stage: OnboardingStage = profileSetupCompleted
      ? 'DASHBOARD'
      : profile.selectedRoute || profile.pendingRouteSelection
        ? 'ROUTE_PAYMENT_PENDING'
        : 'ACCOUNT_ONLY';
    return {
      ...empty,
      onboardingStage: stage,
      profileSetupCompleted,
      selectedRoute: profile.selectedRoute ?? null,
      pendingRouteSelection:
        stage === 'ROUTE_PAYMENT_PENDING' ? profile.pendingRouteSelection ?? null : null,
    };
  }

  /**
   * Resolve a non-empty display name for a business account.
   *
   * Order: explicit submitted name → owner full name → email local-part.
   * This guarantees the persisted `businessName` is never blank/placeholder,
   * even for older clients that only send credentials.
   */
  private deriveBusinessName(data: any, email: string): string {
    const submitted = typeof data?.businessName === 'string'
      ? data.businessName.trim()
      : '';
    if (submitted) return submitted;

    const fullName = [data?.firstName, data?.lastName]
      .filter((part) => typeof part === 'string' && part.trim())
      .map((part: string) => part.trim())
      .join(' ')
      .trim();
    if (fullName) return `${fullName}'s Business`;

    const localPart = email.split('@')[0]?.replace(/[._-]+/g, ' ').trim();
    if (localPart) {
      return `${localPart.replace(/\b\w/g, (c) => c.toUpperCase())} Business`;
    }

    return 'New Business';
  }

  async registerBusiness(data: any) {
    const email = data.email ? data.email.toLowerCase().trim() : '';
    const existing = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existing) {
      throw new ConflictException('Email already registered');
    }

    // UK postcode is mandatory for every business signup and is validated
    // against postcodes.io/Nominatim before the account is created.
    const submittedPostcode = (data.postcode || '').trim();
    if (!submittedPostcode) {
      throw new BadRequestException('A UK postcode is required for business registration.');
    }
    const resolvedPostcode = await this.locationAssignment.resolvePostcode(submittedPostcode);

    // Never persist an empty/placeholder business name. Prefer the submitted
    // name, then the owner's name, then a readable email-derived fallback.
    const businessName = this.deriveBusinessName(data, email);

    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(data.password || 'password123', salt);

    // A tracked affiliate invitation outranks a generic ?ref= code: it is
    // created for this specific business and carries the acquisition record.
    const affiliateInvitation = data.affiliateInvite
      ? await this.businessAcquisition.resolveInvitationForRegistration(data.affiliateInvite)
      : null;

    const localReferralLink = data.localAffiliateTrackingCode
      ? await this.affiliateReferrals?.resolveTrackingCode(
          String(data.localAffiliateTrackingCode),
          Role.BUSINESS,
        )
      : null;

    // Create user, business profile, and wallet atomically.
    // Phase 5: a trashed row may still hold the email (hidden by the
    // soft-delete extension) — translate the unique violation to a 409.
    let newUser;
    try {
      newUser = await this.prisma.$transaction(async (tx) => {
      const referredById =
        affiliateInvitation?.affiliateUserId ??
        localReferralLink?.localAffiliate.userId ??
        (await this.resolveReferrerId(tx, data.referredByCode));
      const referralCode = await generateUniqueReferralCode(tx);
      const user = await tx.user.create({
        data: {
          email,
          password: passwordHash,
          role: Role.BUSINESS,
          referralCode,
          referredById,
          // Business onboarding collects the owner's name; persist it so it
          // can be exposed through SSO / profile responses. Older flows omit
          // these fields, so keep them optional.
          firstName: data.firstName || '',
          lastName: data.lastName || '',
          businessProfile: {
            create: {
              businessName,
              businessType: data.businessType || 'retail',
              country: data.country || 'United Kingdom',
              phone: data.phone || '',
              email: email,
              isOnGoogle: data.isOnGoogle || false,
              googlePlaceId: data.googlePlaceId || null,
              address: data.address || '',
              postcode: resolvedPostcode.postcode,
              industry: data.industry || '',
              category: data.category || '',
              description: data.description || '',
              website: data.website || '',
              openingHours: data.openingHours || '',
              socialMedia: data.socialMedia || '',
              // Legacy registration already collects the setup fields.
              profileSetupCompletedAt: new Date(),
              onboardingState: 'DASHBOARD',
            },
          },
          wallet: {
            create: { balance: 0, currency: 'GBP', status: 'ACTIVE' },
          },
        },
        include: {
          businessProfile: true,
        },
      });
      return user;
      });
    } catch (e) {
      rethrowAsConflictOnUniqueViolation(e);
    }

    if (newUser?.businessProfile?.id) {
      try {
        await this.locationAssignment.assignBusiness(newUser.businessProfile.id, {
          postcode: resolvedPostcode.postcode,
          resolvedPostcode,
          sectorId: data.sectorId,
          categoryId: data.categoryId,
          subCategoryId: data.subCategoryId,
          industry: data.industry,
          category: data.category,
          subCategory: data.subCategory,
        });
      } catch (error) {
        // Registration itself already committed. Surface the assignment failure
        // in logs rather than returning a misleading 500 to the new user.
        this.logger.error(
          `Business ${newUser.businessProfile.id} could not be auto-assigned to a location: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }

      if (affiliateInvitation) {
        try {
          await this.businessAcquisition.applyInvitationToBusiness(affiliateInvitation.id, {
            businessId: newUser.businessProfile.id,
            userId: newUser.id,
            email,
          });
          await this.businessAcquisition.markOnboardingCompleted(newUser.businessProfile.id);
        } catch (error) {
          // Registration succeeded; attribution is reconciled later rather
          // than returning a misleading failure to the new business.
          this.logger.error(
            `Could not apply affiliate invitation ${affiliateInvitation.id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }
      if (localReferralLink) {
        await this.affiliateReferrals?.linkReferredUser({
          referredUserId: newUser.id,
          trackingLinkId: localReferralLink.id,
          offerId: localReferralLink.offerId,
          localAffiliateId: localReferralLink.localAffiliateId,
        });
      }
    }

    return this.login(newUser);
  }

  async registerCustomer(
    data: any,
    options: { requirePostcode?: boolean } = {},
  ) {
    const email = data.email ? data.email.toLowerCase().trim() : '';
    const existing = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existing) {
      throw new ConflictException('Email already registered');
    }

    // A UK postcode is mandatory for every customer signup (it is what places
    // the customer in their City → Borough → High Street → Local Mall).
    // OAuth provisioning (Google) happens before we can ask for it, so that
    // caller opts out and the app prompts for the postcode afterwards.
    const requirePostcode = options.requirePostcode ?? true;
    const submittedPostcode = String(data.postcode ?? '').trim();
    if (!submittedPostcode && requirePostcode) {
      throw new BadRequestException(
        'A UK postcode is required for customer registration.',
      );
    }

    let customerPostcode: string | null = null;
    let resolvedCustomerPostcode: ResolvedPostcode | null = null;
    if (submittedPostcode) {
      resolvedCustomerPostcode = await this.locationAssignment.resolvePostcode(
        submittedPostcode,
      );
      customerPostcode = resolvedCustomerPostcode.postcode;
    }

    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(data.password || 'password123', salt);

    const localReferralLink = data.localAffiliateTrackingCode
      ? await this.affiliateReferrals?.resolveTrackingCode(
          String(data.localAffiliateTrackingCode),
          Role.CUSTOMER,
        )
      : null;

    // Create user + wallet atomically (Phase 5: see registerBusiness for P2002 note)
    let newUser;
    try {
      newUser = await this.prisma.$transaction(async (tx) => {
      const referredById =
        localReferralLink?.localAffiliate.userId ??
        (await this.resolveReferrerId(tx, data.referredByCode));
      const referralCode = await generateUniqueReferralCode(tx);
      const user = await tx.user.create({
        data: {
          email,
          password: passwordHash,
          role: Role.CUSTOMER,
          referralCode,
          referredById,
          firstName: data.firstName || '',
          lastName: data.lastName || '',
          wallet: {
            create: { balance: 0, currency: 'GBP', status: 'ACTIVE' },
          },
          customerProfile: {
            create: customerPostcode ? { postcode: customerPostcode } : {},
          },
        },
        include: { customerProfile: true },
      });
      return user;
      });
    } catch (e) {
      rethrowAsConflictOnUniqueViolation(e);
    }

    if (resolvedCustomerPostcode && newUser.customerProfile?.id) {
      try {
        await this.locationAssignment.assignCustomer(
          newUser.customerProfile.id,
          resolvedCustomerPostcode.postcode,
          resolvedCustomerPostcode,
        );
      } catch (error) {
        // Registration itself already committed. Log the assignment failure
        // instead of returning a misleading 500 to the new customer.
        this.logger.error(
          `Customer ${newUser.customerProfile.id} could not be auto-assigned to a location: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    if (localReferralLink) {
      await this.affiliateReferrals?.linkReferredUser({
        referredUserId: newUser.id,
        trackingLinkId: localReferralLink.id,
        offerId: localReferralLink.offerId,
        localAffiliateId: localReferralLink.localAffiliateId,
      });
    }

    return this.login(newUser);
  }

  async registerAffiliate(data: RegisterDto) {
    const email = data.email ? data.email.toLowerCase().trim() : '';
    const existing = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existing) {
      throw new ConflictException('Email already registered');
    }

    // UK postcode is mandatory for every affiliate role and is validated before
    // the account is created. Affiliates are also assigned to the same location
    // hierarchy as businesses.
    const submittedPostcode = (data.postcode || '').trim();
    if (!submittedPostcode) {
      throw new BadRequestException('A UK postcode is required for affiliate registration.');
    }
    const resolvedPostcode = await this.locationAssignment.resolvePostcode(submittedPostcode);

    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(data.password || 'password123', salt);

    const rawRole = (data.role || 'AGENT').toString().toUpperCase().replace('-', '_');
    let targetRole: Role = Role.AGENT;
    if (rawRole === 'ACCOUNT_MANAGER' || rawRole === 'MANAGER') {
      targetRole = Role.ACCOUNT_MANAGER;
    } else if (rawRole === 'CONSULTANT') {
      targetRole = Role.CONSULTANT;
    } else {
      targetRole = Role.AGENT;
    }

    const phone = data.phone || data.phoneNumber || null;

    const localReferralLink = data.localAffiliateTrackingCode
      ? await this.affiliateReferrals?.resolveTrackingCode(
          String(data.localAffiliateTrackingCode),
          targetRole,
        )
      : null;

    // Phase 5: see registerBusiness for P2002 note.
    let affiliateUser;
    try {
      affiliateUser = await this.prisma.$transaction(async (tx) => {
      const referredById =
        localReferralLink?.localAffiliate.userId ??
        (await this.resolveReferrerId(tx, data.referredByCode));
      const referralCode = await generateUniqueReferralCode(tx);
      const user = await tx.user.create({
        data: {
          email,
          password: passwordHash,
          role: targetRole,
          referralCode,
          referredById,
          firstName: data.firstName || '',
          lastName: data.lastName || '',
          registrationSource: 'affiliate-portal',
          wallet: {
            create: { balance: 0, currency: 'GBP', status: 'ACTIVE' },
          },
          ...(targetRole === Role.AGENT
            ? {
                agentProfile: {
                  create: {
                    phone,
                    postcode: resolvedPostcode.postcode,
                    status: 'Active',
                    permissions: ['view_tasks', 'submit_deliverables'],
                  },
                },
              }
            : targetRole === Role.ACCOUNT_MANAGER
            ? {
                accountManagerProfile: {
                  create: {
                    phone,
                    postcode: resolvedPostcode.postcode,
                    status: 'Active',
                    assignedBusinesses: 0,
                  },
                },
              }
            : {
                consultantProfile: {
                  create: {
                    phone,
                    postcode: resolvedPostcode.postcode,
                    status: 'Active',
                    specialisation: data.specialisation || 'General Consulting',
                  },
                },
              }),
        },
        include: {
          agentProfile: true,
          accountManagerProfile: true,
          consultantProfile: true,
        },
      });
      return user;
      });
    } catch (e) {
      rethrowAsConflictOnUniqueViolation(e);
    }

    try {
      if (affiliateUser.agentProfile) {
        await this.locationAssignment.assignAffiliate(
          'agent',
          affiliateUser.agentProfile.id,
          resolvedPostcode.postcode,
          resolvedPostcode,
        );
      } else if (affiliateUser.accountManagerProfile) {
        await this.locationAssignment.assignAffiliate(
          'accountManager',
          affiliateUser.accountManagerProfile.id,
          resolvedPostcode.postcode,
          resolvedPostcode,
        );
      } else if (affiliateUser.consultantProfile) {
        await this.locationAssignment.assignAffiliate(
          'consultant',
          affiliateUser.consultantProfile.id,
          resolvedPostcode.postcode,
          resolvedPostcode,
        );
      }
    } catch (error) {
      // Account creation already committed; keep signup successful but surface
      // assignment problems in logs.
      this.logger.error(
        `Affiliate ${affiliateUser.id} could not be auto-assigned to a location: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    if (localReferralLink) {
      await this.affiliateReferrals?.linkReferredUser({
        referredUserId: affiliateUser.id,
        trackingLinkId: localReferralLink.id,
        offerId: localReferralLink.offerId,
        localAffiliateId: localReferralLink.localAffiliateId,
      });
    }

    return this.login(affiliateUser);
  }

  async updateSettings(userId: string, updates: any) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        firstName: updates.firstName !== undefined ? updates.firstName : undefined,
        lastName: updates.lastName !== undefined ? updates.lastName : undefined,
        jobTitle: updates.jobTitle !== undefined ? updates.jobTitle : undefined,
        twoFactorEnabled: updates.twoFactorEnabled !== undefined ? updates.twoFactorEnabled : undefined,
        emailNotifications: updates.emailNotifications !== undefined ? updates.emailNotifications : undefined,
        smsNotifications: updates.smsNotifications !== undefined ? updates.smsNotifications : undefined,
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        jobTitle: true,
        role: true,
        twoFactorEnabled: true,
        emailNotifications: true,
        smsNotifications: true,
      }
    });

    // Account-level identity fields apply to every role (including agents,
    // consultants and account managers, which have no dedicated profile
    // endpoint). Only apps that consume this role receive the event.
    const { role } = updated;
    void this.profileSync.emitProfileUpdated({
      userId: updated.id,
      role,
      changedFields: Object.keys(updates ?? {}),
    });

    return updated;
  }

  /**
   * Self-service account deletion.
   *
   * Soft-deletes the account and its role-specific profile so the audit trail
   * (payments, tasks, messages, referrals) survives. The user can no longer
   * log in: `validateUser` filters `deletedAt`, and every outstanding
   * access/refresh token is revoked here.
   *
   * Restoring the account is an admin-only action (`PATCH
   * /admin/users/:userId/restore`).
   */
  async deleteOwnAccount(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        role: true,
        businessProfile: { select: { id: true } },
        customerProfile: { select: { id: true } },
        agentProfile: { select: { id: true } },
        consultantProfile: { select: { id: true } },
        accountManagerProfile: { select: { id: true } },
      },
    });

    if (!user) {
      throw new NotFoundException('User account not found');
    }

    const deletedAt = new Date();
    const profileId =
      user.businessProfile?.id ??
      user.customerProfile?.id ??
      user.agentProfile?.id ??
      user.consultantProfile?.id ??
      user.accountManagerProfile?.id ??
      null;

    await this.prisma.$transaction(async (tx) => {
      // Soft-delete every role profile that belongs to this user. Only one
      // should exist; updateMany keeps the flow role-agnostic and harmless.
      await tx.businessProfile.updateMany({
        where: { userId, deletedAt: null },
        data: { deletedAt },
      });
      await tx.customerProfile.updateMany({
        where: { userId, deletedAt: null },
        data: { deletedAt },
      });
      await tx.agentProfile.updateMany({
        where: { userId, deletedAt: null },
        data: { deletedAt },
      });
      await tx.consultantProfile.updateMany({
        where: { userId, deletedAt: null },
        data: { deletedAt },
      });
      await tx.accountManagerProfile.updateMany({
        where: { userId, deletedAt: null },
        data: { deletedAt },
      });

      // A deleted affiliate must stop being the contactable account manager
      // for any business. Existing work stays intact for the audit trail.
      await tx.businessProfile.updateMany({
        where: { accountManagerId: userId },
        data: { accountManagerId: null },
      });

      // Hide direct conversations involving this account and remove its group
      // memberships so no other user or affiliate can keep interacting with
      // the deleted account. Message history is preserved.
      const directConversations = await tx.conversation.findMany({
        where: {
          type: 'DIRECT',
          deletedAt: null,
          participants: { some: { userId } },
        },
        select: { id: true },
      });
      if (directConversations.length > 0) {
        await tx.conversation.updateMany({
          where: { id: { in: directConversations.map((c) => c.id) } },
          data: { deletedAt },
        });
      }
      await tx.conversationParticipant.deleteMany({ where: { userId } });

      // Pending message requests must not be delivered to a deleted account.
      await tx.chatMessageRequest.updateMany({
        where: {
          status: 'PENDING',
          OR: [{ senderId: userId }, { receiverId: userId }],
        },
        data: { status: 'REJECTED', respondedAt: deletedAt },
      });

      await tx.user.update({
        where: { id: userId },
        data: { deletedAt, tokenVersion: { increment: 1 } },
      });

      // Access tokens die with the tokenVersion bump; refresh sessions are
      // revoked explicitly so /auth/refresh fails closed immediately.
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: deletedAt },
      });
    });

    // Notify every ecosystem app that consumes this role. Fire-and-forget:
    // the deletion has already committed.
    void this.profileSync.emitProfileDeleted({
      userId: user.id,
      role: user.role,
      profileId,
      deletedAt,
    });

    this.logger.log(`User ${user.id} (${user.role}) deleted their account`);

    return { success: true, deletedAt: deletedAt.toISOString() };
  }

  /**
   * Optional per-client signing secrets for the direct `?sso_token=` handshake.
   *
   * Some ecosystem apps verify that handshake with their own `SSO_SECRET`
   * (a value they already deploy) instead of Central's `SSO_JWT_SECRET`.
   * `SSO_HANDSHAKE_SECRETS` lets Central sign the launch token with the
   * secret the target app already expects, so those apps keep working
   * without a config change or redeploy.
   *
   * Format: `{"<clientId>":"<secret>"}`. Anything else falls back to the
   * default SSO audience secret.
   */
  private getSsoHandshakeSecretOverrides(): Record<string, string> {
    const raw = this.config.get<string>('SSO_HANDSHAKE_SECRETS');
    if (!raw) return {};

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        this.logger.warn('SSO_HANDSHAKE_SECRETS must be a JSON object; ignoring it.');
        return {};
      }
      const overrides: Record<string, string> = {};
      for (const [clientId, secret] of Object.entries(
        parsed as Record<string, unknown>,
      )) {
        if (typeof secret === 'string' && secret.trim()) {
          overrides[clientId] = secret;
        }
      }
      return overrides;
    } catch {
      this.logger.warn('SSO_HANDSHAKE_SECRETS is not valid JSON; ignoring it.');
      return {};
    }
  }

  /**
   * Secret used to sign a launch token. Prefers the target app's configured
   * handshake secret when one is set, otherwise the SSO audience secret.
   */
  private resolveSsoSigningSecret(targetClientId?: string): string | undefined {
    if (targetClientId) {
      const overrides = this.getSsoHandshakeSecretOverrides();
      if (overrides[targetClientId]) {
        return overrides[targetClientId];
      }
    }
    return (
      this.config.get<string>('SSO_JWT_SECRET') ||
      this.config.get<string>('SSO_SECRET')
    );
  }

  async generateSsoToken(userId: string, targetClientId?: string) {
    let user = await this.prisma.user.findUnique({
      where: { id: userId },
      // Same full identity/contact/profile select the OAuth SSO surfaces use,
      // so the launch token carries the same information for every role.
      select: ssoUserInfoSelect,
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    if (
      user.role === Role.BUSINESS &&
      user.businessProfile &&
      (user.businessProfile as { profileSetupCompletedAt?: Date | null }).profileSetupCompletedAt === null
    ) {
      throw new ForbiddenException(
        'Complete your business setup before launching integrated platforms',
      );
    }

    // Lazy backfill so the token always carries a referral code for
    // non-admin accounts, even if the bulk backfill has not run yet.
    const referralCode = await ensureUserReferralCode(this.prisma, user);
    if (referralCode && referralCode !== user.referralCode) {
      user = { ...user, referralCode };
    }

    // Legacy launch-token guard: if the target platform is white-label, apply
    // the same role + grant rule as the OAuth flow. Roles the app serves are
    // admitted directly; only BUSINESS accounts need an explicit Console
    // grant. Keeps the older `?sso_token=` handoff from bypassing grant checks.
    if (targetClientId) {
      const targetClient = await this.prisma.ssoClient.findUnique({
        where: { clientId: targetClientId },
        select: { clientId: true, allowWhitelabel: true, supportedRoles: true },
      });
      if (targetClient?.allowWhitelabel) {
        if (!appSupportsRole(targetClient.supportedRoles as Role[] | undefined, user.role)) {
          throw new ForbiddenException(
            'This white-label platform is not enabled for your account type',
          );
        }
        if (user.role === Role.BUSINESS) {
          if (!user.businessProfile?.id) {
            throw new ForbiddenException(
              'White-label platforms are available to business accounts only',
            );
          }
          const grant = await this.prisma.whitelabelAccess.findUnique({
            where: {
              businessId_clientId: {
                businessId: user.businessProfile.id,
                clientId: targetClient.clientId,
              },
            },
            select: { id: true },
          });
          if (!grant) {
            throw new ForbiddenException(
              'White-label access has not been granted for this business on this platform',
            );
          }
        }
      }
    }

    const identity = buildSsoIdentity(user, {
      frontendUrl: this.config.get<string>('FRONTEND_URL'),
    });

    // `role` keeps its documented business/customer contract for existing
    // consumers. Use `profileType`/`centralRole` for the exact central role
    // (AGENT, CONSULTANT, ACCOUNT_MANAGER, …).
    const role = user.role === Role.BUSINESS ? 'business' : 'customer';
    const issuer = this.config.get<string>('MCOM_CENTRAL_ISSUER') || 'mcom-central';

    // Fetch active platform packages for the platforms claim
    const businessId = identity.businessId;
    const platforms: Record<string, { planId: string; expiresAt: string | null }> = {};

    if (businessId) {
      const now = new Date();
      const packages = await this.prisma.platformPackage.findMany({
        where: {
          businessId,
          status: 'active',
          OR: [
            { expiresAt: null },
            { expiresAt: { gt: now } },
          ],
        },
        select: {
          platform: true,
          externalPlanId: true,
          expiresAt: true,
        },
      });

      for (const p of packages) {
        platforms[p.platform] = {
          planId: p.externalPlanId,
          expiresAt: p.expiresAt?.toISOString() || null,
        };
      }
    }

    // Keep the launch token compact: package rows are resolved over HTTP
    // (userinfo/entitlement) rather than embedded in a 60s JWT.
    const businessProfileClaim = identity.businessProfile
      ? (() => {
          const { packages: _packages, ...rest } = identity.businessProfile!;
          return rest;
        })()
      : null;

    const payload = {
      iss: issuer,
      aud: targetClientId || 'mcom-ecosystem',
      sub: user.id,
      userId: user.id,
      email: user.email,
      // `name` is a display name (business name for BUSINESS, person name for
      // CUSTOMER). Consumers that need structured identity must use the
      // explicit firstName/lastName/businessName claims below.
      name: identity.name,
      firstName: identity.firstName || '',
      lastName: identity.lastName || '',
      fullName: identity.fullName,
      jobTitle: identity.jobTitle,
      role,
      centralRole: user.role,
      profileType: identity.profileType,
      isAffiliate: identity.isAffiliate,
      phone: identity.phone,
      phoneNumber: identity.phone,
      address: identity.address,
      postcode: identity.postcode,
      country: identity.country,
      businessId: identity.businessId,
      businessName: identity.businessName,
      bannerUrl: identity.bannerUrl,
      referralCode: identity.referralCode,
      referralLink: identity.referralLink,
      businessProfile: businessProfileClaim,
      agentProfile: identity.agentProfile,
      consultantProfile: identity.consultantProfile,
      accountManagerProfile: identity.accountManagerProfile,
      customerProfile: identity.customerProfile,
      platforms,
    };

    // Phase 3: SSO tokens are signed with the SSO-only secret. Production
    // fails closed when it is missing; non-production falls back to
    // JWT_SECRET as a dev convenience. A per-client override may be used so
    // ecosystem apps that already verify the handshake with their own
    // SSO_SECRET keep working without a redeploy.
    const ssoSecret = this.resolveSsoSigningSecret(targetClientId);
    const secret = ssoSecret || (this.config.get<string>('NODE_ENV') === 'production'
      ? undefined
      : this.config.get<string>('JWT_SECRET'));
    if (!secret) {
      throw new Error('SSO_JWT_SECRET (or SSO_SECRET) must be configured in production.');
    }

    const ssoToken = this.jwtService.sign(payload, {
      secret,
      expiresIn: '60s',
    });

    return { ssoToken };
  }
}
