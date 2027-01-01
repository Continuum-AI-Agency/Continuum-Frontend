import type { GoogleConversionsAccess } from '@continuum/contracts';

/** What the reconnect banner needs; null when the brand has nothing to reconnect for conversions. */
export type GoogleConversionsNotice = {
  reason: 'scope_missing' | 'login_expired';
  ownedByViewer: boolean;
  heldBack: number;
};

/**
 * The banner shows only when reconnecting fixes it: the brand sends a stage to Google, the login
 * that reaches its account lacks the Data Manager permission (or Google stopped accepting it),
 * and Continuum asks Google for that permission. Every other state stays silent: `not_requested`
 * (reconnecting could not add it yet), `unknown` (the first send finds out), `no_connection`
 * (the conversions setup names that step), `ready` and `off`.
 */
export function googleConversionsNoticeOf(
  access: GoogleConversionsAccess | null,
): GoogleConversionsNotice | null {
  if (access?.state !== 'reconnect' || !access.reason) return null;
  return {
    reason: access.reason,
    ownedByViewer: access.connection?.ownedByViewer ?? false,
    heldBack: access.heldBack,
  };
}
