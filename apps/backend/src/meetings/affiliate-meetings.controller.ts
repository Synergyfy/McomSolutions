import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AffiliateApiKeyGuard } from '../affiliate/guards/affiliate-api-key.guard';
import { FindMeetingsQueryDto } from './dto/find-meetings.dto';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { UpdateMeetingDto } from './dto/update-meeting.dto';
import {
  AvailabilityQueryDto,
  CancelMeetingDto,
  CounterpartiesQueryDto,
  ProposeRescheduleDto,
  RejectMeetingDto,
  RespondRescheduleDto,
} from './dto/meeting-action.dto';
import { MeetingsService } from './meetings.service';
import { ImportLegacyMeetingDto } from './dto/import-legacy-meeting.dto';

const AFFILIATE_ROLES: Role[] = [Role.ACCOUNT_MANAGER, Role.CONSULTANT];

@ApiTags('Affiliate Meetings (backend-to-backend)')
@ApiHeader({ name: 'x-api-key', required: true })
@Controller('affiliate/users/:actorUserId/meetings')
@UseGuards(AffiliateApiKeyGuard)
export class AffiliateMeetingsController {
  constructor(private readonly meetingsService: MeetingsService) {}

  @Get()
  findAll(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Query() query: FindMeetingsQueryDto,
  ) {
    return this.meetingsService.listForActor(actorUserId, query, {
      allowedRoles: AFFILIATE_ROLES,
    });
  }

  @Get('summary')
  summary(@Param('actorUserId', ParseUUIDPipe) actorUserId: string) {
    return this.meetingsService.summaryForActor(actorUserId, {
      allowedRoles: AFFILIATE_ROLES,
    });
  }

  @Get('availability')
  availability(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Query() query: AvailabilityQueryDto,
  ) {
    return this.meetingsService.availabilityForActor(actorUserId, query, {
      allowedRoles: AFFILIATE_ROLES,
    });
  }

  @Get('counterparties')
  counterparties(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Query() query: CounterpartiesQueryDto,
  ) {
    return this.meetingsService.counterpartiesForActor(actorUserId, query, {
      allowedRoles: AFFILIATE_ROLES,
    });
  }

  @Post()
  create(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Body() dto: CreateMeetingDto,
  ) {
    return this.meetingsService.create(actorUserId, dto, {
      allowedRoles: AFFILIATE_ROLES,
    });
  }

  @Post('import-legacy')
  importLegacy(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Body() dto: ImportLegacyMeetingDto,
  ) {
    return this.meetingsService.importLegacyMeeting(actorUserId, dto, {
      allowedRoles: AFFILIATE_ROLES,
    });
  }

  @Get(':id')
  findOne(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.meetingsService.findOneForActor(id, actorUserId);
  }

  @Patch(':id')
  update(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMeetingDto,
  ) {
    return this.meetingsService.update(id, actorUserId, dto);
  }

  @Post(':id/accept')
  accept(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.meetingsService.accept(id, actorUserId);
  }

  @Post(':id/reject')
  reject(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectMeetingDto,
  ) {
    return this.meetingsService.reject(id, actorUserId, dto);
  }

  @Post(':id/reschedule')
  reschedule(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProposeRescheduleDto,
  ) {
    return this.meetingsService.proposeReschedule(id, actorUserId, dto);
  }

  @Post(':id/reschedule/:proposalId/respond')
  respondReschedule(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Body() dto: RespondRescheduleDto,
  ) {
    return this.meetingsService.respondReschedule(id, proposalId, actorUserId, dto);
  }

  @Post(':id/cancel')
  cancel(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelMeetingDto,
  ) {
    return this.meetingsService.cancel(id, actorUserId, dto);
  }

  @Post(':id/complete')
  complete(
    @Param('actorUserId', ParseUUIDPipe) actorUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.meetingsService.complete(id, actorUserId);
  }
}
