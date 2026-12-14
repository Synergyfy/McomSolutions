import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MeetingCounterpartyType } from './create-meeting.dto';

export class RejectMeetingDto {
  @ApiProperty({ example: 'I am unavailable at that time.' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(1000)
  reason: string;
}

export class ProposeRescheduleDto {
  @ApiProperty({ example: '2026-12-22T14:00:00.000Z' })
  @IsDateString()
  startAt: string;

  @ApiProperty({ example: '2026-12-22T15:00:00.000Z' })
  @IsDateString()
  endAt: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl(
    {
      protocols: ['http', 'https'],
      require_protocol: true,
      require_tld: false,
    },
    { message: 'meetingUrl must be a valid http(s) meeting link.' },
  )
  @MaxLength(2048)
  meetingUrl?: string;

  @ApiPropertyOptional({ example: 'Can we move to the following week?' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({
    description: 'Defaults to the meeting current reserveSlot setting.',
  })
  @IsOptional()
  @IsBoolean()
  reserveSlot?: boolean;
}

export enum RescheduleDecision {
  ACCEPT = 'ACCEPT',
  REJECT = 'REJECT',
}

export class RespondRescheduleDto {
  @ApiProperty({ enum: RescheduleDecision })
  @IsEnum(RescheduleDecision)
  decision: RescheduleDecision;

  @ApiPropertyOptional({ description: 'Required when decision is REJECT.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class CancelMeetingDto {
  @ApiPropertyOptional({ example: 'No longer needed.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class AvailabilityQueryDto {
  @ApiProperty({ example: '2026-12-20T00:00:00.000Z' })
  @IsDateString()
  from: string;

  @ApiProperty({ example: '2026-12-27T00:00:00.000Z' })
  @IsDateString()
  to: string;

  @ApiPropertyOptional({ enum: MeetingCounterpartyType })
  @IsOptional()
  @IsEnum(MeetingCounterpartyType)
  counterpartyType?: MeetingCounterpartyType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  counterpartyUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  businessId?: string;
}

export class CounterpartiesQueryDto {
  @ApiPropertyOptional({ enum: ['CONSULTANT', 'ACCOUNT_MANAGER'] })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
