import { describe, expect, it } from 'vitest';
import {
  formatMembership,
  formatMembershipTier,
  toCanonicalMembershipTier,
} from './membership';

describe('membership display helpers', () => {
  it('shows the level and variant together', () => {
    expect(formatMembership('Gold', 'Pro')).toBe('Gold Pro');
    expect(formatMembership('Gold', 'ProPlus')).toBe('Gold Pro+');
    expect(formatMembership('Silver', 'Normal')).toBe('Silver Standard');
  });

  it('normalises the legacy database tier names', () => {
    expect(formatMembershipTier('Normal')).toBe('Standard');
    expect(formatMembershipTier('ProPlus')).toBe('Pro+');
    expect(formatMembershipTier('Pro+')).toBe('Pro+');
    expect(formatMembershipTier(null)).toBe('Standard');
  });

  it('defaults to the base level when no membership is recorded', () => {
    expect(formatMembership()).toBe('Bronze Standard');
  });

  it('maps variants onto the pricing tiers', () => {
    expect(toCanonicalMembershipTier('Normal')).toBe('Standard');
    expect(toCanonicalMembershipTier('Free')).toBe('Standard');
    expect(toCanonicalMembershipTier('Pro')).toBe('Pro');
    expect(toCanonicalMembershipTier('ProPlus')).toBe('Pro+');
  });
});
