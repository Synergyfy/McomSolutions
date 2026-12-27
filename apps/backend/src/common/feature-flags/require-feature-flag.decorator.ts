import { SetMetadata } from '@nestjs/common';
import { FeatureFlag } from './feature-flag.constants';

export const REQUIRE_FEATURE_FLAG_KEY = 'require_feature_flag';

/**
 * Marks a controller or handler as requiring one or more feature flags.
 * Disabled routes answer `503 FEATURE_DISABLED` (repo-wide convention) so
 * callers can distinguish rollout state from a missing endpoint.
 */
export const RequireFeatureFlag = (...flags: FeatureFlag[]) =>
  SetMetadata(REQUIRE_FEATURE_FLAG_KEY, flags);
