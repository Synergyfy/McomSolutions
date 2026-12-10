/**
 * Local Affiliate demo seed.
 *
 * Run with:  npm run seed:local-affiliate
 *
 * Idempotent (upsert by fixed id) and refuses to run in production. Every row
 * carries `isDemo: true` in its metadata so demo data can never be mistaken
 * for real activity. No wallet credits are produced — pending rewards stay in
 * the affiliate ledger, exactly as in production.
 */
import {
  AffiliateCampaignStatus,
  AffiliateConversionStatus,
  AffiliateIntegrationLevel,
  AffiliateLedgerEntryType,
  AffiliateOfferStatus,
  AffiliateOfferType,
  AffiliateRedemptionFulfillment,
  AffiliateRedemptionProduct,
  AffiliateRewardStatus,
  AffiliateRewardUnit,
  AffiliateVoucherStatus,
  Prisma,
  PrismaClient,
  Role,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const DEMO = { isDemo: true } as const;
const PASSWORD = 'Password123!';

const ids = {
  categoryLocal: 'la-demo-cat-local',
  categoryMall: 'la-demo-cat-mall',
  categoryGbs: 'la-demo-cat-247gbs',
  categoryExternal: 'la-demo-cat-external',
  categoryOnline: 'la-demo-cat-online',
  categorySeasonal: 'la-demo-cat-seasonal',
  categoryEvents: 'la-demo-cat-events',
};

async function ensureCategory(slug: string, name: string, sortOrder: number) {
  return prisma.affiliateOfferCategory.upsert({
    where: { slug },
    update: { name, sortOrder },
    create: { id: `la-demo-cat-${slug}`, slug, name, sortOrder },
  });
}

async function ensureUser(
  id: string,
  email: string,
  firstName: string,
  lastName: string,
) {
  const password = await bcrypt.hash(PASSWORD, 10);
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      id,
      email,
      password,
      role: Role.CUSTOMER,
      registrationSource: 'local-affiliate',
      firstName,
      lastName,
      wallet: { create: { balance: 0, currency: 'GBP', status: 'ACTIVE' } },
      customerProfile: { create: {} },
    },
  });
}

async function ensureAffiliate(
  userId: string,
  affiliateCode: string,
  displayName: string,
  status: 'ACTIVE' | 'PENDING' | 'SUSPENDED',
  activatedFrom: 'EXISTING_CHS' | 'NEW_CHS',
) {
  const id = `la-demo-aff-${affiliateCode}`;
  const profile = await prisma.localAffiliateProfile.upsert({
    where: { userId },
    update: { status, displayName },
    create: {
      id,
      userId,
      affiliateCode,
      status,
      displayName,
      termsVersion: '2026-11-01',
      termsAcceptedAt: new Date(),
      activatedFrom,
      approvedAt: status === 'ACTIVE' ? new Date() : null,
    },
  });
  await prisma.localAffiliateCard.upsert({
    where: {
      localAffiliateId_provider: { localAffiliateId: profile.id, provider: 'vcard' },
    },
    update: {},
    create: {
      localAffiliateId: profile.id,
      provider: 'vcard',
      status: status === 'ACTIVE' ? 'LINKED' : 'NOT_LINKED',
      externalCardId: status === 'ACTIVE' ? 'VCARD-DEMO-001' : null,
      linkedAt: status === 'ACTIVE' ? new Date() : null,
      metadata: DEMO as any,
    },
  });
  return profile;
}

async function ensureRule(input: {
  id: string;
  version: number;
  name: string;
  event: any;
  fixedUnits?: number;
  percentage?: number;
  pointsPerCurrencyUnit?: number;
  minPurchaseMinor?: number;
  approvalMode?: any;
  expiryDays?: number;
}) {
  return prisma.affiliateRewardRule.upsert({
    where: { version: input.version },
    update: {},
    create: {
      id: input.id,
      version: input.version,
      isCurrent: true,
      name: input.name,
      qualifyingEvent: input.event,
      rewardType: 'POINTS',
      calculation: input.percentage ? 'PERCENTAGE' : 'FIXED',
      unit: AffiliateRewardUnit.POINTS,
      fixedUnits:
        input.fixedUnits !== undefined ? new Prisma.Decimal(input.fixedUnits) : null,
      percentage:
        input.percentage !== undefined ? new Prisma.Decimal(input.percentage) : null,
      pointsPerCurrencyUnit:
        input.pointsPerCurrencyUnit !== undefined
          ? new Prisma.Decimal(input.pointsPerCurrencyUnit)
          : null,
      minPurchaseMinor: input.minPurchaseMinor ?? null,
      approvalMode: input.approvalMode ?? 'ADMIN_CONFIRMATION',
      reversalPolicy: 'REVERSE_ON_REFUND',
      expiryDays: input.expiryDays ?? 180,
    },
  });
}

async function ensureOffer(input: {
  id: string;
  slug: string;
  categoryId?: string;
  title: string;
  subtitle?: string;
  destinationUrl: string;
  integrationLevel: AffiliateIntegrationLevel;
  type?: AffiliateOfferType;
  rewardRuleId?: string;
  redemptionMethod?: string;
  customerBenefit?: any;
  status?: AffiliateOfferStatus;
  identityUnverifiable?: boolean;
}) {
  return prisma.affiliateOffer.upsert({
    where: { slug: input.slug },
    update: {},
    create: {
      id: input.id,
      slug: input.slug,
      type: input.type ?? AffiliateOfferType.EXTERNAL,
      categoryId: input.categoryId ?? null,
      title: input.title,
      subtitle: input.subtitle ?? null,
      description: 'Demo data — not a live offer.',
      imageUrl: null,
      destinationUrl: input.destinationUrl,
      integrationLevel: input.integrationLevel,
      eligibilityScope: 'GLOBAL',
      customerBenefit: (input.customerBenefit ?? DEMO) as any,
      rewardRuleId: input.rewardRuleId ?? null,
      redemptionMethod: input.redemptionMethod ?? 'NONE',
      status: input.status ?? AffiliateOfferStatus.ACTIVE,
      identityUnverifiable: input.identityUnverifiable ?? true,
      approvedAt: new Date(),
    },
  });
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Refusing to seed demo affiliate data in production. Set NODE_ENV to development.',
    );
  }

  console.log('Seeding Local Affiliate demo data…');

  // ── Categories ─────────────────────────────────────────────────────────
  const categories = await Promise.all([
    ensureCategory('local-businesses', 'Local Businesses', 1),
    ensureCategory('mcom-mall', 'MCOM Mall', 2),
    ensureCategory('247gbs-offers', '247GBS Offers', 3),
    ensureCategory('external-offers', 'External Offers', 4),
    ensureCategory('online-products', 'Online Products', 5),
    ensureCategory('seasonal-campaigns', 'Seasonal Campaigns', 6),
    ensureCategory('events-experiences', 'Events & Experiences', 7),
  ]);
  const cat = Object.fromEntries(categories.map((c) => [c.slug, c.id]));

  // ── Reward rules ───────────────────────────────────────────────────────
  const ruleBooking = await ensureRule({
    id: 'la-demo-rule-1',
    version: 1,
    name: 'Verified booking — 100 points',
    event: 'VERIFIED_REDEMPTION',
    fixedUnits: 100,
    approvalMode: 'REDEMPTION_VALIDATION',
    expiryDays: 180,
  });
  const rulePurchase = await ensureRule({
    id: 'la-demo-rule-2',
    version: 2,
    name: 'Approved purchase — 5% at 10 points per £1',
    event: 'APPROVED_PURCHASE',
    percentage: 5,
    pointsPerCurrencyUnit: 10,
    minPurchaseMinor: 2000,
    approvalMode: 'ADMIN_CONFIRMATION',
    expiryDays: 180,
  });
  const ruleCourse = await ensureRule({
    id: 'la-demo-rule-3',
    version: 3,
    name: 'Digital course — 250 points',
    event: 'APPROVED_PURCHASE',
    fixedUnits: 250,
    approvalMode: 'PROVIDER_CONFIRMATION',
    expiryDays: 365,
  });
  const ruleClick = await ensureRule({
    id: 'la-demo-rule-4',
    version: 4,
    name: 'Link click — 2 points per click',
    event: 'LINK_CLICK',
    fixedUnits: 2,
    approvalMode: 'AUTOMATIC',
    expiryDays: 365,
  });
  // Keep an existing demo database in sync with the current click rule.
  await prisma.affiliateRewardRule.update({
    where: { version: 4 },
    data: {
      name: 'Link click — 2 points per click',
      qualifyingEvent: 'LINK_CLICK',
      rewardType: 'POINTS',
      calculation: 'FIXED',
      unit: AffiliateRewardUnit.POINTS,
      fixedUnits: new Prisma.Decimal(2),
      percentage: null,
      pointsPerCurrencyUnit: null,
      approvalMode: 'AUTOMATIC',
      expiryDays: 365,
    },
  });

  // ── Offers (one per integration level) ─────────────────────────────────
  const offerHaircut = await ensureOffer({
    id: 'la-demo-offer-haircut',
    slug: 'tobys-barber-premium-cut',
    categoryId: cat['local-businesses'],
    title: "Toby's Barber — Premium Cut",
    subtitle: 'MCOM Mall · Local service',
    destinationUrl: 'https://mall.example.com/product/barber-premium-cut',
    integrationLevel: AffiliateIntegrationLevel.PROVIDER_WEBHOOK,
    rewardRuleId: ruleBooking.id,
    redemptionMethod: 'PLATFORM_CODE',
    customerBenefit: { type: 'PERCENTAGE_DISCOUNT', value: 15, label: '15% off your cut' },
  });

  const offerRestaurant = await ensureOffer({
    id: 'la-demo-offer-restaurant',
    slug: 'local-restaurant-meal-deal',
    categoryId: cat['external-offers'],
    title: 'Local Restaurant — Meal Deal',
    subtitle: 'External business · Food',
    destinationUrl: 'https://restaurant.example.com/offers/meal-deal',
    integrationLevel: AffiliateIntegrationLevel.MANUAL_CONFIRMATION,
    rewardRuleId: ruleBooking.id,
    redemptionMethod: 'PLATFORM_CODE',
    customerBenefit: { type: 'PERCENTAGE_DISCOUNT', value: 10, label: '10% off the bill' },
  });

  const offerCourse = await ensureOffer({
    id: 'la-demo-offer-course',
    slug: 'digital-learning-course',
    categoryId: cat['online-products'],
    title: 'What Is an MBA? — Digital Course',
    subtitle: 'Digital product',
    destinationUrl: 'https://vendor.example.com/mba-course/',
    integrationLevel: AffiliateIntegrationLevel.PROVIDER_WEBHOOK,
    rewardRuleId: ruleCourse.id,
    customerBenefit: { type: 'FIXED_DISCOUNT', value: 20, label: '£20 off' },
  });

  const offerFashion = await ensureOffer({
    id: 'la-demo-offer-fashion',
    slug: 'fashion-retail-offer',
    categoryId: cat['online-products'],
    title: 'Fashion Retail Offer',
    subtitle: 'Advertiser offer',
    destinationUrl: 'https://advertiser.example.com/fashion',
    integrationLevel: AffiliateIntegrationLevel.PROVIDER_API,
    rewardRuleId: rulePurchase.id,
    status: AffiliateOfferStatus.DRAFT,
  });

  const offerTamina = await ensureOffer({
    id: 'la-demo-offer-tamina',
    slug: 'tamina-cleaning-service',
    categoryId: cat['external-offers'],
    title: 'Tamina — Home Cleaning',
    subtitle: 'External business · Cleaning',
    destinationUrl: 'https://tamina.example.com/cleaning',
    integrationLevel: AffiliateIntegrationLevel.REDEMPTION_CODE,
    rewardRuleId: ruleBooking.id,
    redemptionMethod: 'PLATFORM_CODE',
    customerBenefit: { type: 'PERCENTAGE_DISCOUNT', value: 20, label: '20% off first clean' },
  });

  const offerTraffic = await ensureOffer({
    id: 'la-demo-offer-traffic',
    slug: 'external-link-only-sample',
    categoryId: cat['external-offers'],
    title: 'External Link — Traffic Only',
    subtitle: 'MCOM Mall · Link only',
    destinationUrl: 'https://mall.example.com/offers/link-only',
    integrationLevel: AffiliateIntegrationLevel.LINK_ONLY,
    rewardRuleId: ruleClick.id,
    redemptionMethod: 'NONE',
  });

  void offerTamina;
  // Attach the click rule to the traffic-only demo offer (also on re-seed).
  await prisma.affiliateOffer.update({
    where: { id: offerTraffic.id },
    data: { rewardRuleId: ruleClick.id },
  });

  // ── Campaigns ──────────────────────────────────────────────────────────
  const campaigns: Array<{ code: string; name: string; status: AffiliateCampaignStatus }> = [
    { code: 'CAM-00001', name: 'Black Friday 2026', status: AffiliateCampaignStatus.ACTIVE },
    { code: 'CAM-00002', name: 'Birthday Offers', status: AffiliateCampaignStatus.ACTIVE },
    { code: 'CAM-00003', name: 'Local Business Promotion', status: AffiliateCampaignStatus.ACTIVE },
    { code: 'CAM-00004', name: 'Christmas Campaign', status: AffiliateCampaignStatus.SCHEDULED },
    { code: 'CAM-00005', name: 'New Customer Offers', status: AffiliateCampaignStatus.DRAFT },
  ];
  for (const c of campaigns) {
    await prisma.affiliateCampaign.upsert({
      where: { code: c.code },
      update: {},
      create: {
        code: c.code,
        name: c.name,
        status: c.status,
        startsAt: new Date('2026-11-20T00:00:00Z'),
        endsAt: new Date('2026-12-31T23:59:59Z'),
        rewardCapUnits: new Prisma.Decimal(10000),
        rewardCapUnit: AffiliateRewardUnit.POINTS,
        defaultAttributionWindowDays: 30,
        promotionMaterials: DEMO as any,
      },
    });
  }

  // ── Affiliates ─────────────────────────────────────────────────────────
  const johnUser = await ensureUser('la-demo-user-john', 'john.smith@example.com', 'John', 'Smith');
  const maryUser = await ensureUser('la-demo-user-mary', 'mary.jones@example.com', 'Mary', 'Jones');
  const peterUser = await ensureUser('la-demo-user-peter', 'peter.james@example.com', 'Peter', 'James');
  const sarahUser = await ensureUser('la-demo-user-sarah', 'sarah.brown@example.com', 'Sarah', 'Brown');

  const john = await ensureAffiliate(johnUser.id, 'LAF-000125', 'John Smith', 'ACTIVE', 'EXISTING_CHS');
  await ensureAffiliate(maryUser.id, 'LAF-000126', 'Mary Jones', 'ACTIVE', 'NEW_CHS');
  await ensureAffiliate(peterUser.id, 'LAF-000127', 'Peter James', 'PENDING', 'EXISTING_CHS');
  const sarah = await ensureAffiliate(sarahUser.id, 'LAF-000128', 'Sarah Brown', 'ACTIVE', 'NEW_CHS');

  // Keep the sequence ahead of the demo codes.
  await prisma.$queryRawUnsafe(
    `SELECT setval('local_affiliate_code_seq', GREATEST(129, (SELECT last_value FROM local_affiliate_code_seq)))`,
  );

  // ── Tracking links + clicks ────────────────────────────────────────────
  const linkHaircut = await prisma.affiliateTrackingLink.upsert({
    where: {
      localAffiliateId_offerId_campaignKey: {
        localAffiliateId: john.id,
        offerId: offerHaircut.id,
        campaignKey: '',
      },
    },
    update: {},
    create: {
      id: 'la-demo-link-haircut',
      code: 'demoL1nk01',
      localAffiliateId: john.id,
      offerId: offerHaircut.id,
      campaignKey: '',
      destinationUrl: offerHaircut.destinationUrl,
      clickCount: 250,
      lastClickAt: new Date(),
    },
  });

  const linkRestaurant = await prisma.affiliateTrackingLink.upsert({
    where: {
      localAffiliateId_offerId_campaignKey: {
        localAffiliateId: sarah.id,
        offerId: offerRestaurant.id,
        campaignKey: '',
      },
    },
    update: {},
    create: {
      id: 'la-demo-link-restaurant',
      code: 'demoL1nk02',
      localAffiliateId: sarah.id,
      offerId: offerRestaurant.id,
      campaignKey: '',
      destinationUrl: offerRestaurant.destinationUrl,
      clickCount: 88,
      lastClickAt: new Date(),
    },
  });

  // John also promotes the restaurant offer, so his vouchers have a code that
  // belongs to HIM and to THAT offer (the redemption service re-resolves the
  // code from the voucher owner and would otherwise find nothing).
  await prisma.affiliateTrackingLink.upsert({
    where: {
      localAffiliateId_offerId_campaignKey: {
        localAffiliateId: john.id,
        offerId: offerRestaurant.id,
        campaignKey: '',
      },
    },
    update: {},
    create: {
      id: 'la-demo-link-restaurant-john',
      code: 'demoL1nk03',
      localAffiliateId: john.id,
      offerId: offerRestaurant.id,
      campaignKey: '',
      destinationUrl: offerRestaurant.destinationUrl,
      clickCount: 42,
      lastClickAt: new Date(),
    },
  });

  await prisma.affiliateClick.deleteMany({
    where: { id: { in: ['la-demo-click-1', 'la-demo-click-2'] } },
  });
  await prisma.affiliateClick.createMany({
    data: [
      {
        id: 'la-demo-click-1',
        trackingLinkId: linkHaircut.id,
        occurredAt: new Date(),
        ipHash: 'demo-hash-1',
        source: 'INTERNAL_REDIRECT',
        metadata: DEMO as any,
      },
      {
        id: 'la-demo-click-2',
        trackingLinkId: linkRestaurant.id,
        occurredAt: new Date(),
        ipHash: 'demo-hash-2',
        source: 'INTERNAL_REDIRECT',
        metadata: DEMO as any,
      },
    ],
    skipDuplicates: true,
  });

  // ── Conversions (every status) ─────────────────────────────────────────
  const conversionSeeds: Array<{
    id: string;
    source: string;
    transactionId: string;
    offerId: string;
    affiliateId: string | null;
    linkId: string | null;
    eventType: any;
    status: AffiliateConversionStatus;
    amountMinor: number;
    reason?: string;
  }> = [
    {
      id: 'la-demo-conv-attributed',
      source: 'mcom_mall',
      transactionId: 'demo-order-1',
      offerId: offerRestaurant.id,
      affiliateId: sarah.id,
      linkId: linkRestaurant.id,
      eventType: 'VERIFIED_REDEMPTION',
      status: AffiliateConversionStatus.ATTRIBUTED,
      amountMinor: 4200,
    },
    {
      id: 'la-demo-conv-unmatched',
      source: 'mcom_mall',
      transactionId: 'demo-order-2',
      offerId: offerHaircut.id,
      affiliateId: null,
      linkId: null,
      eventType: 'APPROVED_PURCHASE',
      status: AffiliateConversionStatus.UNMATCHED,
      amountMinor: 3200,
    },
    {
      id: 'la-demo-conv-rejected',
      source: 'mcom_mall',
      transactionId: 'demo-order-3',
      offerId: offerHaircut.id,
      affiliateId: john.id,
      linkId: linkHaircut.id,
      eventType: 'APPROVED_PURCHASE',
      status: AffiliateConversionStatus.REJECTED,
      amountMinor: 1500,
      reason: 'BELOW_MIN_PURCHASE',
    },
    {
      id: 'la-demo-conv-expired',
      source: 'mcom_mall',
      transactionId: 'demo-order-4',
      offerId: offerHaircut.id,
      affiliateId: john.id,
      linkId: linkHaircut.id,
      eventType: 'APPROVED_PURCHASE',
      status: AffiliateConversionStatus.EXPIRED_UNATTRIBUTED,
      amountMinor: 5000,
      reason: 'OUTSIDE_WINDOW',
    },
  ];

  // Conversions are keyed by (source, externalTransactionId, eventType) now.
  // Clear the fixed demo ids first so the seed stays idempotent across the
  // provider-removal migration (old rows kept their ids but not the new key).
  await prisma.affiliateConversion.deleteMany({
    where: { id: { in: conversionSeeds.map((c) => c.id) } },
  });

  for (const c of conversionSeeds) {
    await prisma.affiliateConversion.upsert({
      where: {
        source_externalTransactionId_eventType: {
          source: c.source,
          externalTransactionId: c.transactionId,
          eventType: c.eventType,
        },
      },
      update: {},
      create: {
        id: c.id,
        source: c.source,
        externalTransactionId: c.transactionId,
        externalOrderRef: c.transactionId,
        offerId: c.offerId,
        localAffiliateId: c.affiliateId,
        trackingLinkId: c.linkId,
        campaignId: null,
        eventType: c.eventType,
        status: c.status,
        amountMinor: c.amountMinor,
        currency: 'GBP',
        occurredAt: new Date(),
        attributionMethod: c.affiliateId ? 'INTERNAL_LAST_CLICK' : null,
        attributionWindowDays: c.affiliateId ? 30 : null,
        rejectionReason: c.reason ?? null,
      },
    });
  }

  // ── Lifetime ledger activity (all statuses) ────────────────────────────
  const ledgerSeeds: Array<{
    key: string;
    affiliateId: string;
    entryType: AffiliateLedgerEntryType;
    units: number;
    status: AffiliateRewardStatus;
    description: string;
    conversionId?: string;
    expiresAt?: Date | null;
  }> = [
    {
      key: 'demo:lifetime:available',
      affiliateId: john.id,
      entryType: AffiliateLedgerEntryType.CREDIT,
      units: 1200,
      status: AffiliateRewardStatus.AVAILABLE,
      description: 'Reward: 1200 points for verified redemption',
    },
    {
      key: 'demo:lifetime:pending',
      affiliateId: john.id,
      entryType: AffiliateLedgerEntryType.CREDIT,
      units: 500,
      status: AffiliateRewardStatus.PENDING,
      description: 'Reward: 500 points awaiting provider confirmation',
    },
    {
      key: 'demo:lifetime:redeemed',
      affiliateId: john.id,
      entryType: AffiliateLedgerEntryType.DEBIT,
      units: 300,
      status: AffiliateRewardStatus.REDEEMED,
      description: 'Reward redemption — 300 points',
    },
    {
      key: 'demo:lifetime:expired',
      affiliateId: sarah.id,
      entryType: AffiliateLedgerEntryType.EXPIRY,
      units: 200,
      status: AffiliateRewardStatus.EXPIRED,
      description: 'Reward expired',
    },
    {
      key: 'demo:lifetime:reversed',
      affiliateId: sarah.id,
      entryType: AffiliateLedgerEntryType.REVERSAL,
      units: 100,
      status: AffiliateRewardStatus.REVERSED,
      description: 'Reversal: the transaction was refunded',
    },
    {
      key: 'demo:lifetime:sarah-available',
      affiliateId: sarah.id,
      entryType: AffiliateLedgerEntryType.CREDIT,
      units: 400,
      status: AffiliateRewardStatus.AVAILABLE,
      description: 'Reward: 400 points for verified redemption',
    },
  ];

  for (const row of ledgerSeeds) {
    await prisma.affiliateRewardLedger.upsert({
      where: { idempotencyKey: row.key },
      update: {},
      create: {
        localAffiliateId: row.affiliateId,
        conversionId: row.conversionId ?? null,
        entryType: row.entryType,
        unit: AffiliateRewardUnit.POINTS,
        units: new Prisma.Decimal(row.units),
        status: row.status,
        idempotencyKey: row.key,
        description: row.description,
        metadata: DEMO as any,
        availableAt:
          row.status === AffiliateRewardStatus.AVAILABLE ? new Date() : null,
        expiresAt: row.expiresAt ?? null,
        closedAt:
          row.status === AffiliateRewardStatus.REDEEMED ||
          row.status === AffiliateRewardStatus.EXPIRED ||
          row.status === AffiliateRewardStatus.REVERSED
            ? new Date()
            : null,
      },
    });
  }

  // ── Vouchers (valid / expired / revoked) ───────────────────────────────
  const voucherSeeds: Array<{
    id: string;
    code: string;
    status: AffiliateVoucherStatus;
    expiresAt: Date | null;
    usedCount: number;
    affiliateId: string;
  }> = [
    {
      id: 'la-demo-voucher-valid',
      code: 'DEMO-2345',
      status: AffiliateVoucherStatus.ISSUED,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      usedCount: 0,
      affiliateId: john.id,
    },
    {
      id: 'la-demo-voucher-expired',
      code: 'DEMO-6789',
      status: AffiliateVoucherStatus.EXPIRED,
      expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      usedCount: 0,
      affiliateId: john.id,
    },
    {
      id: 'la-demo-voucher-revoked',
      code: 'DEMO-3456',
      status: AffiliateVoucherStatus.REVOKED,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      usedCount: 0,
      affiliateId: sarah.id,
    },
  ];

  for (const v of voucherSeeds) {
    const ownerCode = v.affiliateId === john.id ? 'demoL1nk03' : 'demoL1nk02';
    await prisma.affiliateVoucher.upsert({
      where: { code: v.code },
      update: { trackingLinkCode: ownerCode, localAffiliateId: v.affiliateId },
      create: {
        id: v.id,
        code: v.code,
        offerId: offerRestaurant.id,
        localAffiliateId: v.affiliateId,
        trackingLinkCode: ownerCode,
        benefit: {
          type: 'PERCENTAGE_DISCOUNT',
          value: 10,
          label: '10% off the bill',
          isDemo: true,
        } as any,
        maxUses: 1,
        usedCount: v.usedCount,
        maxUsesPerCustomer: 1,
        status: v.status,
        expiresAt: v.expiresAt,
        revokedAt: v.status === AffiliateVoucherStatus.REVOKED ? new Date() : null,
        revokeReason:
          v.status === AffiliateVoucherStatus.REVOKED ? 'Demo: revoked by business' : null,
      },
    });
  }

  // ── Reward redemption offers ───────────────────────────────────────────
  const accessPlan = await prisma.accessPlan.findFirst({
    where: { deletedAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });

  const redemptionOffers: Array<{
    id: string;
    slug: string;
    title: string;
    subtitle: string;
    description: string;
    pointsCost: number;
    fulfillmentType: AffiliateRedemptionFulfillment;
    destinationUrl?: string;
    instructions?: string;
    instructionSteps?: Array<{ title: string; description: string }>;
    productType?: AffiliateRedemptionProduct;
    accessPlanId?: string;
    discountPercent?: number;
    codePrefix?: string;
    perAffiliateLimit?: number;
    totalRedemptionLimit?: number;
  }> = [
    {
      id: 'la-demo-redeem-external',
      slug: 'local-partner-reward',
      title: 'Local partner — free taster session',
      subtitle: 'External partner offer',
      description: 'Redeem 250 points for a free taster session with a local partner.',
      pointsCost: 250,
      fulfillmentType: AffiliateRedemptionFulfillment.EXTERNAL_LINK,
      destinationUrl: 'https://partner.example.com/redeem/taster',
      instructionSteps: [
        {
          title: 'Click on the See more button',
          description: 'Open the partner page and expand the offer details.',
        },
        {
          title: 'Show this page at reception',
          description: 'Tell the partner you are claiming the Local Affiliate reward.',
        },
        {
          title: 'Quote your affiliate code',
          description: 'Your code is LAF-000125. It lets the partner record the reward.',
        },
      ],
      perAffiliateLimit: 1,
    },
    {
      id: 'la-demo-redeem-coupon',
      slug: 'membership-10-percent-off',
      title: '10% off any membership',
      subtitle: 'Central Hub Solution · Membership',
      description: 'Redeem 500 points for a single-use 10% membership coupon.',
      pointsCost: 500,
      fulfillmentType: AffiliateRedemptionFulfillment.COUPON_CODE,
      productType: AffiliateRedemptionProduct.MEMBERSHIP,
      discountPercent: 10,
      codePrefix: 'LAF',
      instructionSteps: [
        {
          title: 'Copy the coupon code',
          description: 'Your code appears next to this reward after you redeem it.',
        },
        {
          title: 'Open your membership checkout',
          description: 'Choose the membership you want and continue to payment.',
        },
        {
          title: 'Apply the code before paying',
          description: 'Paste the code into the coupon field and check the discount appears.',
        },
      ],
      perAffiliateLimit: 2,
    },
    {
      id: 'la-demo-redeem-discount-link',
      slug: 'membership-100-percent-off',
      title: '100% off one month of membership',
      subtitle: 'Central Hub Solution · Membership',
      description:
        'Redeem 5,000 points for a fully discounted month. Click through to checkout with the coupon pre-filled.',
      pointsCost: 5000,
      fulfillmentType: AffiliateRedemptionFulfillment.DISCOUNT_LINK,
      destinationUrl: 'https://app.247gbs.com/memberships',
      productType: AffiliateRedemptionProduct.MEMBERSHIP,
      discountPercent: 100,
      codePrefix: 'LAF',
      instructionSteps: [
        {
          title: 'Click on the purchase link',
          description: 'The link opens checkout with your coupon already attached.',
        },
        {
          title: 'Confirm the discount',
          description: 'Check the total shows the full discount before completing checkout.',
        },
      ],
      perAffiliateLimit: 1,
    },
  ];

  if (accessPlan) {
    redemptionOffers.push({
      id: 'la-demo-redeem-access-code',
      slug: 'free-access-pass',
      title: 'Free access pass code',
      subtitle: 'Central Hub Solution · Access pass',
      description: 'Redeem 1,500 points for an access pass code.',
      pointsCost: 1500,
      fulfillmentType: AffiliateRedemptionFulfillment.ACCESS_PASS_CODE,
      productType: AffiliateRedemptionProduct.ACCESS_PASS,
      accessPlanId: accessPlan.id,
      codePrefix: 'LAF',
      instructionSteps: [
        {
          title: 'Copy the access pass code',
          description: 'Your code is generated as soon as you redeem this reward.',
        },
        {
          title: 'Open the access pass page',
          description: 'Go to the access pass page linked from the reward.',
        },
        {
          title: 'Enter the code',
          description: 'Paste the code to activate the pass on your account.',
        },
      ],
      perAffiliateLimit: 1,
    });
  }

  for (const offer of redemptionOffers) {
    const instructionSteps = offer.instructionSteps ?? null;
    const instructions = instructionSteps
      ? instructionSteps
          .map(
            (step, index) =>
              `${index + 1}. ${step.title}${step.description ? `\n   ${step.description}` : ''}`,
          )
          .join('\n')
      : offer.instructions ?? null;

    await prisma.affiliateRedemptionOffer.upsert({
      where: { slug: offer.slug },
      update: { instructionSteps: instructionSteps as any, instructions },
      create: {
        id: offer.id,
        slug: offer.slug,
        title: offer.title,
        subtitle: offer.subtitle,
        description: offer.description,
        pointsCost: offer.pointsCost,
        fulfillmentType: offer.fulfillmentType,
        destinationUrl: offer.destinationUrl ?? null,
        instructions,
        instructionSteps: instructionSteps as any,
        productType: offer.productType ?? null,
        accessPlanId: offer.accessPlanId ?? null,
        discountPercent: offer.discountPercent ?? null,
        codePrefix: offer.codePrefix ?? null,
        perAffiliateLimit: offer.perAffiliateLimit ?? null,
        totalRedemptionLimit: offer.totalRedemptionLimit ?? null,
        status: AffiliateOfferStatus.ACTIVE,
      },
    });
  }

  void offerFashion;

  console.log('✅ Local Affiliate demo seed complete.');
  console.log('   Affiliates: LAF-000125 (John), LAF-000126 (Mary), LAF-000127 (Peter, pending), LAF-000128 (Sarah)');
  console.log(`   Demo login password for all seeded users: ${PASSWORD}`);
  console.log('   Reward offers: 4 active (link, coupon, discount link and access pass)');
  console.log('   Voucher codes (legacy business flow): DEMO-2345, DEMO-6789, DEMO-3456');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
