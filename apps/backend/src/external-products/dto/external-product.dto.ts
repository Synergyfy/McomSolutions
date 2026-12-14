import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ExternalProductAudienceScope,
  ExternalProductFilterMode,
  ExternalProductStatus,
  PlanTier,
} from '@prisma/client';

export class ExternalProductHowToStepDto {
  @ApiProperty({ example: 'Create your free account' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ example: 'Open the link, choose the free tier and confirm your email.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class ExternalProductAudienceDto {
  @ApiProperty({ example: 'clxmembershipplan' })
  @IsString()
  @MaxLength(40)
  membershipPlanId: string;

  @ApiProperty({ enum: PlanTier, example: PlanTier.Pro })
  @IsEnum(PlanTier)
  tier: PlanTier;
}

export class CreateExternalProductDto {
  @ApiProperty({ example: 'Acme Analytics' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ example: 'Free analytics for MCOM members' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subtitle?: string;

  @ApiPropertyOptional({ example: 'Acme Analytics gives you dashboards, alerts and reports.' })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/acme-logo.png' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  logoUrl?: string;

  @ApiPropertyOptional({ example: 'https://acme.example.com/mcom' })
  @IsOptional()
  @IsUrl({ require_tld: false })
  @MaxLength(1000)
  websiteUrl?: string;

  @ApiPropertyOptional({ example: 'Open Acme Analytics' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  buttonLabel?: string;

  @ApiPropertyOptional({ type: [ExternalProductHowToStepDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ExternalProductHowToStepDto)
  howToUse?: ExternalProductHowToStepDto[];

  @ApiPropertyOptional({ enum: ExternalProductStatus, default: ExternalProductStatus.DRAFT })
  @IsOptional()
  @IsEnum(ExternalProductStatus)
  status?: ExternalProductStatus;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({
    enum: ExternalProductAudienceScope,
    default: ExternalProductAudienceScope.ALL,
    description: 'ALL = every business. SPECIFIC = use the targeting below.',
  })
  @IsOptional()
  @IsEnum(ExternalProductAudienceScope)
  audienceScope?: ExternalProductAudienceScope;

  @ApiPropertyOptional({
    enum: ExternalProductFilterMode,
    default: ExternalProductFilterMode.ALL,
    description: 'When targeting, whether every membership or only chosen variants qualify.',
  })
  @IsOptional()
  @IsEnum(ExternalProductFilterMode)
  membershipMode?: ExternalProductFilterMode;

  @ApiPropertyOptional({
    enum: ExternalProductFilterMode,
    default: ExternalProductFilterMode.ALL,
    description: 'When targeting, whether every access pass or only chosen plans qualify.',
  })
  @IsOptional()
  @IsEnum(ExternalProductFilterMode)
  accessPassMode?: ExternalProductFilterMode;

  @ApiPropertyOptional({
    type: [ExternalProductAudienceDto],
    description: 'Membership variants used when membershipMode = SPECIFIC.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => ExternalProductAudienceDto)
  membershipAudiences?: ExternalProductAudienceDto[];

  @ApiPropertyOptional({
    type: [String],
    example: ['clxaccessplan'],
    description: 'Access plan ids used when accessPassMode = SPECIFIC.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  accessPassAudiences?: string[];
}

export class UpdateExternalProductDto extends PartialType(CreateExternalProductDto) {}
