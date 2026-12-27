import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FeatureFlag, parseFeatureFlag } from './feature-flag.constants';

@Injectable()
export class FeatureFlagsService {
  constructor(private readonly config: ConfigService) {}

  isEnabled(flag: FeatureFlag): boolean {
    return parseFeatureFlag(this.config.get<string>(flag));
  }

  /** Snapshot exposed to the frontend through onboarding/auth state endpoints. */
  snapshot(): {
    accountFirstOnboarding: boolean;
    foundationalProgramme: boolean;
  } {
    return {
      accountFirstOnboarding: this.isEnabled(FeatureFlag.ACCOUNT_FIRST_ONBOARDING),
      foundationalProgramme: this.isEnabled(FeatureFlag.FOUNDATIONAL_PROGRAMME),
    };
  }
}
