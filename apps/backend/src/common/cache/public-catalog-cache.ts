import type { RedisService } from '../../redis/redis.service';

/** Shared cache keys/TTLs for public landing-page catalogue endpoints. */
export const PUBLIC_PLANS_CACHE_KEY = 'public:catalog:pricing-plans:v1';
export const PUBLIC_APPS_CACHE_KEY = 'public:catalog:apps:v2';

/** Public catalogue changes infrequently — cache aggressively on the server. */
export const PUBLIC_PLANS_CACHE_TTL_SECONDS = 300;
export const PUBLIC_APPS_CACHE_TTL_SECONDS = 300;

/** Allow browsers a short cache and CDNs/proxies a longer stale-while-revalidate window. */
export const PUBLIC_CATALOG_CACHE_CONTROL =
  'public, max-age=60, s-maxage=300, stale-while-revalidate=600';

/**
 * Clears the public catalogue caches after admin writes so changes appear
 * immediately instead of waiting for the TTL to expire.
 */
export async function invalidatePublicCatalogCache(
  redis: RedisService | undefined,
  keys: { plans?: boolean; apps?: boolean } = { plans: true, apps: true },
): Promise<void> {
  if (!redis) return;
  const deletes: Promise<void>[] = [];
  if (keys.plans) deletes.push(redis.del(PUBLIC_PLANS_CACHE_KEY));
  if (keys.apps) deletes.push(redis.del(PUBLIC_APPS_CACHE_KEY));
  await Promise.all(deletes);
}
