import { LedgerModule } from '../ledger/ledger.module';
import { Module } from '@nestjs/common';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { PricingModule } from '../pricing/pricing.module';
import { CouponModule } from '../coupon/coupon.module';
import { AccessModule } from '../access/access.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ServiceConnectorsModule } from '../service-connectors/service-connectors.module';
import { WebhookDispatcherModule } from '../webhook-dispatcher/webhook-dispatcher.module';
import { AuthModule } from '../auth/auth.module';
import { RecurringModule } from '../recurring/recurring.module';
import { WalletModule } from '../wallet/wallet.module';
import { BusinessAcquisitionModule } from '../affiliate/business-acquisition.module';
import { FoundationalProgrammeModule } from '../foundational-programme/foundational-programme.module';

@Module({
  imports: [LedgerModule, PricingModule, CouponModule, AccessModule, WalletModule, PrismaModule, ServiceConnectorsModule, WebhookDispatcherModule, AuthModule, RecurringModule, BusinessAcquisitionModule, FoundationalProgrammeModule],
  controllers: [PaymentController],
  providers: [PaymentService],
  exports: [PaymentService],
})
export class PaymentModule {}

