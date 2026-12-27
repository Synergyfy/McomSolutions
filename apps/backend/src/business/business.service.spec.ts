import { Test, TestingModule } from '@nestjs/testing';
import { BusinessService } from './business.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { GoogleOAuthService } from '../auth/google-oauth.service';
import { ConfigService } from '@nestjs/config';
import { NotFoundException, ForbiddenException, ServiceUnavailableException, ConflictException, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { LocationAssignmentService } from '../geography/location-assignment.service';
import { ProfileSyncService } from '../profile-sync/profile-sync.service';
import { BusinessAcquisitionService } from '../affiliate/business-acquisition.service';

// Force external lookups (Nominatim, postcodes.io) to fail so the service
// exercise its error paths deterministically without network access.
jest.mock('axios', () => ({
  get: jest.fn().mockRejectedValue(new Error('network error')),
  post: jest.fn().mockRejectedValue(new Error('network error')),
}));

describe('BusinessService', () => {
  let service: BusinessService;
  let prisma: any;
  let authService: any;

  const mockPrisma = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    businessProfile: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      count: jest.fn().mockResolvedValue(1),
    },
    notification: {
      createMany: jest.fn(),
    },
    localMall: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
    },
    membershipPlan: {
      findFirst: jest.fn().mockResolvedValue({ name: 'Bronze', price: 10 }),
    },
    googleCategoryMapping: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    supportTicket: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    category: {
      findFirst: jest.fn(),
    },
  };

  const mockAuthService = {
    login: jest.fn().mockResolvedValue({ accessToken: 'mock-token', user: { id: 'user-1' } }),
    registerCustomer: jest.fn().mockResolvedValue({ accessToken: 'mock-token', user: { id: 'new-cust-id' } }),
  };

  const mockGoogleOAuth = {
    isConfigured: jest.fn().mockReturnValue(true),
    isSimulatorEnabled: jest.fn().mockReturnValue(false),
    getAuthUrl: jest.fn(
      (state: string, options?: any) =>
        `https://accounts.google.com/o/oauth2/v2/auth?state=${encodeURIComponent(state)}&scope=${options?.scopes || 'openid email profile'}`,
    ),
    signState: jest.fn((payload: object) => `signed.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`),
    verifyState: jest.fn(() => null),
    signEmailGrant: jest.fn((email: string, placeId?: string) => `grant.${Buffer.from(JSON.stringify({ email, placeId })).toString('base64url')}`),
    verifyEmailGrant: jest.fn(() => null),
    exchangeCodeForEmail: jest.fn(),
    exchangeCodeForProfile: jest.fn(),
    getRedirectUri: jest.fn(() => 'http://localhost:3010/api/v1/business/google/callback'),
  };

  const mockConfigService = {
    get: jest.fn((key: string) => (key === 'APP_URL' ? 'http://localhost:3010' : undefined)),
  };

  const mockLocationAssignment = {
    resolvePostcode: jest.fn().mockRejectedValue(new BadRequestException('We could not find that UK postcode.')),
    assignBusiness: jest.fn().mockResolvedValue(null),
  };

  const mockBusinessAcquisition = {
    resolveInvitationForRegistration: jest.fn().mockResolvedValue(null),
    applyInvitationToBusiness: jest.fn().mockResolvedValue(null),
    markOnboardingCompleted: jest.fn().mockResolvedValue(null),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BusinessService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ProfileSyncService, useValue: { emitProfileUpdated: jest.fn().mockResolvedValue(undefined) } },
        { provide: AuthService, useValue: mockAuthService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: GoogleOAuthService, useValue: mockGoogleOAuth },
        { provide: LocationAssignmentService, useValue: mockLocationAssignment },
        { provide: BusinessAcquisitionService, useValue: mockBusinessAcquisition },
      ],
    }).compile();

    service = module.get<BusinessService>(BusinessService);
    prisma = module.get(PrismaService);
    authService = module.get(AuthService);

    jest.clearAllMocks();
  });

  // ─── searchAddresses ─────────────────────────────
  describe('searchAddresses', () => {
    it('should return empty array for short postcodes', async () => {
      const result = await service.searchAddresses('ab');
      expect(result).toEqual([]);
    });

    it('should return empty array on API failure (no fabricated fallback)', async () => {
      const result = await service.searchAddresses('NW1 0JH');
      expect(result).toEqual([]);
    });
  });

  // ─── checkLocationProximity ─────────────────────
  describe('checkLocationProximity', () => {
    it('should return an inactive result when postcodes.io fails and no mall matches', async () => {
      const result = await service.checkLocationProximity('NW1 0JH');
      expect(result.resolvedArea).toBeDefined();
      expect(result.status).toBe('inactive');
      expect(result.localMallId).toBeNull();
    });

    it('should return the matching LocalMall when the postcode area is covered', async () => {
      mockLocationAssignment.resolvePostcode.mockResolvedValueOnce({
        postcode: 'SE15 4PT',
        outwardCode: 'SE15',
        city: 'Greater London',
        borough: 'Southwark',
        highStreet: 'Peckham',
        localMall: 'Peckham LocalMall',
        region: 'London',
        latitude: 51.47,
        longitude: -0.06,
        adminDistrict: 'Southwark',
        adminWard: 'Peckham',
      });
      mockPrisma.localMall.findFirst.mockResolvedValue({ id: 'mall-1', name: 'Peckham LocalMall' });
      const result = await service.checkLocationProximity('SE15 4PT');
      expect(result.status).toBe('active');
      expect(result.localMallId).toBe('mall-1');
      expect(result.localMallName).toBe('Peckham LocalMall');
    });
  });

  // ─── searchGoogleBusinesses ────────────────────
  describe('searchGoogleBusinesses', () => {
    it('should throw ServiceUnavailableException when the API key is not configured', async () => {
      await expect(service.searchGoogleBusinesses('Coffee')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('should include locationBias when lat and lng are provided', async () => {
      mockConfigService.get.mockImplementation((key: string) => {
        if (key === 'GOOGLE_PLACES_API_KEY') return 'test-key';
        return undefined;
      });
      const axios = require('axios');
      axios.post.mockResolvedValueOnce({
        data: {
          places: [
            {
              id: 'place-1',
              displayName: { text: 'Local Cafe' },
              formattedAddress: '10 High St, London SW1A 1AA',
              types: ['cafe'],
              location: { latitude: 51.5, longitude: -0.12 },
            },
          ],
        },
      });

      const results = await service.searchGoogleBusinesses('Coffee', 5, 51.5, -0.12);

      expect(axios.post).toHaveBeenCalledWith(
        'https://places.googleapis.com/v1/places:searchText',
        {
          textQuery: 'Coffee',
          locationBias: {
            circle: {
              center: {
                latitude: 51.5,
                longitude: -0.12,
              },
              radius: 5000,
            },
          },
        },
        expect.any(Object),
      );
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('Local Cafe');
    });
  });

  // ─── getGooglePlaceDetails ─────────────────────
  describe('getGooglePlaceDetails', () => {
    it('should throw ServiceUnavailableException when the API key is not configured', async () => {
      await expect(service.getGooglePlaceDetails('mock-place-001')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  // ─── normalizeGoogleBusinessPlace ──────────────
  describe('normalizeGoogleBusinessPlace', () => {
    it('validates Google details and normalizes them to profile fields', async () => {
      mockConfigService.get.mockImplementation((key: string) => {
        if (key === 'GOOGLE_PLACES_API_KEY') return 'test-key';
        if (key === 'APP_URL') return 'http://localhost:3010';
        return undefined;
      });
      const axios = require('axios');
      axios.get.mockResolvedValueOnce({
        data: {
          id: 'place-bakery',
          displayName: { text: 'Walkthrough Bakery' },
          formattedAddress: '1 Rye Lane, London SE15 3TR',
          types: ['bakery', 'food'],
          internationalPhoneNumber: '+442079460123',
          websiteUri: 'https://walkthrough-bakery.example',
          regularOpeningHours: { weekdayDescriptions: ['Monday: 9 AM–5 PM'] },
          photos: [{ name: 'places/photo-1' }],
        },
      });
      mockPrisma.googleCategoryMapping.findMany.mockResolvedValueOnce([
        {
          googleType: 'bakery',
          category: {
            id: 'cat-bakery',
            name: 'Bakeries',
            sectorId: 'sec-food',
            sector: { id: 'sec-food', name: 'Food & Drink' },
          },
        },
      ]);

      const res = await service.normalizeGoogleBusinessPlace('place-bakery');

      expect(res.data.normalized).toMatchObject({
        businessName: 'Walkthrough Bakery',
        postcode: 'SE15 3TR',
        phone: '+442079460123',
        website: 'https://walkthrough-bakery.example',
        googlePlaceId: 'place-bakery',
        sectorId: 'sec-food',
        sectorName: 'Food & Drink',
        categoryId: 'cat-bakery',
        categoryName: 'Bakeries',
        subCategoryId: null,
        logoUrl: null,
      });
      expect(res.data.normalized.openingHours).toBe('Monday: 09:00 - 17:00');
      expect(res.data.normalized.bannerUrl).toContain('/api/v1/business/google/photo');
      expect(res.data.missingFields).toEqual(
        expect.arrayContaining(['subCategoryId', 'logoUrl']),
      );
      expect(res.data.missingFields).not.toContain('postcode');
      expect(res.data.missingFields).not.toContain('categoryId');
    });
  });

  // ─── claimStart ────────────────────────────────
  describe('claimStart', () => {
    it('should generate a signed Google auth URL with claim state', async () => {
      const result = await service.claimStart('mock-place-001', 'https://example.com/return');
      expect(result.authUrl).toContain('https://accounts.google.com/o/oauth2/v2/auth');
      expect(mockGoogleOAuth.signState).toHaveBeenCalledWith({
        type: 'claim',
        placeId: 'mock-place-001',
        returnUrl: 'https://example.com/return',
      });
    });

    it('should throw ServiceUnavailableException when Google OAuth is not configured and simulator is off', async () => {
      mockGoogleOAuth.isConfigured.mockReturnValue(false);
      await expect(service.claimStart('mock-place-001', 'https://example.com/return')).rejects.toThrow();
    });

    it('should return the simulator URL when Google is unconfigured and the simulator is enabled (dev)', async () => {
      mockGoogleOAuth.isConfigured.mockReturnValue(false);
      mockGoogleOAuth.isSimulatorEnabled.mockReturnValue(true);
      const result = await service.claimStart('mock-place-001', 'https://example.com/return');
      expect(result.authUrl).toContain('/api/v1/business/google-claim-simulator');
    });
  });

  // ─── mapGoogleCategory ─────────────────────────
  describe('mapGoogleCategory', () => {
    it('should return mapped category for known ID', async () => {
      mockPrisma.googleCategoryMapping.findUnique.mockResolvedValue({
        googleType: 'coffee_shop',
        category: {
          id: 'cat-coffee',
          name: 'Cafes & Coffee',
          sectorId: 'sec-food',
          sector: { name: 'Food & Drink' },
          subCategories: [{ id: 'sub-coffee' }],
        },
      });
      const result = await service.mapGoogleCategory('gcid:coffee_shop');
      expect(result.sectorId).toBe('sec-food');
      expect(result.categoryId).toBe('cat-coffee');
      expect(result.subCategoryId).toBe('sub-coffee');
    });

    it('should return default category for unknown ID', async () => {
      mockPrisma.googleCategoryMapping.findUnique.mockResolvedValue(null);
      mockPrisma.category.findFirst.mockResolvedValue({
        id: 'cat-other',
        name: 'Other',
        sectorId: 'sec-other',
        sector: { name: 'Other' },
        subCategories: [{ id: 'sub-other' }],
      });
      const result = await service.mapGoogleCategory('gcid:unknown');
      expect(result.categoryId).toBe('cat-other');
    });
  });

  // ─── completeGoogleOnboarding ──────────────────
  describe('completeGoogleOnboarding', () => {
    beforeEach(() => {
      mockLocationAssignment.resolvePostcode.mockResolvedValue({
        postcode: 'SW1A 1AA',
        outwardCode: 'SW1A',
        city: 'London',
        borough: 'Westminster',
        highStreet: "St James's",
        localMall: "St James's Local Mall",
        region: 'London',
        latitude: 51.5,
        longitude: -0.14,
        adminDistrict: 'Westminster',
        adminWard: "St James's",
      });
    });

    it('should update and login an existing user when a valid Google grant is presented', async () => {
      mockGoogleOAuth.verifyEmailGrant.mockReturnValue({
        email: 'existing@test.com',
        placeId: 'mock-place-001',
      });
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'existing@test.com' });
      mockPrisma.user.update.mockResolvedValue({
        id: 'user-1',
        email: 'existing@test.com',
        businessProfile: { id: 'b1', businessName: 'Updated Biz' },
      });

      const result = await service.completeGoogleOnboarding({
        email: 'attacker-controlled@test.com', // must be ignored — grant wins
        grant: 'signed.grant.token',
        businessName: 'Updated Biz',
        postcode: 'SW1A 1AA',
        googlePlaceId: 'mock-place-001',
      });

      expect(mockGoogleOAuth.verifyEmailGrant).toHaveBeenCalledWith('signed.grant.token');
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'existing@test.com' },
      });
      expect(mockPrisma.user.update).toHaveBeenCalled();
      expect(authService.login).toHaveBeenCalled();
      expect(result.accessToken).toBe('mock-token');
    });

    it('should throw ConflictException and never touch an existing account without a grant', async () => {
      mockGoogleOAuth.verifyEmailGrant.mockReturnValue(null);
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'existing@test.com' });

      await expect(
        service.completeGoogleOnboarding({
          email: 'existing@test.com',
          businessName: 'Hijacked Biz',
          postcode: 'SW1A 1AA',
          googlePlaceId: 'mock-place-001',
        }),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.user.update).not.toHaveBeenCalled();
      expect(authService.login).not.toHaveBeenCalled();
    });

    it('should create a new user using the verified grant email', async () => {
      mockGoogleOAuth.verifyEmailGrant.mockReturnValue({
        email: 'new@test.com',
        placeId: 'mock-place-002',
      });
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue({
        id: 'new-user',
        email: 'new@test.com',
        businessProfile: { id: 'b-new' },
      });
      mockPrisma.notification.createMany.mockResolvedValue({ count: 1 });

      const result = await service.completeGoogleOnboarding({
        email: 'forged@test.com', // must be ignored — grant wins
        grant: 'signed.grant.token',
        businessName: 'New Biz',
        postcode: 'SW1A 1AA',
        googlePlaceId: 'mock-place-002',
      });

      expect(mockPrisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ email: 'new@test.com' }),
        }),
      );
      expect(mockPrisma.notification.createMany).toHaveBeenCalled();
      expect(result.accessToken).toBe('mock-token');
    });

    it('should allow manual creation (no grant, no googlePlaceId) for a brand-new account', async () => {
      mockGoogleOAuth.verifyEmailGrant.mockReturnValue(null);
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue({
        id: 'manual-user',
        email: 'manual@test.com',
        businessProfile: { id: 'b-manual' },
      });
      mockPrisma.notification.createMany.mockResolvedValue({ count: 1 });

      const result = await service.completeGoogleOnboarding({
        email: 'manual@test.com',
        businessName: 'Manual Biz',
        postcode: 'SW1A 1AA',
      });

      expect(mockPrisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ email: 'manual@test.com' }),
        }),
      );
      expect(result.accessToken).toBe('mock-token');
    });

    it('should reject a new-account Google claim without a grant', async () => {
      mockGoogleOAuth.verifyEmailGrant.mockReturnValue(null);
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.completeGoogleOnboarding({
          email: 'claimed@test.com',
          postcode: 'SW1A 1AA',
          googlePlaceId: 'mock-place-003',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(mockPrisma.user.create).not.toHaveBeenCalled();
      expect(authService.login).not.toHaveBeenCalled();
    });
  });

  // ─── getProfile ────────────────────────────────
  describe('getProfile', () => {
    it('should return profile if found', async () => {
      const profile = { id: 'b1', businessName: 'Test Biz', user: {}, packages: [] };
      mockPrisma.businessProfile.findFirst.mockResolvedValue(profile);
      const result = await service.getProfile('b1');
      expect(result).toEqual(profile);
    });

    it('should never request the password hash', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue({ id: 'b1' });
      await service.getProfile('b1');
      expect(JSON.stringify(mockPrisma.businessProfile.findFirst.mock.calls[0][0])).not.toContain('password');
    });

    it('should throw NotFoundException if not found', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue(null);
      await expect(service.getProfile('b-nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  // ─── updateProfile ─────────────────────────────
  describe('updateProfile', () => {
    it('should update and return profile with standard inputs', async () => {
      const updated = { id: 'b1', businessName: 'Updated' };
      mockPrisma.businessProfile.findFirst.mockResolvedValue({ id: 'b1' });
      mockPrisma.businessProfile.update.mockResolvedValue(updated);
      const result = await service.updateProfile('b1', { businessName: 'Updated' });
      expect(result.businessName).toBe('Updated');
    });

    it('should throw NotFoundException for soft-deleted profiles', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue(null);
      await expect(service.updateProfile('b-deleted', { businessName: 'X' })).rejects.toThrow(NotFoundException);
    });

    it('should correctly map nested manual onboarding inputs', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue({ id: 'b1' });
      mockLocationAssignment.resolvePostcode.mockResolvedValueOnce({
        postcode: 'W1D 1AN',
        outwardCode: 'W1D',
        city: 'London',
        borough: 'Westminster',
        highStreet: 'Oxford Street',
        localMall: 'London Local Mall',
        region: 'London',
        latitude: 51.515,
        longitude: -0.141,
        adminDistrict: 'Westminster',
        adminWard: 'West End',
      });
      mockPrisma.businessProfile.update.mockImplementation((args: any) => {
        return Promise.resolve({
          id: args.where.id,
          ...args.data,
        });
      });

      const result = await service.updateProfile('b1', {
        businessName: 'Super Store',
        businessPhone: '0123456789',
        shortDescription: 'Best store in London',
        listingType: ['product', 'service'],
        location: {
          addressLine1: '456 Oxford St',
          postcode: 'W1D 1AN',
        },
        sectorId: 'retail-sector',
        categoryId: 'retail-category',
        subCategoryId: 'retail-subcategory',
        businessHours: [
          { dayOfWeek: 1, openTime: '09:00', closeTime: '18:00' },
          { dayOfWeek: 2, openTime: '09:00', closeTime: '18:00' },
        ],
      });

      expect(result.businessName).toBe('Super Store');
      expect(result.phone).toBe('0123456789');
      expect(result.description).toBe('Best store in London');
      expect(result.businessType).toBe('both');
      expect(result.address).toBe('456 Oxford St');
      expect(result.postcode).toBe('W1D 1AN');
      expect(result.industry).toBe('retail-sector');
      expect(result.category).toBe('retail-category');
      expect(result.subCategory).toBe('retail-subcategory');
      expect(result.openingHours).toBe('Monday: 09:00 - 18:00, Tuesday: 09:00 - 18:00');
    });

    it('resolves catalogue ids to readable labels and persists the relation ids', async () => {
      const mutablePrisma = mockPrisma as any;
      mutablePrisma.sector = {
        findUnique: jest.fn().mockResolvedValue({ id: 'sec-retail', name: 'Retail & Fashion' }),
      };
      mutablePrisma.category.findUnique = jest.fn().mockResolvedValue({
        id: 'cat-accessories',
        name: 'Accessories & Gifts',
        sectorId: 'sec-retail',
      });
      mutablePrisma.subCategory = {
        findUnique: jest.fn().mockResolvedValue({
          id: 'sub-accessories',
          name: 'Accessories',
          categoryId: 'cat-accessories',
        }),
      };

      try {
        mockPrisma.businessProfile.findFirst.mockResolvedValue({ id: 'b1' });
        mockPrisma.businessProfile.update.mockImplementation((args: any) =>
          Promise.resolve({ id: args.where.id, ...args.data }),
        );

        const result = await service.updateProfile('b1', {
          sectorId: 'sec-retail',
          categoryId: 'cat-accessories',
          subCategoryId: 'sub-accessories',
        });

        expect(result).toMatchObject({
          industry: 'Retail & Fashion',
          category: 'Accessories & Gifts',
          subCategory: 'Accessories',
          sectorId: 'sec-retail',
          categoryId: 'cat-accessories',
          subCategoryId: 'sub-accessories',
          country: 'United Kingdom',
        });
      } finally {
        delete mutablePrisma.sector;
        delete mutablePrisma.subCategory;
        delete mutablePrisma.category.findUnique;
      }
    });
  });

  // ─── generateApiKey ────────────────────────────
  describe('generateApiKey', () => {
    it('should generate a new API key', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue({ id: 'b1' });
      mockPrisma.businessProfile.update.mockResolvedValue({ apiKey: 'mcom_central_abc123' });
      const result = await service.generateApiKey('b1');
      expect(result.apiKey).toContain('mcom_central_');
    });
  });

  // ─── findAll ───────────────────────────────────
  describe('findAll', () => {
    it('should return all profiles with pagination', async () => {
      mockPrisma.businessProfile.findMany.mockResolvedValue([{ id: 'b1' }]);
      mockPrisma.businessProfile.count.mockResolvedValue(1);
      const result = await service.findAll(undefined, 1, 20, { userId: 'admin-1', role: 'ADMIN' as any });
      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
    });

    it('should filter by search query', async () => {
      mockPrisma.businessProfile.findMany.mockResolvedValue([{ id: 'b1', businessName: 'Test' }]);
      mockPrisma.businessProfile.count.mockResolvedValue(1);
      const result = await service.findAll('Test');
      expect(result.data).toHaveLength(1);
      expect(mockPrisma.businessProfile.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            deletedAt: null,
            profileSetupCompletedAt: { not: null },
            OR: expect.arrayContaining([
              expect.objectContaining({ businessName: expect.anything() }),
            ]),
          },
        }),
      );
    });

    it('should not search email for non-admin callers', async () => {
      mockPrisma.businessProfile.findMany.mockResolvedValue([]);
      mockPrisma.businessProfile.count.mockResolvedValue(0);
      await service.findAll('Test', 1, 20, { userId: 'u1', role: 'CUSTOMER' as any });
      const where = mockPrisma.businessProfile.findMany.mock.calls[0][0].where;
      expect(JSON.stringify(where)).not.toContain('email');
    });

    it('should allow email search for admins', async () => {
      mockPrisma.businessProfile.findMany.mockResolvedValue([]);
      mockPrisma.businessProfile.count.mockResolvedValue(0);
      await service.findAll('Test', 1, 20, { userId: 'a1', role: 'ADMIN' as any });
      const where = mockPrisma.businessProfile.findMany.mock.calls[0][0].where;
      expect(JSON.stringify(where)).toContain('email');
    });
  });

  // ─── findOne ───────────────────────────────────
  describe('findOne', () => {
    it('should return profile with relations if found', async () => {
      const profile = { id: 'b1', userId: 'user-1', user: { id: 'user-1' }, packages: [], transactions: [] };
      mockPrisma.businessProfile.findFirst.mockResolvedValue(profile);
      const result = await service.findOne('b1', { userId: 'user-1', businessId: 'b1' });
      expect(result).toEqual(profile);
    });

    it('should never request the password hash', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue({ id: 'b1', userId: 'user-1' });
      await service.findOne('b1', { userId: 'user-1', businessId: 'b1' });
      const select = mockPrisma.businessProfile.findFirst.mock.calls[0][0].select;
      expect(select.user.select).not.toHaveProperty('password');
      expect(JSON.stringify(select)).not.toContain('password');
    });

    it('should throw NotFoundException if not found', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue(null);
      await expect(service.findOne('b-nonexistent', { userId: 'u1' })).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException for non-owner non-admin', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue({ id: 'b1', userId: 'owner-1' });
      await expect(
        service.findOne('b1', { userId: 'intruder', businessId: 'other', role: 'CUSTOMER' as any }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ─── deleteBusiness ────────────────────────────
  describe('deleteBusiness', () => {
    it('should soft-delete the profile and never delete the user', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue({ id: 'b1', userId: 'user-1' });
      mockPrisma.businessProfile.update.mockResolvedValue({ id: 'b1' });
      const result = await service.deleteBusiness('b1', { userId: 'user-1', businessId: 'b1' });
      expect(result.success).toBe(true);
      expect(mockPrisma.businessProfile.update).toHaveBeenCalledWith({
        where: { id: 'b1' },
        data: { deletedAt: expect.any(Date) },
      });
      expect(mockPrisma.user.delete).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException for non-owner non-admin', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue({ id: 'b1', userId: 'owner-1' });
      await expect(
        service.deleteBusiness('b1', { userId: 'intruder', businessId: 'other', role: 'CUSTOMER' as any }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException if profile not found', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue(null);
      await expect(service.deleteBusiness('b-nonexistent', { userId: 'u1' })).rejects.toThrow(NotFoundException);
    });
  });

  // ─── handleGoogleCallback ───────────────────────
  describe('handleGoogleCallback', () => {
    it('should return failure script when state is invalid or forged', async () => {
      mockGoogleOAuth.verifyState.mockReturnValue(null);
      const result = await service.handleGoogleCallback('mock-code', 'forged-state');
      expect(result).toContain('GOOGLE_CLAIM_RESULT');
      expect(result).toContain('success: false');
    });

    it('should return failure script for a claim with a malicious placeId', async () => {
      mockGoogleOAuth.verifyState.mockReturnValue({
        type: 'claim',
        placeId: 'mock-place-001<script>alert(1)</script>',
        returnUrl: 'http://localhost:3000',
      });
      const result = await service.handleGoogleCallback('real-code', 'signed-state');
      expect(result).toContain('GOOGLE_CLAIM_RESULT');
      expect(result).toContain('success: false');
    });

    it('should return success script if token exchange and profile fetch succeeds', async () => {
      mockGoogleOAuth.verifyState.mockReturnValue({
        type: 'claim',
        placeId: 'mock-place-001',
        returnUrl: 'http://localhost:3000',
      });
      mockGoogleOAuth.exchangeCodeForProfile.mockResolvedValue({ email: 'business-owner@test.com' });

      const result = await service.handleGoogleCallback('real-code', 'signed-state');
      expect(result).toContain('success: true');
      expect(result).toContain('placeId: "mock-place-001"');
      expect(mockGoogleOAuth.signEmailGrant).toHaveBeenCalledWith(
        'business-owner@test.com',
        'mock-place-001',
      );
      expect(result).toContain('grant');
      expect(mockGoogleOAuth.exchangeCodeForProfile).toHaveBeenCalledWith(
        'real-code',
        'http://localhost:3010/api/v1/business/google/callback',
      );
    });

    it('should reject the mock-google-code when the simulator is disabled', async () => {
      mockGoogleOAuth.verifyState.mockReturnValue({ type: 'login' });
      const result = await service.handleGoogleCallback('mock-google-code', 'signed-state');
      expect(result).toContain('GOOGLE_LOGIN_FAILURE');
      expect(mockGoogleOAuth.exchangeCodeForProfile).not.toHaveBeenCalled();
    });

    it('should not auto-create an account when the Google email has no MCOM user', async () => {
      mockGoogleOAuth.verifyState.mockReturnValue({ type: 'login' });
      mockGoogleOAuth.exchangeCodeForProfile.mockResolvedValue({ email: 'new-user@test.com', firstName: 'New' });
      mockPrisma.user.findUnique.mockResolvedValue(null);

      const result = await service.handleGoogleCallback('real-code', 'signed-state');
      expect(result).toContain('GOOGLE_LOGIN_FAILURE');
      expect(result).toContain('NO_ACCOUNT');
      expect(result).toContain('new-user@test.com');
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
      expect(authService.login).not.toHaveBeenCalled();
    });

    it('should auto-create a CUSTOMER account when registering with Google', async () => {
      mockGoogleOAuth.verifyState.mockReturnValue({ type: 'login', role: 'CUSTOMER', mode: 'register' });
      mockGoogleOAuth.exchangeCodeForProfile.mockResolvedValue({
        email: 'new-customer@test.com',
        firstName: 'Jane',
        lastName: 'Doe',
      });
      mockPrisma.user.findUnique
        .mockResolvedValueOnce(null) // first check: user does not exist
        .mockResolvedValueOnce({ id: 'new-cust-id', email: 'new-customer@test.com', role: 'CUSTOMER' }); // after register

      const result = await service.handleGoogleCallback('real-code', 'signed-state', { cookie: jest.fn() });
      expect(result).toContain('GOOGLE_LOGIN_SUCCESS');
      expect(authService.registerCustomer).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'new-customer@test.com',
          firstName: 'Jane',
          lastName: 'Doe',
        }),
        // OAuth cannot collect a postcode; the app prompts for it after sign-in.
        { requirePostcode: false },
      );
      expect(authService.login).toHaveBeenCalled();
    });

    it('should login an existing user and emit GOOGLE_LOGIN_SUCCESS', async () => {
      mockGoogleOAuth.verifyState.mockReturnValue({ type: 'login' });
      mockGoogleOAuth.exchangeCodeForProfile.mockResolvedValue({ email: 'existing@test.com' });
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'existing@test.com' });

      const result = await service.handleGoogleCallback('real-code', 'signed-state', { cookie: jest.fn() });
      expect(result).toContain('GOOGLE_LOGIN_SUCCESS');
      expect(authService.login).toHaveBeenCalled();
    });

    it('should guard postMessage origin mismatch so the popup can never strand blank', async () => {
      mockGoogleOAuth.verifyState.mockReturnValue({ type: 'login' });
      mockGoogleOAuth.exchangeCodeForProfile.mockResolvedValue({ email: 'existing@test.com' });
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'existing@test.com' });

      const result = await service.handleGoogleCallback('real-code', 'signed-state', { cookie: jest.fn() });
      // Guarded target + www-alt fallback, close always attempted, full doc with Continue fallback.
      expect(result).toContain('delivered');
      expect(result).toContain('window.close()');
      expect(result).toContain('continueBtn');
      expect(result).toContain('<!DOCTYPE html>');
      expect(result).not.toMatch(/window\.opener\.postMessage\(msg, target\);\s*\n\s*if/);
    });

    it('should guard the login-failure handoff the same way', async () => {
      mockGoogleOAuth.verifyState.mockReturnValue({ type: 'login' });

      const result = await service.handleGoogleCallback('mock-google-code', 'signed-state');
      expect(result).toContain('GOOGLE_LOGIN_FAILURE');
      expect(result).toContain('window.close()');
      expect(result).toContain('retryBtn');
    });
  });

  // ─── Phase 4: FK-scoped support tickets ──────
  describe('support tickets', () => {
    it('should query by businessId FK with legacy name fallback for unbackfilled rows', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue({ id: 'b1', businessName: 'Acme' });
      mockPrisma.supportTicket.findMany.mockResolvedValue([{ id: 't1' }]);

      const result = await service.getSupportTickets('b1');

      expect(result).toEqual([{ id: 't1' }]);
      expect(mockPrisma.supportTicket.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { businessId: 'b1' },
              { businessId: null, fromName: 'Acme' },
              { businessId: null, fromName: 'b1' },
            ],
          },
        }),
      );
    });

    it('should throw when the business profile is missing', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue(null);
      await expect(service.getSupportTickets('nope')).rejects.toThrow(NotFoundException);
    });

    it('should stamp businessId on created tickets', async () => {
      mockPrisma.businessProfile.findFirst.mockResolvedValue({ id: 'b1', businessName: 'Acme' });
      mockPrisma.supportTicket.create.mockResolvedValue({ id: 't-new' });

      const result = await service.createSupportTicket('b1', { subject: 'S', message: 'M' });

      expect(result).toEqual({ id: 't-new' });
      expect(mockPrisma.supportTicket.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ businessId: 'b1', fromName: 'Acme', status: 'Open' }),
        }),
      );
    });
  });

  // ─── linkGoogleBusiness ────────────────────────
  describe('linkGoogleBusiness', () => {
    it('links the verified Google listing to the existing business without creating a user or logging in', async () => {
      mockGoogleOAuth.verifyEmailGrant.mockReturnValue({
        email: 'owner@gmail.com',
        placeId: 'place-123',
      });
      mockPrisma.businessProfile.findFirst
        .mockResolvedValueOnce({ id: 'biz-1' }) // ownership lookup
        .mockResolvedValueOnce(null); // duplicate check
      mockPrisma.businessProfile.update.mockResolvedValue({
        id: 'biz-1',
        googlePlaceId: 'place-123',
        isOnGoogle: true,
      });

      const result = await service.linkGoogleBusiness('user-1', 'biz-1', {
        grant: 'signed-grant',
        googlePlaceId: 'place-123',
        businessName: 'Updated Biz',
      });

      expect(result.listing).toEqual(
        expect.objectContaining({ id: 'biz-1', googlePlaceId: 'place-123', isOnGoogle: true }),
      );
      expect(mockPrisma.businessProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'biz-1' },
          data: expect.objectContaining({
            googlePlaceId: 'place-123',
            isOnGoogle: true,
            businessName: 'Updated Biz',
          }),
        }),
      );
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
      expect(authService.login).not.toHaveBeenCalled();
    });

    it('rejects link attempts without a valid Google grant', async () => {
      mockGoogleOAuth.verifyEmailGrant.mockReturnValue(null);

      await expect(
        service.linkGoogleBusiness('user-1', 'biz-1', {
          grant: 'forged',
          googlePlaceId: 'place-123',
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockPrisma.businessProfile.update).not.toHaveBeenCalled();
    });

    it('rejects a grant whose verified place does not match the submitted place id', async () => {
      mockGoogleOAuth.verifyEmailGrant.mockReturnValue({
        email: 'owner@gmail.com',
        placeId: 'place-real',
      });

      await expect(
        service.linkGoogleBusiness('user-1', 'biz-1', {
          grant: 'signed-grant',
          googlePlaceId: 'place-other',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects linking a business profile owned by another user', async () => {
      mockGoogleOAuth.verifyEmailGrant.mockReturnValue({
        email: 'owner@gmail.com',
        placeId: 'place-123',
      });
      mockPrisma.businessProfile.findFirst.mockResolvedValue(null);

      await expect(
        service.linkGoogleBusiness('user-1', 'biz-other', {
          grant: 'signed-grant',
          googlePlaceId: 'place-123',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
