import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  AffiliateOfferStatus,
  AffiliateRedemptionFulfillment,
  AffiliateRedemptionProduct,
} from '@prisma/client';
import { AdminPageQueryDto } from './affiliate-admin.dto';

export class RedemptionInstructionStepDto {
  @ApiProperty({
    example: 'Open the partner page',
    description: 'Short step title, e.g. "Click on the See more button"',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({
    example: 'Tap See more to expand the offer, then copy your code.',
    description: 'What the affiliate should do in this step',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class CreateRedemptionOfferDto {
  @ApiProperty({ example: 'Free month of Gold membership', description: 'Shown to affiliates' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ example: 'Central Hub Solution · Membership' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subtitle?: string;

  @ApiPropertyOptional({ example: 'Redeem 5,000 points for a month of Gold.' })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/reward.png' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  imageUrl?: string;

  @ApiProperty({ example: 5000, description: 'Points required to redeem' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pointsCost: number;

  @ApiProperty({ enum: AffiliateRedemptionFulfillment })
  @IsEnum(AffiliateRedemptionFulfillment)
  fulfillmentType: AffiliateRedemptionFulfillment;

  @ApiPropertyOptional({
    example: 'https://example.com/redeem/step-by-step',
    description: 'Required for EXTERNAL_LINK and DISCOUNT_LINK',
  })
  @IsOptional()
  @IsUrl({ require_tld: false })
  @MaxLength(2000)
  destinationUrl?: string;

  @ApiPropertyOptional({
    example: '1. Open the link\n2. Create an account\n3. Quote your affiliate code',
    description: 'Legacy free-text instructions. Prefer instructionSteps.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  instructions?: string;

  @ApiPropertyOptional({
    type: [RedemptionInstructionStepDto],
    description: 'Step-by-step claim instructions shown to the affiliate',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RedemptionInstructionStepDto)
  instructionSteps?: RedemptionInstructionStepDto[];

  @ApiPropertyOptional({ enum: AffiliateRedemptionProduct })
  @IsOptional()
  @IsEnum(AffiliateRedemptionProduct)
  productType?: AffiliateRedemptionProduct;

  @ApiPropertyOptional({ example: 'clxmembershipplan' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  membershipPlanId?: string;

  @ApiPropertyOptional({ example: 'clxaccessplan' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  accessPlanId?: string;

  @ApiPropertyOptional({
    example: 25,
    description: 'Percentage discount. 1–100. 100% is allowed; 0% is rejected.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  discountPercent?: number;

  @ApiPropertyOptional({ example: 'LAF', description: 'Prefix for generated codes' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  codePrefix?: string;

  @ApiPropertyOptional({ example: 1, description: 'How many times one affiliate may redeem this' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  perAffiliateLimit?: number;

  @ApiPropertyOptional({ example: 100, description: 'Total redemptions across all affiliates' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  totalRedemptionLimit?: number;

  @ApiPropertyOptional({ example: '2026-12-01T00:00:00Z' })
  @IsOptional()
  @IsString()
  startsAt?: string;

  @ApiPropertyOptional({ example: '2027-01-01T00:00:00Z' })
  @IsOptional()
  @IsString()
  endsAt?: string;

  @ApiPropertyOptional({ enum: AffiliateOfferStatus, default: AffiliateOfferStatus.DRAFT })
  @IsOptional()
  @IsEnum(AffiliateOfferStatus)
  status?: AffiliateOfferStatus;
}

export class UpdateRedemptionOfferDto extends PartialType(CreateRedemptionOfferDto) {}

export class RedeemRedemptionOfferDto {
  @ApiProperty({ example: 'clxredemptionoffer' })
  @IsString()
  @MaxLength(40)
  offerId: string;
}

export class RedemptionOfferQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({ enum: AffiliateRedemptionFulfillment })
  @IsOptional()
  @IsEnum(AffiliateRedemptionFulfillment)
  fulfillmentType?: AffiliateRedemptionFulfillment;
}

export class RewardRedemptionQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({ example: 'clxredemptionoffer' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  offerId?: string;

  @ApiPropertyOptional({ example: 'clxaffiliate' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  localAffiliateId?: string;
}
