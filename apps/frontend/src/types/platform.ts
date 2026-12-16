import type { SsoClientListItem } from '../services/admin/types';

/**
 * Shape returned by `GET /apps` — active platforms registered from the admin
 * Console (backed by the `sso_clients` table). Re-uses the console list type so
 * the public catalogue and the dashboard product directory stay in sync.
 */
export type RegisteredPlatform = SsoClientListItem;
