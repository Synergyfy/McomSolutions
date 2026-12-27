import { Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FeatureFlagGuard } from '../common/feature-flags/feature-flag.guard';
import { RequireFeatureFlag } from '../common/feature-flags/require-feature-flag.decorator';
import { FeatureFlag } from '../common/feature-flags/feature-flag.constants';
import { OnboardingService } from './onboarding.service';
import { RouteSelectionDto, UpdateSetupDto } from './dto/onboarding.dto';

@ApiTags('Onboarding')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  @Get('state')
  @ApiOperation({ summary: 'Get auth user onboarding stage, setup status and route catalog' })
  @ApiOkResponse({ description: 'Current onboarding state' })
  getState(@Req() req: any) {
    const userId = req.user?.userId || req.user?.id;
    return this.onboardingService.getState(userId);
  }

  @Put('route-selection')
  @RequireFeatureFlag(FeatureFlag.ACCOUNT_FIRST_ONBOARDING)
  @UseGuards(JwtAuthGuard, FeatureFlagGuard)
  @ApiOperation({ summary: 'Persist the chosen route and plan/option for onboarding' })
  @ApiBody({ type: RouteSelectionDto })
  @ApiOkResponse({ description: 'Updated onboarding state' })
  selectRoute(@Req() req: any, @Body() dto: RouteSelectionDto) {
    const userId = req.user?.userId || req.user?.id;
    return this.onboardingService.selectRoute(userId, dto);
  }

  @Get('setup')
  @ApiOperation({ summary: 'Get the resumable business setup form state' })
  @ApiOkResponse({ description: 'Current onboarding state including setup fields' })
  getSetup(@Req() req: any) {
    const userId = req.user?.userId || req.user?.id;
    return this.onboardingService.getState(userId);
  }

  @Put('setup')
  @RequireFeatureFlag(FeatureFlag.ACCOUNT_FIRST_ONBOARDING)
  @UseGuards(JwtAuthGuard, FeatureFlagGuard)
  @ApiOperation({ summary: 'Save progressive business setup (partial allowed, resumable)' })
  @ApiBody({ type: UpdateSetupDto })
  @ApiOkResponse({ description: 'Updated onboarding state' })
  updateSetup(@Req() req: any, @Body() dto: UpdateSetupDto) {
    const userId = req.user?.userId || req.user?.id;
    return this.onboardingService.updateSetup(userId, dto);
  }
}
