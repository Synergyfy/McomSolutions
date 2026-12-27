import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { GeographyModule } from '../geography/geography.module';
import { ProgrammeAccessModule } from '../programme-access/programme-access.module';
import { BusinessAcquisitionModule } from '../affiliate/business-acquisition.module';
import { LocalAffiliateReferralModule } from '../local-affiliate/local-affiliate-referral.module';
import { ProfileSyncModule } from '../profile-sync/profile-sync.module';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';

@Module({
  imports: [
    PrismaModule,
    GeographyModule,
    ProgrammeAccessModule,
    BusinessAcquisitionModule,
    LocalAffiliateReferralModule,
    ProfileSyncModule,
  ],
  controllers: [OnboardingController],
  providers: [OnboardingService],
  exports: [OnboardingService],
})
export class OnboardingModule {}
