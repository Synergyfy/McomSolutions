/**
 * Small localStorage-backed cache for public, read-mostly landing-page data
 * (membership plans and registered platforms). It lets repeat visits render
 * instantly and avoid hitting the API/database again until the cache is stale.
 */
const CACHE_PREFIX = 'mcom_public_cache:';

export const PUBLIC_CACHE_KEYS = {
  pricingPlans: 'pricing-plans',
  ecosystemApps: 'ecosystem-apps-v2',
} as const;

/** How long the browser treats cached catalogue data as fresh. */
export const PUBLIC_CACHE_TTL_MS = 10 * 60 * 1000;

interface CacheEnvelope<T> {
  data: T;
  updatedAt: number;
}

export interface PublicCacheSnapshot<T> {
  data: T;
  updatedAt: number;
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function storageKey(key: string): string {
  return `${CACHE_PREFIX}${key}`;
}

export function readPublicCache<T>(key: string): PublicCacheSnapshot<T> | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(storageKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !('data' in parsed) ||
      typeof parsed.updatedAt !== 'number'
    ) {
      return null;
    }
    return { data: parsed.data, updatedAt: parsed.updatedAt };
  } catch {
    return null;
  }
}

export function writePublicCache<T>(key: string, data: T): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const envelope: CacheEnvelope<T> = { data, updatedAt: Date.now() };
    storage.setItem(storageKey(key), JSON.stringify(envelope));
  } catch {
    // Storage quota/private-mode failures are non-fatal; the network fetch still works.
  }
}

export function clearPublicCache(key: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(storageKey(key));
  } catch {
    // ignore
  }
}
