import { Controller, Get, Post, Put, Delete, Body, Query, Param, UseGuards, UseFilters, Request, Response, NotFoundException, UseInterceptors, UploadedFile, BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { BusinessService, CompleteOnboardingInput, UpdateProfileInput } from './business.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MulterExceptionFilter } from '../common/filters/multer-exception.filter';
import { GoogleOAuthService } from '../auth/google-oauth.service';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiBody } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import { v2 as cloudinary } from 'cloudinary';
import { ClaimStartDto } from './dto/claim-start.dto';
import { LinkGoogleBusinessDto } from './dto/link-google-business.dto';
import { NormalizeGoogleBusinessDto } from './dto/normalize-google-business.dto';
import { CreateSupportTicketDto } from './dto/support-ticket.dto';
import { BusinessQueryDto } from './dto/business-query.dto';

// ─── Phase 1C upload hardening ──────────────────────
// .svg is rejected outright (stored-XSS vector); only raster images allowed.
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_UPLOAD_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.webp'];
export const ALLOWED_UPLOAD_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

export const DOCUMENT_UPLOAD_EXTS = [
  ...ALLOWED_UPLOAD_EXTS,
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.csv',
  '.txt',
];
export const DOCUMENT_UPLOAD_MIMES = new Set([
  ...ALLOWED_UPLOAD_MIMES,
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/csv',
  'text/plain',
]);

export type SniffedImage = 'png' | 'jpg' | 'gif' | 'webp';
export type SniffedDocument = SniffedImage | 'pdf' | 'zip' | 'ole' | 'text';

/** Magic-byte sniff — extension/mimetype alone are client-controlled. */
export function sniffImageKind(header: Buffer): SniffedImage | null {
  if (
    header.length >= 8 &&
    header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e &&
    header[3] === 0x47 && header[4] === 0x0d && header[5] === 0x0a &&
    header[6] === 0x1a && header[7] === 0x0a
  ) {
    return 'png';
  }
  if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return 'jpg';
  }
  if (
    header.length >= 6 &&
    header[0] === 0x47 && header[1] === 0x49 && header[2] === 0x46 &&
    header[3] === 0x38 && (header[4] === 0x37 || header[4] === 0x39) && header[5] === 0x61
  ) {
    return 'gif';
  }
  if (
    header.length >= 12 &&
    header.toString('ascii', 0, 4) === 'RIFF' &&
    header.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export function extToKind(ext: string): SniffedImage | null {
  switch (ext) {
    case '.png': return 'png';
    case '.jpg':
    case '.jpeg': return 'jpg';
    case '.gif': return 'gif';
    case '.webp': return 'webp';
    default: return null;
  }
}

/** Throws BadRequestException (and deletes the temp file) when bytes don't match the extension. */
function assertMagicBytesMatch(filePath: string, ext: string): void {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(12);
    fs.readSync(fd, header, 0, 12, 0);
    const kind = sniffImageKind(header);
    if (!kind || kind !== extToKind(ext)) {
      throw new BadRequestException('File content does not match its extension');
    }
  } finally {
    fs.closeSync(fd);
  }
}

/** Magic-byte sniff for document uploads (PDF, Office, CSV/TXT, raster images). */
export function sniffDocumentKind(header: Buffer): SniffedDocument | null {
  const image = sniffImageKind(header);
  if (image) return image;
  if (header.length >= 5 && header.toString('ascii', 0, 5) === '%PDF-') return 'pdf';
  if (header.length >= 4 && header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04) {
    return 'zip';
  }
  if (
    header.length >= 8 &&
    header[0] === 0xd0 && header[1] === 0xcf && header[2] === 0x11 &&
    header[3] === 0xe0 && header[4] === 0xa1 && header[5] === 0xb1 &&
    header[6] === 0x1a && header[7] === 0xe1
  ) {
    return 'ole';
  }
  if (header.length > 0 && !header.includes(0x00)) {
    const text = header.toString('utf8').trimStart().toLowerCase();
    if (!text.startsWith('<html') && !text.startsWith('<!doctype html') && !text.startsWith('<svg')) {
      return 'text';
    }
  }
  return null;
}

export function extToDocumentKind(ext: string): SniffedDocument | null {
  const image = extToKind(ext);
  if (image) return image;
  switch (ext) {
    case '.pdf': return 'pdf';
    case '.docx':
    case '.xlsx': return 'zip';
    case '.doc':
    case '.xls': return 'ole';
    case '.csv':
    case '.txt': return 'text';
    default: return null;
  }
}

function assertDocumentMagicBytesMatch(filePath: string, ext: string): void {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(512);
    const bytesRead = fs.readSync(fd, header, 0, 512, 0);
    const kind = sniffDocumentKind(header.subarray(0, bytesRead));
    if (!kind || kind !== extToDocumentKind(ext)) {
      throw new BadRequestException('File content does not match its extension');
    }
  } finally {
    fs.closeSync(fd);
  }
}

function removeTempFile(filePath: string): void {
  try {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // best-effort cleanup
  }
}

@Controller()
export class BusinessController {
  private readonly logger = new Logger(BusinessController.name);

  constructor(
    private businessService: BusinessService,
    private googleOAuth: GoogleOAuthService,
  ) {}

  // ─── Postcode Address Search ──────────────────────────
  @Get('business/search-address')
  async searchAddresses(@Query('postcode') postcode: string) {
    return this.businessService.searchAddresses(postcode || '');
  }

  @Get('business/reverse-geocode')
  async reverseGeocode(@Query('lat') lat: string, @Query('lon') lon: string) {
    const latitude = Number(lat);
    const longitude = Number(lon);
    if (
      !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180
    ) {
      throw new BadRequestException('A valid latitude and longitude are required.');
    }
    return this.businessService.reverseGeocode(latitude, longitude);
  }

  // ─── File Uploads (raster images only, accessible during onboarding) ──
  @Post(['upload', 'business/upload'])
  @UseFilters(MulterExceptionFilter)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (req, file, cb) => {
          const uploadPath = join(process.cwd(), 'uploads');
          if (!fs.existsSync(uploadPath)) {
            fs.mkdirSync(uploadPath, { recursive: true });
          }
          cb(null, uploadPath);
        },
        filename: (req, file, cb) => {
          const cleanExt = extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '').toLowerCase();
          cb(null, `${randomUUID()}${cleanExt}`);
        },
      }),
      limits: { fileSize: MAX_UPLOAD_BYTES },
      fileFilter: (req, file, cb) => {
        const ext = extname(file.originalname).toLowerCase();
        if (!ALLOWED_UPLOAD_EXTS.includes(ext)) {
          return cb(new BadRequestException('Only PNG, JPG, GIF, and WEBP images are allowed'), false);
        }
        if (!ALLOWED_UPLOAD_MIMES.has(file.mimetype?.toLowerCase())) {
          return cb(new BadRequestException('Invalid image mimetype'), false);
        }
        cb(null, true);
      },
    }),
  )
  async uploadFile(@UploadedFile() file: any, @Request() req: any) {
    if (!file) {
      throw new NotFoundException('No file uploaded');
    }
    const cleanExt = extname(file.originalname).toLowerCase();

    // Magic-byte verification — catches .html/.svg renamed to .png etc.
    try {
      assertMagicBytesMatch(file.path, cleanExt);
    } catch (err) {
      removeTempFile(file.path);
      throw err;
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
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
          folder: 'mcom/logos',
          resource_type: 'auto',
        });

        // Clean up temporary local disk file
        try {
          if (file.path && fs.existsSync(file.path)) {
            fs.unlinkSync(file.path);
          }
        } catch {}

        this.logger.log(`Uploaded file to Cloudinary: ${uploadResult.secure_url}`);
        return { secure_url: uploadResult.secure_url || uploadResult.url };
      } catch (err: any) {
        this.logger.error('Failed to upload to Cloudinary, falling back to local storage:', err);
      }
    }

    const protocol = req.protocol;
    const host = req.get('host');
    const fileUrl = `${protocol}://${host}/uploads/${file.filename}`;
    return { secure_url: fileUrl };
  }

  // ─── Document Uploads (PDF/DOCX/CSV evidence, accessible during onboarding) ──
  @Post('upload/document')
  @UseFilters(MulterExceptionFilter)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (req, file, cb) => {
          const uploadPath = join(process.cwd(), 'uploads');
          if (!fs.existsSync(uploadPath)) {
            fs.mkdirSync(uploadPath, { recursive: true });
          }
          cb(null, uploadPath);
        },
        filename: (req, file, cb) => {
          const cleanExt = extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '').toLowerCase();
          cb(null, `${randomUUID()}${cleanExt}`);
        },
      }),
      limits: { fileSize: MAX_UPLOAD_BYTES },
      fileFilter: (req, file, cb) => {
        const ext = extname(file.originalname).toLowerCase();
        if (!DOCUMENT_UPLOAD_EXTS.includes(ext)) {
          return cb(
            new BadRequestException('Only PDF, DOC, DOCX, XLS, XLSX, CSV, TXT and image files are allowed'),
            false,
          );
        }
        if (!DOCUMENT_UPLOAD_MIMES.has(file.mimetype?.toLowerCase())) {
          return cb(new BadRequestException('Invalid document mimetype'), false);
        }
        cb(null, true);
      },
    }),
  )
  async uploadDocumentFile(@UploadedFile() file: any, @Request() req: any) {
    if (!file) {
      throw new NotFoundException('No file uploaded');
    }
    const cleanExt = extname(file.originalname).toLowerCase();
    try {
      assertDocumentMagicBytesMatch(file.path, cleanExt);
    } catch (err) {
      removeTempFile(file.path);
      throw err;
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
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
          folder: 'mcom/documents',
          resource_type: 'auto',
        });
        try {
          if (file.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
        } catch {}
        this.logger.log(`Uploaded document to Cloudinary: ${uploadResult.secure_url}`);
        return { secure_url: uploadResult.secure_url || uploadResult.url };
      } catch (err: any) {
        this.logger.error('Failed to upload document to Cloudinary, falling back to local storage:', err);
      }
    }

    const protocol = req.protocol;
    const host = req.get('host');
    return { secure_url: `${protocol}://${host}/uploads/${file.filename}` };
  }

  // ─── Proximity Check ──────────────────────────────────
  @Post('localmall/onboarding/check-location')
  async checkLocation(@Body('postcode') postcode: string) {
    return this.businessService.checkLocationProximity(postcode || '');
  }

  // ─── Google Places Lookup ─────────────────────────────
  @Get('google/google-business')
  async searchGoogleBusinesses(
    @Query('queryText') queryText: string,
    @Query('radius') radius?: string,
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
  ) {
    const rad = radius ? parseFloat(radius) : undefined;
    const latitude = lat ? parseFloat(lat) : undefined;
    const longitude = lng ? parseFloat(lng) : undefined;
    return this.businessService.searchGoogleBusinesses(queryText || '', rad, latitude, longitude);
  }

  @Get('google/google-business/:placeId')
  async getGooglePlaceDetails(@Param('placeId') placeId: string) {
    return this.businessService.getGooglePlaceDetails(placeId);
  }

  // ─── Claim Start ──────────────────────────────────────
  @Post('claim/start')
  @ApiOperation({ summary: 'Start a Google business profile claim' })
  @ApiBody({ type: ClaimStartDto })
  async claimStart(@Body() dto: ClaimStartDto) {
    return this.businessService.claimStart(dto.placeId, dto.returnUrl || '');
  }

  @Post('google-business/normalize')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Validate and normalize a Google Business listing for onboarding setup' })
  @ApiBody({ type: NormalizeGoogleBusinessDto })
  async normalizeGoogleBusiness(@Body() dto: NormalizeGoogleBusinessDto) {
    return this.businessService.normalizeGoogleBusinessPlace(dto.placeId);
  }

  // ─── Google Category Mapping ──────────────────────────
  @Get('google-business/map-category')
  async mapGoogleCategory(@Query('googleCategoryId') googleCategoryId: string) {
    return this.businessService.mapGoogleCategory(googleCategoryId || '');
  }

  // ─── Google Photo Proxy ────────────────────────────────
  @Get('google/photo')
  async getGooglePhoto(
    @Query('photoReference') photoReference: string,
    @Query('maxWidthPx') maxWidthPx: string,
    @Response() res: any,
  ) {
    if (!photoReference) {
      throw new BadRequestException('photoReference is required');
    }
    const width = Number(maxWidthPx) || 800;
    try {
      const response = await this.businessService.getGooglePhotoStream(photoReference, width);
      res.setHeader('Content-Type', response.headers['content-type'] || 'image/jpeg');
      if (response.headers['cache-control']) {
        res.setHeader('Cache-Control', response.headers['cache-control']);
      } else {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
      response.data.pipe(res);
    } catch (err: any) {
      const status = err.response?.status || 502;
      res.status(status).json({ message: 'Failed to fetch Google photo', error: err.message });
    }
  }

  // ─── Complete Google Onboarding (pre-auth signup flow) ─
  @Post('google-business/complete-onboarding')
  async completeGoogleOnboarding(@Body() body: CompleteOnboardingInput) {
    return this.businessService.completeGoogleOnboarding(body);
  }

  // ─── Link Google Business Profile (authenticated) ─────
  @UseGuards(JwtAuthGuard)
  @Post('google-business/link')
  @ApiOperation({ summary: 'Link a verified Google Business Profile to the current business' })
  @ApiBody({ type: LinkGoogleBusinessDto })
  async linkGoogleBusiness(
    @Request() req: any,
    @Body() body: LinkGoogleBusinessDto,
  ) {
    if (!req.user?.businessId || !req.user?.userId) {
      throw new NotFoundException('User does not have an active business profile');
    }
    return this.businessService.linkGoogleBusiness(req.user.userId, req.user.businessId, body);
  }

  // ─── Google OAuth Callback ───────────────────────────
  @Get('business/google/callback')
  async handleGoogleCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Response() res: any,
  ) {
    const html = await this.businessService.handleGoogleCallback(code, state, res);
    res.setHeader('Content-Type', 'text/html');
    res.send(html);
  }

  // ─── Google OAuth Consent Simulator (development-only) ──
  @Get('business/google-claim-simulator')
  getGoogleClaimSimulator(
    @Query('placeId') placeId: string,
    @Query('returnUrl') returnUrl: string,
    @Response() res: any,
  ) {
    if (!this.googleOAuth.isSimulatorEnabled()) {
      throw new ForbiddenException('Google claim simulator is disabled');
    }
    const safePlaceId = JSON.stringify(placeId || '');
    const safeReturnUrl = JSON.stringify(returnUrl || '');
    res.setHeader('Content-Type', 'text/html');
    res.send(`
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Google Sign In - Confirm Store Ownership</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700&display=swap" rel="stylesheet">
        <style>
          body { font-family: 'Outfit', sans-serif; }
        </style>
      </head>
      <body class="bg-gray-50 flex flex-col justify-between min-h-screen p-6 text-gray-900">
        <div class="flex-1 flex flex-col justify-center items-center max-w-md mx-auto w-full">
          <div class="w-12 h-12 flex items-center justify-center bg-blue-100 text-blue-600 rounded-full mb-6">
            <svg class="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M12.24 10.285V13.4h6.887C18.2 15.614 15.645 18 12.24 18c-3.86 0-7-3.14-7-7s3.14-7 7-7c1.7 0 3.24.61 4.48 1.64l2.42-2.42C17.3 1.5 14.93 0 12.24 0c-6.07 0-11 4.93-11 11s4.93 11 11 11c5.83 0 11.23-4.14 11.23-11 0-.7-.08-1.37-.23-1.715h-11z"/></svg>
          </div>
          
          <h1 class="text-2xl font-bold text-center mb-2">Claim Store Ownership</h1>
          <p class="text-gray-500 text-sm text-center mb-8">Google wants to verify your ownership of the business and grant MCOM Solutions API permissions.</p>

          <div class="w-full bg-white border border-gray-200 rounded-2xl p-5 shadow-sm mb-8 text-sm">
            <div class="flex items-center justify-between font-semibold border-b border-gray-100 pb-3 mb-3">
              <span>Service Request</span>
              <span class="text-blue-600">Verification</span>
            </div>
            <div class="space-y-2 text-gray-600">
              <div class="flex justify-between"><span>Google Business ID:</span> <span class="font-mono text-xs text-gray-900">${placeId}</span></div>
              <div class="flex justify-between"><span>Ecosystem Access:</span> <span class="text-gray-900">Write Storefront Profile</span></div>
            </div>
          </div>

          <label class="block text-sm font-semibold text-gray-700 mb-1">Verified email</label>
          <input id="simEmail" type="email" placeholder="owner@example.com"
                 class="w-full p-4 bg-gray-50 border border-gray-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-sm font-semibold mb-4" />

          <button id="confirmBtn" onclick="confirmClaim()" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl transition shadow-lg shadow-blue-500/10 mb-4 cursor-pointer">
            Verify & Grant Access
          </button>
          
          <button onclick="handleCancel()" class="text-sm font-semibold text-gray-500 hover:text-gray-800 transition cursor-pointer">
            Cancel
          </button>
        </div>

        <footer class="text-[10px] text-gray-400 text-center">
          Secure connection powered by Google Consent Services
        </footer>

        <script>
          function handleCancel() {
            if (window.opener && !window.opener.closed) {
              window.close();
            } else if (${safeReturnUrl}) {
              window.location.replace(${safeReturnUrl});
            } else {
              window.location.replace('/getstarted/business');
            }
          }

          async function confirmClaim() {
            const email = document.getElementById('simEmail').value.trim();
            if (!email) {
              alert('Please enter the verified email.');
              return;
            }
            const btn = document.getElementById('confirmBtn');
            if (btn) {
              btn.disabled = true;
              btn.innerText = 'Verifying...';
            }
            let grant = '';
            try {
              const res = await fetch('/api/v1/business/simulator-claim-grant?email=' + encodeURIComponent(email) + '&placeId=' + encodeURIComponent(${safePlaceId}));
              const data = await res.json();
              grant = data.grant || '';
            } catch (err) {
              console.error('Failed to obtain simulator grant:', err);
            }

            var hasOpener = false;
            try {
              if (window.opener && !window.opener.closed) {
                hasOpener = true;
                window.opener.postMessage({
                  type: 'GOOGLE_CLAIM_RESULT',
                  success: true,
                  placeId: ${safePlaceId},
                  email: email,
                  grant: grant
                }, '*');
                window.close();
              }
            } catch(e) {
              hasOpener = false;
            }

            if (!hasOpener) {
              var ret = ${safeReturnUrl} || '/getstarted/business';
              var sep = ret.indexOf('?') !== -1 ? '&' : '?';
              window.location.replace(ret + sep + 'claim=success&placeId=' + encodeURIComponent(${safePlaceId}) + '&email=' + encodeURIComponent(email) + '&grant=' + encodeURIComponent(grant));
            }
          }
        </script>
      </body>
      </html>
    `);
  }

  // Dev-only: signs the email grant for the claim simulator. Never enabled in
  // production (guarded by isSimulatorEnabled like the simulator itself).
  @Get('business/simulator-claim-grant')
  getSimulatorClaimGrant(@Query('email') email: string, @Query('placeId') placeId: string) {
    if (!this.googleOAuth.isSimulatorEnabled()) {
      throw new ForbiddenException('Google claim simulator is disabled');
    }
    if (!email || typeof email !== 'string' || !email.trim()) {
      throw new BadRequestException('email is required');
    }
    const grant = this.googleOAuth.signEmailGrant(email.trim(), placeId || undefined);
    return { grant };
  }

  // ─── Profile CRUD (Secured) ───────────────────────────
  @UseGuards(JwtAuthGuard)
  @Get('business/profile')
  async getProfile(@Request() req: any) {
    if (!req.user.businessId) {
      throw new NotFoundException('User does not have an active business profile');
    }
    return this.businessService.getProfile(req.user.businessId);
  }

  @UseGuards(JwtAuthGuard)
  @Put('business/profile')
  async updateProfile(@Request() req: any, @Body() updates: UpdateProfileInput) {
    if (!req.user.businessId) {
      throw new NotFoundException('User does not have an active business profile');
    }
    return this.businessService.updateProfile(req.user.businessId, updates);
  }

  @UseGuards(JwtAuthGuard)
  @Post('business/api-key')
  async generateApiKey(@Request() req: any) {
    if (!req.user.businessId) {
      throw new NotFoundException('User does not have an active business profile');
    }
    return this.businessService.generateApiKey(req.user.businessId);
  }

  // ─── Directory Management (Secured) ───────────────────
  // Phase 1B: ownership-scoped reads. findOne/delete require owner or ADMIN;
  // findAll returns PII-minimized rows to non-admins (see BusinessService).
  @UseGuards(JwtAuthGuard)
  @Get('business')
  @ApiOperation({ summary: 'List businesses (paginated, PII-minimized for non-admins)' })
  async getAllBusinesses(@Request() req: any, @Query() query: BusinessQueryDto) {
    return this.businessService.findAll(query.search, query.page ?? 1, query.limit ?? 20, req.user);
  }

  // Phase 4: static routes are declared BEFORE `business/:id` — Nest matches in
  // declaration order, so `:id` would otherwise swallow `support-tickets`.
  @UseGuards(JwtAuthGuard)
  @Get('business/support-tickets')
  async getSupportTickets(@Request() req: any) {
    if (!req.user.businessId) {
      throw new NotFoundException('User does not have an active business profile');
    }
    return this.businessService.getSupportTickets(req.user.businessId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('business/support-tickets')
  @ApiOperation({ summary: 'Create a support ticket for the caller’s business' })
  @ApiBody({ type: CreateSupportTicketDto })
  async createSupportTicket(@Request() req: any, @Body() body: CreateSupportTicketDto) {
    if (!req.user.businessId) {
      throw new NotFoundException('User does not have an active business profile');
    }
    return this.businessService.createSupportTicket(req.user.businessId, body);
  }

  @UseGuards(JwtAuthGuard)
  @Get('business/:id')
  async getBusinessById(@Request() req: any, @Param('id') id: string) {
    return this.businessService.findOne(id, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('business/:id')
  async deleteBusiness(@Request() req: any, @Param('id') id: string) {
    return this.businessService.deleteBusiness(id, req.user);
  }
}
