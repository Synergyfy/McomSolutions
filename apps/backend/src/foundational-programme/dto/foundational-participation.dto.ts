import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  FoundationalEnrolmentStatus,
  FoundationalSubmissionStatus,
} from '@prisma/client';

export class SaveDraftDto {
  @ApiProperty({ description: 'Partial answers keyed by questionKey' })
  @IsObject()
  answers: Record<string, unknown>;
}

export class SubmitActivityDto {
  @ApiPropertyOptional({ description: 'Answers keyed by questionKey' })
  @IsOptional()
  @IsObject()
  answers?: Record<string, unknown>;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  evidenceUrls?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  textResponse?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  externalReference?: string;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  attachmentsMeta?: Array<Record<string, unknown>>;
}

export class SubmitEvidenceDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  evidenceUrls?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  textResponse?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  externalReference?: string;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  attachmentsMeta?: Array<Record<string, unknown>>;

  @ApiPropertyOptional({ description: 'Optional answers for hybrid activities' })
  @IsOptional()
  @IsObject()
  answers?: Record<string, unknown>;
}

export class SelfPauseDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class QueryEnrolmentsDto {
  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  programmeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  optionId?: string;

  @ApiPropertyOptional({ enum: FoundationalEnrolmentStatus })
  @IsOptional()
  @IsEnum(FoundationalEnrolmentStatus)
  status?: FoundationalEnrolmentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  staffUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) =>
    value === true || value === 'true' || value === '1' || value === 1
      ? true
      : value === false || value === 'false' || value === '0' || value === 0
        ? false
        : value,
  )
  @IsBoolean()
  awaitingVerification?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  startFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  startTo?: string;
}

export class QueryReviewQueueDto {
  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ enum: FoundationalSubmissionStatus })
  @IsOptional()
  @IsEnum(FoundationalSubmissionStatus)
  status?: FoundationalSubmissionStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  programmeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  activityId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;
}

export class AdminEnrolmentActionDto {
  @ApiProperty({
    enum: ['pause', 'resume', 'extend', 'withdraw', 'complete', 'activate', 'reopen', 'rerun-rules'],
  })
  @IsIn([
    'pause',
    'resume',
    'extend',
    'withdraw',
    'complete',
    'activate',
    'reopen',
    'rerun-rules',
  ])
  action:
    | 'pause'
    | 'resume'
    | 'extend'
    | 'withdraw'
    | 'complete'
    | 'activate'
    | 'reopen'
    | 'rerun-rules';

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  days?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class ExemptActivityDto {
  @ApiProperty()
  @IsString()
  activityId: string;

  @ApiProperty()
  @IsString()
  @MaxLength(1000)
  reason: string;
}

export class AssignStaffDto {
  @ApiProperty()
  @IsString()
  staffUserId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  staffRole?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canView?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canVerify?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canUploadEvidence?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canAddNotes?: boolean;
}

export class FinalReviewDto {
  @ApiProperty({ enum: ['APPROVED', 'CHANGES_REQUESTED', 'REFERRED'] })
  @IsIn(['APPROVED', 'CHANGES_REQUESTED', 'REFERRED'])
  decision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REFERRED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  requestedChanges?: string;
}

export class ReviewSubmissionDto {
  @ApiProperty({ enum: ['APPROVED', 'CHANGES_REQUESTED', 'REJECTED'] })
  @IsIn(['APPROVED', 'CHANGES_REQUESTED', 'REJECTED'])
  decision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidenceUrls?: string[];
}

export class VerifyActivityDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class ManualGrantDto {
  @ApiProperty()
  @IsString()
  businessId: string;

  @ApiProperty()
  @IsString()
  programmeId: string;

  @ApiProperty()
  @IsString()
  optionId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class RecommendationDecisionDto {
  @ApiProperty({ enum: ['APPROVED', 'DISMISSED'] })
  @IsIn(['APPROVED', 'DISMISSED'])
  decision: 'APPROVED' | 'DISMISSED';
}

export class NudgeEnrolmentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  message?: string;
}
