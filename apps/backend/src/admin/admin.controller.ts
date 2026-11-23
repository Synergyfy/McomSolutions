import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Query,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { AdminService } from './admin.service';
import {
  CreateBusinessUserDto,
  CreateCustomerUserDto,
  CreateAgentUserDto,
  CreateConsultantUserDto,
  CreateAccountManagerDto,
  CreateMembershipPlanDto,
  CreateAccessPlanDto,
  UpdateAccessPlanDto,
  CreateSubscriptionDto,
  UpdateSubscriptionDto,
  UpdateEcosystemPlatformDto,
  CreatePlatformLaunchRuleDto,
  UpdatePermissionRoleDto,
  RecordPaymentDto,
  UpdatePaymentStatusDto,
  CreateBroadcastNotificationDto,
  UpdateSupportTicketDto,
  UpdateSystemSettingsDto,
  CreateBoroughDto,
  CreateHighStreetDto,
  CreateLocalMallDto,
  CreateCityDto,
  UpdateCityDto,
  AssignedUsersQueryDto,
  BackfillBusinessLocationsDto,
  ImportUkReferenceDataDto,
  AdminQueryDto,
  UpdateMembershipPlanDto,
  UpdateBoroughDto,
  UpdateHighStreetDto,
  UpdateLocalMallDto,
  UpdatePlatformLaunchRuleDto,
  UpdateBroadcastNotificationDto,
  ClearAuditLogsDto,
  UpdateUserRoleDto,
  UpdateWhitelabelAccessDto,
} from './dto/admin.dto';

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  private getAdminName(req: any): string {
    return req.user?.name || req.user?.email || 'Admin';
  }

  // ─── Dashboard Stats ────────────────────────────────────
  @Get('stats')
  @ApiOperation({ summary: 'Get overall ecosystem stats' })
  async getStats() {
    return this.adminService.getStats();
  }

  @Get('analytics')
  @ApiOperation({ summary: 'Get analytics with period-over-period growth and revenue breakdown' })
  async getAnalytics() {
    return this.adminService.getAnalytics();
  }

  @Get('dropdowns')
  @ApiOperation({ summary: 'Get dropdown options (membership tiers, platforms, permissions, sources)' })
  async getDropdowns() {
    return this.adminService.getDropdowns();
  }

  // ─── Business Users Management ────────────────────────
  @Get('users/businesses')
  @ApiOperation({ summary: 'List businesses' })
  async getBusinesses(@Query() query: AdminQueryDto) {
    return this.adminService.getBusinesses(query);
  }

  @Post('users/businesses')
  @ApiOperation({ summary: 'Create business user' })
  async createBusiness(@Req() req: any, @Body() dto: CreateBusinessUserDto) {
    return this.adminService.createBusiness(dto, this.getAdminName(req));
  }

  @Put('users/businesses/:id')
  @ApiOperation({ summary: 'Update business user' })
  async updateBusiness(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: Partial<CreateBusinessUserDto>,
  ) {
    return this.adminService.updateBusiness(id, updates, this.getAdminName(req));
  }

  @Delete('users/businesses/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete business user' })
  async deleteBusiness(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteBusiness(id, this.getAdminName(req));
  }

  // ─── White-label access grants (business only) ────────
  @Get('users/businesses/:id/whitelabel')
  @ApiOperation({ summary: 'List white-label platforms and grants for a business' })
  async getBusinessWhitelabelAccess(@Param('id') id: string) {
    return this.adminService.getBusinessWhitelabelAccess(id);
  }

  @Put('users/businesses/:id/whitelabel')
  @ApiOperation({ summary: 'Replace a business’s white-label platform grants' })
  async setBusinessWhitelabelAccess(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdateWhitelabelAccessDto,
  ) {
    return this.adminService.setBusinessWhitelabelAccess(id, dto, this.getAdminName(req));
  }

  // ─── Customer Users Management ────────────────────────
  @Get('users/customers')
  @ApiOperation({ summary: 'List customer users' })
  async getCustomers(@Query() query: AdminQueryDto) {
    return this.adminService.getCustomers(query);
  }

  @Post('users/customers')
  @ApiOperation({ summary: 'Create customer user' })
  async createCustomer(@Req() req: any, @Body() dto: CreateCustomerUserDto) {
    return this.adminService.createCustomer(dto, this.getAdminName(req));
  }

  @Put('users/customers/:id')
  @ApiOperation({ summary: 'Update customer user' })
  async updateCustomer(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: Partial<CreateCustomerUserDto>,
  ) {
    return this.adminService.updateCustomer(id, updates, this.getAdminName(req));
  }

  @Delete('users/customers/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete customer user' })
  async deleteCustomer(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteCustomer(id, this.getAdminName(req));
  }

  @Patch('users/:userId/role')
  @ApiOperation({ summary: 'Change a user role (revokes outstanding sessions)' })
  async updateUserRole(
    @Req() req: any,
    @Param('userId') userId: string,
    @Body() dto: UpdateUserRoleDto,
  ) {
    return this.adminService.updateUserRole(userId, dto.role, this.getAdminName(req));
  }

  // ─── Agent Users Management ───────────────────────────
  @Get('users/agents')
  @ApiOperation({ summary: 'List agents' })
  async getAgents(@Query() query: AdminQueryDto) {
    return this.adminService.getAgents(query);
  }

  @Post('users/agents')
  @ApiOperation({ summary: 'Create agent user' })
  async createAgent(@Req() req: any, @Body() dto: CreateAgentUserDto) {
    return this.adminService.createAgent(dto, this.getAdminName(req));
  }

  @Put('users/agents/:id')
  @ApiOperation({ summary: 'Update agent user' })
  async updateAgent(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: Partial<CreateAgentUserDto>,
  ) {
    return this.adminService.updateAgent(id, updates, this.getAdminName(req));
  }

  @Delete('users/agents/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete agent user' })
  async deleteAgent(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteAgent(id, this.getAdminName(req));
  }

  // ─── Consultant Users Management ──────────────────────
  @Get('users/consultants')
  @ApiOperation({ summary: 'List consultants' })
  async getConsultants(@Query() query: AdminQueryDto) {
    return this.adminService.getConsultants(query);
  }

  @Post('users/consultants')
  @ApiOperation({ summary: 'Create consultant user' })
  async createConsultant(@Req() req: any, @Body() dto: CreateConsultantUserDto) {
    return this.adminService.createConsultant(dto, this.getAdminName(req));
  }

  @Put('users/consultants/:id')
  @ApiOperation({ summary: 'Update consultant user' })
  async updateConsultant(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: Partial<CreateConsultantUserDto>,
  ) {
    return this.adminService.updateConsultant(id, updates, this.getAdminName(req));
  }

  @Delete('users/consultants/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete consultant user' })
  async deleteConsultant(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteConsultant(id, this.getAdminName(req));
  }

  // ─── Account Manager Management ──────────────────────
  @Get('users/account-managers')
  @ApiOperation({ summary: 'List account managers' })
  async getAccountManagers(@Query() query: AdminQueryDto) {
    return this.adminService.getAccountManagers(query);
  }

  @Post('users/account-managers')
  @ApiOperation({ summary: 'Create account manager' })
  async createAccountManager(@Req() req: any, @Body() dto: CreateAccountManagerDto) {
    return this.adminService.createAccountManager(dto, this.getAdminName(req));
  }

  @Put('users/account-managers/:id')
  @ApiOperation({ summary: 'Update account manager' })
  async updateAccountManager(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: Partial<CreateAccountManagerDto>,
  ) {
    return this.adminService.updateAccountManager(id, updates, this.getAdminName(req));
  }

  @Delete('users/account-managers/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete account manager' })
  async deleteAccountManager(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteAccountManager(id, this.getAdminName(req));
  }

  // ─── Full User Profile (admin drill-down) ────────────────
  @Get('users/:userId/profile')
  @ApiOperation({ summary: 'Get the complete profile for a single user (account, profile, subscriptions, programme, payments)' })
  async getUserFullProfile(@Param('userId') userId: string) {
    return this.adminService.getUserFullProfile(userId);
  }

  // ─── Membership Plans ──────────────────────────────────
  @Get('plans')
  @ApiOperation({ summary: 'List membership plans' })
  async getPlans() {
    return this.adminService.getPlans();
  }

  @Post('plans')
  @ApiOperation({ summary: 'Create membership plan' })
  async createPlan(@Req() req: any, @Body() dto: CreateMembershipPlanDto) {
    return this.adminService.createPlan(dto, this.getAdminName(req));
  }

  @Put('plans/:id')
  @ApiOperation({ summary: 'Update membership plan' })
  async updatePlan(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: UpdateMembershipPlanDto,
  ) {
    return this.adminService.updatePlan(id, updates, this.getAdminName(req));
  }

  @Delete('plans/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete membership plan' })
  async deletePlan(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deletePlan(id, this.getAdminName(req));
  }

  // ─── Access Plans ─────────────────────────────────────
  @Get('access-plans')
  @ApiOperation({ summary: 'List access plans' })
  async getAccessPlans() {
    return this.adminService.getAccessPlans();
  }

  @Get('access-plans/:id')
  @ApiOperation({ summary: 'Get an access plan' })
  async getAccessPlan(@Param('id') id: string) {
    return this.adminService.getAccessPlan(id);
  }

  @Post('access-plans')
  @ApiOperation({ summary: 'Create access plan' })
  async createAccessPlan(@Req() req: any, @Body() dto: CreateAccessPlanDto) {
    return this.adminService.createAccessPlan(dto, this.getAdminName(req));
  }

  @Put('access-plans/:id')
  @ApiOperation({ summary: 'Update access plan' })
  async updateAccessPlan(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: UpdateAccessPlanDto,
  ) {
    return this.adminService.updateAccessPlan(id, updates, this.getAdminName(req));
  }

  @Delete('access-plans/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete access plan' })
  async deleteAccessPlan(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteAccessPlan(id, this.getAdminName(req));
  }

  // ─── Packages — REMOVED ──────────────────────────────────
  // MCOM holds no plans of its own (memberships-only model). Standalone plans
  // live on console-registered external platforms (see admin-ops external plans).

  // ─── Subscriptions ─────────────────────────────────────
  @Get('subscriptions')
  @ApiOperation({ summary: 'List subscriptions' })
  async getSubscriptions(@Query() query: AdminQueryDto) {
    return this.adminService.getSubscriptions(query);
  }

  @Post('subscriptions')
  @ApiOperation({ summary: 'Create subscription' })
  async createSubscription(@Req() req: any, @Body() dto: CreateSubscriptionDto) {
    return this.adminService.createSubscription(dto, this.getAdminName(req));
  }

  @Put('subscriptions/:id')
  @ApiOperation({ summary: 'Update subscription status' })
  async updateSubscription(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdateSubscriptionDto,
  ) {
    return this.adminService.updateSubscription(id, dto, this.getAdminName(req));
  }

  // ─── Platforms Access Control ──────────────────────────
  @Get('platforms')
  @ApiOperation({ summary: 'List platforms and launch rules' })
  async getPlatforms() {
    return this.adminService.getPlatforms();
  }

  @Put('platforms/:id')
  @ApiOperation({ summary: 'Update platform config' })
  async updatePlatform(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdateEcosystemPlatformDto,
  ) {
    return this.adminService.updatePlatform(id, dto, this.getAdminName(req));
  }

  @Post('platforms/launch-rules')
  @ApiOperation({ summary: 'Create platform launch rule' })
  async createLaunchRule(@Req() req: any, @Body() dto: CreatePlatformLaunchRuleDto) {
    return this.adminService.createLaunchRule(dto, this.getAdminName(req));
  }

  @Put('platforms/launch-rules/:id')
  @ApiOperation({ summary: 'Update platform launch rule' })
  async updateLaunchRule(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: UpdatePlatformLaunchRuleDto,
  ) {
    return this.adminService.updateLaunchRule(id, updates, this.getAdminName(req));
  }

  @Delete('platforms/launch-rules/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete platform launch rule' })
  async deleteLaunchRule(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteLaunchRule(id, this.getAdminName(req));
  }

  // ─── Permission Matrix ─────────────────────────────────
  @Get('permissions')
  @ApiOperation({ summary: 'Get permission roles matrix' })
  async getPermissions() {
    return this.adminService.getPermissions();
  }

  @Put('permissions/:role')
  @ApiOperation({ summary: 'Update permission role matrix' })
  async updatePermissionRole(
    @Req() req: any,
    @Param('role') role: string,
    @Body() dto: UpdatePermissionRoleDto,
  ) {
    return this.adminService.updatePermissionRole(role, dto, this.getAdminName(req));
  }

  // ─── Finance & Billing ─────────────────────────────────
  @Get('finance/payments')
  @ApiOperation({ summary: 'List finance payments' })
  async getPayments(@Query() query: AdminQueryDto) {
    return this.adminService.getPayments(query);
  }

  @Post('finance/payments')
  @ApiOperation({ summary: 'Record payment manually' })
  async recordPayment(@Req() req: any, @Body() dto: RecordPaymentDto) {
    return this.adminService.recordPayment(dto, this.getAdminName(req));
  }

  @Put('finance/payments/:id/status')
  @ApiOperation({ summary: 'Update payment status' })
  async updatePaymentStatus(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdatePaymentStatusDto,
  ) {
    return this.adminService.updatePaymentStatus(id, dto, this.getAdminName(req));
  }

  @Get('finance/revenue')
  @ApiOperation({ summary: 'List revenue logs' })
  async getRevenue(@Query() query: AdminQueryDto) {
    return this.adminService.getRevenue(query);
  }

  // ─── Communication ─────────────────────────────────────
  @Get('communication/notifications')
  @ApiOperation({ summary: 'List broadcast notifications' })
  async getNotifications(@Query() query: AdminQueryDto) {
    return this.adminService.getNotifications(query);
  }

  @Post('communication/notifications')
  @ApiOperation({ summary: 'Create broadcast notification' })
  async createNotification(@Req() req: any, @Body() dto: CreateBroadcastNotificationDto) {
    return this.adminService.createNotification(dto, this.getAdminName(req));
  }

  @Put('communication/notifications/:id')
  @ApiOperation({ summary: 'Update broadcast notification' })
  async updateNotification(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: UpdateBroadcastNotificationDto,
  ) {
    return this.adminService.updateNotification(id, updates, this.getAdminName(req));
  }

  @Delete('communication/notifications/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete broadcast notification' })
  async deleteNotification(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteNotification(id, this.getAdminName(req));
  }

  @Get('communication/tickets')
  @ApiOperation({ summary: 'List support tickets' })
  async getTickets(@Query() query: AdminQueryDto) {
    return this.adminService.getTickets(query);
  }

  @Put('communication/tickets/:id')
  @ApiOperation({ summary: 'Update support ticket status' })
  async updateTicket(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdateSupportTicketDto,
  ) {
    return this.adminService.updateTicket(id, dto, this.getAdminName(req));
  }

  // ─── System Audit & Settings ──────────────────────────
  @Get('system/audit-logs')
  @ApiOperation({ summary: 'List system audit logs' })
  async getAuditLogs(@Query() query: AdminQueryDto) {
    return this.adminService.getAuditLogs(query);
  }

  @Post('system/audit-logs/clear')
  @ApiOperation({ summary: 'Clear system audit logs with confirmation' })
  async clearAuditLogs(@Req() req: any, @Body() body: ClearAuditLogsDto) {
    return this.adminService.clearAuditLogs(body, this.getAdminName(req));
  }

  @Get('system/settings')
  @ApiOperation({ summary: 'Get global system settings' })
  async getSettings() {
    return this.adminService.getSettings();
  }

  @Put('system/settings')
  @ApiOperation({ summary: 'Update global system settings' })
  async updateSettings(@Body() dto: UpdateSystemSettingsDto) {
    return this.adminService.updateSettings(dto);
  }

  // ─── Localities (Boroughs, High Streets, Local Malls) ─
  @Get('localities/boroughs')
  @ApiOperation({ summary: 'List boroughs' })
  async getBoroughs() {
    return this.adminService.getBoroughs();
  }

  @Post('localities/boroughs')
  @ApiOperation({ summary: 'Create borough' })
  async createBorough(@Req() req: any, @Body() dto: CreateBoroughDto) {
    return this.adminService.createBorough(dto, this.getAdminName(req));
  }

  @Put('localities/boroughs/:id')
  @ApiOperation({ summary: 'Update borough' })
  async updateBorough(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: UpdateBoroughDto,
  ) {
    return this.adminService.updateBorough(id, updates, this.getAdminName(req));
  }

  @Delete('localities/boroughs/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete borough' })
  async deleteBorough(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteBorough(id, this.getAdminName(req));
  }

  @Get('localities/high-streets')
  @ApiOperation({ summary: 'List high streets' })
  async getHighStreets() {
    return this.adminService.getHighStreets();
  }

  @Post('localities/high-streets')
  @ApiOperation({ summary: 'Create high street' })
  async createHighStreet(@Req() req: any, @Body() dto: CreateHighStreetDto) {
    return this.adminService.createHighStreet(dto, this.getAdminName(req));
  }

  @Put('localities/high-streets/:id')
  @ApiOperation({ summary: 'Update high street' })
  async updateHighStreet(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: UpdateHighStreetDto,
  ) {
    return this.adminService.updateHighStreet(id, updates, this.getAdminName(req));
  }

  @Delete('localities/high-streets/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete high street' })
  async deleteHighStreet(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteHighStreet(id, this.getAdminName(req));
  }

  @Get('localities/local-malls')
  @ApiOperation({ summary: 'List local malls' })
  async getLocalMalls() {
    return this.adminService.getLocalMalls();
  }

  @Post('localities/local-malls')
  @ApiOperation({ summary: 'Create local mall' })
  async createLocalMall(@Req() req: any, @Body() dto: CreateLocalMallDto) {
    return this.adminService.createLocalMall(dto, this.getAdminName(req));
  }

  @Put('localities/local-malls/:id')
  @ApiOperation({ summary: 'Update local mall configuration' })
  async updateLocalMall(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updates: UpdateLocalMallDto,
  ) {
    return this.adminService.updateLocalMall(id, updates, this.getAdminName(req));
  }

  @Delete('localities/local-malls/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete local mall' })
  async deleteLocalMall(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteLocalMall(id, this.getAdminName(req));
  }

  // ─── Cities ─────────────────────────────────────────────
  @Get('localities/cities')
  @ApiOperation({ summary: 'List cities with borough/high-street/local-mall counts' })
  async getCities() {
    return this.adminService.getCities();
  }

  @Post('localities/cities')
  @ApiOperation({ summary: 'Create city' })
  async createCity(@Req() req: any, @Body() dto: CreateCityDto) {
    return this.adminService.createCity(dto, this.getAdminName(req));
  }

  @Put('localities/cities/:id')
  @ApiOperation({ summary: 'Update city' })
  async updateCity(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdateCityDto,
  ) {
    return this.adminService.updateCity(id, dto, this.getAdminName(req));
  }

  @Delete('localities/cities/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete city' })
  async deleteCity(@Req() req: any, @Param('id') id: string) {
    await this.adminService.deleteCity(id, this.getAdminName(req));
  }

  // ─── Assigned business users per entity ─────────────────
  @Get('localities/cities/:id/businesses')
  @ApiOperation({ summary: 'List businesses and affiliates assigned to a city' })
  async getCityBusinesses(@Param('id') id: string, @Query() query: AssignedUsersQueryDto) {
    return this.adminService.getCityBusinesses(id, query);
  }

  @Get('localities/boroughs/:id/businesses')
  @ApiOperation({ summary: 'List businesses and affiliates assigned to a borough' })
  async getBoroughBusinesses(@Param('id') id: string, @Query() query: AssignedUsersQueryDto) {
    return this.adminService.getBoroughBusinesses(id, query);
  }

  @Get('localities/high-streets/:id/businesses')
  @ApiOperation({ summary: 'List businesses and affiliates assigned to a high street' })
  async getHighStreetBusinesses(@Param('id') id: string, @Query() query: AssignedUsersQueryDto) {
    return this.adminService.getHighStreetBusinesses(id, query);
  }

  @Get('localities/local-malls/:id/businesses')
  @ApiOperation({ summary: 'List businesses and affiliates assigned to a local mall' })
  async getLocalMallBusinesses(@Param('id') id: string, @Query() query: AssignedUsersQueryDto) {
    return this.adminService.getLocalMallBusinesses(id, query);
  }

  @Get('catalog/sectors/:id/businesses')
  @ApiOperation({ summary: 'List business users assigned to a sector' })
  async getSectorBusinesses(@Param('id') id: string, @Query() query: AssignedUsersQueryDto) {
    return this.adminService.getSectorBusinesses(id, query);
  }

  @Get('catalog/categories/:id/businesses')
  @ApiOperation({ summary: 'List business users assigned to a category' })
  async getCategoryBusinesses(@Param('id') id: string, @Query() query: AssignedUsersQueryDto) {
    return this.adminService.getCategoryBusinesses(id, query);
  }

  @Get('catalog/subcategories/:id/businesses')
  @ApiOperation({ summary: 'List business users assigned to a subcategory' })
  async getSubCategoryBusinesses(@Param('id') id: string, @Query() query: AssignedUsersQueryDto) {
    return this.adminService.getSubCategoryBusinesses(id, query);
  }

  @Post('localities/aggregate')
  @ApiOperation({ summary: 'Run the delta-checked business-total aggregation now' })
  async runLocationAggregation() {
    return this.adminService.runLocationAggregation();
  }

  @Post('localities/backfill-business-locations')
  @ApiOperation({
    summary: 'Backfill city/borough/high-street/local-mall assignments for existing businesses with a postcode',
  })
  async backfillBusinessLocations(@Body() dto: BackfillBusinessLocationsDto) {
    return this.adminService.backfillBusinessLocations(dto);
  }

  @Post('localities/import-uk-reference-data')
  @ApiOperation({
    summary: 'Import UK cities/boroughs/high streets from ONS and named malls from OpenStreetMap',
  })
  async importUkReferenceData(@Body() dto: ImportUkReferenceDataDto) {
    return this.adminService.importUkReferenceData(dto);
  }
}
