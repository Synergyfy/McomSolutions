import { LedgerModule } from '../ledger/ledger.module';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CouponModule } from '../coupon/coupon.module';
import { EcosystemEventsModule } from '../ecosystem-events/ecosystem-events.module';
import { PrismaModule } from '../prisma/prisma.module';
import { WalletModule } from '../wallet/wallet.module';
import { MailModule } from '../common/mail/mail.module';
import { BusinessAcquisitionModule } from '../affiliate/business-acquisition.module';
import { ReferralsModule } from '../referrals/referrals.module';
import { FoundationalProgrammeModule } from '../foundational-programme/foundational-programme.module';
import { AccessController } from './access.controller';
import { AccessService } from './access.service';

@Module({
  imports: [LedgerModule, AuthModule, CouponModule, EcosystemEventsModule, PrismaModule, WalletModule, MailModule, BusinessAcquisitionModule, ReferralsModule, FoundationalProgrammeModule],
  controllers: [AccessController],
  providers: [AccessService],
  exports: [AccessService],
})
export class AccessModule {}
