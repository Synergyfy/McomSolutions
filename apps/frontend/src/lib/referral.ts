/**
 * Shared referral helpers (?ref=CODE).
 *
 * Flow: every signup entry page persists `?ref=` to localStorage on mount
 * (survives OTP steps, reloads and payment redirects). Each register funnel
 * (authApi, businessApi, affiliate signup) merges the stored code into the
 * payload via `withReferralCode()` and clears it on success.
 */

export const REFERRAL_STORAGE_KEY = 'mcom_referral_code';
export const REFERRAL_QUERY_KEYS = ['ref', 'referral', 'referralCode'] as const;

/**
 * Local-affiliate referral-offer tracking code (?laf=CODE). Persisted next to
 * the referral code so the backend can connect the new account to the
 * affiliate tracking link when the registration completes.
 */
export const LAF_STORAGE_KEY = 'mcom_laf_code';
export const LAF_QUERY_KEYS = ['laf'] as const;

/**
 * Tracked 247GBS Affiliates business invitation. Unlike a generic ?ref= code
 * it targets one business prospect and is persisted across every onboarding
 * step so attribution survives OTP, reloads and payment redirects.
 */
export const AFFILIATE_INVITE_STORAGE_KEY = 'mcom_affiliate_business_invite';
export const AFFILIATE_INVITE_QUERY_KEYS = ['affiliateInvite', 'affiliate_invite', 'invite'] as const;

const CODE_PATTERN = /^[A-Za-z0-9]{6,12}$/;
const TRACKING_PATTERN = /^[A-Za-z0-9]{6,40}$/;

export function normalizeReferralCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  return CODE_PATTERN.test(normalized) ? normalized : null;
}

export function normalizeAffiliateTrackingCode(
  code: string | null | undefined,
): string | null {
  if (!code) return null;
  const trimmed = code.trim();
  return TRACKING_PATTERN.test(trimmed) ? trimmed : null;
}

export function getAffiliateTrackingCodeFromSearchParams(
  searchParams: URLSearchParams,
): string | null {
  for (const key of LAF_QUERY_KEYS) {
    const normalized = normalizeAffiliateTrackingCode(searchParams.get(key));
    if (normalized) return normalized;
  }
  return null;
}

export function persistAffiliateTrackingCode(
  code: string | null | undefined,
): void {
  try {
    if (typeof window === 'undefined') return;
    const normalized = normalizeAffiliateTrackingCode(code);
    if (normalized) {
      localStorage.setItem(LAF_STORAGE_KEY, normalized);
    }
  } catch {
    // Storage unavailable — attribution is best-effort.
  }
}

export function getStoredAffiliateTrackingCode(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return normalizeAffiliateTrackingCode(localStorage.getItem(LAF_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearStoredAffiliateTrackingCode(): void {
  try {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(LAF_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getReferralCodeFromSearchParams(
  searchParams: URLSearchParams,
): string | null {
  for (const key of REFERRAL_QUERY_KEYS) {
    const normalized = normalizeReferralCode(searchParams.get(key));
    if (normalized) return normalized;
  }
  return null;
}

export function persistReferralCode(code: string | null | undefined): void {
  try {
    if (typeof window === 'undefined') return;
    const normalized = normalizeReferralCode(code);
    if (normalized) {
      localStorage.setItem(REFERRAL_STORAGE_KEY, normalized);
    }
  } catch {
    // Storage unavailable (private mode) — referral attribution is best-effort.
  }
}

/**
 * Persist `?ref=` and any local-affiliate `?laf=` tracking code from the
 * current URL search params. Returns the referral code (if any).
 */
export function persistReferralCodeFromSearchParams(
  searchParams: URLSearchParams,
): string | null {
  const code = getReferralCodeFromSearchParams(searchParams);
  persistReferralCode(code);
  persistAffiliateTrackingCode(
    getAffiliateTrackingCodeFromSearchParams(searchParams),
  );
  return code;
}

export function getStoredReferralCode(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return normalizeReferralCode(localStorage.getItem(REFERRAL_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearStoredReferralCode(): void {
  try {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(REFERRAL_STORAGE_KEY);
    localStorage.removeItem(LAF_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Merge the stored referral code and local-affiliate tracking code into a
 * register payload (payload wins when it already carries the field).
 */
export function withReferralCode<T extends Record<string, any>>(
  payload: T,
): T & { referredByCode?: string; localAffiliateTrackingCode?: string } {
  let next: Record<string, any> = payload;
  if (!next.referredByCode) {
    const stored = getStoredReferralCode();
    if (stored) next = { ...next, referredByCode: stored };
  }
  if (!next.localAffiliateTrackingCode) {
    const tracking = getStoredAffiliateTrackingCode();
    if (tracking) next = { ...next, localAffiliateTrackingCode: tracking };
  }
  return next as T & {
    referredByCode?: string;
    localAffiliateTrackingCode?: string;
  };
}

export function buildReferralLink(code: string | null | undefined): string | null {
  if (!code) return null;
  if (typeof window === 'undefined') return `/register?ref=${code}`;
  return `${window.location.origin}/register?ref=${code}`;
}

// ── Tracked affiliate business invitations ────────────────────────────────

export function getAffiliateInviteFromSearchParams(
  searchParams: URLSearchParams,
): string | null {
  for (const key of AFFILIATE_INVITE_QUERY_KEYS) {
    const value = searchParams.get(key)?.trim();
    if (value) return value;
  }
  return null;
}

export function persistAffiliateInvite(token: string | null | undefined): void {
  try {
    if (typeof window === 'undefined') return;
    const value = token?.trim();
    if (value) {
      localStorage.setItem(AFFILIATE_INVITE_STORAGE_KEY, value);
    }
  } catch {
    // Storage unavailable — attribution is best-effort on the client; the
    // backend still validates the token when it is present in the URL.
  }
}

export function persistAffiliateInviteFromSearchParams(
  searchParams: URLSearchParams,
): string | null {
  const token = getAffiliateInviteFromSearchParams(searchParams);
  persistAffiliateInvite(token);
  return token;
}

export function getStoredAffiliateInvite(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(AFFILIATE_INVITE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearStoredAffiliateInvite(): void {
  try {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(AFFILIATE_INVITE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Merge the stored invitation into a registration payload. */
export function withAffiliateInvite<T extends Record<string, any>>(
  payload: T,
): T & { affiliateInvite?: string } {
  if (payload.affiliateInvite) return payload;
  const stored = getStoredAffiliateInvite();
  return stored ? { ...payload, affiliateInvite: stored } : payload;
}
