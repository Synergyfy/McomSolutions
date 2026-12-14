import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminFindMeetingsQueryDto, FindMeetingsQueryDto } from './dto/find-meetings.dto';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { UpdateMeetingDto } from './dto/update-meeting.dto';
import {
  AvailabilityQueryDto,
  CancelMeetingDto,
  ProposeRescheduleDto,
  RejectMeetingDto,
  RespondRescheduleDto,
} from './dto/meeting-action.dto';
import { MeetingsService } from './meetings.service';

const BUSINESS_ROLES: Role[] = [Role.BUSINESS];

@ApiTags('Meetings')
@ApiBearerAuth()
@Controller('meetings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.BUSINESS)
export class MeetingsController {
  constructor(private readonly meetingsService: MeetingsService) {}

  @Get()
  findAll(@Req() req: any, @Query() query: FindMeetingsQueryDto) {
    return this.meetingsService.listForActor(req.user.userId, query, {
      allowedRoles: BUSINESS_ROLES,
    });
  }

  @Get('summary')
  summary(@Req() req: any) {
    return this.meetingsService.summaryForActor(req.user.userId, {
      allowedRoles: BUSINESS_ROLES,
    });
  }

  @Get('availability')
  availability(@Req() req: any, @Query() query: AvailabilityQueryDto) {
    return this.meetingsService.availabilityForActor(req.user.userId, query, {
      allowedRoles: BUSINESS_ROLES,
    });
  }

  @Post()
  create(@Req() req: any, @Body() dto: CreateMeetingDto) {
    return this.meetingsService.create(req.user.userId, dto, {
      allowedRoles: BUSINESS_ROLES,
    });
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.meetingsService.findOneForActor(id, req.user.userId);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Body() dto: UpdateMeetingDto,
  ) {
    return this.meetingsService.update(id, req.user.userId, dto);
  }

  @Post(':id/accept')
  accept(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.meetingsService.accept(id, req.user.userId);
  }

  @Post(':id/reject')
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Body() dto: RejectMeetingDto,
  ) {
    return this.meetingsService.reject(id, req.user.userId, dto);
  }

  @Post(':id/reschedule')
  reschedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Body() dto: ProposeRescheduleDto,
  ) {
    return this.meetingsService.proposeReschedule(id, req.user.userId, dto);
  }

  @Post(':id/reschedule/:proposalId/respond')
  respondReschedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Req() req: any,
    @Body() dto: RespondRescheduleDto,
  ) {
    return this.meetingsService.respondReschedule(id, proposalId, req.user.userId, dto);
  }

  @Post(':id/cancel')
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Body() dto: CancelMeetingDto,
  ) {
    return this.meetingsService.cancel(id, req.user.userId, dto);
  }

  @Post(':id/complete')
  complete(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.meetingsService.complete(id, req.user.userId);
  }
}

@ApiTags('Admin Meetings')
@ApiBearerAuth()
@Controller('admin/meetings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminMeetingsController {
  constructor(private readonly meetingsService: MeetingsService) {}

  @Get()
  findAll(@Query() query: AdminFindMeetingsQueryDto) {
    return this.meetingsService.adminList(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.meetingsService.adminGet(id);
  }
}
