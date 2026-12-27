import { Body, Controller, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FeatureFlagGuard } from '../common/feature-flags/feature-flag.guard';
import { RequireFeatureFlag } from '../common/feature-flags/require-feature-flag.decorator';
import { FeatureFlag } from '../common/feature-flags/feature-flag.constants';
import { FoundationalActivityService } from './services/foundational-activity.service';
import { FoundationalEnrolmentService } from './services/foundational-enrolment.service';
import { FoundationalProgressionService } from './services/foundational-progression.service';
import {
  SaveDraftDto,
  SelfPauseDto,
  SubmitActivityDto,
  SubmitEvidenceDto,
} from './dto/foundational-participation.dto';

@ApiTags('Foundational Access Programme')
@ApiBearerAuth()
@Controller('foundational-programme/me')
@RequireFeatureFlag(FeatureFlag.FOUNDATIONAL_PROGRAMME)
@UseGuards(JwtAuthGuard, FeatureFlagGuard)
export class FoundationalProgrammeUserController {
  constructor(
    private readonly activities: FoundationalActivityService,
    private readonly enrolments: FoundationalEnrolmentService,
    private readonly progression: FoundationalProgressionService,
  ) {}

  private userId(req: any): string {
    return req.user?.userId || req.user?.id;
  }

  @Get()
  @ApiOperation({ summary: 'Get current enrolment overview, progress and next activity' })
  getMyEnrolment(@Req() req: any) {
    return this.activities.getMyEnrolmentOverview(this.userId(req));
  }

  @Get('activities')
  @ApiOperation({ summary: 'List my programme activities grouped by section' })
  listMyActivities(@Req() req: any) {
    return this.activities.listMyActivities(this.userId(req));
  }

  @Get('activities/:activityId')
  @ApiOperation({ summary: 'Get activity detail with conditioned questions and allowed actions' })
  getActivityDetail(@Req() req: any, @Param('activityId') activityId: string) {
    return this.activities.getActivityDetail(this.userId(req), activityId);
  }

  @Post('activities/:activityId/start')
  @ApiOperation({ summary: 'Mark an available activity as in progress' })
  startActivity(@Req() req: any, @Param('activityId') activityId: string) {
    return this.activities.startActivity(this.userId(req), activityId);
  }

  @Put('activities/:activityId/draft')
  @ApiOperation({ summary: 'Save draft answers for an activity (resumable)' })
  @ApiBody({ type: SaveDraftDto })
  saveDraft(
    @Req() req: any,
    @Param('activityId') activityId: string,
    @Body() dto: SaveDraftDto,
  ) {
    return this.activities.saveDraft(this.userId(req), activityId, dto.answers);
  }

  @Post('activities/:activityId/submit')
  @ApiOperation({ summary: 'Validate and submit activity answers' })
  @ApiBody({ type: SubmitActivityDto })
  submitActivity(
    @Req() req: any,
    @Param('activityId') activityId: string,
    @Body() dto: SubmitActivityDto,
  ) {
    return this.activities.submitActivity(this.userId(req), activityId, dto);
  }

  @Post('activities/:activityId/external-launch')
  @ApiOperation({ summary: 'Log an external launch and return the destination URL' })
  launchExternal(@Req() req: any, @Param('activityId') activityId: string) {
    return this.activities.launchExternalActivity(this.userId(req), activityId);
  }

  @Post('activities/:activityId/evidence')
  @ApiOperation({ summary: 'Submit evidence for external / manual verification' })
  @ApiBody({ type: SubmitEvidenceDto })
  submitEvidence(
    @Req() req: any,
    @Param('activityId') activityId: string,
    @Body() dto: SubmitEvidenceDto,
  ) {
    return this.activities.attachEvidenceAndSubmit(this.userId(req), activityId, dto);
  }

  @Get('results')
  @ApiOperation({ summary: 'Get assessment results and final outcome summary' })
  getMyResults(@Req() req: any) {
    return this.activities.getMyResults(this.userId(req));
  }

  @Get('recommendations')
  @ApiOperation({ summary: 'Get approved / visible progression recommendations' })
  getMyRecommendations(@Req() req: any) {
    return this.progression.getMyRecommendations(this.userId(req));
  }

  @Post('pause')
  @ApiOperation({ summary: 'Self-pause the programme when enabled by the programme version' })
  @ApiBody({ type: SelfPauseDto, required: false })
  pause(@Req() req: any, @Body() dto: SelfPauseDto) {
    return this.enrolments.selfPause(this.userId(req), dto?.reason);
  }

  @Post('resume')
  @ApiOperation({ summary: 'Self-resume a paused programme when participant pause is enabled' })
  @ApiBody({ type: SelfPauseDto, required: false })
  resume(@Req() req: any, @Body() dto: SelfPauseDto) {
    return this.enrolments.selfResume(this.userId(req), dto?.reason);
  }

  @Post('withdraw')
  @ApiOperation({ summary: 'Self-withdraw the programme when enabled by the programme version' })
  @ApiBody({ type: SelfPauseDto, required: false })
  withdraw(@Req() req: any, @Body() dto: SelfPauseDto) {
    return this.enrolments.selfWithdraw(this.userId(req), dto?.reason);
  }
}
