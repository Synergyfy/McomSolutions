import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { ServiceAuthGuard } from '../mesh-inbound/service-auth.guard';
import { ServiceScopesGuard } from '../mesh-inbound/service-scopes.guard';
import { RequireServiceScopes } from '../mesh-inbound/require-service-scopes.decorator';
import {
  SERVICE_SCOPE_CENTRAL_ISSUE,
  SERVICE_SCOPE_CENTRAL_READ,
} from '../mesh-inbound/service-mesh.constants';
import { BusinessNominationService } from './business-nomination.service';
import {
  CreateBusinessNominationDto,
  QueryBusinessNominationsDto,
} from './dto/business-nomination.dto';

const MESH_STAFF_ROLES: Role[] = [
  Role.ACCOUNT_MANAGER,
  Role.AGENT,
  Role.CONSULTANT,
];

/**
 * Backend-to-backend (M2M) Service Mesh controller allowing Account Managers,
 * Agents, and Consultants on 247GBS Affiliates to search for unmanaged
 * businesses, submit nominations, resend owner verification invitations, and
 * monitor claim status in Central Hub Solution.
 */
@ApiTags('Ecosystem — Business Nominations (B2B Staff Mesh)')
@ApiBearerAuth()
@UseGuards(ServiceAuthGuard, ServiceScopesGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('ecosystem/business-nominations/staff/:staffUserId')
export class BusinessNominationMeshController {
  constructor(private readonly service: BusinessNominationService) {}

  private async resolveStaffActor(staffUserId: string) {
    const actor = await this.service.resolveActorFromUserId(
      staffUserId,
      'AFFILIATE_PORTAL',
    );
    if (!MESH_STAFF_ROLES.includes(actor.role)) {
      throw new ForbiddenException(
        'This endpoint is restricted to authorized Account Managers, Agents, and Consultants',
      );
    }
    return actor;
  }

  @Get('search')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_READ)
  @ApiOperation({ summary: 'Search unmanaged businesses to nominate (M2M staff)' })
  async search(
    @Param('staffUserId') staffUserId: string,
    @Query('query') query: string,
  ) {
    await this.resolveStaffActor(staffUserId);
    return this.service.searchPlacesForNomination(query || '');
  }

  @Get('nominations')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_READ)
  @ApiOperation({ summary: 'List nominations submitted by this staff member (M2M)' })
  async list(
    @Param('staffUserId') staffUserId: string,
    @Query() query: QueryBusinessNominationsDto,
  ) {
    const actor = await this.resolveStaffActor(staffUserId);
    return this.service.listMyNominations(actor.userId, query);
  }

  @Post('nominations')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_ISSUE)
  @ApiOperation({ summary: 'Submit a new business nomination awaiting owner verification (M2M)' })
  @ApiBody({ type: CreateBusinessNominationDto })
  async create(
    @Param('staffUserId') staffUserId: string,
    @Body() dto: CreateBusinessNominationDto,
  ) {
    const actor = await this.resolveStaffActor(staffUserId);
    return this.service.createNomination(actor, dto);
  }

  @Post('nominations/:id/resend')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_ISSUE)
  @ApiOperation({ summary: 'Resend nomination invitation email (M2M)' })
  async resend(
    @Param('staffUserId') staffUserId: string,
    @Param('id') id: string,
  ) {
    const actor = await this.resolveStaffActor(staffUserId);
    return this.service.resendInvitation(id, actor);
  }

  @Post('nominations/:id/cancel')
  @RequireServiceScopes(SERVICE_SCOPE_CENTRAL_ISSUE)
  @ApiOperation({ summary: 'Cancel an open nomination (M2M)' })
  async cancel(
    @Param('staffUserId') staffUserId: string,
    @Param('id') id: string,
  ) {
    const actor = await this.resolveStaffActor(staffUserId);
    return this.service.cancelNomination(id, actor);
  }
}
