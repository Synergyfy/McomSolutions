import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'user@example.com', description: 'User email address' })
  @IsEmail({}, { message: 'email must be a valid email address' })
  @IsNotEmpty({ message: 'email is required' })
  email: string;

  @ApiProperty({ example: 'StrongP@ssw0rd!', description: 'User password (min 8 chars)' })
  @IsString()
  @IsNotEmpty({ message: 'password is required' })
  @MinLength(8, { message: 'password must be at least 8 characters long' })
  password: string;

  @ApiPropertyOptional({ example: 'StrongP@ssw0rd!', description: 'Confirm user password' })
  @IsString()
  @IsOptional()
  confirm_password?: string;

  @ApiPropertyOptional({ example: 'StrongP@ssw0rd!', description: 'Confirm user password (camelCase alias)' })
  @IsString()
  @IsOptional()
  confirmPassword?: string;

  @ApiPropertyOptional({ example: 'John', description: 'User first name' })
  @IsString()
  @IsOptional()
  firstName?: string;

  @ApiPropertyOptional({ example: 'Doe', description: 'User last name' })
  @IsString()
  @IsOptional()
  lastName?: string;

  @ApiPropertyOptional({ example: 'AGENT', description: 'User role (CUSTOMER, BUSINESS, AGENT, CONSULTANT, ACCOUNT_MANAGER)' })
  @IsString()
  @IsOptional()
  role?: string;

  @ApiPropertyOptional({ example: '+447911123456', description: 'Phone number' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ example: '+447911123456', description: 'Alternative phone number field' })
  @IsString()
  @IsOptional()
  phoneNumber?: string;

  @ApiPropertyOptional({ example: 'Digital Marketing & Strategy', description: 'Consultant specialisation' })
  @IsString()
  @IsOptional()
  specialisation?: string;

  // Business registration optional fields
  @ApiPropertyOptional({ example: 'Acme Corp', description: 'Business name' })
  @IsString()
  @IsOptional()
  businessName?: string;

  @ApiPropertyOptional({ example: 'retail', description: 'Business type' })
  @IsString()
  @IsOptional()
  businessType?: string;

  @ApiPropertyOptional({ example: 'United Kingdom', description: 'Country' })
  @IsString()
  @IsOptional()
  country?: string;

  @ApiPropertyOptional({ example: '123 High Street', description: 'Business address' })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiProperty({
    example: 'SW1A 1AA',
    description:
      'UK postcode (required). Used to assign the account to its city, borough, high street and local mall.',
  })
  @IsString()
  @IsNotEmpty({
    message: 'A UK postcode is required to assign you to your local area',
  })
  postcode: string;

  @ApiPropertyOptional({ example: 'Retail', description: 'Industry' })
  @IsString()
  @IsOptional()
  industry?: string;

  @ApiPropertyOptional({ example: 'clx123sector', description: 'Sector catalogue ID (auto-assigned location scope)' })
  @IsString()
  @IsOptional()
  sectorId?: string;

  @ApiPropertyOptional({ example: 'Retail', description: 'Category' })
  @IsString()
  @IsOptional()
  category?: string;

  @ApiPropertyOptional({ example: 'clx123category', description: 'Category catalogue ID' })
  @IsString()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({ example: 'Clothing & Apparel', description: 'Sub category' })
  @IsString()
  @IsOptional()
  subCategory?: string;

  @ApiPropertyOptional({ example: 'clx123subcategory', description: 'Subcategory catalogue ID' })
  @IsString()
  @IsOptional()
  subCategoryId?: string;

  @ApiPropertyOptional({ example: 'https://example.com', description: 'Website URL' })
  @IsString()
  @IsOptional()
  website?: string;

  @ApiPropertyOptional({ example: 'A brief description of the business', description: 'Description' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ example: false, description: 'Whether business is listed on Google' })
  @IsOptional()
  isOnGoogle?: boolean;

  @ApiPropertyOptional({ example: 'ChIJN1t_tDeuEmsRUsoyG83frY4', description: 'Google Place ID' })
  @IsString()
  @IsOptional()
  googlePlaceId?: string;

  @ApiPropertyOptional({ example: 'A1B2C3D4', description: 'Referral code of the user who invited this user (?ref=CODE)' })
  @IsString()
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{6,12}$/, { message: 'referredByCode must be 6-12 alphanumeric characters' })
  referredByCode?: string;

  @ApiPropertyOptional({
    example: 'k7Qm2xR9pA',
    description: 'Local-affiliate tracking code from a referral offer link (?laf=CODE)',
  })
  @IsString()
  @IsOptional()
  @MaxLength(40)
  localAffiliateTrackingCode?: string;

  @ApiPropertyOptional({
    example: '9f8c...',
    description: 'Tracked 247GBS Affiliates business invitation token (?affiliateInvite=TOKEN)',
  })
  @IsString()
  @IsOptional()
  affiliateInvite?: string;
}
