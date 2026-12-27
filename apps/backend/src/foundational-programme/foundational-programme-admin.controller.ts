import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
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
import { FoundationalProgrammeService } from './services/foundational-programme.service';
import { FoundationalEnrolmentService } from './services/foundational-enrolment.service';
import {
  CreateActivityDto,
  CreateFoundationalProgrammeDto,
  CreateFoundationalSectionDto,
  CreateProgrammeOptionDto,
  CreateProgressionRuleDto,
  CreateQuestionDto,
  DuplicateSectionDto,
  UpdateActivityDto,
  UpdateFoundationalProgrammeDto,
  UpdateFoundationalSectionDto,
  UpdateFoundationalVersionDto,
  UpdateProgrammeOptionDto,
  UpdateProgressionRuleDto,
  UpdateQuestionDto,
} from './dto/foundational-programme.dto';

@ApiTags('Admin — Foundational Access Programme')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@RequireFeatureFlag(FeatureFlag.FOUNDATIONAL_PROGRAMME)
@UseGuards(JwtAuthGuard, RolesGuard, FeatureFlagGuard)
@Controller('admin')
export class FoundationalProgrammeAdminController {
  constructor(
    private readonly programmes: FoundationalProgrammeService,
    private readonly enrolments: FoundationalEnrolmentService,
  ) {}

  private actor(req: any): { userId?: string; name?: string } {
    const user = req.user ?? {};
    const name =
      [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email || 'Admin';
    return { userId: user.userId || user.id, name };
  }

  // ─── Programmes ───────────────────────────────────────────────────────────

  @Get('foundational-programmes')
  @ApiOperation({ summary: 'List Foundational Access programmes' })
  listProgrammes() {
    return this.programmes.listProgrammes();
  }

  @Post('foundational-programmes')
  @ApiOperation({ summary: 'Create a Foundational Access programme with a draft v1' })
  @ApiBody({ type: CreateFoundationalProgrammeDto })
  createProgramme(@Req() req: any, @Body() dto: CreateFoundationalProgrammeDto) {
    return this.programmes.createProgramme(dto, this.actor(req).userId);
  }

  @Get('foundational-programmes/:id')
  @ApiOperation({ summary: 'Get a programme with versions and options' })
  getProgramme(@Param('id') id: string) {
    return this.programmes.getProgramme(id);
  }

  @Patch('foundational-programmes/:id')
  @ApiOperation({ summary: 'Update programme information / status' })
  updateProgramme(@Param('id') id: string, @Body() dto: UpdateFoundationalProgrammeDto) {
    return this.programmes.updateProgramme(id, dto);
  }

  @Delete('foundational-programmes/:id')
  @ApiOperation({ summary: 'Delete a programme with no enrolments' })
  deleteProgramme(@Param('id') id: string) {
    return this.programmes.deleteProgramme(id);
  }

  @Get('foundational-programmes/:id/analytics')
  @ApiOperation({ summary: 'Programme analytics and breakdowns' })
  getAnalytics(@Param('id') id: string) {
    return this.enrolments.getProgrammeAnalytics(id);
  }

  // ─── Versions ─────────────────────────────────────────────────────────────

  @Get('foundational-programmes/:id/versions')
  @ApiOperation({ summary: 'List programme versions' })
  listVersions(@Param('id') id: string) {
    return this.programmes.listVersions(id);
  }

  @Post('foundational-programmes/:id/versions')
  @ApiOperation({ summary: 'Create a new draft version cloned from the current published version' })
  createVersion(@Req() req: any, @Param('id') id: string) {
    return this.programmes.createVersion(id, this.actor(req).userId);
  }

  @Get('foundational-programme-versions/:versionId')
  @ApiOperation({ summary: 'Get full draft/published version content' })
  getVersion(@Param('versionId') versionId: string) {
    return this.programmes.getVersion(versionId);
  }

  @Patch('foundational-programme-versions/:versionId')
  @ApiOperation({ summary: 'Update draft version settings' })
  updateVersion(
    @Param('versionId') versionId: string,
    @Body() dto: UpdateFoundationalVersionDto,
  ) {
    return this.programmes.updateVersion(versionId, dto);
  }

  @Get('foundational-programme-versions/:versionId/preview')
  @ApiOperation({ summary: 'Preview version structure and publish validation errors' })
  previewVersion(@Param('versionId') versionId: string) {
    return this.programmes.previewVersion(versionId);
  }

  @Post('foundational-programme-versions/:versionId/publish')
  @ApiOperation({ summary: 'Validate and publish a draft version' })
  publishVersion(@Req() req: any, @Param('versionId') versionId: string) {
    const actor = this.actor(req);
    return this.programmes.publishVersion(versionId, actor.userId, actor.name);
  }

  // ─── Options ──────────────────────────────────────────────────────────────

  @Get('foundational-programmes/:programmeId/options')
  @ApiOperation({ summary: 'List participation options for a programme' })
  listOptions(@Param('programmeId') programmeId: string) {
    return this.programmes.listOptions(programmeId);
  }

  @Post('foundational-programmes/:programmeId/options')
  @ApiOperation({ summary: 'Create a dynamic duration/price option' })
  @ApiBody({ type: CreateProgrammeOptionDto })
  createOption(
    @Param('programmeId') programmeId: string,
    @Body() dto: CreateProgrammeOptionDto,
  ) {
    return this.programmes.createOption(programmeId, dto);
  }

  @Patch('foundational-programme-options/:optionId')
  @ApiOperation({ summary: 'Update a participation option' })
  updateOption(
    @Param('optionId') optionId: string,
    @Body() dto: UpdateProgrammeOptionDto,
  ) {
    return this.programmes.updateOption(optionId, dto);
  }

  @Delete('foundational-programme-options/:optionId')
  @ApiOperation({ summary: 'Delete an unused participation option' })
  deleteOption(@Param('optionId') optionId: string) {
    return this.programmes.deleteOption(optionId);
  }

  // ─── Sections ─────────────────────────────────────────────────────────────

  @Get('foundational-programme-versions/:versionId/sections')
  @ApiOperation({ summary: 'List sections in a programme version' })
  listSections(@Param('versionId') versionId: string) {
    return this.programmes.listSections(versionId);
  }

  @Post('foundational-programme-versions/:versionId/sections')
  @ApiOperation({ summary: 'Create a section in a draft version' })
  createSection(
    @Param('versionId') versionId: string,
    @Body() dto: CreateFoundationalSectionDto,
  ) {
    return this.programmes.createSection(versionId, dto);
  }

  @Patch('foundational-sections/:sectionId')
  @ApiOperation({ summary: 'Update/reorder a draft section' })
  updateSection(
    @Param('sectionId') sectionId: string,
    @Body() dto: UpdateFoundationalSectionDto,
  ) {
    return this.programmes.updateSection(sectionId, dto);
  }

  @Delete('foundational-sections/:sectionId')
  @ApiOperation({ summary: 'Delete a draft section' })
  deleteSection(@Param('sectionId') sectionId: string) {
    return this.programmes.deleteSection(sectionId);
  }

  @Post('foundational-sections/:sectionId/duplicate')
  @ApiOperation({ summary: 'Duplicate a draft section with its activities/questions' })
  duplicateSection(
    @Param('sectionId') sectionId: string,
    @Body() dto: DuplicateSectionDto,
  ) {
    return this.programmes.duplicateSection(sectionId, dto);
  }

  // ─── Activities ───────────────────────────────────────────────────────────

  @Get('foundational-programme-versions/:versionId/activities')
  @ApiOperation({ summary: 'List activities in a programme version' })
  listActivities(@Param('versionId') versionId: string) {
    return this.programmes.listActivities(versionId);
  }

  @Post('foundational-programme-versions/:versionId/activities')
  @ApiOperation({ summary: 'Create an activity in a draft version' })
  createActivity(
    @Param('versionId') versionId: string,
    @Body() dto: CreateActivityDto,
  ) {
    return this.programmes.createActivity(versionId, dto);
  }

  @Get('foundational-activities/:activityId')
  @ApiOperation({ summary: 'Get activity detail with questions and conditions' })
  getActivity(@Param('activityId') activityId: string) {
    return this.programmes.getActivity(activityId);
  }

  @Patch('foundational-activities/:activityId')
  @ApiOperation({ summary: 'Update a draft activity' })
  updateActivity(
    @Param('activityId') activityId: string,
    @Body() dto: UpdateActivityDto,
  ) {
    return this.programmes.updateActivity(activityId, dto);
  }

  @Delete('foundational-activities/:activityId')
  @ApiOperation({ summary: 'Delete a draft activity' })
  deleteActivity(@Param('activityId') activityId: string) {
    return this.programmes.deleteActivity(activityId);
  }

  // ─── Questions ────────────────────────────────────────────────────────────

  @Post('foundational-activities/:activityId/questions')
  @ApiOperation({ summary: 'Create a question (with options and conditions) in a draft activity' })
  createQuestion(
    @Param('activityId') activityId: string,
    @Body() dto: CreateQuestionDto,
  ) {
    return this.programmes.createQuestion(activityId, dto);
  }

  @Patch('foundational-questions/:questionId')
  @ApiOperation({ summary: 'Update a question/options/conditions in a draft activity' })
  updateQuestion(
    @Param('questionId') questionId: string,
    @Body() dto: UpdateQuestionDto,
  ) {
    return this.programmes.updateQuestion(questionId, dto);
  }

  @Delete('foundational-questions/:questionId')
  @ApiOperation({ summary: 'Delete a question from a draft activity' })
  deleteQuestion(@Param('questionId') questionId: string) {
    return this.programmes.deleteQuestion(questionId);
  }

  // ─── Progression rules ────────────────────────────────────────────────────

  @Get('foundational-programme-versions/:versionId/progression-rules')
  @ApiOperation({ summary: 'List IF/THEN progression rules for a version' })
  listRules(@Param('versionId') versionId: string) {
    return this.programmes.listRules(versionId);
  }

  @Post('foundational-programme-versions/:versionId/progression-rules')
  @ApiOperation({ summary: 'Create a progression rule targeting existing plans' })
  createRule(
    @Param('versionId') versionId: string,
    @Body() dto: CreateProgressionRuleDto,
  ) {
    return this.programmes.createRule(versionId, dto);
  }

  @Patch('foundational-progression-rules/:ruleId')
  @ApiOperation({ summary: 'Update a draft progression rule' })
  updateRule(
    @Param('ruleId') ruleId: string,
    @Body() dto: UpdateProgressionRuleDto,
  ) {
    return this.programmes.updateRule(ruleId, dto);
  }

  @Delete('foundational-progression-rules/:ruleId')
  @ApiOperation({ summary: 'Delete a draft progression rule' })
  deleteRule(@Param('ruleId') ruleId: string) {
    return this.programmes.deleteRule(ruleId);
  }
}
