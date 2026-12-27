/**
 * Feature flags for the Foundational Access Programme rollout.
 *
 * Every flag defaults to OFF so the code can be deployed safely before the new
 * UI or behaviour is exposed. Existing flows never consult these flags.
 */
export enum FeatureFlag {
  ACCOUNT_FIRST_ONBOARDING = 'ACCOUNT_FIRST_ONBOARDING_ENABLED',
  FOUNDATIONAL_PROGRAMME = 'FOUNDATIONAL_PROGRAMME_ENABLED',
}

export const FEATURE_DISABLED_CODE = 'FEATURE_DISABLED';

/** Environment lookups are case-insensitive and accept common truthy values. */
export function parseFeatureFlag(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return false;
  const normalised = value.trim().toLowerCase();
  return normalised === 'true' || normalised === '1' || normalised === 'yes';
}
