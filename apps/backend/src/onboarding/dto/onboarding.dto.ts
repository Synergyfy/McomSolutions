import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { MembershipPaymentPlan, OnboardingRoute, PlanTier } from '@prisma/client';

export class RouteSelectionDto {
  @ApiProperty({ enum: OnboardingRoute, example: OnboardingRoute.FOUNDATIONAL_ACCESS })
  @IsEnum(OnboardingRoute)
  route: OnboardingRoute;

  @ApiPropertyOptional({ example: 'plan-id' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  membershipPlanId?: string;

  @ApiPropertyOptional({ enum: PlanTier, example: PlanTier.Pro })
  @IsOptional()
  @IsEnum(PlanTier)
  membershipTier?: PlanTier;

  @ApiPropertyOptional({ example: 'monthly', description: 'Legacy billing cycle label' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  billing?: string;

  @ApiPropertyOptional({ enum: MembershipPaymentPlan })
  @IsOptional()
  @IsEnum(MembershipPaymentPlan)
  paymentPlan?: MembershipPaymentPlan;

  @ApiPropertyOptional({ example: 'access-plan-id' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  accessPlanId?: string;

  @ApiPropertyOptional({ example: 'programme-id' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  programmeId?: string;

  @ApiPropertyOptional({ example: 'option-id' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  optionId?: string;
}

/** Intent accepted at registration time (same fields, route optional). */
export class RouteSelectionIntentDto extends PartialType(RouteSelectionDto) {}

export class RegisterAccountDto {
  @ApiProperty({ example: 'owner@bakery.co.uk' })
  @IsEmail({}, { message: 'email must be a valid email address' })
  @IsNotEmpty({ message: 'email is required' })
  email: string;

  @ApiProperty({ example: 'StrongP@ss1' })
  @IsString()
  @IsNotEmpty({ message: 'password is required' })
  @MinLength(8, { message: 'password must be at least 8 characters long' })
  @Matches(/[A-Z]/, { message: 'password must include an uppercase letter' })
  @Matches(/[0-9]/, { message: 'password must include a number' })
  @Matches(/[^A-Za-z0-9]/, { message: 'password must include a special character' })
  password: string;

  @ApiPropertyOptional({ example: 'StrongP@ss1' })
  @IsOptional()
  @IsString()
  confirmPassword?: string;

  @ApiPropertyOptional({ example: 'Toby' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Baba' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({ example: '+447911123456' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @ApiProperty({
    description: 'Short-lived token returned by POST /auth/verify-otp for this email',
  })
  @IsString()
  @IsNotEmpty({ message: 'Verify your email before creating an account' })
  emailVerificationToken: string;

  @ApiPropertyOptional({ type: RouteSelectionIntentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => RouteSelectionIntentDto)
  intent?: RouteSelectionIntentDto;

  @ApiPropertyOptional({ example: 'A1B2C3D4' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9]{6,12}$/, { message: 'referredByCode must be 6-12 alphanumeric characters' })
  referredByCode?: string;

  @ApiPropertyOptional({ example: 'k7Qm2xR9pA' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  localAffiliateTrackingCode?: string;

  @ApiPropertyOptional({ example: '9f8c...' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  affiliateInvite?: string;
}

export class UpdateSetupDto {
  @ApiPropertyOptional({ example: 'Toby Baba Bakery' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  businessName?: string;

  @ApiPropertyOptional({ example: 'SE15 3TR' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  postcode?: string;

  @ApiPropertyOptional({ example: 'sector-id' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sectorId?: string;

  @ApiPropertyOptional({ example: 'category-id' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  categoryId?: string;

  @ApiPropertyOptional({ example: 'sub-category-id' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  subCategoryId?: string;

  @ApiPropertyOptional({ example: 'https://res.cloudinary.com/.../logo.png' })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  logoUrl?: string;

  @ApiPropertyOptional({ example: 'https://res.cloudinary.com/.../banner.png' })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  bannerUrl?: string;

  @ApiPropertyOptional({ example: '+447911123456' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @ApiPropertyOptional({ example: '123 Rye Lane, London' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;

  @ApiPropertyOptional({ example: 'https://example.com' })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  website?: string;

  @ApiPropertyOptional({ example: 'Monday: 9 AM–6 PM' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  openingHours?: string;

  @ApiPropertyOptional({ example: 'ChIJ...' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  googlePlaceId?: string;

  @ApiPropertyOptional({
    description:
      'Set false during progressive auto-save so required fields save without prematurely closing setup before optional fields (logo/banner) are added. Defaults to true.',
  })
  @IsOptional()
  @IsBoolean()
  finalize?: boolean;
}
