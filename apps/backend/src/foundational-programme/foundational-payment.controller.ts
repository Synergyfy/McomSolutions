import {
  Body,
  Controller,
  Headers,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FeatureFlagGuard } from '../common/feature-flags/feature-flag.guard';
import { RequireFeatureFlag } from '../common/feature-flags/require-feature-flag.decorator';
import { FeatureFlag } from '../common/feature-flags/feature-flag.constants';
import { FoundationalPaymentService } from './services/foundational-payment.service';
import {
  FoundationalInitiateDto,
  FoundationalPaypalCaptureDto,
  FoundationalPaypalInitiateDto,
  FoundationalStripeConfirmDto,
} from './dto/foundational-payment.dto';

@ApiTags('Foundational Access Programme Payments')
@ApiBearerAuth()
@Controller('payment/foundational')
@RequireFeatureFlag(FeatureFlag.FOUNDATIONAL_PROGRAMME)
@UseGuards(JwtAuthGuard, FeatureFlagGuard)
export class FoundationalPaymentController {
  constructor(private readonly payments: FoundationalPaymentService) {}

  @Post('stripe/initiate')
  @ApiOperation({ summary: 'Initiate Stripe payment for a Foundational Access Programme option' })
  @ApiBody({ type: FoundationalInitiateDto })
  stripeInitiate(@Req() req: any, @Body() dto: FoundationalInitiateDto) {
    return this.payments.stripeInitiate(req.user?.userId || req.user?.id, dto);
  }

  @Post('stripe/confirm')
  @ApiOperation({ summary: 'Confirm Stripe payment and activate the enrolment' })
  @ApiBody({ type: FoundationalStripeConfirmDto })
  stripeConfirm(@Req() req: any, @Body() dto: FoundationalStripeConfirmDto) {
    return this.payments.stripeConfirm(req.user?.userId || req.user?.id, dto.paymentIntentId);
  }

  @Post('paypal/initiate')
  @ApiOperation({ summary: 'Initiate PayPal payment for a Foundational Access Programme option' })
  @ApiBody({ type: FoundationalPaypalInitiateDto })
  paypalInitiate(@Req() req: any, @Body() dto: FoundationalPaypalInitiateDto) {
    return this.payments.paypalInitiate(req.user?.userId || req.user?.id, dto);
  }

  @Post('paypal/capture')
  @ApiOperation({ summary: 'Capture PayPal order and activate the enrolment' })
  @ApiBody({ type: FoundationalPaypalCaptureDto })
  paypalCapture(@Req() req: any, @Body() dto: FoundationalPaypalCaptureDto) {
    return this.payments.paypalCapture(req.user?.userId || req.user?.id, dto.orderId);
  }

  @Post('wallet')
  @ApiOperation({
    summary: 'Pay for a Foundational Access Programme option with the MCOM Wallet',
  })
  @ApiBody({ type: FoundationalInitiateDto })
  walletPurchase(
    @Req() req: any,
    @Body() dto: FoundationalInitiateDto,
    @Headers('x-idempotency-key') idempotencyKey: string,
  ) {
    return this.payments.walletPurchase(
      req.user?.userId || req.user?.id,
      { programmeId: dto.programmeId, optionId: dto.optionId },
      idempotencyKey,
    );
  }

  @Post('enrol')
  @ApiOperation({
    summary: 'Enrol directly on a free/waived programme option (no payment required)',
  })
  @ApiBody({ type: FoundationalInitiateDto })
  enrolFree(
    @Req() req: any,
    @Body() dto: FoundationalInitiateDto,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.payments.enrolWithoutPayment(req.user?.userId || req.user?.id, {
      programmeId: dto.programmeId,
      optionId: dto.optionId,
      idempotencyKey,
    });
  }
}
