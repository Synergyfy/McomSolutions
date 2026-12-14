import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MeetingParticipantRole,
  MeetingType,
  Role,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MeetingCounterpartyType } from './dto/create-meeting.dto';

const ACTIVE_PROFILE_STATUS = 'Active';

export interface ActorContext {
  userId: string;
  email: string;
  role: Role;
  firstName: string | null;
  lastName: string | null;
  displayName: string;
  businessProfile: {
    id: string;
    businessName: string;
    accountManagerId: string | null;
  } | null;
}

export interface MeetingParticipantSpec {
  userId: string;
  role: MeetingParticipantRole;
  name: string;
  email: string;
}

export interface MeetingSetup {
  type: MeetingType;
  businessId: string | null;
  businessName: string | null;
  participants: [MeetingParticipantSpec, MeetingParticipantSpec];
  counterpartyUserId: string;
}

export interface CounterpartyInput {
  counterpartyType: MeetingCounterpartyType;
  counterpartyUserId?: string | null;
  businessId?: string | null;
}

function displayName(user: {
  firstName?: string | null;
  lastName?: string | null;
  email: string;
}): string {
  return (
    [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
    user.email
  );
}

@Injectable()
export class MeetingPolicyService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Load and validate the acting user. Business actors must have an active
   * business profile; internal 247 actors must be active account managers or
   * consultants.
   */
  async loadActor(userId: string, allowedRoles?: Role[]): Promise<ActorContext> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        role: true,
        firstName: true,
        lastName: true,
        businessProfile: {
          select: { id: true, businessName: true, accountManagerId: true },
        },
      },
    });
    if (!user) {
      throw new NotFoundException({ code: 'ACTOR_NOT_FOUND', message: 'User account was not found.' });
    }
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      throw new ForbiddenException({
        code: 'MEETING_FORBIDDEN',
        message: 'Your account role cannot manage meetings.',
      });
    }
    if (user.role === Role.BUSINESS && !user.businessProfile) {
      throw new ForbiddenException({
        code: 'MEETING_FORBIDDEN',
        message: 'A business profile is required to schedule meetings.',
      });
    }
    return {
      userId: user.id,
      email: user.email,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
      displayName: displayName(user),
      businessProfile: user.businessProfile ?? null,
    };
  }

  private participantFromActor(actor: ActorContext): MeetingParticipantSpec {
    if (actor.role === Role.BUSINESS) {
      return {
        userId: actor.userId,
        role: MeetingParticipantRole.BUSINESS_OWNER,
        name: actor.displayName,
        email: actor.email,
      };
    }
    if (actor.role === Role.ACCOUNT_MANAGER) {
      return {
        userId: actor.userId,
        role: MeetingParticipantRole.ACCOUNT_MANAGER,
        name: actor.displayName,
        email: actor.email,
      };
    }
    if (actor.role === Role.CONSULTANT) {
      return {
        userId: actor.userId,
        role: MeetingParticipantRole.CONSULTANT,
        name: actor.displayName,
        email: actor.email,
      };
    }
    throw new ForbiddenException({
      code: 'MEETING_FORBIDDEN',
      message: 'Your account role cannot manage meetings.',
    });
  }

  private async findActiveAffiliateCounterparty(
    userId: string,
    role: Role,
  ): Promise<MeetingParticipantSpec> {
    const target = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, role },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        consultantProfile: { select: { status: true, deletedAt: true } },
        accountManagerProfile: { select: { status: true, deletedAt: true } },
      },
    });
    if (!target) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_COUNTERPARTY',
        message: 'The selected person is not available for meetings.',
      });
    }
    const profile =
      role === Role.CONSULTANT
        ? target.consultantProfile
        : target.accountManagerProfile;
    if (
      !profile ||
      profile.deletedAt ||
      profile.status !== ACTIVE_PROFILE_STATUS
    ) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_COUNTERPARTY',
        message: 'The selected person is not active for meetings.',
      });
    }
    return {
      userId: target.id,
      role:
        role === Role.CONSULTANT
          ? MeetingParticipantRole.CONSULTANT
          : MeetingParticipantRole.ACCOUNT_MANAGER,
      name: displayName(target),
      email: target.email,
    };
  }

  private async loadBusinessWithOwner(businessId: string) {
    const business = await this.prisma.businessProfile.findFirst({
      where: { id: businessId, deletedAt: null },
      select: {
        id: true,
        businessName: true,
        accountManagerId: true,
        userId: true,
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            deletedAt: true,
          },
        },
      },
    });
    if (!business || business.user?.deletedAt) {
      throw new NotFoundException({
        code: 'BUSINESS_NOT_FOUND',
        message: 'The selected business was not found.',
      });
    }
    return business;
  }

  /**
   * Resolve and authorize the two participants of a meeting from the actor and
   * the requested counterparty. Enforces the role/business relationship matrix.
   */
  async resolveMeetingSetup(
    actor: ActorContext,
    input: CounterpartyInput,
  ): Promise<MeetingSetup> {
    const actorSpec = this.participantFromActor(actor);
    const counterpartyType = input.counterpartyType;

    if (!counterpartyType) {
      throw new BadRequestException({
        code: 'INVALID_MEETING_COUNTERPARTY',
        message: 'Choose who you want to meet.',
      });
    }

    if (actor.role === Role.BUSINESS) {
      if (!actor.businessProfile) {
        throw new ForbiddenException({
          code: 'MEETING_FORBIDDEN',
          message: 'A business profile is required to schedule meetings.',
        });
      }
      if (
        input.businessId &&
        input.businessId !== actor.businessProfile.id
      ) {
        throw new ForbiddenException({
          code: 'MEETING_FORBIDDEN',
          message: 'Businesses can only schedule meetings for their own account.',
        });
      }
      const ownBusiness = actor.businessProfile;

      if (counterpartyType === MeetingCounterpartyType.ACCOUNT_MANAGER) {
        if (!input.counterpartyUserId) {
          throw new BadRequestException({
            code: 'INVALID_MEETING_COUNTERPARTY',
            message: 'Select your account manager.',
          });
        }
        if (ownBusiness.accountManagerId !== input.counterpartyUserId) {
          throw new ForbiddenException({
            code: 'MEETING_FORBIDDEN',
            message: 'You can only schedule a meeting with your assigned account manager.',
          });
        }
        const target = await this.findActiveAffiliateCounterparty(
          input.counterpartyUserId,
          Role.ACCOUNT_MANAGER,
        );
        return {
          type: MeetingType.BUSINESS_ACCOUNT_MANAGER,
          businessId: ownBusiness.id,
          businessName: ownBusiness.businessName,
          participants: [actorSpec, target],
          counterpartyUserId: target.userId,
        };
      }

      if (counterpartyType === MeetingCounterpartyType.CONSULTANT) {
        if (!input.counterpartyUserId) {
          throw new BadRequestException({
            code: 'INVALID_MEETING_COUNTERPARTY',
            message: 'Select the consultant you want to meet.',
          });
        }
        const target = await this.findActiveAffiliateCounterparty(
          input.counterpartyUserId,
          Role.CONSULTANT,
        );
        return {
          type: MeetingType.BUSINESS_CONSULTANT,
          businessId: ownBusiness.id,
          businessName: ownBusiness.businessName,
          participants: [actorSpec, target],
          counterpartyUserId: target.userId,
        };
      }

      throw new ForbiddenException({
        code: 'MEETING_FORBIDDEN',
        message: 'Businesses can only schedule meetings with account managers or consultants.',
      });
    }

    if (actor.role === Role.ACCOUNT_MANAGER) {
      if (counterpartyType === MeetingCounterpartyType.BUSINESS) {
        if (!input.businessId) {
          throw new BadRequestException({
            code: 'INVALID_MEETING_COUNTERPARTY',
            message: 'Select the business you want to meet.',
          });
        }
        const business = await this.loadBusinessWithOwner(input.businessId);
        if (business.accountManagerId !== actor.userId) {
          throw new ForbiddenException({
            code: 'MEETING_FORBIDDEN',
            message: 'You can only schedule meetings with businesses assigned to you.',
          });
        }
        const businessOwner: MeetingParticipantSpec = {
          userId: business.user.id,
          role: MeetingParticipantRole.BUSINESS_OWNER,
          name: displayName(business.user),
          email: business.user.email,
        };
        return {
          type: MeetingType.BUSINESS_ACCOUNT_MANAGER,
          businessId: business.id,
          businessName: business.businessName,
          participants: [actorSpec, businessOwner],
          counterpartyUserId: businessOwner.userId,
        };
      }

      if (counterpartyType === MeetingCounterpartyType.CONSULTANT) {
        if (!input.counterpartyUserId) {
          throw new BadRequestException({
            code: 'INVALID_MEETING_COUNTERPARTY',
            message: 'Select the consultant you want to meet.',
          });
        }
        const target = await this.findActiveAffiliateCounterparty(
          input.counterpartyUserId,
          Role.CONSULTANT,
        );
        let businessId: string | null = null;
        let businessName: string | null = null;
        if (input.businessId) {
          const business = await this.loadBusinessWithOwner(input.businessId);
          if (business.accountManagerId !== actor.userId) {
            throw new ForbiddenException({
              code: 'MEETING_FORBIDDEN',
              message: 'You can only link meetings to businesses assigned to you.',
            });
          }
          businessId = business.id;
          businessName = business.businessName;
        }
        return {
          type: MeetingType.ACCOUNT_MANAGER_CONSULTANT,
          businessId,
          businessName,
          participants: [actorSpec, target],
          counterpartyUserId: target.userId,
        };
      }

      throw new ForbiddenException({
        code: 'MEETING_FORBIDDEN',
        message: 'Account managers can schedule meetings with businesses or consultants.',
      });
    }

    if (actor.role === Role.CONSULTANT) {
      if (counterpartyType === MeetingCounterpartyType.BUSINESS) {
        if (!input.businessId) {
          throw new BadRequestException({
            code: 'INVALID_MEETING_COUNTERPARTY',
            message: 'Select the business you want to meet.',
          });
        }
        // Consultant <-> business relationships (acquisition assignments /
        // prospects) live in 247GBS; its backend validates that relationship
        // before calling this internal endpoint. Here we verify the business
        // and its owner are active.
        const business = await this.loadBusinessWithOwner(input.businessId);
        const businessOwner: MeetingParticipantSpec = {
          userId: business.user.id,
          role: MeetingParticipantRole.BUSINESS_OWNER,
          name: displayName(business.user),
          email: business.user.email,
        };
        return {
          type: MeetingType.BUSINESS_CONSULTANT,
          businessId: business.id,
          businessName: business.businessName,
          participants: [actorSpec, businessOwner],
          counterpartyUserId: businessOwner.userId,
        };
      }

      if (counterpartyType === MeetingCounterpartyType.ACCOUNT_MANAGER) {
        if (!input.counterpartyUserId) {
          throw new BadRequestException({
            code: 'INVALID_MEETING_COUNTERPARTY',
            message: 'Select the account manager you want to meet.',
          });
        }
        const target = await this.findActiveAffiliateCounterparty(
          input.counterpartyUserId,
          Role.ACCOUNT_MANAGER,
        );
        let businessId: string | null = null;
        let businessName: string | null = null;
        if (input.businessId) {
          const business = await this.loadBusinessWithOwner(input.businessId);
          if (business.accountManagerId !== target.userId) {
            throw new ForbiddenException({
              code: 'MEETING_FORBIDDEN',
              message: 'The selected business must be managed by that account manager.',
            });
          }
          businessId = business.id;
          businessName = business.businessName;
        }
        return {
          type: MeetingType.ACCOUNT_MANAGER_CONSULTANT,
          businessId,
          businessName,
          participants: [actorSpec, target],
          counterpartyUserId: target.userId,
        };
      }

      throw new ForbiddenException({
        code: 'MEETING_FORBIDDEN',
        message: 'Consultants can schedule meetings with businesses or account managers.',
      });
    }

    throw new ForbiddenException({
      code: 'MEETING_FORBIDDEN',
      message: 'Your account role cannot manage meetings.',
    });
  }
}
