import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

export class FoundationalInitiateDto {
  @ApiProperty({ example: 'programme-id' })
  @IsString()
  @IsNotEmpty()
  programmeId: string;

  @ApiProperty({ example: 'option-id' })
  @IsString()
  @IsNotEmpty()
  optionId: string;

  @ApiPropertyOptional({ example: 'idem-key-12345678' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class FoundationalStripeConfirmDto {
  @ApiProperty({ example: 'pi_3O...' })
  @IsString()
  @IsNotEmpty({ message: 'paymentIntentId is required' })
  paymentIntentId: string;
}

export class FoundationalPaypalInitiateDto {
  @ApiProperty({ example: 'programme-id' })
  @IsString()
  @IsNotEmpty()
  programmeId: string;

  @ApiProperty({ example: 'option-id' })
  @IsString()
  @IsNotEmpty()
  optionId: string;

  @ApiPropertyOptional({ example: 'https://app.example.com/payment/success' })
  @IsOptional()
  @IsUrl({ require_tld: false })
  returnUrl?: string;

  @ApiPropertyOptional({ example: 'https://app.example.com/payment/cancel' })
  @IsOptional()
  @IsUrl({ require_tld: false })
  cancelUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class FoundationalPaypalCaptureDto {
  @ApiProperty({ example: '5O190127TN364715T' })
  @IsString()
  @IsNotEmpty({ message: 'orderId is required' })
  orderId: string;
}
