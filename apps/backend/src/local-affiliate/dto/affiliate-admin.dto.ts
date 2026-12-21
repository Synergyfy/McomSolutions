import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AffiliateApprovalMode,
  AffiliateCampaignStatus,
  AffiliateEligibilityScope,
  AffiliateOfferStatus,
  AffiliateOfferType,
  AffiliatePurchaseRewardSource,
  AffiliateQualifyingEvent,
  AffiliateReversalPolicy,
  AffiliateRewardCalculation,
  AffiliateRewardType,
  AffiliateRewardUnit,
  AffiliateTrackingMethod,
  Role,
} from '@prisma/client';

export class AdminPageQueryDto {
  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ example: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 20;

  @ApiPropertyOptional({ example: 'active' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  status?: string;

  @ApiPropertyOptional({ example: 'john' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ example: '2026-01-01' })
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsString()
  to?: string;
}

// ── Offers ───────────────────────────────────────────────────────────────

export class CreateOfferDto {
  @ApiPropertyOptional({ enum: AffiliateOfferType, default: AffiliateOfferType.EXTERNAL })
  @IsOptional()
  @IsEnum(AffiliateOfferType)
  type?: AffiliateOfferType;

  @ApiPropertyOptional({ example: 'clxbusiness' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  businessId?: string;

  @ApiPropertyOptional({ example: 'clxcategory' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  categoryId?: string;

  @ApiPropertyOptional({
    example: 'Restaurant Meal — 20% off',
    description: 'Optional. Derived from the pasted link when omitted.',
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ example: 'Local Restaurant · Food' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subtitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/meal.jpg' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  imageUrl?: string;

  @ApiPropertyOptional({
    example: 'https://mall.example.com/product/barber-premium-cut',
    description:
      'The offer link copied from MCOM Mall (or another source). Optional for referral offers, whose destination is derived from referralRoles.',
  })
  @IsOptional()
  @IsUrl({ require_tld: false })
  @MaxLength(2000)
  destinationUrl?: string;

  @ApiPropertyOptional({
    example: false,
    description:
      'Referral offers send visitors to a CHS registration route derived from referralRoles and reward clicks, onboarding and purchases.',
  })
  @IsOptional()
  @IsBoolean()
  isReferralOffer?: boolean;

  @ApiPropertyOptional({
    enum: Role,
    isArray: true,
    example: ['BUSINESS'],
    description:
      'Roles the referred person may register as. Empty = all users. Used to derive the signup destination for referral offers.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsEnum(Role, { each: true })
  referralRoles?: Role[];

  @ApiPropertyOptional({ enum: AffiliateTrackingMethod })
  @IsOptional()
  @IsEnum(AffiliateTrackingMethod)
  trackingMethod?: AffiliateTrackingMethod;

  @ApiPropertyOptional({ enum: AffiliateEligibilityScope })
  @IsOptional()
  @IsEnum(AffiliateEligibilityScope)
  eligibilityScope?: AffiliateEligibilityScope;

  @ApiPropertyOptional({ example: { cityIds: ['clxcity'] } })
  @IsOptional()
  @IsObject()
  eligibility?: Record<string, unknown>;

  @ApiPropertyOptional({
    enum: Role,
    isArray: true,
    example: ['CUSTOMER', 'BUSINESS'],
    description:
      'Account types allowed to promote this offer. Empty = every affiliate-eligible role. ADMIN is not allowed.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsEnum(Role, { each: true })
  promoterRoles?: Role[];

  @ApiPropertyOptional({
    example: { type: 'PERCENTAGE_DISCOUNT', value: 20, label: '20% off the bill' },
    description: 'What the REFERRED CUSTOMER receives',
  })
  @IsOptional()
  @IsObject()
  customerBenefit?: Record<string, unknown>;

  @ApiPropertyOptional({ example: 'clxrule' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  rewardRuleId?: string;

  @ApiPropertyOptional({
    example: 'clxonboardingrule',
    description: 'Stage-2 (ONBOARDING_COMPLETED) reward rule for referral offers',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  onboardingRewardRuleId?: string | null;

  @ApiPropertyOptional({
    enum: AffiliatePurchaseRewardSource,
    default: AffiliatePurchaseRewardSource.NONE,
    description:
      'Stage-3 purchase reward source for referral offers: none, ReferralConfig, or an affiliate APPROVED_PURCHASE rule.',
  })
  @IsOptional()
  @IsEnum(AffiliatePurchaseRewardSource)
  purchaseRewardSource?: AffiliatePurchaseRewardSource;

  @ApiPropertyOptional({
    example: 'clxpurchaserule',
    description: 'Stage-3 reward rule used when purchaseRewardSource=AFFILIATE_RULE',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  purchaseRewardRuleId?: string | null;

  @ApiPropertyOptional({ example: 0, description: 'Days to hold before a reward becomes available' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  holdDays?: number;

  @ApiPropertyOptional({ example: '2026-11-20T00:00:00Z' })
  @IsOptional()
  @IsString()
  startsAt?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59Z' })
  @IsOptional()
  @IsString()
  endsAt?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  allowOwnerPromotion?: boolean;

  @ApiPropertyOptional({
    enum: AffiliateOfferStatus,
    default: AffiliateOfferStatus.DRAFT,
    description:
      'Initial status. ACTIVE publishes the offer immediately and records the approving admin.',
  })
  @IsOptional()
  @IsEnum(AffiliateOfferStatus)
  status?: AffiliateOfferStatus;
}

export class UpdateOfferDto extends CreateOfferDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  declare title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_tld: false })
  @MaxLength(2000)
  declare destinationUrl: string;
}

// ── Campaigns ────────────────────────────────────────────────────────────

export class CreateCampaignDto {
  @ApiProperty({ example: 'Black Friday 2026' })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ enum: AffiliateCampaignStatus })
  @IsOptional()
  @IsEnum(AffiliateCampaignStatus)
  status?: AffiliateCampaignStatus;

  @ApiPropertyOptional({ example: '2026-11-20T00:00:00Z' })
  @IsOptional()
  @IsString()
  startsAt?: string;

  @ApiPropertyOptional({ example: '2026-11-30T23:59:59Z' })
  @IsOptional()
  @IsString()
  endsAt?: string;

  @ApiPropertyOptional({ enum: AffiliateEligibilityScope })
  @IsOptional()
  @IsEnum(AffiliateEligibilityScope)
  eligibilityScope?: AffiliateEligibilityScope;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  eligibility?: Record<string, unknown>;

  @ApiPropertyOptional({ example: 100000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  rewardCapUnits?: number;

  @ApiPropertyOptional({ enum: AffiliateRewardUnit })
  @IsOptional()
  @IsEnum(AffiliateRewardUnit)
  rewardCapUnit?: AffiliateRewardUnit;

  @ApiPropertyOptional({ example: 'clxrule' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  defaultRewardRuleId?: string;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  defaultAttributionWindowDays?: number;

  @ApiPropertyOptional({ example: ['clxoffer1', 'clxoffer2'], description: 'Offers included in the campaign' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  offerIds?: string[];
}

// ── Reward rules ─────────────────────────────────────────────────────────

export class CreateRewardRuleDto {
  @ApiProperty({ example: 'Verified booking — 100 points' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  name: string;

  @ApiProperty({ enum: AffiliateQualifyingEvent })
  @IsEnum(AffiliateQualifyingEvent)
  qualifyingEvent: AffiliateQualifyingEvent;

  @ApiProperty({ enum: AffiliateRewardType })
  @IsEnum(AffiliateRewardType)
  rewardType: AffiliateRewardType;

  @ApiPropertyOptional({ enum: AffiliateRewardCalculation })
  @IsOptional()
  @IsEnum(AffiliateRewardCalculation)
  calculation?: AffiliateRewardCalculation;

  @ApiPropertyOptional({ enum: AffiliateRewardUnit })
  @IsOptional()
  @IsEnum(AffiliateRewardUnit)
  unit?: AffiliateRewardUnit;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fixedUnits?: number;

  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  percentage?: number;

  @ApiPropertyOptional({ example: 10, description: 'Required when unit=POINTS and calculation=PERCENTAGE' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  pointsPerCurrencyUnit?: number;

  @ApiPropertyOptional({ example: [{ minMinor: 0, maxMinor: 2000, fixedUnits: 100 }] })
  @IsOptional()
  @IsArray()
  tiers?: Array<Record<string, unknown>>;

  @ApiPropertyOptional({ example: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxRewardUnits?: number;

  @ApiPropertyOptional({ example: 2000, description: 'Minimum purchase in minor units' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPurchaseMinor?: number;

  @ApiPropertyOptional({ enum: AffiliateApprovalMode })
  @IsOptional()
  @IsEnum(AffiliateApprovalMode)
  approvalMode?: AffiliateApprovalMode;

  @ApiPropertyOptional({ enum: AffiliateReversalPolicy })
  @IsOptional()
  @IsEnum(AffiliateReversalPolicy)
  reversalPolicy?: AffiliateReversalPolicy;

  @ApiPropertyOptional({ example: 180 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expiryDays?: number;

  @ApiPropertyOptional({ example: 5000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  capPerAffiliateUnits?: number;

  @ApiPropertyOptional({ example: 50000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  capPerCampaignUnits?: number;
}

// ── Conversions ──────────────────────────────────────────────────────────

export class ConversionQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({ example: 'UNMATCHED' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  conversionStatus?: string;

  @ApiPropertyOptional({ example: 'clxoffer' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  offerId?: string;
}

export class ConversionActionDto {
  @ApiPropertyOptional({ example: 'Confirmed by the business' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({ example: 'BELOW_MIN_PURCHASE' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  reasonCode?: string;
}

export class AttributeConversionDto {
  @ApiProperty({ example: 'k7Qm2xR9pA', description: 'Tracking link code to attribute the conversion to' })
  @IsString()
  @MaxLength(40)
  trackingCode: string;

  @ApiPropertyOptional({ example: 'Matched manually from the provider order reference' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class IssueVoucherDto {
  @ApiProperty({ example: 'clxoffer' })
  @IsString()
  @MaxLength(40)
  offerId: string;

  @ApiProperty({ example: { type: 'PERCENTAGE_DISCOUNT', value: 10, label: '10% off' } })
  @IsObject()
  benefit: Record<string, unknown>;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxUses?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxUsesPerCustomer?: number;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59Z' })
  @IsOptional()
  @IsString()
  expiresAt?: string;
}

export class ReconciliationQueryDto {
  @ApiPropertyOptional({
    example: 'unmatched_conversions',
    enum: [
      'unmatched_conversions',
      'duplicate_transactions',
      'negative_balances',
      'over_budget_campaigns',
      'identity_unverifiable',
    ],
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  queue?: string;
}
