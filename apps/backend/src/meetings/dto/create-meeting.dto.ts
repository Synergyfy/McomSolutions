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

export enum MeetingCounterpartyType {
  ACCOUNT_MANAGER = 'ACCOUNT_MANAGER',
  CONSULTANT = 'CONSULTANT',
  BUSINESS = 'BUSINESS',
}

export class CreateMeetingDto {
  @ApiProperty({ enum: MeetingCounterpartyType })
  @IsEnum(MeetingCounterpartyType)
  counterpartyType: MeetingCounterpartyType;

  @ApiPropertyOptional({
    description:
      'Central Hub user id of the other participant. Required when counterpartyType is ACCOUNT_MANAGER or CONSULTANT.',
  })
  @IsOptional()
  @IsUUID()
  counterpartyUserId?: string;

  @ApiPropertyOptional({
    description:
      'Central Hub business id. Required when counterpartyType is BUSINESS; optional business context for AM <-> consultant meetings.',
  })
  @IsOptional()
  @IsUUID()
  businessId?: string;

  @ApiProperty({ example: 'Quarterly account review' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ example: 'Review progress and agree next steps.' })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ example: 'https://meet.google.com/abc-defg-hij' })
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

  @ApiProperty({ example: '2026-12-20T10:00:00.000Z' })
  @IsDateString()
  startAt: string;

  @ApiProperty({ example: '2026-12-20T11:00:00.000Z' })
  @IsDateString()
  endAt: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'When true, the time is held as busy for both participants until the meeting is cancelled, rejected or moved.',
  })
  @IsOptional()
  @IsBoolean()
  reserveSlot?: boolean;

  @ApiPropertyOptional({ default: 'Europe/London' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}
