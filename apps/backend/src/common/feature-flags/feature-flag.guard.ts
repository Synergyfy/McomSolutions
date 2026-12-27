import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FeatureFlagsService } from './feature-flags.service';
import { FEATURE_DISABLED_CODE, FeatureFlag } from './feature-flag.constants';
import { REQUIRE_FEATURE_FLAG_KEY } from './require-feature-flag.decorator';

@Injectable()
export class FeatureFlagGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly featureFlags: FeatureFlagsService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const required =
      this.reflector.getAllAndMerge<FeatureFlag[]>(REQUIRE_FEATURE_FLAG_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    for (const flag of required) {
      if (!this.featureFlags.isEnabled(flag)) {
        throw new HttpException(
          {
            code: FEATURE_DISABLED_CODE,
            message: `Feature "${flag}" is disabled`,
          },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
    }

    return true;
  }
}
