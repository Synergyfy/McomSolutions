import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { BusinessNominationService } from './business-nomination.service';
import {
  ClaimBusinessNominationDto,
  CreateBusinessNominationDto,
  QueryBusinessNominationsDto,
  RejectBusinessNominationDto,
} from './dto/business-nomination.dto';

@ApiTags('Business Nominations & Claiming')
@Controller('business-nominations')
export class BusinessNominationController {
  constructor(private readonly service: BusinessNominationService) {}

  @Get('public/:claimToken')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Preview a nominated business before signing in or claiming' })
  getPublicNomination(@Param('claimToken') claimToken: string) {
    return this.service.getPublicNominationByToken(claimToken);
  }

  @Get('search')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Search unmanaged businesses to nominate' })
  searchPlaces(@Query('query') query: string) {
    return this.service.searchPlacesForNomination(query || '');
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Submit a business nomination awaiting owner verification' })
  @ApiBody({ type: CreateBusinessNominationDto })
  async create(@Req() req: any, @Body() dto: CreateBusinessNominationDto) {
    const userId = req.user?.userId || req.user?.id;
    const actor = await this.service.resolveActorFromUserId(userId);
    return this.service.createNomination(actor, dto);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List business nominations submitted by the authenticated user' })
  listMine(@Req() req: any, @Query() query: QueryBusinessNominationsDto) {
    const userId = req.user?.userId || req.user?.id;
    return this.service.listMyNominations(userId, query);
  }

  @Get('pending-for-me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List open business nominations addressed to the signed-in user email' })
  listPendingForMe(@Req() req: any) {
    const userId = req.user?.userId || req.user?.id;
    return this.service.listPendingClaimsForUser(userId);
  }

  @Post(':claimToken/claim')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verify ownership and claim a nominated business record' })
  @ApiBody({ type: ClaimBusinessNominationDto })
  claim(
    @Req() req: any,
    @Param('claimToken') claimToken: string,
    @Body() dto: ClaimBusinessNominationDto,
  ) {
    const userId = req.user?.userId || req.user?.id;
    return this.service.claimNomination(claimToken, userId, dto);
  }

  @Post(':id/resend')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Resend the owner verification invitation email' })
  async resend(@Req() req: any, @Param('id') id: string) {
    const userId = req.user?.userId || req.user?.id;
    const actor = await this.service.resolveActorFromUserId(userId);
    return this.service.resendInvitation(id, actor);
  }

  @Post(':id/cancel')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cancel an open business nomination' })
  async cancel(@Req() req: any, @Param('id') id: string) {
    const userId = req.user?.userId || req.user?.id;
    const actor = await this.service.resolveActorFromUserId(userId);
    return this.service.cancelNomination(id, actor);
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin list of all business nominations' })
  listAdmin(@Query() query: QueryBusinessNominationsDto) {
    return this.service.listAdminNominations(query);
  }

  @Post('admin/:id/reject')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin reject a business nomination' })
  @ApiBody({ type: RejectBusinessNominationDto })
  reject(@Param('id') id: string, @Body() dto: RejectBusinessNominationDto) {
    return this.service.rejectNomination(id, dto.reason);
  }
}
