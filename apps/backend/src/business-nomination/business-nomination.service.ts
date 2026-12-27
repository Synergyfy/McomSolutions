import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BusinessNominationStatus,
  BusinessNominationVerificationMethod,
  Prisma,
  Role,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { BusinessService } from '../business/business.service';
import { GoogleOAuthService } from '../auth/google-oauth.service';
import { MailService } from '../common/mail/mail.service';
import { LocationAssignmentService } from '../geography/location-assignment.service';
import { UK_POSTCODE_REGEX, deriveOnboardingStage } from '../onboarding/onboarding-stage';
import {
  ClaimBusinessNominationDto,
  CreateBusinessNominationDto,
  QueryBusinessNominationsDto,
} from './dto/business-nomination.dto';

const NOMINATION_TTL_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface NominationActor {
  userId: string;
  role: Role;
  name: string;
  email?: string | null;
  sourceChannel?: string;
}

function maskEmail(email?: string | null): string | null {
  if (!email || !email.includes('@')) return null;
  const [local, domain] = email.split('@');
  if (!local || !domain) return null;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Injectable()
export class BusinessNominationService {
  private readonly logger = new Logger(BusinessNominationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly businessService: BusinessService,
    private readonly googleOAuth: GoogleOAuthService,
    @Optional() private readonly mailService?: MailService,
    @Optional() private readonly locationAssignment?: LocationAssignmentService,
  ) {}

  private frontendUrl(): string {
    return (
      this.config.get<string>('FRONTEND_URL') ||
      process.env.FRONTEND_URL ||
      'http://localhost:3000'
    ).replace(/\/+$/, '');
  }

  buildClaimUrl(claimToken: string): string {
    return `${this.frontendUrl()}/claim-business/${encodeURIComponent(claimToken)}`;
  }

  private serialize(row: any) {
    return {
      ...row,
      claimUrl: this.buildClaimUrl(row.claimToken),
    };
  }

  async resolveActorFromUserId(
    userId: string,
    sourceChannel?: string,
  ): Promise<NominationActor> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        role: true,
        firstName: true,
        lastName: true,
        email: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');
    const name =
      [user.firstName, user.lastName].filter(Boolean).join(' ') ||
      user.email ||
      user.role;
    return {
      userId: user.id,
      role: user.role,
      name,
      email: user.email,
      sourceChannel:
        sourceChannel ||
        (user.role === Role.CUSTOMER
          ? 'CHS_CUSTOMER'
          : user.role === Role.BUSINESS
            ? 'CHS_BUSINESS'
            : user.role === Role.ADMIN
              ? 'CHS_ADMIN'
              : 'AFFILIATE_PORTAL'),
    };
  }

  // ─── Search unmanaged businesses (Google Places + CHS claim status) ───────

  async searchPlacesForNomination(query: string) {
    const trimmed = (query || '').trim();
    if (trimmed.length < 2) {
      return { success: true, data: { places: [], googlePlacesUnavailable: false } };
    }

    let rawPlaces: any[] = [];
    let googlePlacesUnavailable = false;
    try {
      rawPlaces = (await this.businessService.searchGoogleBusinesses(trimmed)) || [];
    } catch (err) {
      this.logger.warn(
        `Google Places search unavailable during nomination lookup: ${
          err instanceof Error ? err.message : err
        }`,
      );
      googlePlacesUnavailable = true;
    }

    const placeIds = rawPlaces
      .map((place) => place.googlePlaceId || place.placeId)
      .filter((id): id is string => Boolean(id));

    const [claimedProfiles, openNominations] = placeIds.length
      ? await Promise.all([
          this.prisma.businessProfile.findMany({
            where: { googlePlaceId: { in: placeIds }, deletedAt: null },
            select: { googlePlaceId: true, id: true, businessName: true },
          }),
          this.prisma.businessNomination.findMany({
            where: {
              googlePlaceId: { in: placeIds },
              status: BusinessNominationStatus.AWAITING_OWNER_VERIFICATION,
              expiresAt: { gt: new Date() },
            },
            select: { googlePlaceId: true, id: true, status: true },
          }),
        ])
      : [[], []];

    const claimedSet = new Set(
      claimedProfiles.map((p) => p.googlePlaceId).filter(Boolean),
    );
    const nominatedSet = new Set(
      openNominations.map((n) => n.googlePlaceId).filter(Boolean),
    );

    const places = rawPlaces.map((place) => {
      const placeId = place.googlePlaceId || place.placeId || null;
      return {
        googlePlaceId: placeId,
        name: place.name || '',
        formattedAddress: place.formattedAddress || '',
        postcode: place.postcode || '',
        phone: place.businessPhone || '',
        website: place.website || '',
        category: Array.isArray(place.types) && place.types[0]
          ? String(place.types[0]).replaceAll('_', ' ')
          : '',
        alreadyClaimed: Boolean(placeId && claimedSet.has(placeId)),
        alreadyNominated: Boolean(placeId && nominatedSet.has(placeId)),
      };
    });

    return {
      success: true,
      data: { places, googlePlacesUnavailable },
    };
  }

  // ─── Create nomination ────────────────────────────────────────────────────

  async createNomination(actor: NominationActor, dto: CreateBusinessNominationDto) {
    const businessName = dto.businessName?.trim();
    if (!businessName) {
      throw new BadRequestException('Business name is required');
    }

    const googlePlaceId = dto.googlePlaceId?.trim() || null;
    const contactEmail = dto.contactEmail?.trim().toLowerCase() || null;
    const contactEmailPermitted = Boolean(contactEmail && dto.contactEmailPermitted);
    const now = new Date();

    if (googlePlaceId) {
      const existingBusiness = await this.prisma.businessProfile.findFirst({
        where: { googlePlaceId, deletedAt: null },
        select: { id: true, businessName: true },
      });
      if (existingBusiness) {
        throw new ConflictException(
          'This business is already registered and claimed on Central Hub Solution',
        );
      }

      const existingNomination = await this.prisma.businessNomination.findFirst({
        where: {
          googlePlaceId,
          status: BusinessNominationStatus.AWAITING_OWNER_VERIFICATION,
          expiresAt: { gt: now },
        },
        select: { id: true },
      });
      if (existingNomination) {
        throw new ConflictException(
          'This business already has an open nomination awaiting owner verification',
        );
      }
    }

    const claimToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(now.getTime() + NOMINATION_TTL_DAYS * DAY_MS);

    let nomination = await this.prisma.businessNomination.create({
      data: {
        claimToken,
        status: BusinessNominationStatus.AWAITING_OWNER_VERIFICATION,
        businessName,
        googlePlaceId,
        address: dto.address?.trim() || null,
        postcode: dto.postcode?.trim().toUpperCase() || null,
        phone: dto.phone?.trim() || null,
        website: dto.website?.trim() || null,
        category: dto.category?.trim() || null,
        contactName: dto.contactName?.trim() || null,
        contactEmail,
        contactEmailPermitted,
        notes: dto.notes?.trim() || null,
        nominatedByUserId: actor.userId,
        nominatedByRole: actor.role,
        nominatedByName: actor.name,
        nominatedByEmail: actor.email || null,
        sourceChannel: actor.sourceChannel || 'CHS',
        expiresAt,
      },
    });

    let invitationSent = false;
    if (contactEmail && contactEmailPermitted) {
      invitationSent = await this.trySendInvitationEmail(nomination);
      if (invitationSent) {
        nomination = await this.prisma.businessNomination.update({
          where: { id: nomination.id },
          data: {
            invitationSentAt: new Date(),
            invitationSentCount: { increment: 1 },
          },
        });
      }
    }

    return {
      success: true,
      data: {
        ...this.serialize(nomination),
        invitationSent,
      },
    };
  }

  private async trySendInvitationEmail(nomination: {
    id: string;
    claimToken: string;
    businessName: string;
    contactName: string | null;
    contactEmail: string | null;
    nominatedByName: string;
    address: string | null;
  }): Promise<boolean> {
    if (!this.mailService || !nomination.contactEmail) return false;
    const claimUrl = this.buildClaimUrl(nomination.claimToken);
    const greeting = nomination.contactName
      ? `Hi ${escapeHtml(nomination.contactName)},`
      : 'Hello,';
    const safeBiz = escapeHtml(nomination.businessName);
    const safeNominator = escapeHtml(nomination.nominatedByName);
    const safeAddress = nomination.address
      ? `<p style="margin:6px 0 0;color:#475569;font-size:13px;">${escapeHtml(nomination.address)}</p>`
      : '';

    try {
      await this.mailService.send({
        to: nomination.contactEmail,
        subject: `${nomination.businessName} has been nominated to join Central Hub Solution`,
        text: `${nomination.nominatedByName} nominated ${nomination.businessName} to join Central Hub Solution. Review and verify ownership here: ${claimUrl}`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a;line-height:1.5;">
            <h2 style="margin:0 0 12px;font-size:20px;">Your business has been nominated on Central Hub Solution</h2>
            <p>${greeting}</p>
            <p><strong>${safeNominator}</strong> has nominated <strong>${safeBiz}</strong> to join the MCOM Central Hub Solution ecosystem.</p>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin:16px 0;">
              <p style="margin:0;font-weight:600;color:#0f172a;">${safeBiz}</p>
              ${safeAddress}
              <p style="margin:6px 0 0;font-size:12px;color:#b45309;">Status: Awaiting owner verification</p>
            </div>
            <p>Sign in or create your Central Hub Solution business account to review this nomination, verify ownership, and continue onboarding:</p>
            <p style="margin:20px 0;">
              <a href="${escapeHtml(claimUrl)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;font-size:14px;">
                Review &amp; Claim Business
              </a>
            </p>
            <p style="font-size:12px;color:#64748b;">If you did not expect this invitation, you can safely ignore this email.</p>
          </div>
        `,
      });
      return true;
    } catch (err) {
      this.logger.warn(
        `Could not send nomination email for ${nomination.id}: ${
          err instanceof Error ? err.message : err
        }`,
      );
      return false;
    }
  }

  // ─── Listing & management ─────────────────────────────────────────────────

  async listMyNominations(userId: string, query: QueryBusinessNominationsDto = {}) {
    const where: Prisma.BusinessNominationWhereInput = {
      nominatedByUserId: userId,
    };
    if (query.status) where.status = query.status;
    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { businessName: { contains: term, mode: 'insensitive' } },
        { postcode: { contains: term, mode: 'insensitive' } },
        { contactEmail: { contains: term, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.businessNomination.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        claimedBusiness: {
          select: { id: true, businessName: true, membershipStatus: true },
        },
      },
      take: 100,
    });

    return {
      success: true,
      data: rows.map((row) => this.serialize(row)),
    };
  }

  async listAdminNominations(query: QueryBusinessNominationsDto = {}) {
    const where: Prisma.BusinessNominationWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { businessName: { contains: term, mode: 'insensitive' } },
        { postcode: { contains: term, mode: 'insensitive' } },
        { contactEmail: { contains: term, mode: 'insensitive' } },
        { nominatedByName: { contains: term, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.businessNomination.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        claimedBusiness: {
          select: { id: true, businessName: true, membershipStatus: true },
        },
      },
      take: 200,
    });

    return {
      success: true,
      data: rows.map((row) => this.serialize(row)),
    };
  }

  async listPendingClaimsForUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    if (!user?.email) return { success: true, data: [] };

    const rows = await this.prisma.businessNomination.findMany({
      where: {
        contactEmail: { equals: user.email.toLowerCase().trim(), mode: 'insensitive' },
        status: BusinessNominationStatus.AWAITING_OWNER_VERIFICATION,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    return {
      success: true,
      data: rows.map((row) => this.serialize(row)),
    };
  }

  async resendInvitation(nominationId: string, actor: NominationActor) {
    const nomination = await this.prisma.businessNomination.findUnique({
      where: { id: nominationId },
    });
    if (!nomination) throw new NotFoundException('Business nomination not found');
    if (actor.role !== Role.ADMIN && nomination.nominatedByUserId !== actor.userId) {
      throw new ForbiddenException('You can only resend invitations for your own nominations');
    }
    if (nomination.status !== BusinessNominationStatus.AWAITING_OWNER_VERIFICATION) {
      throw new ConflictException(`Cannot resend invitation for a ${nomination.status} nomination`);
    }
    if (!nomination.contactEmail || !nomination.contactEmailPermitted) {
      throw new BadRequestException(
        'No permitted contact email is recorded on this nomination — share the claim link directly instead.',
      );
    }

    const now = new Date();
    const refreshedExpiry =
      nomination.expiresAt < now
        ? new Date(now.getTime() + NOMINATION_TTL_DAYS * DAY_MS)
        : nomination.expiresAt;

    const sent = await this.trySendInvitationEmail(nomination);
    const updated = await this.prisma.businessNomination.update({
      where: { id: nomination.id },
      data: {
        expiresAt: refreshedExpiry,
        ...(sent
          ? {
              invitationSentAt: now,
              invitationSentCount: { increment: 1 },
            }
          : {}),
      },
    });

    return {
      success: true,
      data: {
        ...this.serialize(updated),
        invitationSent: sent,
      },
    };
  }

  async cancelNomination(nominationId: string, actor: NominationActor) {
    const nomination = await this.prisma.businessNomination.findUnique({
      where: { id: nominationId },
    });
    if (!nomination) throw new NotFoundException('Business nomination not found');
    if (actor.role !== Role.ADMIN && nomination.nominatedByUserId !== actor.userId) {
      throw new ForbiddenException('You can only cancel your own nominations');
    }
    if (nomination.status !== BusinessNominationStatus.AWAITING_OWNER_VERIFICATION) {
      throw new ConflictException(`Cannot cancel a ${nomination.status} nomination`);
    }

    const updated = await this.prisma.businessNomination.update({
      where: { id: nomination.id },
      data: { status: BusinessNominationStatus.CANCELLED },
    });
    return { success: true, data: this.serialize(updated) };
  }

  async rejectNomination(nominationId: string, reason?: string) {
    const nomination = await this.prisma.businessNomination.findUnique({
      where: { id: nominationId },
    });
    if (!nomination) throw new NotFoundException('Business nomination not found');
    if (nomination.status !== BusinessNominationStatus.AWAITING_OWNER_VERIFICATION) {
      throw new ConflictException(`Cannot reject a ${nomination.status} nomination`);
    }

    const updated = await this.prisma.businessNomination.update({
      where: { id: nomination.id },
      data: {
        status: BusinessNominationStatus.REJECTED,
        rejectedReason: reason?.trim() || null,
      },
    });
    return { success: true, data: this.serialize(updated) };
  }

  // ─── Public preview & owner ownership verification / claiming ─────────────

  async getPublicNominationByToken(claimToken: string) {
    const nomination = await this.prisma.businessNomination.findUnique({
      where: { claimToken },
    });
    if (!nomination) {
      throw new NotFoundException('Business nomination link was not found');
    }

    const now = new Date();
    let status = nomination.status;
    if (
      status === BusinessNominationStatus.AWAITING_OWNER_VERIFICATION &&
      nomination.expiresAt < now
    ) {
      await this.prisma.businessNomination.update({
        where: { id: nomination.id },
        data: { status: BusinessNominationStatus.EXPIRED },
      });
      status = BusinessNominationStatus.EXPIRED;
    }

    return {
      success: true,
      data: {
        id: nomination.id,
        claimToken: nomination.claimToken,
        status,
        businessName: nomination.businessName,
        googlePlaceId: nomination.googlePlaceId,
        address: nomination.address,
        postcode: nomination.postcode,
        phone: nomination.phone,
        website: nomination.website,
        category: nomination.category,
        contactEmailMasked: maskEmail(nomination.contactEmail),
        nominatedByName: nomination.nominatedByName,
        nominatedByRole: nomination.nominatedByRole,
        expiresAt: nomination.expiresAt,
        verifiedAt: nomination.verifiedAt,
        createdAt: nomination.createdAt,
      },
    };
  }

  async claimNomination(
    claimToken: string,
    userId: string,
    dto: ClaimBusinessNominationDto,
  ) {
    const now = new Date();
    const [nomination, user] = await Promise.all([
      this.prisma.businessNomination.findUnique({ where: { claimToken } }),
      this.prisma.user.findFirst({
        where: { id: userId, deletedAt: null },
        include: { businessProfile: true },
      }),
    ]);

    if (!nomination) {
      throw new NotFoundException('Business nomination link was not found');
    }
    if (!user) {
      throw new NotFoundException('Authenticated user account not found');
    }

    if (nomination.status === BusinessNominationStatus.VERIFIED_CLAIMED) {
      if (nomination.claimedByUserId === user.id) {
        return {
          success: true,
          data: {
            nomination: this.serialize(nomination),
            alreadyClaimedByYou: true,
            nextPath: await this.resolveNextPath(user.businessProfile),
          },
        };
      }
      throw new ConflictException('This nominated business has already been claimed by its owner');
    }

    if (nomination.status !== BusinessNominationStatus.AWAITING_OWNER_VERIFICATION) {
      throw new ConflictException(`This nomination is no longer open (${nomination.status})`);
    }
    if (nomination.expiresAt < now) {
      await this.prisma.businessNomination.update({
        where: { id: nomination.id },
        data: { status: BusinessNominationStatus.EXPIRED },
      });
      throw new ConflictException('This nomination invitation has expired');
    }

    if (user.role !== Role.BUSINESS || !user.businessProfile) {
      throw new ForbiddenException(
        'Please sign in with or create a Business account on Central Hub Solution to claim this business',
      );
    }

    const profile = user.businessProfile;
    if (profile.profileSetupCompletedAt !== null) {
      throw new ConflictException(
        'Your account already has a completed business profile. Contact support to update its details.',
      );
    }

    if (nomination.googlePlaceId) {
      const otherOwner = await this.prisma.businessProfile.findFirst({
        where: {
          googlePlaceId: nomination.googlePlaceId,
          id: { not: profile.id },
          deletedAt: null,
        },
        select: { id: true },
      });
      if (otherOwner) {
        throw new ConflictException(
          'This Google Business Profile is already linked to another Central Hub account',
        );
      }
    }

    // Determine and validate ownership verification method
    let verificationMethod: BusinessNominationVerificationMethod;
    const verificationEvidence: Record<string, unknown> = {
      claimedByEmail: user.email,
      verifiedAt: now.toISOString(),
    };

    if (dto.googleClaimGrant?.trim()) {
      const grant = this.googleOAuth.verifyEmailGrant(dto.googleClaimGrant.trim());
      if (!grant) {
        throw new BadRequestException(
          'Google verification token is invalid or expired. Please verify with Google again.',
        );
      }
      if (
        nomination.googlePlaceId &&
        grant.placeId &&
        grant.placeId !== nomination.googlePlaceId
      ) {
        throw new BadRequestException(
          'Google verification does not match the nominated business place record.',
        );
      }
      verificationMethod = BusinessNominationVerificationMethod.GOOGLE_BUSINESS_CLAIM;
      verificationEvidence.googleEmail = grant.email;
      if (grant.placeId) verificationEvidence.googlePlaceId = grant.placeId;
    } else if (
      nomination.contactEmail &&
      nomination.contactEmail.toLowerCase().trim() === user.email.toLowerCase().trim()
    ) {
      verificationMethod = BusinessNominationVerificationMethod.INVITE_EMAIL_MATCH;
      verificationEvidence.matchedContactEmail = nomination.contactEmail;
    } else if (
      dto.confirmOwnership !== false &&
      !nomination.contactEmail &&
      !nomination.googlePlaceId
    ) {
      verificationMethod = BusinessNominationVerificationMethod.OWNER_SELF_ATTESTATION;
      verificationEvidence.attestedByOwner = true;
    } else {
      throw new BadRequestException(
        'Please confirm business ownership or complete Google verification to claim this record',
      );
    }

    const effectivePostcode =
      dto.postcode?.trim().toUpperCase() || nomination.postcode || profile.postcode || null;
    const effectivePhone = dto.phone?.trim() || nomination.phone || profile.phone;
    const effectiveWebsite = dto.website?.trim() || nomination.website || profile.website || null;

    const { updatedNomination, updatedProfile } = await this.prisma.$transaction(async (tx) => {
      // Atomic guard against concurrent claims
      const claimed = await tx.businessNomination.updateMany({
        where: {
          id: nomination.id,
          status: BusinessNominationStatus.AWAITING_OWNER_VERIFICATION,
        },
        data: {
          status: BusinessNominationStatus.VERIFIED_CLAIMED,
          claimedByUserId: user.id,
          claimedBusinessId: profile.id,
          verificationMethod,
          verificationEvidence: verificationEvidence as Prisma.InputJsonValue,
          verifiedAt: now,
        },
      });
      if (claimed.count === 0) {
        throw new ConflictException('This nomination was already claimed or closed');
      }

      const nextBusinessType =
        profile.businessType === 'pending' ? 'setup_in_progress' : profile.businessType;

      const updatedBiz = await tx.businessProfile.update({
        where: { id: profile.id },
        data: {
          businessName: nomination.businessName,
          businessType: nextBusinessType,
          ...(nomination.googlePlaceId
            ? { googlePlaceId: nomination.googlePlaceId, isOnGoogle: true }
            : {}),
          ...(nomination.address ? { address: nomination.address } : {}),
          ...(effectivePostcode ? { postcode: effectivePostcode } : {}),
          ...(effectivePhone ? { phone: effectivePhone } : {}),
          ...(effectiveWebsite ? { website: effectiveWebsite } : {}),
          ...(nomination.category && !profile.category ? { category: nomination.category } : {}),
          ...(nomination.nominatedByRole === Role.ACCOUNT_MANAGER && !profile.accountManagerId
            ? { accountManagerId: nomination.nominatedByUserId }
            : {}),
        },
      });

      const freshNomination = await tx.businessNomination.findUniqueOrThrow({
        where: { id: nomination.id },
      });

      await tx.notification.create({
        data: {
          userId: nomination.nominatedByUserId,
          businessId: null,
          type: 'update',
          title: 'Nominated business verified & claimed',
          message: `${nomination.businessName} has been verified and claimed by its owner on Central Hub Solution.`,
          data: {
            nominationId: nomination.id,
            claimedBusinessId: profile.id,
            verificationMethod,
          },
        },
      });

      return { updatedNomination: freshNomination, updatedProfile: updatedBiz };
    });

    if (
      this.locationAssignment &&
      effectivePostcode &&
      UK_POSTCODE_REGEX.test(effectivePostcode)
    ) {
      void this.locationAssignment
        .assignBusiness(updatedProfile.id, { postcode: effectivePostcode })
        .catch((err) =>
          this.logger.warn(
            `Postcode location assignment failed after business claim for ${updatedProfile.id}: ${
              err instanceof Error ? err.message : err
            }`,
          ),
        );
    }

    return {
      success: true,
      data: {
        nomination: this.serialize(updatedNomination),
        businessProfile: {
          id: updatedProfile.id,
          businessName: updatedProfile.businessName,
          googlePlaceId: updatedProfile.googlePlaceId,
          postcode: updatedProfile.postcode,
          address: updatedProfile.address,
          accountManagerId: updatedProfile.accountManagerId,
        },
        nextPath: await this.resolveNextPath(updatedProfile),
      },
    };
  }

  private async resolveNextPath(
    profile: {
      id?: string;
      profileSetupCompletedAt?: Date | null;
      selectedRoute?: unknown;
      pendingRouteSelection?: unknown;
      onboardingState?: string | null;
      membershipPlanName?: string | null;
      membershipStatus?: string | null;
      membershipExpiresAt?: Date | null;
      trialAccessExpiresAt?: Date | null;
    } | null,
  ): Promise<string> {
    if (!profile) return '/onboarding/route';
    if (profile.profileSetupCompletedAt !== null) return '/dashboard';

    const now = new Date();
    const status = String(profile.membershipStatus || '').toLowerCase();
    const membershipActive =
      Boolean(profile.membershipPlanName) &&
      ['active', 'trial', 'past_due'].includes(status) &&
      (!profile.membershipExpiresAt ||
        new Date(profile.membershipExpiresAt).getTime() > now.getTime());
    const trialActive = Boolean(
      profile.trialAccessExpiresAt &&
        new Date(profile.trialAccessExpiresAt).getTime() > now.getTime(),
    );
    let accessPassesCount = 0;
    let foundationalActive = false;
    const prisma = this.prisma as any;
    if (profile.id && prisma.accessPurchase?.count) {
      try {
        accessPassesCount = await prisma.accessPurchase.count({
          where: {
            businessId: profile.id,
            status: 'ACTIVE',
            expiresAt: { gt: now },
          },
        });
      } catch {
        accessPassesCount = 0;
      }
    }
    if (profile.id && prisma.foundationalEnrolment?.findFirst) {
      try {
        foundationalActive = Boolean(
          await prisma.foundationalEnrolment.findFirst({
            where: {
              businessId: profile.id,
              status: { in: ['ENROLLED', 'ACTIVE', 'PAUSED', 'AWAITING_FINAL_REVIEW'] },
            },
            select: { id: true },
          }),
        );
      } catch {
        foundationalActive = false;
      }
    }
    const stage = deriveOnboardingStage({
      profileSetupCompletedAt: profile.profileSetupCompletedAt ?? null,
      selectedRoute: profile.selectedRoute as any,
      pendingRouteSelection: profile.pendingRouteSelection,
      routeActive: membershipActive || trialActive || accessPassesCount > 0 || foundationalActive,
    });
    if (stage === 'DASHBOARD') return '/dashboard';
    if (stage === 'ROUTE_ACTIVE_SETUP') return '/onboarding/setup';
    return '/onboarding/route';
  }
}
