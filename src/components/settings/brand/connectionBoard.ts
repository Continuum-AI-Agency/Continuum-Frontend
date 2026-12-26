// The brand's connections, one row per platform the owner cares about: what is connected, which
// accounts or pages, when the data last arrived, and — when something is wrong — the one problem
// and the one fix. Pure: the summary, the connection lights, the caller's own connections, the
// sync times and the sales sources arrive as arguments, so the Settings board and its test agree.
//
// What is never invented: a sync time (an account whose refresh time the caller cannot read shows
// when it was linked, never "now"); a problem (a platform is only flagged on a stored status that
// says it broke, a light that says its permission expired, or a missing link).

import type { CapiSource, LiveConnectionLight } from '@continuum/contracts';
import type { PlatformKey } from '@/components/onboarding/platforms';
import type {
  BrandIntegrationAccountSummary,
  BrandIntegrationSummary,
} from '@/lib/integrations/brandProfile';
import type { OwnedConnection } from '@/lib/integrations/ownedConnections';

export type BoardRowId =
  | 'metaAds'
  | 'facebookPage'
  | 'instagram'
  | 'googleAds'
  | 'tiktok'
  | 'googleAnalytics'
  | 'crm'
  | Exclude<PlatformKey, 'facebook' | 'instagram' | 'googleAds' | 'tiktok' | 'googleAnalytics'>;

export type BoardStatus = 'connected' | 'attention' | 'off' | 'loading';

export type BoardProblem =
  | 'not_linked'
  | 'token_expired'
  | 'account_broken'
  | 'crm_none'
  | 'crm_paused'
  | 'crm_silent'
  | 'crm_unreadable';

/** One fix per problem. `assign` opens the brand's account picker (which also connects/reconnects). */
export type BoardFix = 'connect' | 'reconnect' | 'choose' | 'crm_setup' | 'crm_review';

export type BoardAccount = {
  id: string;
  name: string;
  /** The platform's own id for the account, which tells two accounts with one name apart. */
  externalId: string | null;
  /** The teammate whose connection this account comes through; null when it is the caller's. */
  viaUserId: string | null;
  /** A TikTok advertiser, listed next to the TikTok profile. */
  isAds: boolean;
  broken: boolean;
};

export type BoardRow = {
  id: BoardRowId;
  status: BoardStatus;
  accounts: BoardAccount[];
  /** When data last arrived (a refresh of the account, or a sales event). */
  lastSyncAt: string | null;
  /** When the newest account was linked: shown only when no sync time is readable. */
  linkedAt: string | null;
  problem: BoardProblem | null;
  brokenCount: number;
  fix: BoardFix | null;
};

/** The rows always shown, in this order, connected or not. */
export const CORE_ROWS = [
  'metaAds',
  'facebookPage',
  'instagram',
  'googleAds',
  'tiktok',
  'googleAnalytics',
  'crm',
] as const satisfies readonly BoardRowId[];

/** Further platforms, shown only when the brand has an account on them. */
const EXTRA_ROWS = [
  'youtube',
  'linkedin',
  'x',
  'threads',
  'amazonAds',
  'dv360',
  'openai',
] as const satisfies readonly BoardRowId[];

/** The account picker's platform for a row: Meta's two rows share one, sales sources have none. */
export function pickerPlatform(id: BoardRowId): PlatformKey | null {
  if (id === 'crm') return null;
  return id === 'metaAds' || id === 'facebookPage' ? 'facebook' : id;
}

/** integration_health_check's platform for each row (the lights' `platform`). */
const LIGHT_OF: Partial<Record<BoardRowId, string>> = {
  metaAds: 'meta_ads',
  facebookPage: 'facebook',
  instagram: 'instagram',
  googleAds: 'google_ads',
  tiktok: 'tiktok',
  googleAnalytics: 'google',
  youtube: 'youtube',
  linkedin: 'linkedin',
  x: 'x',
};

const META_AD_TYPES = new Set(['meta_ad_account']);

const isActive = (status: string | null | undefined) =>
  !status || status.toLowerCase() === 'active' || status.toLowerCase() === 'connected';

type Tagged = BrandIntegrationAccountSummary & { isAds?: boolean };

function accountsOf(id: BoardRowId, summary: BrandIntegrationSummary | null | undefined): Tagged[] {
  if (!summary) return [];
  switch (id) {
    case 'metaAds':
      return (summary.facebook?.accounts ?? []).filter((a) =>
        META_AD_TYPES.has((a.type ?? '').trim().toLowerCase()),
      );
    case 'facebookPage':
      return (summary.facebook?.accounts ?? []).filter(
        (a) => !META_AD_TYPES.has((a.type ?? '').trim().toLowerCase()),
      );
    case 'tiktok':
      return [
        ...(summary.tiktok?.accounts ?? []),
        ...(summary.tiktokAds?.accounts ?? []).map((a) => ({ ...a, isAds: true })),
      ];
    case 'crm':
      return [];
    default:
      return summary[id as PlatformKey]?.accounts ?? [];
  }
}

const newest = (values: Array<string | null | undefined>): string | null =>
  values.reduce<string | null>((best, value) => {
    if (!value || Number.isNaN(Date.parse(value))) return best;
    return !best || Date.parse(value) > Date.parse(best) ? value : best;
  }, null);

export type BoardInput = {
  summary: BrandIntegrationSummary | null | undefined;
  currentUserId: string;
  /** integration_health_check lights; absent when the read is not available for this brand. */
  lights?: readonly LiveConnectionLight[] | null;
  ownedConnections?: readonly Pick<OwnedConnection, 'id' | 'status'>[];
  /** integration account id → when it was last refreshed (only the caller's own are readable). */
  syncTimes?: Readonly<Record<string, string>>;
  /** Sales sources (CRM / sheet webhooks): `undefined` while loading, `null` when unreadable. */
  salesSources?: readonly Pick<CapiSource, 'id' | 'name' | 'enabled' | 'lastReceivedAt'>[] | null;
};

function platformRow(id: BoardRowId, input: BoardInput): BoardRow {
  const raw = accountsOf(id, input.summary);
  const ownStatus = new Map((input.ownedConnections ?? []).map((c) => [c.id, c.status]));
  const accounts: BoardAccount[] = raw.map((a) => {
    const viaOwn = ownStatus.has(a.providerIntegrationId);
    const connectionDead = viaOwn && !isActive(ownStatus.get(a.providerIntegrationId) ?? null);
    return {
      id: a.integrationAccountId,
      name: a.name || a.alias || a.externalAccountId || '—',
      externalId: a.externalAccountId,
      viaUserId:
        a.ownerUserId && a.ownerUserId !== input.currentUserId ? a.ownerUserId : null,
      isAds: Boolean(a.isAds),
      broken: !isActive(a.status) || connectionDead,
    };
  });
  const lastSyncAt = newest(raw.map((a) => input.syncTimes?.[a.integrationAccountId]));
  const linkedAt = newest(raw.map((a) => a.linkedAt));
  const lightPlatform = LIGHT_OF[id];
  const light = lightPlatform
    ? input.lights?.find((l) => l.platform === lightPlatform)
    : undefined;
  const brokenCount = accounts.filter((a) => a.broken).length;

  const base = { id, accounts, lastSyncAt, linkedAt, brokenCount };
  if (accounts.length === 0)
    return { ...base, status: 'off', problem: 'not_linked', fix: 'connect' };
  if (light?.status === 'token_expired')
    return { ...base, status: 'attention', problem: 'token_expired', fix: 'reconnect' };
  if (brokenCount > 0)
    return { ...base, status: 'attention', problem: 'account_broken', fix: 'reconnect' };
  return { ...base, status: 'connected', problem: null, fix: null };
}

function crmRow(input: BoardInput): BoardRow {
  const base = { id: 'crm' as const, linkedAt: null, brokenCount: 0 };
  const sources = input.salesSources;
  if (sources === undefined)
    return { ...base, status: 'loading', accounts: [], lastSyncAt: null, problem: null, fix: null };
  if (sources === null)
    return {
      ...base,
      status: 'off',
      accounts: [],
      lastSyncAt: null,
      problem: 'crm_unreadable',
      fix: 'crm_review',
    };
  const accounts: BoardAccount[] = sources.map((s) => ({
    id: s.id,
    name: s.name,
    externalId: null,
    viaUserId: null,
    isAds: false,
    broken: !s.enabled,
  }));
  const lastSyncAt = newest(sources.map((s) => s.lastReceivedAt));
  const withSync = { ...base, accounts, lastSyncAt };
  if (sources.length === 0)
    return { ...withSync, status: 'off', problem: 'crm_none', fix: 'crm_setup' };
  if (!sources.some((s) => s.enabled))
    return { ...withSync, status: 'attention', problem: 'crm_paused', fix: 'crm_review' };
  if (!lastSyncAt)
    return { ...withSync, status: 'attention', problem: 'crm_silent', fix: 'crm_review' };
  return { ...withSync, status: 'connected', problem: null, fix: null };
}

export function buildConnectionBoard(input: BoardInput): BoardRow[] {
  const core = CORE_ROWS.map((id) => (id === 'crm' ? crmRow(input) : platformRow(id, input)));
  const extra = EXTRA_ROWS.filter((id) => accountsOf(id, input.summary).length > 0).map((id) =>
    platformRow(id, input),
  );
  return [...core, ...extra];
}

/**
 * The accounts a row lists while it is folded. Broken accounts come first, so folding a long list
 * never hides the one that needs attention.
 */
export function listedAccounts(
  accounts: readonly BoardAccount[],
  expanded: boolean,
  limit: number,
): BoardAccount[] {
  const ordered = [...accounts].sort((a, b) => Number(b.broken) - Number(a.broken));
  return expanded ? ordered : ordered.slice(0, limit);
}

export function boardCounts(rows: readonly BoardRow[]) {
  return {
    connected: rows.filter((r) => r.status === 'connected').length,
    attention: rows.filter((r) => r.status === 'attention').length,
    off: rows.filter((r) => r.status === 'off').length,
  };
}
