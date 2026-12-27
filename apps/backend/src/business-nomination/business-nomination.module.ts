import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { BusinessModule } from '../business/business.module';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../common/mail/mail.module';
import { GeographyModule } from '../geography/geography.module';
import { MeshInboundModule } from '../mesh-inbound/mesh-inbound.module';
import { BusinessNominationService } from './business-nomination.service';
import { BusinessNominationController } from './business-nomination.controller';
import { BusinessNominationMeshController } from './business-nomination.mesh.controller';

@Module({
  imports: [
    PrismaModule,
    BusinessModule,
    AuthModule,
    MailModule,
    GeographyModule,
    MeshInboundModule,
  ],
  controllers: [
    BusinessNominationController,
    BusinessNominationMeshController,
  ],
  providers: [BusinessNominationService],
  exports: [BusinessNominationService],
})
export class BusinessNominationModule {}
