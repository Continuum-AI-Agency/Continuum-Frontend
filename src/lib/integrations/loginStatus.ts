// A login (`brand_profiles.user_integrations` row) is "live" unless its status says the provider
// will refuse it. The reconnect subset is the one a fresh sign-in fixes; `error`, `revoked` and
// `disconnected` are dead too but are not something a reconnect banner should promise to repair.

const RECONNECT_STATUSES: ReadonlySet<string> = new Set([
  'needs_reauth',
  'expired',
  'token_expired',
]);

const DEAD_STATUSES: ReadonlySet<string> = new Set([
  ...RECONNECT_STATUSES,
  'error',
  'revoked',
  'disconnected',
]);

const normalize = (status: string | null | undefined): string =>
  (status ?? '').trim().toLowerCase();

/** Whether the provider still accepts this login. An unknown or missing status counts as live. */
export function isLiveLoginStatus(status: string | null | undefined): boolean {
  return !DEAD_STATUSES.has(normalize(status));
}

/** Whether the provider rejected this login's token, so a fresh sign-in is the fix. */
export function needsReconnectStatus(status: string | null | undefined): boolean {
  return RECONNECT_STATUSES.has(normalize(status));
}
