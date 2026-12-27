import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  FoundationalActivityType,
  FoundationalCompletionMethod,
  FoundationalDeliveryLocation,
  FoundationalDeliveryMode,
  FoundationalProgrammeStatus,
  FoundationalProgressionOutcomeType,
  FoundationalQuestionType,
  FoundationalSectionUnlockMode,
  FoundationalVerificationMethod,
  PlanTier,
} from '@prisma/client';

export class CreateFoundationalProgrammeDto {
  @ApiProperty({ example: 'Foundational Access Programme' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  @ApiPropertyOptional({ example: 'foundational-access-programme' })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug must be lowercase letters, numbers and hyphens',
  })
  @MaxLength(160)
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shortDescription?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  imageUrl?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  objectives?: string[];

  @ApiPropertyOptional({ enum: FoundationalDeliveryMode })
  @IsOptional()
  @IsEnum(FoundationalDeliveryMode)
  deliveryMode?: FoundationalDeliveryMode;

  @ApiPropertyOptional({ example: '2026-12-26T00:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  availableFrom?: string;

  @ApiPropertyOptional({ example: '2027-12-31T23:59:59.000Z' })
  @IsOptional()
  @IsISO8601()
  availableUntil?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  ownerAdminId?: string;
}

export class UpdateFoundationalProgrammeDto extends PartialType(
  CreateFoundationalProgrammeDto,
) {
  @ApiPropertyOptional({ enum: FoundationalProgrammeStatus })
  @IsOptional()
  @IsEnum(FoundationalProgrammeStatus)
  status?: FoundationalProgrammeStatus;
}

export class CreateProgrammeOptionDto {
  @ApiProperty({ example: '60 days' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 60 })
  @IsInt()
  @Min(1)
  @Max(3650)
  durationDays: number;

  @ApiProperty({ example: 180 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1000000)
  price: number;

  @ApiPropertyOptional({ example: 'GBP', default: 'GBP' })
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  availableFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  availableUntil?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ description: 'Option-level rules JSON' })
  @IsOptional()
  @IsObject()
  optionsConfig?: Record<string, unknown>;
}

export class UpdateProgrammeOptionDto extends PartialType(CreateProgrammeOptionDto) {}

export class UpdateFoundationalVersionDto {
  @ApiPropertyOptional({ description: 'Version settings JSON' })
  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;
}

export class CreateFoundationalSectionDto {
  @ApiPropertyOptional({ example: 'getting-started' })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, {
    message: 'sectionKey must be lowercase letters, numbers, hyphens or underscores',
  })
  @MaxLength(80)
  sectionKey?: string;

  @ApiProperty({ example: 'Getting started' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ enum: FoundationalSectionUnlockMode })
  @IsOptional()
  @IsEnum(FoundationalSectionUnlockMode)
  unlockMode?: FoundationalSectionUnlockMode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  dependsOnSectionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  dependsOnActivityId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  availabilityRule?: Record<string, unknown>;
}

export class UpdateFoundationalSectionDto extends PartialType(
  CreateFoundationalSectionDto,
) {}

export class QuestionOptionInputDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  label: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  value: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  score?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class QuestionConditionInputDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sourceQuestionId?: string;

  @ApiProperty({ description: 'Condition DSL group/rule' })
  @IsObject()
  logic: Record<string, unknown>;

  @ApiPropertyOptional({ enum: ['SHOW', 'HIDE', 'REQUIRE'], default: 'SHOW' })
  @IsOptional()
  @IsIn(['SHOW', 'HIDE', 'REQUIRE'])
  effect?: 'SHOW' | 'HIDE' | 'REQUIRE';
}

export class CreateQuestionDto {
  @ApiProperty({ example: 'q_website' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'questionKey must contain letters, numbers, underscores or hyphens',
  })
  @MaxLength(80)
  questionKey: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  label: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  helpText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  placeholder?: string;

  @ApiProperty({ enum: FoundationalQuestionType })
  @IsEnum(FoundationalQuestionType)
  questionType: FoundationalQuestionType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  validation?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  scoring?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ type: [QuestionOptionInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => QuestionOptionInputDto)
  options?: QuestionOptionInputDto[];

  @ApiPropertyOptional({ type: [QuestionConditionInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuestionConditionInputDto)
  conditions?: QuestionConditionInputDto[];
}

export class UpdateQuestionDto extends PartialType(CreateQuestionDto) {}

export class CreateActivityDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  sectionId: string;

  @ApiProperty({ example: 'welcome_intro' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'activityKey must contain letters, numbers, underscores or hyphens',
  })
  @MaxLength(80)
  activityKey: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  instructions?: string;

  @ApiProperty({ enum: FoundationalActivityType })
  @IsEnum(FoundationalActivityType)
  activityType: FoundationalActivityType;

  @ApiPropertyOptional({ enum: FoundationalDeliveryLocation })
  @IsOptional()
  @IsEnum(FoundationalDeliveryLocation)
  deliveryLocation?: FoundationalDeliveryLocation;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3650)
  dueOffsetDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  estimatedMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowLateSubmission?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  points?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  affectsProgression?: boolean;

  @ApiPropertyOptional({ enum: FoundationalCompletionMethod })
  @IsOptional()
  @IsEnum(FoundationalCompletionMethod)
  completionMethod?: FoundationalCompletionMethod;

  @ApiPropertyOptional({ enum: FoundationalVerificationMethod })
  @IsOptional()
  @IsEnum(FoundationalVerificationMethod)
  verificationMethod?: FoundationalVerificationMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresReview?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  availabilityRule?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  assessmentConfig?: Record<string, unknown>;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  optionIds?: string[];
}

export class UpdateActivityDto extends PartialType(CreateActivityDto) {}

export class CreateProgressionRuleDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  priority?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiProperty({ description: 'Condition DSL (IF)' })
  @IsObject()
  conditions: Record<string, unknown>;

  @ApiProperty({ enum: FoundationalProgressionOutcomeType })
  @IsEnum(FoundationalProgressionOutcomeType)
  outcomeType: FoundationalProgressionOutcomeType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  targetAccessPlanId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  targetMembershipPlanId?: string;

  @ApiPropertyOptional({ enum: PlanTier })
  @IsOptional()
  @IsEnum(PlanTier)
  targetMembershipPlanTier?: PlanTier;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  targetMembershipDurationDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  recommendationMessage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresApproval?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;
}

export class UpdateProgressionRuleDto extends PartialType(CreateProgressionRuleDto) {}

export class DuplicateSectionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  sectionKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}
