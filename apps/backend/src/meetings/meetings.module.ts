import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { MailModule } from '../common/mail/mail.module';
import { AffiliateApiKeyGuard } from '../affiliate/guards/affiliate-api-key.guard';
import { MeetingsController, AdminMeetingsController } from './meetings.controller';
import { AffiliateMeetingsController } from './affiliate-meetings.controller';
import { MeetingsService } from './meetings.service';
import { MeetingPolicyService } from './meeting-policy.service';
import { MeetingNotificationsService } from './meeting-notifications.service';

@Module({
  imports: [PrismaModule, MailModule],
  controllers: [
    MeetingsController,
    AdminMeetingsController,
    AffiliateMeetingsController,
  ],
  providers: [
    AffiliateApiKeyGuard,
    MeetingsService,
    MeetingPolicyService,
    MeetingNotificationsService,
  ],
  exports: [MeetingsService],
})
export class MeetingsModule {}
