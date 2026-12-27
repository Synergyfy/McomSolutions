import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { FeatureFlagGuard } from '../common/feature-flags/feature-flag.guard';
import { RequireFeatureFlag } from '../common/feature-flags/require-feature-flag.decorator';
import { FeatureFlag } from '../common/feature-flags/feature-flag.constants';
import {
  FoundationalActor,
  FoundationalEnrolmentService,
} from './services/foundational-enrolment.service';
import { FoundationalVerificationService } from './services/foundational-verification.service';
import { PrismaService } from '../prisma/prisma.service';
import { FoundationalProgressionService } from './services/foundational-progression.service';
import { FoundationalNotificationService } from './services/foundational-notification.service';
import {
  AdminEnrolmentActionDto,
  AssignStaffDto,
  ExemptActivityDto,
  FinalReviewDto,
  ManualGrantDto,
  NudgeEnrolmentDto,
  QueryEnrolmentsDto,
  QueryReviewQueueDto,
  RecommendationDecisionDto,
  ReviewSubmissionDto,
  SubmitEvidenceDto,
  VerifyActivityDto,
} from './dto/foundational-participation.dto';

@ApiTags('Admin — Foundational Access Participation')
@ApiBearerAuth()
@RequireFeatureFlag(FeatureFlag.FOUNDATIONAL_PROGRAMME)
@UseGuards(JwtAuthGuard, RolesGuard, FeatureFlagGuard)
@Controller('admin')
export class FoundationalProgrammeAdminEnrolmentsController {
  constructor(
    private readonly enrolments: FoundationalEnrolmentService,
    private readonly verification: FoundationalVerificationService,
    private readonly progression: FoundationalProgressionService,
    private readonly notifications: FoundationalNotificationService,
    private readonly prisma: PrismaService,
  ) {}

  private actor(req: any): FoundationalActor {
    const user = req.user ?? {};
    return {
      userId: user.userId || user.id,
      role: user.role,
      name:
        [user.firstName, user.lastName].filter(Boolean).join(' ') ||
        user.name ||
        user.email ||
        'Admin',
    };
  }

  // ─── Participating businesses ─────────────────────────────────────────────

  @Get('foundational-enrolments')
  @Roles(Role.ADMIN, Role.ACCOUNT_MANAGER, Role.AGENT, Role.CONSULTANT)
  @ApiOperation({ summary: 'List programme enrolments with filters' })
  listEnrolments(@Req() req: any, @Query() query: QueryEnrolmentsDto) {
    return this.enrolments.listEnrolments(query, this.actor(req));
  }

  @Get('foundational-enrolments/:id')
  @Roles(Role.ADMIN, Role.ACCOUNT_MANAGER, Role.AGENT, Role.CONSULTANT)
  @ApiOperation({ summary: 'Get full enrolment detail, history and timeline' })
  getEnrolment(@Req() req: any, @Param('id') id: string) {
    return this.enrolments.getEnrolmentDetail(id, this.actor(req));
  }

  @Post('foundational-enrolments')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Manually grant an enrolment (fee waived)' })
  @ApiBody({ type: ManualGrantDto })
  manualGrant(@Req() req: any, @Body() dto: ManualGrantDto) {
    return this.enrolments.adminGrantEnrolment({
      businessId: dto.businessId,
      programmeId: dto.programmeId,
      optionId: dto.optionId,
      actor: this.actor(req),
      reason: dto.reason,
    });
  }

  @Post('foundational-enrolments/:id/actions')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Pause, resume, extend, withdraw, activate, reopen or re-run rules (admin only)' })
  @ApiBody({ type: AdminEnrolmentActionDto })
  async enrolmentAction(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: AdminEnrolmentActionDto,
  ) {
    const actor = this.actor(req);
    switch (dto.action) {
      case 'pause':
        return this.enrolments.pauseEnrolment(id, actor, dto.reason);
      case 'resume':
        return this.enrolments.resumeEnrolment(id, actor, dto.reason);
      case 'extend': {
        if (!dto.days) throw new BadRequestException('days is required for extend');
        return this.enrolments.extendEnrolment(id, dto.days, actor, dto.reason);
      }
      case 'withdraw':
        return this.enrolments.withdrawEnrolment(id, actor, dto.reason);
      case 'complete':
        return this.enrolments.forceCompleteEnrolment(id, actor, dto.reason);
      case 'activate':
        return this.enrolments.activateEnrolment(id, {
          forceActivation: true,
          actor,
          createBillingTransaction: false,
        });
      case 'reopen':
        return this.enrolments.reopenEnrolment(id, actor, dto.reason);
      case 'rerun-rules': {
        const results = await this.progression.evaluateForEnrolment(this.prisma, id, {
          trigger: 'manual',
        });
        return { success: true, data: results };
      }
      default:
        throw new BadRequestException('Unsupported action');
    }
  }

  @Post('foundational-enrolments/:id/exempt')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Exempt an activity (admin only, reason required)' })
  @ApiBody({ type: ExemptActivityDto })
  exemptActivity(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: ExemptActivityDto,
  ) {
    return this.enrolments.exemptActivity({
      enrolmentId: id,
      activityId: dto.activityId,
      reason: dto.reason,
      actor: this.actor(req),
    });
  }

  @Post('foundational-enrolments/:id/staff')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Assign staff permissions to an enrolment' })
  @ApiBody({ type: AssignStaffDto })
  assignStaff(@Req() req: any, @Param('id') id: string, @Body() dto: AssignStaffDto) {
    const actor = this.actor(req);
    return this.verification.assignStaff(id, dto, {
      userId: actor.userId ?? '',
      role: actor.role ?? '',
      name: actor.name,
    });
  }

  @Delete('foundational-enrolments/:id/staff/:staffUserId')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Remove a staff assignment' })
  removeStaff(
    @Req() req: any,
    @Param('id') id: string,
    @Param('staffUserId') staffUserId: string,
  ) {
    const actor = this.actor(req);
    return this.verification.removeStaff(id, staffUserId, {
      userId: actor.userId ?? '',
      role: actor.role ?? '',
      name: actor.name,
    });
  }

  @Post('foundational-enrolments/:id/final-review')
  @Roles(Role.ADMIN, Role.ACCOUNT_MANAGER)
  @ApiOperation({ summary: 'Approve, request changes or refer the final review' })
  @ApiBody({ type: FinalReviewDto })
  finalReview(@Req() req: any, @Param('id') id: string, @Body() dto: FinalReviewDto) {
    return this.enrolments.handleFinalReview(id, dto.decision, this.actor(req), {
      notes: dto.notes,
      requestedChanges: dto.requestedChanges,
    });
  }

  @Post('foundational-enrolments/:id/progression/:resultId/decision')
  @Roles(Role.ADMIN, Role.ACCOUNT_MANAGER)
  @ApiOperation({ summary: 'Approve or dismiss an approval-gated recommendation' })
  @ApiBody({ type: RecommendationDecisionDto })
  decideRecommendation(
    @Req() req: any,
    @Param('id') id: string,
    @Param('resultId') resultId: string,
    @Body() dto: RecommendationDecisionDto,
  ) {
    return this.progression.decideRecommendation(
      id,
      resultId,
      dto.decision,
      this.actor(req),
    );
  }

  @Post('foundational-enrolments/:enrolmentId/activities/:activityId/verify')
  @Roles(Role.ADMIN, Role.ACCOUNT_MANAGER, Role.AGENT, Role.CONSULTANT)
  @ApiOperation({ summary: 'Manually verify/complete an activity (staff assignment required)' })
  @ApiBody({ type: VerifyActivityDto, required: false })
  verifyActivity(
    @Req() req: any,
    @Param('enrolmentId') enrolmentId: string,
    @Param('activityId') activityId: string,
    @Body() dto: VerifyActivityDto,
  ) {
    const actor = this.actor(req);
    return this.verification.manualVerifyActivity(enrolmentId, activityId, {
      userId: actor.userId ?? '',
      role: actor.role ?? '',
      name: actor.name,
    }, dto ?? {});
  }

  @Post('foundational-enrolments/:enrolmentId/activities/:activityId/evidence')
  @Roles(Role.ADMIN, Role.ACCOUNT_MANAGER, Role.AGENT, Role.CONSULTANT)
  @ApiOperation({
    summary: 'Upload/submit evidence on behalf of the business (staff permission required)',
  })
  @ApiBody({ type: SubmitEvidenceDto })
  staffSubmitEvidence(
    @Req() req: any,
    @Param('enrolmentId') enrolmentId: string,
    @Param('activityId') activityId: string,
    @Body() dto: SubmitEvidenceDto,
  ) {
    const actor = this.actor(req);
    return this.verification.staffSubmitEvidence(
      enrolmentId,
      activityId,
      {
        userId: actor.userId ?? '',
        role: actor.role ?? '',
        name: actor.name,
      },
      dto,
    );
  }

  @Post('foundational-enrolments/:enrolmentId/notify')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Send a manual nudge notification to the enrolment owner' })
  async nudge(
    @Param('enrolmentId') enrolmentId: string,
    @Body() body: NudgeEnrolmentDto,
  ) {
    await this.notifications.notifyEnrolmentOwner(this.prisma, enrolmentId, {
      eventKey: `manual_nudge:${enrolmentId}:${Date.now()}`,
      title: body.title?.trim() || 'Update on your Foundational Access Programme',
      message: body.message?.trim() || 'You have an update on your programme — open your dashboard.',
      link: '/dashboard/foundational',
    });
    return { success: true };
  }

  // ─── Submissions & reviews ────────────────────────────────────────────────

  @Get('foundational-submissions')
  @Roles(Role.ADMIN, Role.ACCOUNT_MANAGER, Role.AGENT, Role.CONSULTANT)
  @ApiOperation({ summary: 'Verification queue of submissions awaiting review (scoped by staff assignment)' })
  listSubmissions(@Req() req: any, @Query() query: QueryReviewQueueDto) {
    const actor = this.actor(req);
    return this.verification.listReviewQueue(query, {
      userId: actor.userId ?? '',
      role: actor.role ?? '',
      name: actor.name,
    });
  }

  @Post('foundational-submissions/:submissionId/review')
  @Roles(Role.ADMIN, Role.ACCOUNT_MANAGER, Role.AGENT, Role.CONSULTANT)
  @ApiOperation({ summary: 'Approve, request changes or reject a submission' })
  @ApiBody({ type: ReviewSubmissionDto })
  reviewSubmission(
    @Req() req: any,
    @Param('submissionId') submissionId: string,
    @Body() dto: ReviewSubmissionDto,
  ) {
    const actor = this.actor(req);
    return this.verification.reviewSubmission(submissionId, {
      userId: actor.userId ?? '',
      role: actor.role ?? '',
      name: actor.name,
    }, dto);
  }
}
