import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Authenticated payload for linking a verified Google Business Profile to the
 * caller's existing business. Unlike `complete-onboarding`, this never creates
 * or logs into an account — the Google grant only proves listing ownership.
 */
export class LinkGoogleBusinessDto {
  @ApiProperty({ description: 'Signed Google claim grant from the OAuth callback' })
  @IsString()
  @IsNotEmpty({ message: 'grant is required' })
  @MaxLength(4096)
  grant: string;

  @ApiProperty({ example: 'ChIJN1t_tDeuEmsRUsoyG83frY4', description: 'Verified Google Place ID' })
  @IsString()
  @IsNotEmpty({ message: 'googlePlaceId is required' })
  @MaxLength(255)
  googlePlaceId: string;

  @ApiPropertyOptional({ example: 'Acme Bakery' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  businessName?: string;

  @ApiPropertyOptional({ example: '+447700900123' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  businessPhone?: string;

  @ApiPropertyOptional({ example: '12 High Street, London' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @ApiPropertyOptional({ example: 'SW1A 1AA' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  postcode?: string;

  @ApiPropertyOptional({ example: 'retail' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  businessType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sectorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  subCategoryId?: string;
}
