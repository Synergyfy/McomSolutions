import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BusinessNominationStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateBusinessNominationDto {
  @ApiProperty({ example: 'Toby Babas Barbershop' })
  @IsString()
  @IsNotEmpty({ message: 'businessName is required' })
  @MaxLength(200)
  businessName: string;

  @ApiPropertyOptional({ example: 'ChIJN1t_tDeuEmsRUsoyG83frY4' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  googlePlaceId?: string;

  @ApiPropertyOptional({ example: '12 High Street, London' })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @ApiPropertyOptional({ example: 'SW1A 1AA' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  postcode?: string;

  @ApiPropertyOptional({ example: '+44 20 7946 0000' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  phone?: string;

  @ApiPropertyOptional({ example: 'https://tobybabas.co.uk' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  website?: string;

  @ApiPropertyOptional({ example: 'Barber Shop' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  category?: string;

  @ApiPropertyOptional({ example: 'Toby Ade' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  contactName?: string;

  @ApiPropertyOptional({ example: 'owner@tobybabas.co.uk' })
  @IsOptional()
  @IsEmail({}, { message: 'contactEmail must be a valid email address' })
  @MaxLength(200)
  contactEmail?: string;

  @ApiPropertyOptional({
    description: 'Confirms permission to send a nomination invitation email to contactEmail',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  contactEmailPermitted?: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class ClaimBusinessNominationDto {
  @ApiPropertyOptional({
    description: 'Signed Google Business claim grant obtained via /claim/start when verifying via Google',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  googleClaimGrant?: string;

  @ApiPropertyOptional({
    description: 'Explicit owner attestation confirming authority to claim this business record',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  confirmOwnership?: boolean;

  @ApiPropertyOptional({ description: 'Optional updated business phone confirmed by the owner' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  phone?: string;

  @ApiPropertyOptional({ description: 'Optional updated business website confirmed by the owner' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  website?: string;

  @ApiPropertyOptional({ description: 'Optional updated UK postcode confirmed by the owner' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  postcode?: string;
}

export class QueryBusinessNominationsDto {
  @ApiPropertyOptional({ enum: BusinessNominationStatus })
  @IsOptional()
  @IsEnum(BusinessNominationStatus)
  status?: BusinessNominationStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
}

export class RejectBusinessNominationDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
