import { ConflictException, ForbiddenException } from '@nestjs/common';
import {
  BusinessNominationStatus,
  BusinessNominationVerificationMethod,
  Role,
} from '@prisma/client';
import { BusinessNominationService } from './business-nomination.service';

describe('BusinessNominationService', () => {
  function createHarness() {
    const prisma: any = {
      businessProfile: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      businessNomination: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      user: {
        findFirst: jest.fn(),
      },
      notification: {
        create: jest.fn(),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };
    const config: any = {
      get: jest.fn((key: string) =>
        key === 'FRONTEND_URL' ? 'https://chs.example.com' : undefined,
      ),
    };
    const businessService: any = {
      searchGoogleBusinesses: jest.fn(),
    };
    const googleOAuth: any = {
      verifyEmailGrant: jest.fn(),
    };
    const mailService: any = {
      send: jest.fn(async () => undefined),
    };
    const locationAssignment: any = {
      assignBusiness: jest.fn(async () => null),
    };

    const service = new BusinessNominationService(
      prisma,
      config,
      businessService,
      googleOAuth,
      mailService,
      locationAssignment,
    );

    return { prisma, businessService, googleOAuth, mailService, locationAssignment, service };
  }

  it('creates nomination with AWAITING_OWNER_VERIFICATION and emails owner only when permitted', async () => {
    const { prisma, mailService, service } = createHarness();
    prisma.businessProfile.findFirst.mockResolvedValue(null);
    prisma.businessNomination.findFirst.mockResolvedValue(null);
    prisma.businessNomination.create.mockImplementation(async ({ data }: any) => ({
      id: 'nom-1',
      ...data,
    }));
    prisma.businessNomination.update.mockImplementation(async ({ data }: any) => ({
      id: 'nom-1',
      claimToken: 'tok-1',
      status: BusinessNominationStatus.AWAITING_OWNER_VERIFICATION,
      businessName: 'Toby Babas',
      contactEmail: 'owner@tobybabas.co.uk',
      contactEmailPermitted: true,
      invitationSentCount: 1,
      ...data,
    }));

    const res = await service.createNomination(
      {
        userId: 'am-1',
        role: Role.ACCOUNT_MANAGER,
        name: 'Sarah AM',
        email: 'sarah@247gbs.com',
        sourceChannel: 'AFFILIATE_PORTAL',
      },
      {
        businessName: 'Toby Babas',
        googlePlaceId: 'place-123',
        contactEmail: 'owner@tobybabas.co.uk',
        contactEmailPermitted: true,
        postcode: 'sw1a 1aa',
      },
    );

    expect(res.data.invitationSent).toBe(true);
    expect(mailService.send).toHaveBeenCalledTimes(1);
    expect(mailService.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'owner@tobybabas.co.uk',
      }),
    );
  });

  it('does not email when contactEmailPermitted is false', async () => {
    const { prisma, mailService, service } = createHarness();
    prisma.businessProfile.findFirst.mockResolvedValue(null);
    prisma.businessNomination.findFirst.mockResolvedValue(null);
    prisma.businessNomination.create.mockImplementation(async ({ data }: any) => ({
      id: 'nom-2',
      ...data,
    }));

    const res = await service.createNomination(
      { userId: 'cust-1', role: Role.CUSTOMER, name: 'Jane Customer' },
      {
        businessName: 'Corner Cafe',
        contactEmail: 'info@cornercafe.co.uk',
        contactEmailPermitted: false,
      },
    );

    expect(res.data.invitationSent).toBe(false);
    expect(mailService.send).not.toHaveBeenCalled();
    expect(res.data.claimUrl).toContain('https://chs.example.com/claim-business/');
  });

  it('rejects duplicate nomination for an already claimed Google Place', async () => {
    const { prisma, service } = createHarness();
    prisma.businessProfile.findFirst.mockResolvedValue({
      id: 'biz-existing',
      businessName: 'Existing Biz',
    });

    await expect(
      service.createNomination(
        { userId: 'am-1', role: Role.ACCOUNT_MANAGER, name: 'Sarah AM' },
        { businessName: 'Existing Biz', googlePlaceId: 'place-dup' },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('claims a nomination, links details & nominating Account Manager, and notifies nominator', async () => {
    const { prisma, locationAssignment, service } = createHarness();
    const future = new Date(Date.now() + 86_400_000);
    prisma.businessNomination.findUnique.mockResolvedValue({
      id: 'nom-1',
      claimToken: 'tok-abc',
      status: BusinessNominationStatus.AWAITING_OWNER_VERIFICATION,
      businessName: 'Toby Babas',
      googlePlaceId: 'place-123',
      address: '12 High Street, London',
      postcode: 'SW1A 1AA',
      phone: '+44 20 7946 0000',
      website: 'https://tobybabas.co.uk',
      category: 'Barber Shop',
      contactEmail: 'owner@tobybabas.co.uk',
      nominatedByUserId: 'am-1',
      nominatedByRole: Role.ACCOUNT_MANAGER,
      nominatedByName: 'Sarah AM',
      expiresAt: future,
    });
    prisma.user.findFirst.mockResolvedValue({
      id: 'owner-user-1',
      email: 'owner@tobybabas.co.uk',
      role: Role.BUSINESS,
      businessProfile: {
        id: 'biz-profile-1',
        businessName: 'owner@tobybabas.co.uk',
        businessType: 'pending',
        postcode: null,
        phone: '',
        website: null,
        category: null,
        accountManagerId: null,
        profileSetupCompletedAt: null,
        onboardingState: 'ACCOUNT_ONLY',
      },
    });
    prisma.businessProfile.findFirst.mockResolvedValue(null);
    prisma.businessNomination.updateMany.mockResolvedValue({ count: 1 });
    prisma.businessProfile.update.mockResolvedValue({
      id: 'biz-profile-1',
      businessName: 'Toby Babas',
      googlePlaceId: 'place-123',
      postcode: 'SW1A 1AA',
      address: '12 High Street, London',
      accountManagerId: 'am-1',
      profileSetupCompletedAt: null,
      onboardingState: 'ACCOUNT_ONLY',
    });
    prisma.businessNomination.findUniqueOrThrow.mockResolvedValue({
      id: 'nom-1',
      claimToken: 'tok-abc',
      status: BusinessNominationStatus.VERIFIED_CLAIMED,
      verificationMethod: BusinessNominationVerificationMethod.INVITE_EMAIL_MATCH,
    });

    const result = await service.claimNomination('tok-abc', 'owner-user-1', {
      confirmOwnership: true,
    });

    expect(result.data.nomination.status).toBe(BusinessNominationStatus.VERIFIED_CLAIMED);
    expect(result.data.nextPath).toBe('/onboarding/route');
    expect(prisma.businessProfile.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'biz-profile-1' },
        data: expect.objectContaining({
          businessName: 'Toby Babas',
          businessType: 'setup_in_progress',
          googlePlaceId: 'place-123',
          isOnGoogle: true,
          accountManagerId: 'am-1',
        }),
      }),
    );
    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'am-1',
          businessId: null,
        }),
      }),
    );
    expect(locationAssignment.assignBusiness).toHaveBeenCalledWith('biz-profile-1', {
      postcode: 'SW1A 1AA',
    });
  });

  it('rejects non-business accounts from claiming a nominated business', async () => {
    const { prisma, service } = createHarness();
    prisma.businessNomination.findUnique.mockResolvedValue({
      id: 'nom-1',
      claimToken: 'tok-abc',
      status: BusinessNominationStatus.AWAITING_OWNER_VERIFICATION,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    prisma.user.findFirst.mockResolvedValue({
      id: 'cust-1',
      email: 'cust@example.com',
      role: Role.CUSTOMER,
      businessProfile: null,
    });

    await expect(
      service.claimNomination('tok-abc', 'cust-1', { confirmOwnership: true }),
    ).rejects.toThrow(ForbiddenException);
  });
});
