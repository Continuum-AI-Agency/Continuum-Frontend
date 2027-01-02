'use client';

// The two account choices the Organic chat sends with every turn, kept apart on purpose:
//   Contexto   (`platformAccountIds`) — accounts the agent may READ for analysis. Never a target.
//   Publicar en (`postingAccountIds`) — the explicit destination per platform. Only these are
//              ever placed or published to, and only when they resolve to a usable account.
// Changing one never moves the other: that is how a "research this competitor-ish account"
// choice used to become the account a post went out as.
//
// Every id is resolved against the brand's own publish-account candidates (React Query, keyed per
// brand), so a stale, foreign or expired id is a named state instead of a silent target. Choices
// persist per brand in localStorage as a convenience only; the Backend re-checks every write.

import {
  findStampedCandidate,
  type OrganicAccountScope as OrganicAccountScopeRequest,
  type OrganicDestinationBlockReason,
  organicAccountScopeSchema,
  PUBLISH_PLATFORM_LABELS,
  PUBLISH_PLATFORM_ORDER,
  type PublishPlatform,
  publishPlatformSchema,
} from '@continuum/contracts';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { z } from 'zod';
import { defaultPublishAccount } from '@/lib/organic/publish-utils';
import {
  accountName,
  type PublishAccount,
  usePublishAccountsState,
} from '@/lib/organic/publishTargets';

export type PlatformAccountMap = Partial<Record<PublishPlatform, string>>;

/** Why a destination cannot be placed or published to — the Backend's own reasons. */
export type DestinationIssue = OrganicDestinationBlockReason;

export type ResolvedDestination =
  | { platform: PublishPlatform; status: 'ready'; account: PublishAccount; label: string }
  | { platform: PublishPlatform; status: 'reconnect'; account: PublishAccount; label: string }
  | { platform: PublishPlatform; status: 'not_reviewed' }
  | { platform: PublishPlatform; status: 'missing' }
  | { platform: PublishPlatform; status: 'ambiguous'; candidates: number };

export type ResolvedContextAccount = {
  platform: PublishPlatform;
  account: PublishAccount;
  label: string;
};

export type { OrganicAccountScopeRequest };

const ISSUE_ORDER: readonly DestinationIssue[] = [
  'reconnect',
  'not_reviewed',
  'ambiguous',
  'missing',
];

function candidatesFor(accounts: readonly PublishAccount[], platform: PublishPlatform) {
  return accounts.filter((account) => account.platform === platform);
}

/**
 * Resolve one platform's destination. A stamp only counts when it names a candidate of THIS
 * platform on THIS brand (an alias of one is that candidate); anything else is `not_reviewed`:
 * the account it named is gone or belongs elsewhere, so it has to be chosen again.
 * No stamp is `ambiguous` when the brand has several accounts there, else `missing`.
 */
export function resolveDestination(
  accounts: readonly PublishAccount[],
  platform: PublishPlatform,
  stampedId: string | null | undefined,
): ResolvedDestination {
  const candidates = candidatesFor(accounts, platform);
  if (!stampedId) {
    return candidates.length > 1
      ? { platform, status: 'ambiguous', candidates: candidates.length }
      : { platform, status: 'missing' };
  }
  const found = findStampedCandidate(candidates, stampedId);
  if (!found) return { platform, status: 'not_reviewed' };
  const label = accountName(found.candidate);
  return found.needsReauth
    ? { platform, status: 'reconnect', account: found.candidate, label }
    : { platform, status: 'ready', account: found.candidate, label };
}

/** Every chosen destination, in platform order. An empty choice is one `missing` row. */
export function resolveDestinations(
  accounts: readonly PublishAccount[],
  posting: PlatformAccountMap,
): ResolvedDestination[] {
  return PUBLISH_PLATFORM_ORDER.filter((platform) => platform in posting).map((platform) =>
    resolveDestination(accounts, platform, posting[platform]),
  );
}

/** The most serious reason the chosen destinations block placing, or null when all are ready. */
export function destinationIssue(
  resolved: readonly ResolvedDestination[],
): DestinationIssue | null {
  if (resolved.length === 0) return 'missing';
  for (const issue of ISSUE_ORDER) {
    if (resolved.some((row) => row.status === issue)) return issue;
  }
  return null;
}

/** Context accounts that still resolve on this brand; anything else is dropped, never guessed. */
export function resolveContextAccounts(
  accounts: readonly PublishAccount[],
  context: PlatformAccountMap,
): ResolvedContextAccount[] {
  const rows: ResolvedContextAccount[] = [];
  for (const platform of PUBLISH_PLATFORM_ORDER) {
    const id = context[platform];
    if (!id) continue;
    const found = findStampedCandidate(candidatesFor(accounts, platform), id);
    if (found)
      rows.push({ platform, account: found.candidate, label: accountName(found.candidate) });
  }
  return rows;
}

/** "@acme · Instagram": how the agent names an account, never by its id. */
export function accountScopeLabel(platform: PublishPlatform, label: string): string {
  const oneLine = label.replace(/\p{Cc}+/gu, ' ').trim();
  return `${oneLine} · ${PUBLISH_PLATFORM_LABELS[platform]}`.slice(0, 80).trim();
}

/**
 * The request's account fields, parsed through the shared schema. Destinations that are not
 * `ready` are never sent as targets; `postingAccountIds` is always present, `{}` meaning none.
 */
export function buildAccountScopeRequest(
  context: readonly ResolvedContextAccount[],
  destinations: readonly ResolvedDestination[],
): OrganicAccountScopeRequest {
  const platformAccountIds: PlatformAccountMap = {};
  const postingAccountIds: PlatformAccountMap = {};
  const accountLabels: Record<string, string> = {};
  for (const row of context) {
    platformAccountIds[row.platform] = row.account.id;
    accountLabels[row.account.id] = accountScopeLabel(row.platform, row.label);
  }
  for (const row of destinations) {
    if (row.status !== 'ready') continue;
    postingAccountIds[row.platform] = row.account.id;
    accountLabels[row.account.id] = accountScopeLabel(row.platform, row.label);
  }
  return organicAccountScopeSchema.parse({ platformAccountIds, postingAccountIds, accountLabels });
}

/**
 * The context the panel starts with when this brand has nothing saved: the accounts the page
 * already resolved, else each platform's usable default. Analysis only, so a default is safe here
 * — unlike destinations, which always start empty and must be chosen.
 */
export function seedContextAccounts(
  accounts: readonly PublishAccount[],
  pageAccountIds: Readonly<Record<string, string>>,
): PlatformAccountMap {
  const seeded: PlatformAccountMap = {};
  for (const platform of PUBLISH_PLATFORM_ORDER) {
    const pageId = pageAccountIds[platform];
    const fromPage = pageId
      ? findStampedCandidate(candidatesFor(accounts, platform), pageId)
      : null;
    const id = fromPage?.candidate.id ?? defaultPublishAccount(accounts, platform)?.id;
    if (id) seeded[platform] = id;
  }
  return seeded;
}

// ---- persistence: one entry per brand, validated on read, never trusted as a target ----

const STORAGE_PREFIX = 'continuum:organic:account-scope:v1:';
const storedMapSchema = z.partialRecord(publishPlatformSchema, z.string().min(1));
const storedScopeSchema = z
  .object({ platformAccountIds: storedMapSchema, postingAccountIds: storedMapSchema })
  .strict();

export type StoredAccountScope = z.infer<typeof storedScopeSchema>;

export const accountScopeStorageKey = (brandId: string) => `${STORAGE_PREFIX}${brandId}`;

export function readStoredAccountScope(brandId: string): StoredAccountScope | null {
  try {
    const raw = window.localStorage.getItem(accountScopeStorageKey(brandId));
    if (!raw) return null;
    const parsed = storedScopeSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeStoredAccountScope(brandId: string, scope: StoredAccountScope): void {
  try {
    window.localStorage.setItem(accountScopeStorageKey(brandId), JSON.stringify(scope));
  } catch {
    // Storage full or blocked: the choice still holds for this session.
  }
}

// ---- one store per brand, shared by the composer and every proposal card ----
// An external store rather than component state, so the approval preview reads the very choice
// the composer shows (Planner open or closed), and another tab's change arrives via `storage`.

const listeners = new Set<() => void>();
const snapshots = new Map<string, StoredAccountScope | null>();

function notify() {
  for (const listener of listeners) listener();
}

function storedSnapshot(brandId: string): StoredAccountScope | null {
  if (!snapshots.has(brandId)) snapshots.set(brandId, readStoredAccountScope(brandId));
  return snapshots.get(brandId) ?? null;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (!event.key?.startsWith(STORAGE_PREFIX)) return;
    snapshots.delete(event.key.slice(STORAGE_PREFIX.length));
    notify();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Save `brandId`'s choice and tell every reader. Never touches another brand's entry. */
export function saveAccountScope(brandId: string, scope: StoredAccountScope): void {
  snapshots.set(brandId, scope);
  writeStoredAccountScope(brandId, scope);
  notify();
}

/**
 * A Planner dialog's own account choice, made the brand's "Publish to": it is as explicit as one
 * made in the composer, and without it the server refuses every post the dialog asked for.
 * Networks the dialog did not name keep their choice; research context is not moved.
 */
export function choosePostingAccounts(
  brandId: string,
  chosen: PlatformAccountMap,
  accounts: readonly PublishAccount[],
  pageAccountIds: Readonly<Record<string, string>> = {},
): void {
  const stored = storedSnapshot(brandId);
  saveAccountScope(brandId, {
    platformAccountIds: stored?.platformAccountIds ?? seedContextAccounts(accounts, pageAccountIds),
    postingAccountIds: { ...stored?.postingAccountIds, ...chosen },
  });
}

/**
 * The account each network opens on in a Planner dialog: the one already chosen in "Publish to"
 * while it can take a post, else `fallback`. Confirming saves what the dialog shows, so without
 * this a dialog nobody changed would replace the person's own choice.
 */
export function preferChosenAccounts(
  accounts: readonly PublishAccount[],
  posting: PlatformAccountMap,
  fallback: Partial<Record<string, string>> = {},
): Partial<Record<string, string>> {
  const preferred = { ...fallback };
  for (const chosen of resolveDestinations(accounts, posting))
    if (chosen.status === 'ready') preferred[chosen.platform] = chosen.account.id;
  return preferred;
}

/** Test seam: forget cached snapshots so the next read goes back to storage. */
export function resetAccountScopeStore(): void {
  snapshots.clear();
}

/** The saved choice for `brandId`, or null when the brand has none (or before hydration). */
export function useStoredAccountScope(brandId: string): StoredAccountScope | null {
  return useSyncExternalStore(
    subscribe,
    () => storedSnapshot(brandId),
    () => null,
  );
}

// ---- the hook ----

export type OrganicAccountScope = {
  accounts: PublishAccount[];
  accountsLoading: boolean;
  retryAccounts?: () => void;
  /** Platforms this brand can post to, in display order. */
  platforms: PublishPlatform[];
  context: ResolvedContextAccount[];
  destinations: ResolvedDestination[];
  /** Null when every chosen destination is ready; else the most serious reason it is not. */
  issue: DestinationIssue | null;
  request: OrganicAccountScopeRequest;
  setContextAccount: (platform: PublishPlatform, accountId: string | null) => void;
  setDestination: (platform: PublishPlatform, accountId: string | null) => void;
};

const NO_POSTING: PlatformAccountMap = {};

/**
 * The panel's account scope for `brandId`. Everything is keyed by brand: switching brands reads
 * that brand's saved choice (or its seed) and never carries the previous brand's ids across.
 */
export function useOrganicAccountScope(
  brandId: string,
  pageAccountIds: Readonly<Record<string, string>>,
): OrganicAccountScope {
  const { accounts, isLoading, retryAccounts } = usePublishAccountsState(brandId);
  const stored = useStoredAccountScope(brandId);
  const posting = stored?.postingAccountIds ?? NO_POSTING;

  const contextMap = useMemo(
    () => stored?.platformAccountIds ?? seedContextAccounts(accounts, pageAccountIds),
    [stored, accounts, pageAccountIds],
  );
  const context = useMemo(
    () => resolveContextAccounts(accounts, contextMap),
    [accounts, contextMap],
  );
  const destinations = useMemo(() => resolveDestinations(accounts, posting), [accounts, posting]);
  const request = useMemo(
    () => buildAccountScopeRequest(context, destinations),
    [context, destinations],
  );
  const platforms = useMemo(
    () => PUBLISH_PLATFORM_ORDER.filter((platform) => candidatesFor(accounts, platform).length > 0),
    [accounts],
  );

  const setContextAccount = useCallback(
    (platform: PublishPlatform, accountId: string | null) =>
      saveAccountScope(brandId, {
        platformAccountIds: withEntry(contextMap, platform, accountId),
        postingAccountIds: posting,
      }),
    [brandId, contextMap, posting],
  );
  const setDestination = useCallback(
    (platform: PublishPlatform, accountId: string | null) =>
      saveAccountScope(brandId, {
        platformAccountIds: contextMap,
        postingAccountIds: withEntry(posting, platform, accountId),
      }),
    [brandId, contextMap, posting],
  );

  return {
    accounts,
    accountsLoading: isLoading,
    retryAccounts,
    platforms,
    context,
    destinations,
    issue: destinationIssue(destinations),
    request,
    setContextAccount,
    setDestination,
  };
}

function withEntry(
  map: PlatformAccountMap,
  platform: PublishPlatform,
  accountId: string | null,
): PlatformAccountMap {
  const next = { ...map };
  if (accountId) next[platform] = accountId;
  else delete next[platform];
  return next;
}
