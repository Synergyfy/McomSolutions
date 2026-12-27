import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { FeatureFlagGuard } from '../common/feature-flags/feature-flag.guard';
import { RequireFeatureFlag } from '../common/feature-flags/require-feature-flag.decorator';
import { FeatureFlag } from '../common/feature-flags/feature-flag.constants';
import { FoundationalIntegrationService } from './services/foundational-integration.service';

@ApiTags('Foundational Access Integrations')
@Controller('integrations/foundational')
@RequireFeatureFlag(FeatureFlag.FOUNDATIONAL_PROGRAMME)
@UseGuards(FeatureFlagGuard)
export class FoundationalProgrammeIntegrationController {
  constructor(private readonly integrations: FoundationalIntegrationService) {}

  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Post('webhooks/:provider')
  @ApiOperation({
    summary: 'Receive signed external completion webhook from a configured provider',
  })
  @ApiHeader({ name: 'x-foundational-signature', required: true })
  @ApiHeader({ name: 'x-foundational-timestamp', required: true })
  async receiveWebhook(
    @Param('provider') provider: string,
    @Req() req: any,
    @Headers('x-foundational-signature') signature: string | undefined,
    @Headers('x-foundational-timestamp') timestamp: string | undefined,
    @Body() body: Record<string, any>,
  ) {
    const rawBody = req?.rawBody;
    const hasRawBody = Buffer.isBuffer(rawBody)
      ? rawBody.length > 0
      : typeof rawBody === 'string' && rawBody.length > 0;
    if (!hasRawBody) {
      throw new BadRequestException(
        'Raw request body is required for webhook signature verification',
      );
    }
    this.integrations.verifyWebhookSignature(provider, rawBody as string | Buffer, signature, timestamp);

    const providerEventId = String(body?.eventId || body?.providerEventId || body?.id || '').trim();
    if (!providerEventId) {
      throw new BadRequestException('eventId / providerEventId is required in webhook payload');
    }

    return this.integrations.handleExternalCompletion({
      provider,
      providerEventId,
      launchRef: body?.launchRef ?? body?.ref,
      enrolmentId: body?.enrolmentId,
      activityId: body?.activityId,
      externalActivityRef: body?.externalActivityRef ?? body?.reference,
      notes: body?.notes,
      evidenceUrls: body?.evidenceUrls,
      payload: body,
    });
  }

  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Post('completions')
  @ApiOperation({
    summary: 'Record an external completion via integration API key',
  })
  @ApiHeader({ name: 'x-api-key', required: true })
  async recordCompletion(
    @Headers('x-api-key') apiKey: string | undefined,
    @Body() body: Record<string, any>,
  ) {
    this.integrations.verifyApiKey(apiKey);
    const provider = String(body?.provider || 'partner').trim();
    const providerEventId = String(body?.eventId || body?.providerEventId || body?.id || '').trim();
    if (!providerEventId) {
      throw new BadRequestException('eventId / providerEventId is required');
    }

    return this.integrations.handleExternalCompletion({
      provider,
      providerEventId,
      launchRef: body?.launchRef ?? body?.ref,
      enrolmentId: body?.enrolmentId,
      activityId: body?.activityId,
      externalActivityRef: body?.externalActivityRef ?? body?.reference,
      notes: body?.notes,
      evidenceUrls: body?.evidenceUrls,
      payload: body,
    });
  }

  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @Get('activities/:reference')
  @ApiOperation({
    summary: 'Validate an external activity launch reference and inspect status',
  })
  @ApiHeader({ name: 'x-api-key', required: true })
  async validateReference(
    @Headers('x-api-key') apiKey: string | undefined,
    @Param('reference') reference: string,
  ) {
    this.integrations.verifyApiKey(apiKey);
    return this.integrations.lookupLaunchReference(reference);
  }
}
