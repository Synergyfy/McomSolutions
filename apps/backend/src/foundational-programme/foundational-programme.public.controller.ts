import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { FeatureFlagGuard } from '../common/feature-flags/feature-flag.guard';
import { RequireFeatureFlag } from '../common/feature-flags/require-feature-flag.decorator';
import { FeatureFlag } from '../common/feature-flags/feature-flag.constants';
import { FoundationalProgrammeService } from './services/foundational-programme.service';

@ApiTags('Foundational Access Programme (Public)')
@Controller('foundational-programme/catalog')
@RequireFeatureFlag(FeatureFlag.FOUNDATIONAL_PROGRAMME)
@UseGuards(FeatureFlagGuard)
export class FoundationalProgrammePublicController {
  constructor(private readonly programmes: FoundationalProgrammeService) {}

  @Get()
  @ApiOperation({ summary: 'List published, available Foundational Access programmes' })
  getCatalog() {
    return this.programmes.getPublicCatalog();
  }

  @Get(':programmeId')
  @ApiOperation({ summary: 'Get a published Foundational Access programme by id or slug' })
  getProgramme(@Param('programmeId') programmeId: string) {
    return this.programmes.getPublicProgramme(programmeId);
  }
}
