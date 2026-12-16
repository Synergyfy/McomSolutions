import { Controller, Get, Post, Body, Query, UseGuards, Request, NotFoundException, Logger, Header } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiNotFoundResponse } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { randomUUID } from 'crypto';
import { Role } from '@prisma/client';
import { PricingService } from './pricing.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CouponQuoteDto, PaymentQuoteQueryDto, SubscribeMembershipDto } from './dto/pricing.dto';
import { PUBLIC_CATALOG_CACHE_CONTROL } from '../common/cache/public-catalog-cache';

@ApiTags('Pricing')
@Controller('pricing')
export class PricingController {
  private readonly logger = new Logger(PricingController.name);
  constructor(private pricingService: PricingService) {}

  @SkipThrottle()
  @Get('plans')
  @Header('Cache-Control', PUBLIC_CATALOG_CACHE_CONTROL)
  @ApiOperation({ summary: 'Get all active membership plans with bundles and sub-tiers' })
  async getPlans() {
    return this.pricingService.getPlans();
  }

  @SkipThrottle()
  @Get('quotes')
  @ApiOperation({ summary: 'Quote a membership payment option (per-charge price, total and instalments)' })
  @ApiOkResponse({ description: 'Payment quote. Display these numbers at checkout — never recompute prices on the client.' })
  @ApiNotFoundResponse({ description: 'Plan does not exist' })
  async quote(@Query() query: PaymentQuoteQueryDto) {
    return this.pricingService.resolvePaymentQuote(
      query.level,
      query.tier ?? 'Standard',
      query.paymentPlan ?? 'full',
    );
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 15, ttl: 60000, blockDuration: 60000 } })
  @Post('coupons/validate')
  @ApiOperation({ summary: 'Validate a coupon and quote the discounted amount due today' })
  @ApiOkResponse({ description: 'Coupon quote (original, discount and final amount)' })
  async validateCoupon(@Request() req: any, @Body() dto: CouponQuoteDto) {
    return this.pricingService.resolveMembershipCharge(
      dto.level,
      dto.tier ?? 'Standard',
      dto.billing ?? 'monthly',
      dto.paymentPlan ?? 'full',
      dto.couponCode,
      req.user?.userId,
    );
  }

  /**
   * Phase 2: direct activation without a provider payment is an ADMIN-only
   * manual grant (support tooling). The previous open endpoint let any
   * authenticated user grant themselves a paid membership for free.
   * Trials are removed — every grant is recorded as a paid manual ledger row.
   */
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('subscribe')
  @ApiOperation({ summary: 'ADMIN manual membership grant (audited, no trial)' })
  async subscribe(
    @Request() req: any,
    @Body() dto: SubscribeMembershipDto,
  ) {
    if (!req.user.businessId) {
      throw new NotFoundException('User does not have an active business profile');
    }
    this.logger.warn(
      `Manual membership grant by admin ${req.user.userId} for business ${req.user.businessId}: ${dto.level}/${dto.tier || 'Normal'} (${dto.billing || 'monthly'})`,
    );
    return this.pricingService.subscribeMembership(
      req.user.businessId,
      dto.level,
      dto.tier || 'Normal',
      dto.billing || 'monthly',
      { provider: 'manual', providerPaymentId: `manual-${randomUUID()}` },
    );
  }

  // POST pricing/packages/purchase + GET pricing/packages — REMOVED
  // (memberships-only model: standalone packages are bought on the
  // console-registered external platforms themselves).

  @UseGuards(JwtAuthGuard)
  @Get('transactions')
  async getTransactions(@Request() req: any) {
    if (!req.user.businessId) {
      throw new NotFoundException('User does not have an active business profile');
    }
    return this.pricingService.getTransactions(req.user.businessId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('subscriptions')
  @ApiOperation({ summary: 'Get active subscriptions and packages for current business' })
  async getSubscriptions(@Request() req: any) {
    if (!req.user.businessId) {
      throw new NotFoundException('User does not have an active business profile');
    }
    return this.pricingService.getSubscriptions(req.user.businessId);
  }
}
