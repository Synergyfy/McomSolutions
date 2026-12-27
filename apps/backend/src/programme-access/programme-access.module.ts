import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ProgrammeAccessEligibilityService } from './eligibility.service';

@Module({
  imports: [PrismaModule],
  providers: [ProgrammeAccessEligibilityService],
  exports: [ProgrammeAccessEligibilityService],
})
export class ProgrammeAccessModule {}
