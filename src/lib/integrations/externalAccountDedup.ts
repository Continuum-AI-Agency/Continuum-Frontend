// One external account (an Instagram account, a Page, a YouTube channel) reached through two
// logins arrives as two synced rows: same `type` + external id, different row id. A picker must
// list it once. The row kept is the one behind the login most likely to work:
//   live and already linked to the brand > live, newest login > linked > newest login > first seen.
// "Linked" comes before "newest" among live logins so opening the picker never silently re-points
// a working link; a link through a dead login loses to a live one, so saving repairs it.

import type { UserIntegrationAssetRow } from '@/lib/api/integrations';
import type { AlternateAccess } from '@/lib/schemas/integrations';
import { isLiveLoginStatus } from './loginStatus';

export type ExternalAccountCandidate = {
  id: string;
  type: string | null;
  externalId: string | null;
  /** Status of the login (`user_integrations.status`) the row was synced through. */
  loginStatus: string | null;
  /** When that login was connected (ISO). */
  loginConnectedAt: string | null;
};

export type CollapsedExternalAccount<T> = {
  /** The row to show and to link. */
  primary: T;
  /** Every row for the account, primary first. */
  members: T[];
};

export function externalAccountKey(type: string | null, externalId: string | null): string | null {
  return type && externalId ? `${type}:${externalId}` : null;
}

function connectedAtMs(candidate: ExternalAccountCandidate): number {
  const ms = candidate.loginConnectedAt ? Date.parse(candidate.loginConnectedAt) : Number.NaN;
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
}

function preferenceRank(candidate: ExternalAccountCandidate, linkedIds: ReadonlySet<string>) {
  const live = isLiveLoginStatus(candidate.loginStatus);
  const linked = linkedIds.has(candidate.id);
  if (live && linked) return 0;
  if (live) return 1;
  if (linked) return 2;
  return 3;
}

/** Whether `a` should be shown instead of `b`. Ties keep the row seen first. */
function isPreferred(
  a: ExternalAccountCandidate,
  b: ExternalAccountCandidate,
  linkedIds: ReadonlySet<string>,
): boolean {
  const rankA = preferenceRank(a, linkedIds);
  const rankB = preferenceRank(b, linkedIds);
  if (rankA !== rankB) return rankA < rankB;
  return connectedAtMs(a) > connectedAtMs(b);
}

/**
 * Groups rows by external account and picks the row to show for each. Rows without a type or
 * external id cannot be matched and stay on their own. Groups keep the order their first row had.
 */
export function collapseByExternalAccount<T>(
  rows: readonly T[],
  describe: (row: T) => ExternalAccountCandidate,
  linkedIds: ReadonlySet<string> = new Set(),
): CollapsedExternalAccount<T>[] {
  const groups: T[][] = [];
  const groupByKey = new Map<string, T[]>();
  for (const row of rows) {
    const { type, externalId } = describe(row);
    const key = externalAccountKey(type, externalId);
    const existing = key ? groupByKey.get(key) : undefined;
    if (existing) {
      existing.push(row);
      continue;
    }
    const group = [row];
    groups.push(group);
    if (key) groupByKey.set(key, group);
  }

  return groups.map((members) => {
    const primary = members.reduce((best, row) =>
      isPreferred(describe(row), describe(best), linkedIds) ? row : best,
    );
    return { primary, members: [primary, ...members.filter((row) => row !== primary)] };
  });
}

export function describeUserIntegrationAsset(
  row: UserIntegrationAssetRow,
): ExternalAccountCandidate {
  return {
    id: row.id,
    type: row.type,
    externalId: row.external_account_id,
    loginStatus: row.login_status ?? null,
    loginConnectedAt: row.login_connected_at ?? null,
  };
}

/** The other logins that reach a collapsed account, in the `also_accessible_via` shape. */
export function alternateAccessOf(
  collapsed: CollapsedExternalAccount<UserIntegrationAssetRow>,
): AlternateAccess[] {
  return collapsed.members.slice(1).map((row) => ({
    integration_id: row.integration_id,
    integration_account_id: row.id,
    role: row.role,
  }));
}

/**
 * The caller's synced rows with each external account once. Meta ad accounts are left alone: the
 * pickers already collapse those by ad-account id keeping the highest-privilege login (#155).
 */
export function collapseUserIntegrationAssets(
  rows: readonly UserIntegrationAssetRow[],
  linkedIds: ReadonlySet<string> = new Set(),
): CollapsedExternalAccount<UserIntegrationAssetRow>[] {
  const adAccounts = rows.filter((row) => row.type === 'meta_ad_account');
  const others = rows.filter((row) => row.type !== 'meta_ad_account');
  return [
    ...collapseByExternalAccount(others, describeUserIntegrationAsset, linkedIds),
    ...adAccounts.map((row) => ({ primary: row, members: [row] })),
  ];
}
