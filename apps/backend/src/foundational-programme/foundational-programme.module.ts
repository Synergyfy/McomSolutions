import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { WalletModule } from '../wallet/wallet.module';
import { MeshInboundModule } from '../mesh-inbound/mesh-inbound.module';
import { FoundationalProgrammePublicController } from './foundational-programme.public.controller';
import { FoundationalProgrammeAdminController } from './foundational-programme-admin.controller';
import { FoundationalProgrammeAdminEnrolmentsController } from './foundational-programme-admin-enrolments.controller';
import { FoundationalProgrammeUserController } from './foundational-programme-user.controller';
import { FoundationalPaymentController } from './foundational-payment.controller';
import { FoundationalProgrammeIntegrationController } from './foundational-programme.integration.controller';
import { FoundationalProgrammeMeshController } from './foundational-programme.mesh.controller';
import { FoundationalProgrammeScheduler } from './foundational-programme.scheduler';
import { FoundationalConditionService } from './services/foundational-condition.service';
import { FoundationalContextService } from './services/foundational-context.service';
import { FoundationalAssessmentService } from './services/foundational-assessment.service';
import { FoundationalProgressService } from './services/foundational-progress.service';
import { FoundationalNotificationService } from './services/foundational-notification.service';
import { FoundationalProgressionService } from './services/foundational-progression.service';
import { FoundationalLifecycleService } from './services/foundational-lifecycle.service';
import { FoundationalEnrolmentService } from './services/foundational-enrolment.service';
import { FoundationalActivityService } from './services/foundational-activity.service';
import { FoundationalVerificationService } from './services/foundational-verification.service';
import { FoundationalProgrammeService } from './services/foundational-programme.service';
import { FoundationalPaymentService } from './services/foundational-payment.service';
import { FoundationalIntegrationService } from './services/foundational-integration.service';

@Module({
  imports: [PrismaModule, WalletModule, MeshInboundModule],
  controllers: [
    FoundationalProgrammePublicController,
    FoundationalProgrammeUserController,
    FoundationalProgrammeAdminController,
    FoundationalProgrammeAdminEnrolmentsController,
    FoundationalPaymentController,
    FoundationalProgrammeIntegrationController,
    FoundationalProgrammeMeshController,
  ],
  providers: [
    FoundationalConditionService,
    FoundationalContextService,
    FoundationalAssessmentService,
    FoundationalProgressService,
    FoundationalNotificationService,
    FoundationalProgressionService,
    FoundationalLifecycleService,
    FoundationalEnrolmentService,
    FoundationalActivityService,
    FoundationalVerificationService,
    FoundationalProgrammeService,
    FoundationalPaymentService,
    FoundationalIntegrationService,
    FoundationalProgrammeScheduler,
  ],
  exports: [
    FoundationalEnrolmentService,
    FoundationalPaymentService,
    FoundationalProgressionService,
  ],
})
export class FoundationalProgrammeModule {}
