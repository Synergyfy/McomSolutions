import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AffiliateRewardService } from './affiliate-reward.service';
import { AffiliateReferralService } from './affiliate-referral.service';

/**
 * Lightweight module for referral-offer attribution and rewards. Kept
 * separate from LocalAffiliateModule so ReferralsModule, AuthModule and
 * BusinessModule can import it without pulling in the AccessModule graph.
 */
@Module({
  imports: [PrismaModule],
  providers: [AffiliateRewardService, AffiliateReferralService],
  exports: [AffiliateRewardService, AffiliateReferralService],
})
export class LocalAffiliateReferralModule {}
