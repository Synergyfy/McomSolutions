import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppThrottlerGuard } from './common/throttler/app-throttler.guard';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { BusinessModule } from './business/business.module';
import { PricingModule } from './pricing/pricing.module';
import { PaymentModule } from './payment/payment.module';
import { IntegrationModule } from './integration/integration.module';
import { NotificationModule } from './notification/notification.module';
import { DataSharingModule } from './data-sharing/data-sharing.module';
import { AdminModule } from './admin/admin.module';
import { ProgrammeModule } from './programme/programme.module';
import { CampaignModule } from './campaign/campaign.module';
import { ServiceConnectorsModule } from './service-connectors/service-connectors.module';
import { ConsoleModule } from './console/console.module';
import { ServiceIdentityModule } from './service-identity/service-identity.module';
import { EcosystemProfilesModule } from './ecosystem-profiles/ecosystem-profiles.module';
import { EcosystemMediaModule } from './ecosystem-media/ecosystem-media.module';
import { WalletModule } from './wallet/wallet.module';
import { LedgerModule } from './ledger/ledger.module';
import { AppPaymentsModule } from './app-payments/app-payments.module';
import { WebhookDispatcherModule } from './webhook-dispatcher/webhook-dispatcher.module';
import { QueueModule } from './queue/queue.module';
import { TaskModule } from './task/task.module';
import { ReferralsModule } from './referrals/referrals.module';
import { ChatModule } from './chat/chat.module';
import { CouponModule } from './coupon/coupon.module';
import { AccessModule } from './access/access.module';
import { CustomerModule } from './customer/customer.module';
import { RecurringModule } from './recurring/recurring.module';
import { PartnerModule } from './partner/partner.module';
import { GeographyModule } from './geography/geography.module';
import { AffiliateModule } from './affiliate/affiliate.module';
import { MeetingsModule } from './meetings/meetings.module';
import { LocalAffiliateModule } from './local-affiliate/local-affiliate.module';
import { ExternalProductsModule } from './external-products/external-products.module';
import { LoggingMiddleware } from './common/middleware/logging.middleware';
import { RedisThrottlerStorage } from './common/throttler/redis-throttler.storage';
import { FeatureFlagsModule } from './common/feature-flags/feature-flags.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { FoundationalProgrammeModule } from './foundational-programme/foundational-programme.module';
import { BusinessNominationModule } from './business-nomination/business-nomination.module';

import { RedisModule } from './redis/redis.module';
import { RedisService } from './redis/redis.service';

/**
 * Fail-fast environment validation. Runs before the app bootstraps so a
 * misconfigured deployment errors loudly instead of silently using a fallback.
 */
function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const isProduction = config.NODE_ENV === 'production';

  const required = ['JWT_SECRET', 'DATABASE_URL'];
  const missing = required.filter((key) => !config[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  if (isProduction) {
    // Phase 3: SSO audience uses its own secret — production fails closed.
    const prodRequired = ['SSO_API_SECRET', 'CONSOLE_ENCRYPTION_KEY', 'SSO_JWT_SECRET', 'OTP_PEPPER'];
    const prodMissing = prodRequired.filter((key) => !config[key]);
    if (prodMissing.length > 0) {
      throw new Error(
        `Missing required environment variables in production: ${prodMissing.join(', ')}`,
      );
    }
  }

  return config;
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    ScheduleModule.forRoot(),
    // Global rate limiter — registered ONCE here. Per-route @Throttle()
    // overrides live in the controllers (Console, Wallet partner/admin).
    // Phase 3 (G4): Redis-backed storage so budgets hold across instances
    // (in-memory fallback inside the storage when Redis is down).
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [RedisService],
      useFactory: (redis: RedisService) => ({
        // Global safety-net: 300 req/min per user (authenticated) or per IP
        // (public). Sensitive routes override this with their own @Throttle().
        throttlers: [{ ttl: 60000, limit: 300, blockDuration: 60000 }],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
    RedisModule,
    FeatureFlagsModule,
    PrismaModule,
    AuthModule,
    OnboardingModule,
    BusinessModule,
    BusinessNominationModule,
    PricingModule,
    PaymentModule,
    IntegrationModule,
    NotificationModule,
    DataSharingModule,
    AdminModule,
    ProgrammeModule,
    CampaignModule,
    ServiceConnectorsModule,
    ConsoleModule,
    ServiceIdentityModule,
    EcosystemProfilesModule,
    EcosystemMediaModule,
    WalletModule,
    LedgerModule,
    AppPaymentsModule,
    WebhookDispatcherModule,
    QueueModule,
    TaskModule,
    ReferralsModule,
    ChatModule,
    CouponModule,
    AccessModule,
    CustomerModule,
    RecurringModule,
    PartnerModule,
    GeographyModule,
    AffiliateModule,
    MeetingsModule,
    LocalAffiliateModule,
    ExternalProductsModule,
    FoundationalProgrammeModule,
  ],
  controllers: [],
  // Global throttler: AppThrottlerGuard keys by userId for authenticated
  // requests (each user gets their own 300 req/min budget) and by IP for
  // public ones. Per-route @Throttle() on sensitive endpoints (auth, console,
  // wallet) still apply their own stricter limits on top of this.
  providers: [{ provide: APP_GUARD, useClass: AppThrottlerGuard }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggingMiddleware).forRoutes('*');
  }
}
