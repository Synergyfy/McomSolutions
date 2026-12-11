/**
 * Display helpers for a business membership.
 *
 * A membership is always a level plus a variant (e.g. "Gold Pro",
 * "Gold Standard"). The API stores the variant in `membershipTier` using the
 * `MembershipTier` enum (`Free` | `Normal` | `Pro` | `ProPlus`), where
 * `Normal` is the legacy database name for the "Standard" plan. Every business
 * dashboard surface should render the level and variant together so a business
 * can always tell exactly which membership it holds.
 */

const TIER_LABELS: Record<string, string> = {
  free: 'Free',
  normal: 'Standard',
  standard: 'Standard',
  pro: 'Pro',
  proplus: 'Pro+',
  'pro+': 'Pro+',
};

export type CanonicalMembershipTier = 'Standard' | 'Pro' | 'Pro+';

/** Human readable variant label, e.g. `Normal` -> `Standard`, `ProPlus` -> `Pro+`. */
export function formatMembershipTier(tier?: string | null): string {
  const raw = String(tier ?? '').trim();
  if (!raw) return 'Standard';
  const key = raw.toLowerCase().replace(/\s+/g, '');
  return TIER_LABELS[key] ?? raw;
}

/** Canonical variant used by pricing flows (`Standard` | `Pro` | `Pro+`). */
export function toCanonicalMembershipTier(tier?: string | null): CanonicalMembershipTier {
  const label = formatMembershipTier(tier);
  if (label === 'Pro') return 'Pro';
  if (label === 'Pro+') return 'Pro+';
  // Free memberships map to the base (Standard) pricing tier.
  return 'Standard';
}

/** Level without the variant, defaulting to the base level. */
export function formatMembershipLevel(level?: string | null): string {
  return String(level ?? '').trim() || 'Bronze';
}

/**
 * Full membership label, e.g. `formatMembership('Gold', 'Pro')` -> `"Gold Pro"`.
 * Accepts the raw database tier and normalises it for display.
 */
export function formatMembership(level?: string | null, tier?: string | null): string {
  return `${formatMembershipLevel(level)} ${formatMembershipTier(tier)}`;
}
