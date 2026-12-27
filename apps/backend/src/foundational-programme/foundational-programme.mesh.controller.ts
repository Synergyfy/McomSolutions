import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ServiceAuthGuard } from '../mesh-inbound/service-auth.guard';
import { ServiceScopesGuard } from '../mesh-inbound/service-scopes.guard';
import { RequireServiceScopes } from '../mesh-inbound/require-service-scopes.decorator';
import {
  SERVICE_SCOPE_CENTRAL_ISSUE,
  SERVICE_SCOPE_CENTRAL_READ,
} from '../mesh-inbound/service-mesh.constants';
import { FeatureFlagGuard } from '../common/feature-flags/feature-flag.guard';
import { RequireFeatureFlag } from '../common/feature-flags/require-feature-flag.decorator';
import { FeatureFlag } from '../common/feature-flags/feature-flag.constants';
import {
  FoundationalActor,
  FoundationalEnrolmentService,
} from './services/foundational-enrolment.service';
import { FoundationalVerificationService } from './services/foundational-verification.service';
import { FoundationalProgressionService } from './services/foundational-progression.service';
import {
  FinalReviewDto,
  QueryEnrolmentsDto,
  QueryReviewQueueDto,
  RecommendationDecisionDto,
  ReviewSubmissionDto,
  VerifyActivityDto,
} from './dto/foundational-participation.dto';

const MESH_STAFF_ROLES: Role[] = [
  Role.ACCOUNT_MANAGER,
  Role.AGENT,
  Role.CONSULTANT,
];

/**
 * Backend-to-backend (M2M) Service Mesh controller for Account Managers,
 * Agents, and Consultants on the 247GBS Affiliate portal.
 *
 * Authentication: RS256 Service Token (audience `mcom-central`) verified
 * offline via `ServiceAuthGuard` + deny-by-default `allowedCallers` policy +
 * scope checks (`central:read` for reads, `central:issue` for verification /
 * review actions). Every request is scoped to the verified Central `staffUserId`
 * and their `FoundationalStaffAssignment` permissions.
 */
@ApiTags('Ecosystem — Foundational Access Programme (B2B Staff Mesh)')
@ApiBearerAuth()
@RequireFeatureFlag(FeatureFlag.FOUNDATIONAL_PROGRAMME)
@UseGuards(ServiceAuthGuard, ServiceScopesGuard, FeatureFlagGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('ecosystem/foundational-programme/staff/:staffUserId')
export class FoundationalProgrammeMeshController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly enrolments: FoundationalEnrolmentService,
    private readonly verification: FoundationalVerificationService,
    private readonly progression: FoundationalProgressionService,
  ) {}

  private async resolveStaffActor(
    staffUserId: string,
    allowedRoles: Role[] = MESH_STAFF_ROLES,
  ): Promise<FoundationalActor & { userId: string; role: Role }> {
    const user = await this.prisma.user.findFirst({
      where: { id: staffUserId, deletedAt: null },
      select: {
        id: true,
        role: true,
        firstName: true,
        lastName: true,
        email: true,
      },
    });
    if (!user) {
      throw new NotFoundException('Central staff user not found');
    }
    if (!allowedRoles.includes(user.role)) {
      throw new ForbiddenException(
        'This endpoint is restricted to authorized Account Managers, Agents, and Consultants',
      );
    }
    const name =
      [user.firstName, user.lastName].filter(Boolean).join(' ') ||
      user.email ||
      user.role;
    return { userId: user.id, role: user.role, name };
  }

  @Get('enrolments')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_READ)
  @ApiOperation({ summary: 'List Foundational Access enrolments assigned to this staff member' })
  async listEnrolments(
    @Param('staffUserId') staffUserId: string,
    @Query() query: QueryEnrolmentsDto,
  ) {
    const actor = await this.resolveStaffActor(staffUserId);
    return this.enrolments.listEnrolments(query, actor);
  }

  @Get('enrolments/:enrolmentId')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_READ)
  @ApiOperation({ summary: 'Inspect a single assigned Foundational Access enrolment' })
  async getEnrolment(
    @Param('staffUserId') staffUserId: string,
    @Param('enrolmentId') enrolmentId: string,
  ) {
    const actor = await this.resolveStaffActor(staffUserId);
    return this.enrolments.getEnrolmentDetail(enrolmentId, actor);
  }

  @Get('submissions')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_READ)
  @ApiOperation({ summary: 'List submissions awaiting verification for assigned enrolments' })
  async listSubmissions(
    @Param('staffUserId') staffUserId: string,
    @Query() query: QueryReviewQueueDto,
  ) {
    const actor = await this.resolveStaffActor(staffUserId);
    return this.verification.listReviewQueue(query, actor);
  }

  @Post('submissions/:submissionId/review')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_ISSUE)
  @ApiOperation({ summary: 'Approve, request changes, or reject a submission as assigned staff' })
  @ApiBody({ type: ReviewSubmissionDto })
  async reviewSubmission(
    @Param('staffUserId') staffUserId: string,
    @Param('submissionId') submissionId: string,
    @Body() dto: ReviewSubmissionDto,
  ) {
    const actor = await this.resolveStaffActor(staffUserId);
    return this.verification.reviewSubmission(submissionId, actor, dto);
  }

  @Post('enrolments/:enrolmentId/activities/:activityId/verify')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_ISSUE)
  @ApiOperation({ summary: 'Manually verify an external or offline activity for an assigned enrolment' })
  @ApiBody({ type: VerifyActivityDto, required: false })
  async verifyActivity(
    @Param('staffUserId') staffUserId: string,
    @Param('enrolmentId') enrolmentId: string,
    @Param('activityId') activityId: string,
    @Body() dto: VerifyActivityDto,
  ) {
    const actor = await this.resolveStaffActor(staffUserId);
    return this.verification.manualVerifyActivity(enrolmentId, activityId, actor, dto ?? {});
  }

  @Post('enrolments/:enrolmentId/final-review')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_ISSUE)
  @ApiOperation({ summary: 'Approve, request changes, or refer the final review (Account Managers)' })
  @ApiBody({ type: FinalReviewDto })
  async finalReview(
    @Param('staffUserId') staffUserId: string,
    @Param('enrolmentId') enrolmentId: string,
    @Body() dto: FinalReviewDto,
  ) {
    const actor = await this.resolveStaffActor(staffUserId, [Role.ACCOUNT_MANAGER]);
    const data = await this.enrolments.handleFinalReview(enrolmentId, dto.decision, actor, {
      notes: dto.notes,
      requestedChanges: dto.requestedChanges,
    });
    return { success: true, data };
  }

  @Post('enrolments/:enrolmentId/progression/:resultId/decision')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_ISSUE)
  @ApiOperation({ summary: 'Approve or dismiss an approval-gated recommendation (Account Managers)' })
  @ApiBody({ type: RecommendationDecisionDto })
  async decideRecommendation(
    @Param('staffUserId') staffUserId: string,
    @Param('enrolmentId') enrolmentId: string,
    @Param('resultId') resultId: string,
    @Body() dto: RecommendationDecisionDto,
  ) {
    const actor = await this.resolveStaffActor(staffUserId, [Role.ACCOUNT_MANAGER]);
    return this.progression.decideRecommendation(
      enrolmentId,
      resultId,
      dto.decision,
      actor,
    );
  }
}
