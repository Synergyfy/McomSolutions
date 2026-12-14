import {
  Body,
  Controller,
  Get,
  Logger,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import * as fs from 'fs';
import { v2 as cloudinary } from 'cloudinary';
import { AffiliateOfferStatus, AffiliateCampaignStatus, Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { LocalAffiliateService } from './local-affiliate.service';
import { AffiliateAdminService } from './affiliate-admin.service';
import { AffiliateRedemptionService } from './affiliate-redemption.service';
import { AffiliateConversionService } from './affiliate-conversion.service';
import {
  AdminPageQueryDto,
  AttributeConversionDto,
  ConversionActionDto,
  ConversionQueryDto,
  CreateCampaignDto,
  CreateOfferDto,
  CreateRewardRuleDto,
  ReconciliationQueryDto,
  UpdateOfferDto,
} from './dto/affiliate-admin.dto';
import {
  CreateRedemptionOfferDto,
  RedemptionOfferQueryDto,
  RewardRedemptionQueryDto,
  UpdateRedemptionOfferDto,
} from './dto/affiliate-redemption-offer.dto';

@ApiTags('Admin — Local Affiliates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin')
export class AffiliateAdminController {
  private readonly logger = new Logger(AffiliateAdminController.name);

  constructor(
    private readonly affiliates: LocalAffiliateService,
    private readonly admin: AffiliateAdminService,
    private readonly redemptions: AffiliateRedemptionService,
    private readonly conversions: AffiliateConversionService,
    private readonly prisma: PrismaService,
  ) {}

  // ── Affiliates ─────────────────────────────────────────────────────────

  @Get('local-affiliates')
  @ApiOperation({ summary: 'List Local Affiliate profiles' })
  listAffiliates(@Query() query: AdminPageQueryDto) {
    return this.affiliates.adminList(query);
  }

  @Get('local-affiliates/:id')
  @ApiOperation({ summary: 'Affiliate detail: profile, balances, ledger, conversions' })
  affiliateDetail(@Param('id') id: string) {
    return this.affiliates.adminDetail(id);
  }

  @Post('local-affiliates/:id/suspend')
  @ApiOperation({ summary: 'Suspend an affiliate' })
  suspend(@Param('id') id: string, @Body() body: { reason?: string }) {
    return this.affiliates.setStatus(id, 'SUSPENDED', body?.reason);
  }

  @Post('local-affiliates/:id/reinstate')
  @ApiOperation({ summary: 'Reinstate a suspended affiliate' })
  reinstate(@Param('id') id: string) {
    return this.affiliates.setStatus(id, 'ACTIVE');
  }

  @Post('local-affiliates/:id/close')
  @ApiOperation({ summary: 'Close an affiliate account' })
  close(@Param('id') id: string) {
    return this.affiliates.setStatus(id, 'CLOSED');
  }

  // ── Reward rules ───────────────────────────────────────────────────────

  @Get('affiliate-reward-rules')
  @ApiOperation({ summary: 'List reward rule versions (newest first)' })
  listRewardRules() {
    return this.admin.listRewardRules();
  }

  @Post('affiliate-reward-rules')
  @ApiOperation({
    summary: 'Publish a new immutable reward-rule version',
    description:
      'Existing conversions keep pointing at the version that was current when they happened.',
  })
  createRewardRule(@Body() dto: CreateRewardRuleDto, @Req() req: any) {
    return this.admin.createRewardRule(dto, req.user.userId);
  }

  @Get('affiliate-reward-rules/:id/preview')
  @ApiOperation({ summary: 'Preview a rule against a basket amount (minor units)' })
  previewRule(@Param('id') id: string, @Query('amountMinor') amountMinor?: string) {
    return this.admin.previewRule(id, Number(amountMinor) || 0);
  }

  // ── Offers ─────────────────────────────────────────────────────────────

  @Get('affiliate-offers')
  @ApiOperation({ summary: 'List offers (all statuses)' })
  listOffers(@Query() query: AdminPageQueryDto) {
    return this.admin.listOffersAdmin(query);
  }

  @Post('affiliate-offers/upload-image')
  @ApiOperation({ summary: 'Upload an offer image (Cloudinary, local fallback)' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
      storage: diskStorage({
        destination: (req, file, cb) => {
          const uploadPath = join(process.cwd(), 'uploads', 'affiliate-offers');
          if (!fs.existsSync(uploadPath)) {
            fs.mkdirSync(uploadPath, { recursive: true });
          }
          cb(null, uploadPath);
        },
        filename: (req, file, cb) => {
          const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
          const cleanExt = extname(file.originalname)
            .replace(/[^a-zA-Z0-9.]/g, '')
            .toLowerCase();
          cb(null, `offer-${uniqueSuffix}${cleanExt}`);
        },
      }),
      fileFilter: (req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
          return cb(new BadRequestException('Only image files are allowed'), false);
        }
        const allowedExts = ['.png', '.jpg', '.jpeg', '.gif', '.webp'];
        if (!allowedExts.includes(extname(file.originalname).toLowerCase())) {
          return cb(
            new BadRequestException('Only PNG, JPG, JPEG, GIF and WEBP images are allowed'),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  async uploadOfferImage(@UploadedFile() file: any, @Req() req: any) {
    if (!file) throw new BadRequestException('No image file uploaded');

    const cloudName =
      process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (cloudName && apiKey && apiSecret) {
      try {
        cloudinary.config({
          cloud_name: cloudName,
          api_key: apiKey,
          api_secret: apiSecret,
          secure: true,
        });

        const uploadResult = await cloudinary.uploader.upload(file.path, {
          folder: 'mcom/affiliate-offers',
          resource_type: 'image',
        });

        try {
          if (file.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
        } catch {
          // temp file cleanup is best-effort
        }

        return {
          success: true,
          url: uploadResult.secure_url || uploadResult.url,
          width: uploadResult.width,
          height: uploadResult.height,
          format: uploadResult.format,
        };
      } catch (err: any) {
        this.logger.error('Cloudinary offer image upload failed:', err);
        try {
          if (file.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
        } catch {
          // temp file cleanup is best-effort
        }
        throw new BadRequestException(
          `Image upload failed: ${err?.message || 'Corrupt or unreadable image'}`,
        );
      }
    }

    // Fallback when Cloudinary is not configured (dev).
    return {
      success: true,
      url: `${req.protocol}://${req.get('host')}/uploads/affiliate-offers/${file.filename}`,
    };
  }

  @Post('affiliate-offers')
  @ApiOperation({
    summary: 'Create an offer from a pasted link',
    description:
      'External offers are link-only for now: paste an MCOM Mall offer/product/business link and CHS tracks clicks through each affiliate link. Internal offers are not supported yet.',
  })
  createOffer(@Body() dto: CreateOfferDto, @Req() req: any) {
    return this.admin.createOffer(dto, req.user.userId);
  }

  @Get('affiliate-offers/:id')
  @ApiOperation({ summary: 'Get a single offer (all fields) for the admin editor' })
  getOffer(@Param('id') id: string) {
    return this.admin.getOfferAdmin(id);
  }

  @Patch('affiliate-offers/:id')
  @ApiOperation({ summary: 'Update an offer' })
  updateOffer(
    @Param('id') id: string,
    @Body() dto: UpdateOfferDto,
    @Req() req: any,
  ) {
    return this.admin.updateOffer(id, dto, req.user.userId);
  }

  @Post('affiliate-offers/:id/approve')
  @ApiOperation({ summary: 'Approve and publish an offer' })
  approveOffer(@Param('id') id: string, @Req() req: any) {
    return this.admin.approveOffer(id, req.user.userId);
  }

  @Post('affiliate-offers/:id/pause')
  @ApiOperation({ summary: 'Pause an offer' })
  pauseOffer(@Param('id') id: string) {
    return this.admin.setOfferStatus(id, AffiliateOfferStatus.PAUSED);
  }

  @Post('affiliate-offers/:id/end')
  @ApiOperation({ summary: 'End an offer' })
  endOffer(@Param('id') id: string) {
    return this.admin.setOfferStatus(id, AffiliateOfferStatus.ENDED);
  }

  // ── Campaigns ──────────────────────────────────────────────────────────

  @Get('affiliate-campaigns')
  @ApiOperation({ summary: 'List affiliate campaigns' })
  listCampaigns() {
    return this.admin.listCampaigns();
  }

  @Post('affiliate-campaigns')
  @ApiOperation({ summary: 'Create a campaign (optionally with offers)' })
  createCampaign(@Body() dto: CreateCampaignDto, @Req() req: any) {
    return this.admin.createCampaign(dto, req.user.userId);
  }

  @Post('affiliate-campaigns/:id/pause')
  @ApiOperation({ summary: 'Pause a campaign' })
  pauseCampaign(@Param('id') id: string) {
    return this.admin.updateCampaignStatus(id, AffiliateCampaignStatus.PAUSED);
  }

  @Post('affiliate-campaigns/:id/end')
  @ApiOperation({ summary: 'End a campaign' })
  endCampaign(@Param('id') id: string) {
    return this.admin.updateCampaignStatus(id, AffiliateCampaignStatus.ENDED);
  }

  // ── Conversions ────────────────────────────────────────────────────────

  @Get('affiliate-conversions')
  @ApiOperation({ summary: 'List conversions with attribution and ledger' })
  listConversions(@Query() query: ConversionQueryDto) {
    return this.admin.listConversions(query);
  }

  @Post('affiliate-conversions/:id/approve')
  @ApiOperation({ summary: 'Approve the pending reward(s) for a conversion' })
  async approveConversion(
    @Param('id') id: string,
    @Body() dto: ConversionActionDto,
    @Req() req: any,
  ) {
    const result = await this.conversions.approveConversion(
      id,
      req.user.userId,
      dto.reason,
    );
    await this.audit(req, 'AFFILIATE_CONVERSION_APPROVED', 'conversion', id, dto.reason);
    return result;
  }

  @Post('affiliate-conversions/:id/reject')
  @ApiOperation({ summary: 'Reject a conversion and its reward(s)' })
  async rejectConversion(
    @Param('id') id: string,
    @Body() dto: ConversionActionDto,
    @Req() req: any,
  ) {
    const result = await this.conversions.rejectConversion(
      id,
      req.user.userId,
      dto.reasonCode ?? 'NOT_ELIGIBLE',
      dto.reason,
    );
    await this.audit(req, 'AFFILIATE_CONVERSION_REJECTED', 'conversion', id, dto.reason);
    return result;
  }

  @Post('affiliate-conversions/:id/reverse')
  @ApiOperation({ summary: 'Reverse a conversion (refund/cancellation)' })
  async reverseConversion(
    @Param('id') id: string,
    @Body() dto: ConversionActionDto,
    @Req() req: any,
  ) {
    const result = await this.conversions.reverseConversion(
      id,
      req.user.userId,
      dto.reasonCode ?? 'REFUNDED',
    );
    await this.audit(req, 'AFFILIATE_CONVERSION_REVERSED', 'conversion', id, dto.reason);
    return result;
  }

  @Post('affiliate-conversions/:id/attribute')
  @ApiOperation({ summary: 'Attribute a conversion manually' })
  async attributeConversion(
    @Param('id') id: string,
    @Body() dto: AttributeConversionDto,
    @Req() req: any,
  ) {
    const result = await this.conversions.adminAttribute(
      id,
      dto.trackingCode,
      req.user.userId,
      dto.reason,
    );
    await this.audit(req, 'AFFILIATE_CONVERSION_ATTRIBUTED', 'conversion', id, dto.reason);
    return result;
  }

  // ── Reward redemption offers ───────────────────────────────────────────

  @Get('affiliate-redemption-offers')
  @ApiOperation({ summary: 'List reward offers available to affiliates' })
  listRedemptionOffers(@Query() query: RedemptionOfferQueryDto) {
    return this.redemptions.listOffersAdmin(query);
  }

  @Post('affiliate-redemption-offers')
  @ApiOperation({ summary: 'Create a reward offer affiliates can redeem points for' })
  createRedemptionOffer(
    @Body() dto: CreateRedemptionOfferDto,
    @Req() req: any,
  ) {
    return this.redemptions.createOffer(dto, req.user.userId);
  }

  @Get('affiliate-redemption-offers/:id')
  @ApiOperation({ summary: 'Get one reward offer for editing' })
  getRedemptionOffer(@Param('id') id: string) {
    return this.redemptions.getOfferAdmin(id);
  }

  @Patch('affiliate-redemption-offers/:id')
  @ApiOperation({ summary: 'Update a reward offer' })
  updateRedemptionOffer(
    @Param('id') id: string,
    @Body() dto: UpdateRedemptionOfferDto,
  ) {
    return this.redemptions.updateOffer(id, dto);
  }

  @Post('affiliate-redemption-offers/:id/activate')
  @ApiOperation({ summary: 'Publish a reward offer' })
  activateRedemptionOffer(@Param('id') id: string) {
    return this.redemptions.setOfferStatus(id, AffiliateOfferStatus.ACTIVE);
  }

  @Post('affiliate-redemption-offers/:id/pause')
  @ApiOperation({ summary: 'Pause a reward offer' })
  pauseRedemptionOffer(@Param('id') id: string) {
    return this.redemptions.setOfferStatus(id, AffiliateOfferStatus.PAUSED);
  }

  @Post('affiliate-redemption-offers/:id/end')
  @ApiOperation({ summary: 'End a reward offer' })
  endRedemptionOffer(@Param('id') id: string) {
    return this.redemptions.setOfferStatus(id, AffiliateOfferStatus.ENDED);
  }

  @Get('affiliate-reward-redemptions')
  @ApiOperation({
    summary: 'Points-for-offer redemptions across all affiliates',
  })
  listRewardRedemptions(@Query() query: RewardRedemptionQueryDto) {
    return this.redemptions.listRewardRedemptions(query);
  }

  // ── Reconciliation & reports ───────────────────────────────────────────

  @Get('affiliate-reconciliation')
  @ApiOperation({ summary: 'Reconciliation queues (unmatched, duplicates, failures, negative balances)' })
  reconciliation(@Query() query: ReconciliationQueryDto) {
    return this.admin.reconciliation(query);
  }

  @Get('affiliate-reports/overview')
  @ApiOperation({ summary: 'Programme overview: totals, source split, statuses' })
  reportOverview() {
    return this.admin.reportOverview();
  }

  // ── Audit helper ───────────────────────────────────────────────────────

  private async audit(
    req: any,
    action: string,
    targetType: string,
    targetName: string,
    details?: string,
  ) {
    await this.prisma.auditLog
      .create({
        data: {
          action,
          adminName: req.user?.email ?? req.user?.userId ?? 'admin',
          targetType,
          targetName,
          details: details ?? '',
          category: 'LOCAL_AFFILIATE',
        },
      })
      .catch(() => undefined);
  }
}
