'use client';

import type {
  CreativeOutputManifest,
  CycleItemRow,
  OptimizerAction,
  PlatformId,
  PortfolioConfig,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';

type ScaleCopy = ReturnType<typeof useTranslations<'scale'>>;

// Data layer for the Paid Media Optimizer surface. Every authenticated RPC and
// Edge read is owned by React Query: the cache has deliberate freshness windows,
// errors remain visible, and mutations invalidate the same query keys. There is
// no second client cache, so account/brand changes cannot show stale optimizer
// data from a previous workspace.

import {
  type AccountCandidate,
  type AccountEnrollment,
  AccountEnrollmentSchema,
  type ActionFamily,
  type ActionRevertRequest,
  type ActionRevertResponse,
  ActionRevertResponseSchema,
  type AdAccount,
  AdAccountSchema,
  type AdDailyTrend,
  AdDailyTrendsResponseSchema,
  type AdSetSnapshot,
  type AdsetAd,
  AdsetAdsResponseSchema,
  type AdsetCreativeWinRateRow,
  type AdsetTargeting,
  type ApplyAdsetStatusRequest,
  type ApplyAdsetStatusResponse,
  ApplyAdsetStatusResponseSchema,
  type ApplyRevertRequest,
  type ApplyRevertResponse,
  ApplyRevertResponseSchema,
  type ApplyRunRequest,
  type ApplyRunResponse,
  ApplyRunResponseSchema,
  type AudienceProposalRow,
  accountCandidateSchema,
  accountDetectorSchema,
  adsetCreativeWinRateRowSchema,
  audienceProposalRowSchema,
  type ConvertCboRequest,
  type ConvertCboResponse,
  ConvertCboResponseSchema,
  type CpaSeriesPoint,
  CpaSeriesPointSchema,
  type CreatePortfolioRequest,
  type CreativeSwapJobRow,
  CreativeSwapJobRowSchema,
  type CyclePreviewRequest,
  type CyclePreviewResponse,
  CyclePreviewResponseSchema,
  type CycleRunPacing,
  type CycleRunReport,
  CycleRunReportSchema,
  CycleRunRowSchema,
  type CycleSkipReason,
  type EfficiencySeriesPoint,
  type EnrollRequest,
  type EnrollResult,
  EnrollResultSchema,
  flightOf,
  type InactiveAdsetWindows,
  type InsightState,
  OptimizerActionRowSchema,
  OptimizerAdsetInventoryEnvelopeSchema,
  type OptimizerAdsetInventoryItem,
  type OptimizerFeedWindowDays,
  type OptimizerInsightRequest,
  type OptimizerInsightResponse,
  OptimizerInsightResponseSchema,
  type OptimizerLogRow,
  OptimizerLogsResponseSchema,
  type PaidAdAngle,
  PaidAdAngleSchema,
  type PortfolioAdset,
  PortfolioAdsetSchema,
  type PortfolioLevel,
  type PortfolioListItem,
  PortfolioListItemSchema,
  type RecommendationStatus,
  type RenewalTask,
  RenewalTaskSchema,
  type RequestApplyItemsRequest,
  type RunCycleResponse,
  RunCycleResponseSchema,
  type SetRecommendationStatusRequest,
  type SpendByObjectiveRow,
  SpendByObjectiveRowSchema,
  type SuggestResult,
  SuggestResultSchema,
  type TimelineEvent,
  TimelineEventSchema,
  type UpdatePortfolioPatch,
} from '@continuum/contracts';
import {
  type QueryClient,
  type UseQueryOptions,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import { pipelineCapabilitiesQueryKey } from '@/lib/ai-studio/pipelineQueryKeys';
import { PLATFORM_READ_TIMEOUT_MS, READ_TIMEOUT_MS, withTimeout } from '@/lib/api/timeout';
import { bareAccountId } from '@/lib/paid-media/accountId';
import { isAdsManagerAccount } from '@/lib/paid-media/adsManager';
import { retryUnlessTimeout } from '@/lib/react-query/retry';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { dedupeById, type FeedPage, pageOnTimestamp } from './feedPaging';
import { recommendationInsightKey } from './insightKey';
import { edgeNeedsAdmin, rpcNeedsAdmin } from './optimizerWriteRefusal';
import { hasPendingWork } from './reportModel';
import { isMissingRpcError, MissingRpcError } from './sections/platforms/multiplatformRead';
import { accountPlatform, accountsOn } from './sections/platforms/platformTabsModel';
import { type CurrentMoves, currentMoves } from './sections/portfolioStaleness';
import { type AccountSnapshotsResult, parseOptimizerSnapshotEnvelope } from './snapshotEnvelope';

// The optimizer RPCs/edge functions are not yet in the generated Supabase types
// (they deploy later), so the client is treated as loosely typed at this single
// boundary. Every response is re-validated with a contracts schema below.
type LooseRpc = {
  rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
};
type LooseSupabase = LooseRpc & {
  // Non-public RPCs (e.g. plugin_mcp.list_brand_ad_accounts) must be reached via
  // .schema(...) — calling them on the default public schema 404s in PostgREST.
  schema: (name: string) => LooseRpc;
  functions: {
    invoke: (
      name: string,
      options?: { body?: unknown; method?: string },
    ) => Promise<{ data: unknown; error: unknown }>;
  };
};

function getClient(): LooseSupabase {
  return createSupabaseBrowserClient() as unknown as LooseSupabase;
}

/** A write RPC failure that preserves the Postgres error code so the UI can map
 *  specific failures (e.g. 42501 ownership) to a clean inline message. */
export class OptimizerRpcError extends Error {
  readonly code: string | null;
  constructor(message: string, code: string | null) {
    super(message);
    this.name = 'OptimizerRpcError';
    this.code = code;
  }
}

function pgErrorCode(error: unknown): string | null {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

/** The reason an edge function actually gave.
 *
 *  supabase-js rejects any non-2xx with FunctionsHttpError, and its `.message` is the constant
 *  "Edge Function returned a non-2xx status code" — the server's `{ error }` body lives on
 *  `.context`, the undrained Response. Reading `.message` therefore reduces every distinct
 *  failure (a dead Meta token, a portfolio that is not yours, ad sets held by a brand you
 *  cannot edit) to one indistinguishable sentence. Falls back to `.message` when there is no
 *  context to read, so a genuine network error still says something. */
async function readEdgeErrorMessage(error: unknown): Promise<string> {
  const context = (error as { context?: unknown })?.context;
  if (context instanceof Response) {
    try {
      const body = (await context.clone().json()) as { error?: unknown };
      if (typeof body?.error === 'string' && body.error.trim().length > 0) return body.error;
    } catch {
      // Not JSON, or already consumed — fall through to the generic message.
    }
  }
  const message = (error as { message?: unknown })?.message;
  return typeof message === 'string' ? message : '';
}

// ── Query keys ──────────────────────────────────────────────────────────────

export const optimizerQueryKeys = {
  root: ['optimizer'] as const,
  /** Brand-scoped, like the RPC behind it: every account view reads the same entry and
   *  narrows it with `select`, so the page shell and the tab share one request. */
  portfolios: (brandId: string) => ['optimizer', 'portfolios', brandId] as const,
  adAccounts: (brandId: string) => ['optimizer', 'ad-accounts', brandId] as const,
  performance: (portfolioId: string) => ['optimizer', 'performance', portfolioId] as const,
  creativeSwapJobs: (brandId: string) => ['optimizer', 'creative-swap-jobs', brandId] as const,
  audienceProposals: (brandId: string) => ['optimizer', 'audience-proposals', brandId] as const,
  cpaSeries: (portfolioId: string, limit = DEFAULT_CPA_SERIES_LIMIT) =>
    ['optimizer', 'efficiency-series', portfolioId, limit] as const,
  accountRead: (brandId: string, adAccountId: string) =>
    ['optimizer', 'account-read', brandId, adAccountId] as const,
  platformCards: (brandId: string, platform: PlatformId) =>
    ['optimizer', 'platform-cards', brandId, platform] as const,
  spendByObjective: (brandId: string, days: number) =>
    ['optimizer', 'spend-by-objective', brandId, days] as const,
  renewals: (brandId: string) => ['optimizer', 'renewals', brandId] as const,
  logs: (brandId: string, windowDays: OptimizerFeedWindowDays = 7, archive = false) =>
    ['optimizer', 'logs', brandId, windowDays, archive ? 'archive' : 'hot'] as const,
  actions: (brandId: string, windowDays: OptimizerFeedWindowDays = 7) =>
    ['optimizer', 'actions', brandId, windowDays] as const,
  suggestions: (brandId: string, adAccountId: string | null, level: PortfolioLevel = 'adset') =>
    ['optimizer', 'suggestions', brandId, adAccountId ?? 'all', level] as const,
  accountSnapshots: (
    brandId: string,
    adAccountId: string | null,
    level: PortfolioLevel = 'adset',
  ) => ['optimizer', 'snapshots', brandId, adAccountId ?? 'all', level] as const,
  adsetInventory: (brandId: string, adAccountId: string | null) =>
    ['optimizer', 'adset-inventory', brandId, adAccountId ?? 'all'] as const,
  enrolledAdsets: (portfolioId: string) => ['optimizer', 'enrolled-adsets', portfolioId] as const,
  accountEnrollments: (brandId: string, accountId: string) =>
    ['optimizer', 'account-enrollments', brandId, accountId] as const,
  timelineEvents: (portfolioId: string) => ['optimizer', 'timeline-events', portfolioId] as const,
  adsetWinrates: (brandId: string, window: string, dimension: string) =>
    ['optimizer', 'adset-winrates', brandId, window, dimension] as const,
  archivedPortfolios: (brandId: string, adAccountId: string | null) =>
    ['optimizer', 'archived', brandId, adAccountId ?? 'all'] as const,
  adsetAds: (adsetId: string) => ['optimizer', 'adset-ads', adsetId] as const,
  adDailyTrends: (adsetId: string) => ['optimizer', 'ad-daily-trends', adsetId] as const,
  adAngles: (adsetId: string) => ['optimizer', 'ad-angles', adsetId] as const,
  insight: (insightKey: string) => ['optimizer', 'insight', insightKey] as const,
};

// ── Reads ────────────────────────────────────────────────────────────────────
// These THROW when the backend is unreachable/errors (network failure, an
// unwired edge on a local stack, a hung request) so React Query can record an
// error state and the surface can show an "optimizer offline" signal instead of
// an infinite skeleton. A successful-but-EMPTY read still resolves to the empty
// model (that's a legitimate "no data yet" state, not an outage). Malformed rows
// degrade to empty via `.catch([])` — EXCEPT for portfolios, where an empty list is
// a load-bearing UI decision (onboarding), so drift is parsed per row and a wholly
// undecodable list surfaces as an error rather than a silent "no portfolios".

/** A portfolio list narrowed to the selected ad account, plus the evidence needed to
 *  explain an empty result. `portfolios.length === 0` alone cannot distinguish "this
 *  brand has none" from "they all live on another ad account" — the surface has to
 *  render those two states differently, so the counts travel with the list. */
export type PortfolioScope = {
  /** Portfolios owned by the selected ad account (or all of them when none is selected). */
  portfolios: PortfolioListItem[];
  /** EVERY portfolio the brand owns, before the account filter. The RPC is brand-scoped, so
   *  this list is already in hand — the cross-account browser renders it with no second read.
   *  Cross-BRAND portfolios are not here and never will be: that boundary is server-side. */
  brandPortfolios: PortfolioListItem[];
  /** How many portfolios the brand has in total, before the account filter. */
  brandPortfolioCount: number;
  /** The ad accounts (verbatim, as stored) that own the portfolios the filter excluded. */
  otherAccountIds: string[];
  /** Rows the RPC returned that no longer match the contract and were skipped. */
  droppedRowCount: number;
};

const EMPTY_PORTFOLIO_SCOPE: PortfolioScope = {
  portfolios: [],
  brandPortfolios: [],
  brandPortfolioCount: 0,
  otherAccountIds: [],
  droppedRowCount: 0,
};

/** Meta's ad account id is not canonical — the create RPC stores whatever the caller
 *  sent (`act_123` or `123`) while the account picker normalizes to the bare form.
 *  Compare bare on BOTH sides, or a real portfolio silently disappears from its own
 *  account. A portfolio with no ad account belongs to every account view. */
function ownsPortfolio(rowAccountId: string | null, selectedAccountId: string): boolean {
  if (!rowAccountId) return true;
  return bareAccountId(rowAccountId) === bareAccountId(selectedAccountId);
}

/** Parse portfolio rows ONE AT A TIME. An array-level `.catch([])` collapses the whole
 *  list when a single row drifts, which the surface then renders as "no portfolios" —
 *  real portfolios vanishing with no signal. Per-row parsing keeps the good rows; a
 *  read where EVERY row drifted is schema drift, not an empty account, so it throws
 *  and the offline/retry path renders instead of a lie. */
function parsePortfolioRows(
  rpcName: string,
  data: unknown,
): { rows: PortfolioListItem[]; dropped: number } {
  const raw = Array.isArray(data) ? data : [];
  const rows: PortfolioListItem[] = [];
  let dropped = 0;

  for (const row of raw) {
    const parsed = PortfolioListItemSchema.safeParse(row);
    if (parsed.success) {
      rows.push(parsed.data);
      continue;
    }
    dropped += 1;
    console.error(`${rpcName} returned a row that does not match PortfolioListItemSchema`, {
      issues: parsed.error.issues,
    });
  }

  if (raw.length > 0 && rows.length === 0) {
    throw new Error(`${rpcName} returned ${raw.length} row(s) that no longer match the contract`);
  }
  return { rows, dropped };
}

function scopeToAccount(
  rows: PortfolioListItem[],
  adAccountId: string | null,
  dropped: number,
): PortfolioScope {
  if (!adAccountId) {
    return {
      portfolios: rows,
      brandPortfolios: rows,
      brandPortfolioCount: rows.length,
      otherAccountIds: [],
      droppedRowCount: dropped,
    };
  }
  const portfolios = rows.filter((row) => ownsPortfolio(row.ad_account_id, adAccountId));
  const otherAccountIds = Array.from(
    new Set(
      rows
        .filter((row) => !ownsPortfolio(row.ad_account_id, adAccountId))
        .map((row) => row.ad_account_id)
        .filter((accountId): accountId is string => Boolean(accountId)),
    ),
  );
  return {
    portfolios,
    brandPortfolios: rows,
    brandPortfolioCount: rows.length,
    otherAccountIds,
    droppedRowCount: dropped,
  };
}

/** The brand's portfolios on one platform, whichever ad account the page has selected. A row
 *  lists its platforms from 20261015160023 on; a row without them (an older server) is on the
 *  platform when its own account is one the brand has granted on that platform, and comes back
 *  saying so, so every reader of the list can name its platform. */
export function portfoliosOnPlatform(
  rows: readonly PortfolioListItem[],
  platform: PlatformId,
  accounts: readonly AdAccount[],
): PortfolioListItem[] {
  const granted = new Set(
    accountsOn(accounts, platform).map((account) => bareAccountId(account.account_id)),
  );
  return rows.flatMap((row) => {
    if (row.platforms.length > 0) return row.platforms.includes(platform) ? [row] : [];
    const onPlatform = row.ad_account_id != null && granted.has(bareAccountId(row.ad_account_id));
    return onPlatform ? [{ ...row, platforms: [platform] }] : [];
  });
}

type BrandPortfolios = { rows: PortfolioListItem[]; dropped: number };

/** The RPC is brand-scoped; the account filter is `scopeToAccount`, applied per view. */
async function fetchPortfolios(brandId: string): Promise<BrandPortfolios> {
  const { data, error } = await getClient().rpc('optimizer_list_portfolios', {
    p_brand_id: brandId,
  });
  if (error) throw new Error('optimizer_list_portfolios unreachable');
  return parsePortfolioRows('optimizer_list_portfolios', data ?? []);
}

async function fetchAdAccounts(brandId: string): Promise<AdAccount[]> {
  // list_brand_ad_accounts lives in the plugin_mcp schema, not public — it must
  // be called via .schema('plugin_mcp') or PostgREST returns 404.
  const { data, error } = await getClient().schema('plugin_mcp').rpc('list_brand_ad_accounts', {
    p_brand_id: brandId,
  });
  if (error) throw new Error('list_brand_ad_accounts unreachable');
  // A Google Ads manager is listed beside the brand's accounts and is none of them: Scale opened
  // Marca Sonido on its MCC and the portfolio wizard offered it
  // (PP-DT-E-home-setup-mode-mcc-mismatch). Every reader of this list gets ad accounts only.
  return z
    .array(AdAccountSchema)
    .catch([])
    .parse(data ?? [])
    .filter((account) => !isAdsManagerAccount(account));
}

/** The optimizer read RPCs are SECURITY DEFINER and call _assert_brand, so the browser calls
 *  them directly under the user's JWT; the optimizer-status edge added only a cold start. */
export async function fetchPerformance(portfolioId: string): Promise<CycleRunReport | null> {
  const { data, error } = await getClient().rpc('optimizer_get_portfolio_performance', {
    p_portfolio_id: portfolioId,
    p_limit: 10,
  });
  if (error) throw new Error('optimizer_get_portfolio_performance unreachable');
  const parsed = CycleRunReportSchema.safeParse(data);
  // Returning null on a shape mismatch used to be silent, and the Performance tab reads a
  // null report as "no cycle has run yet" — so schema drift presented as "Scoring your
  // first cycle…" forever on a portfolio with five months of runs. Throw: React Query
  // owns the error and the surface renders a retry.
  if (!parsed.success) {
    console.error(
      'optimizer_get_portfolio_performance: unexpected report shape',
      parsed.error.issues,
    );
    throw new Error('optimizer_get_portfolio_performance returned an unexpected report shape');
  }
  return parsed.data;
}

/** Cycles run daily, so a limit in cycles is a limit in days: the dashboard asks for as
 *  many as its range needs (plus a little history for the event pins), never fewer than 30. */
export const DEFAULT_CPA_SERIES_LIMIT = 30;

async function fetchCpaSeries(portfolioId: string, limit: number): Promise<CpaSeriesPoint[]> {
  const { data, error } = await getClient().rpc('optimizer_get_cpa_series', {
    p_portfolio_id: portfolioId,
    p_limit: Math.max(1, Math.min(400, Math.round(limit))),
  });
  if (error) throw new Error('optimizer_get_cpa_series unreachable');
  return z
    .array(CpaSeriesPointSchema)
    .catch([])
    .parse(data ?? []);
}

async function fetchRenewals(brandId: string): Promise<RenewalTask[]> {
  const { data, error } = await getClient().rpc('optimizer_list_renewal_tasks', {
    p_brand_id: brandId,
    p_status: 'open',
  });
  if (error) throw new Error('optimizer_list_renewal_tasks unreachable');
  return z
    .array(RenewalTaskSchema)
    .catch([])
    .parse(data ?? []);
}

/** How many rows one page of either feed asks for. Both RPCs clamp to 500; this is the
 *  page size, not the size of the world — `fetchNextPage` walks the keyset from here. */
export const OPTIMIZER_FEED_PAGE_SIZE = 50;

/** The action-feed row as the FE reads it: the contract row with `op` widened to a plain
 *  string.
 *
 *  public.optimizer_list_actions emits a fifth op — 'convert', for a CBO→ABO restructure —
 *  that OptimizerActionOpSchema does not carry yet (the gap is pinned by
 *  supabase/functions/optimizer-status/actions.test.ts). Parsing with the un-widened enum
 *  would reject the WHOLE page over one conversion, so the feed accepts any op string and
 *  the renderer labels an unrecognised one by its raw value. */
const OptimizerActionFeedRowSchema = OptimizerActionRowSchema.extend({ op: z.string() });
export type OptimizerActionFeedRow = z.infer<typeof OptimizerActionFeedRowSchema>;

/** The feed window's lower bound: archive reads rows older than 30 days, hot reads the
 *  selected 7/14/30. */
function feedSinceIso(windowDays: OptimizerFeedWindowDays, archive = false): string {
  return new Date(Date.now() - (archive ? 30 : windowDays) * 86_400_000).toISOString();
}

async function fetchLogsPage(
  brandId: string,
  before: string | null,
  windowDays: OptimizerFeedWindowDays,
  archive: boolean,
): Promise<FeedPage<OptimizerLogRow>> {
  const { data, error } = await getClient().rpc('optimizer_list_logs', {
    p_brand_id: brandId,
    p_limit: OPTIMIZER_FEED_PAGE_SIZE,
    p_before: before,
    p_since: feedSinceIso(windowDays, archive),
    p_archive: archive,
  });
  if (error) throw new Error('optimizer_list_logs unreachable');
  const parsed = OptimizerLogsResponseSchema.safeParse({ logs: data ?? [] });
  // Same reason as fetchPerformance: an empty array is indistinguishable from "this brand
  // has never run a cycle", so a malformed response has to be an error, not a blank feed.
  if (!parsed.success) {
    console.error('optimizer_list_logs: unexpected shape', parsed.error.issues);
    throw new Error('optimizer_list_logs returned an unexpected logs shape');
  }
  // optimizer_list_logs filters with a STRICT `ts <`, so the trailing tie group has to be
  // dropped and re-fetched or every row sharing the boundary timestamp becomes permanently
  // unreachable.
  return pageOnTimestamp(parsed.data.logs, OPTIMIZER_FEED_PAGE_SIZE);
}

async function fetchActionsPage(
  brandId: string,
  before: string | null,
  windowDays: OptimizerFeedWindowDays,
): Promise<FeedPage<OptimizerActionFeedRow>> {
  const { data, error } = await getClient().rpc('optimizer_list_actions', {
    p_brand_id: brandId,
    p_limit: OPTIMIZER_FEED_PAGE_SIZE,
    p_before: before,
    p_since: feedSinceIso(windowDays),
  });
  if (error) throw new Error('optimizer_list_actions unreachable');
  const parsed = z.array(OptimizerActionFeedRowSchema).safeParse(data ?? []);
  if (!parsed.success) {
    console.error('optimizer_list_actions: unexpected shape', parsed.error.issues);
    throw new Error('optimizer_list_actions returned an unexpected actions shape');
  }
  // Strict `ts <` here too: the same tie trimming as the logs feed.
  return pageOnTimestamp(parsed.data, OPTIMIZER_FEED_PAGE_SIZE);
}

async function fetchSuggestions(
  brandId: string,
  adAccountId: string,
  level: PortfolioLevel = 'adset',
): Promise<SuggestResult | null> {
  const { data, error } = await getClient().functions.invoke('optimizer-suggest', {
    body: { brandId, accountId: adAccountId, level },
  });
  if (error) throw new Error('optimizer-suggest unreachable');
  const parsed = SuggestResultSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** The account's snapshots (engine input shape) via the SAME edge the optimizer
 *  service ingest uses — paid-media-metrics. `scope` selects the level: ad sets
 *  (`adset_snapshots`, default) or campaigns (`campaign_snapshots`, where each
 *  snapshot's id is the campaign id and campaignId is self-referential). The edge
 *  accepts a user JWT (web app), so this runs client-side with no service key.
 *  Feeds the client-side "what-if" dry-run (runs the pure engine in the browser). */
/** The snapshot fleet plus observational metadata: `fetchedAt` is the ISO instant Meta was
 * read, and `budgetSummary` is the account/per-campaign ABO daily total. The summary stays
 * beside the snapshots and is never passed into the preview engine.
 *
 *  (baked into the reporting_cache payload, so a cache HIT still reports the ORIGINAL
 *  read time). Older cache rows written before either metadata field resolve to null. */
async function fetchAccountSnapshots(
  brandId: string,
  accountId: string,
  scope: 'adset_snapshots' | 'campaign_snapshots' = 'adset_snapshots',
  forceRefresh = false,
): Promise<AccountSnapshotsResult> {
  const { data, error } = await getClient().functions.invoke('paid-media-metrics', {
    body: { platform: 'meta', scope, brandId, accountId, forceRefresh },
  });
  if (error) throw new Error(`paid-media-metrics ${scope} unreachable`);
  return parseOptimizerSnapshotEnvelope(data ?? {});
}

async function fetchAdsetInventory(brandId: string, accountId: string, forceRefresh = false) {
  const { data, error } = await getClient().functions.invoke('paid-media-metrics', {
    body: { platform: 'meta', scope: 'adset_inventory', brandId, accountId, forceRefresh },
  });
  if (error) throw new Error('paid-media-metrics adset_inventory unreachable');
  return OptimizerAdsetInventoryEnvelopeSchema.parse(data ?? {});
}

/** The active ad sets currently enrolled in a portfolio (id + name) — reads the
 *  enrolled roster so the manage panel can pre-select the picker and diff on save.
 *  Names are stored at enroll time, so this shows enrolled ad sets even when they
 *  fall outside the current snapshot window.
 *
 *  Fails closed: one unreadable row makes the whole read an error, never a shorter or empty
 *  roster. A member missing from it would read as "left this portfolio" — its moves withdrawn
 *  (useCurrentMoves) and the manage panel diffing a save against ad sets it never saw. */
async function fetchEnrolledAdsets(portfolioId: string): Promise<PortfolioAdset[]> {
  const { data, error } = await getClient().rpc('optimizer_list_portfolio_adsets', {
    p_portfolio_id: portfolioId,
  });
  if (error) throw new Error('optimizer_list_portfolio_adsets unreachable');
  const roster = z.array(PortfolioAdsetSchema).safeParse(data ?? []);
  if (!roster.success)
    throw new Error('optimizer_list_portfolio_adsets returned an unreadable roster');
  return roster.data;
}

/** Archived portfolios for the "Archived" view (optimizer_list_portfolios hides
 *  them). Same shape + client-side account filter as the active list. */
async function fetchArchivedPortfolios(
  brandId: string,
  adAccountId: string | null,
): Promise<PortfolioScope> {
  const { data, error } = await getClient().rpc('optimizer_list_archived_portfolios', {
    p_brand_id: brandId,
  });
  if (error) throw new Error('optimizer_list_archived_portfolios unreachable');
  const { rows, dropped } = parsePortfolioRows('optimizer_list_archived_portfolios', data ?? []);
  return scopeToAccount(rows, adAccountId, dropped);
}

/** The ads inside one ad set (provenance only) — lazy-loaded when an ad-set node
 *  is expanded in the picker. Same edge as the snapshots, scope=adset_ads. */
export async function fetchAdsetAds(
  brandId: string,
  accountId: string,
  adsetId: string,
): Promise<AdsetAd[]> {
  const { data, error } = await getClient().functions.invoke('paid-media-metrics', {
    body: { platform: 'meta', scope: 'adset_ads', brandId, accountId, adsetId },
  });
  if (error) throw new Error('paid-media-metrics adset_ads unreachable');
  const parsed = AdsetAdsResponseSchema.safeParse(data);
  return parsed.success ? parsed.data.ads : [];
}

/** Per-ad DAILY trends from the persisted as-of ledger. The cutoff is mandatory at
 *  the RPC boundary, so attribution arriving later cannot rewrite a historical read. */
async function fetchAdDailyTrends(
  brandId: string,
  _accountId: string,
  adsetId: string,
): Promise<AdDailyTrend[]> {
  const { data, error } = await getClient().rpc('paid_media_get_ad_daily_trends', {
    p_brand_id: brandId,
    p_adset_id: adsetId,
    p_cutoff: new Date().toISOString().slice(0, 10),
    p_days: 30,
  });
  if (error) throw new Error('paid_media_get_ad_daily_trends unreachable');
  const parsed = AdDailyTrendsResponseSchema.safeParse(data);
  return parsed.success ? parsed.data.ads : [];
}

// ── Writes (throw on failure so the mutation surfaces an error) ───────────────

async function createPortfolio(
  request: CreatePortfolioRequest,
  uiTranslate?: ScaleCopy,
): Promise<{ portfolio_id: string }> {
  const { data, error } = await getClient().rpc('optimizer_create_portfolio', {
    p_brand_id: request.brand_id,
    p_ad_account_id: request.ad_account_id,
    p_config: request.config,
  });
  if (error) {
    const needsAdmin = rpcNeedsAdmin(error);
    if (needsAdmin) throw needsAdmin;
    const code = pgErrorCode(error);
    // 42501 = insufficient_privilege — the RPC raises it when the ad account is
    // not assigned to this brand. Surface a clean inline message, not a stack.
    // The sentence is said in the page's language here: formatUiError shows an
    // OptimizerRpcError's message as it is.
    const message =
      code === '42501'
        ? uiTranslate
          ? uiTranslate('optimizerRpcAccountNotAssigned')
          : "This ad account isn't assigned to this brand. Assign it in Settings → Integrations."
        : uiTranslate
          ? uiTranslate('optimizerRpcCreateFailed')
          : 'Could not create the portfolio. The optimizer backend may not be reachable yet.';
    throw new OptimizerRpcError(message, code);
  }
  const parsed = z.string().uuid().safeParse(data);
  if (!parsed.success) throw new OptimizerRpcError('Malformed create-portfolio response.', null);
  return { portfolio_id: parsed.data };
}

/** A portfolio with no Meta ad set, hosted on the platform account the person chose. */
export type CreatePlatformPortfolioRequest = {
  brand_id: string;
  platform: PlatformId;
  account_id: string;
  config: PortfolioConfig;
};

/** The members optimizer_add_portfolio_members enrolls (Google / TikTok campaigns). */
export type AddPortfolioMembersRequest = {
  portfolio_id: string;
  members: {
    platform: PlatformId;
    account_id: string;
    entity_id: string;
    level: 'campaign' | 'group';
    name?: string;
  }[];
};

const AddPortfolioMembersResultSchema = z.object({
  enrolled: z.number().int().nonnegative(),
  already: z.number().int().nonnegative(),
});

/** The RPCs refuse in sentences ("optimizer: google_ads campaign 1 is already in portfolio …");
 *  the person reads the sentence, without the schema prefix. */
function memberRefusal(error: { message?: string }, fallback: string): string {
  const message = (error.message ?? '').replace(/^optimizer:\s*/, '').trim();
  return message.length > 0 ? message : fallback;
}

async function createPlatformPortfolio(
  request: CreatePlatformPortfolioRequest,
  uiTranslate?: ScaleCopy,
): Promise<{ portfolio_id: string }> {
  const { data, error } = await getClient().rpc('optimizer_create_platform_portfolio', {
    p_brand_id: request.brand_id,
    p_platform: request.platform,
    p_account_id: request.account_id,
    p_config: request.config,
  });
  if (error) {
    const code = pgErrorCode(error);
    throw new OptimizerRpcError(
      code === '42501'
        ? uiTranslate
          ? uiTranslate('optimizerRpcPlatformAccountNotAssigned')
          : "This account isn't assigned to this brand. Assign it in Settings → Integrations."
        : memberRefusal(
            error,
            uiTranslate
              ? uiTranslate('optimizerRpcCreatePlatformFailed')
              : 'Could not create the portfolio.',
          ),
      code,
    );
  }
  const parsed = z.string().uuid().safeParse(data);
  if (!parsed.success) throw new OptimizerRpcError('Malformed create-portfolio response.', null);
  return { portfolio_id: parsed.data };
}

async function addPortfolioMembers(
  request: AddPortfolioMembersRequest,
  uiTranslate?: ScaleCopy,
): Promise<z.infer<typeof AddPortfolioMembersResultSchema>> {
  const { data, error } = await getClient().rpc('optimizer_add_portfolio_members', {
    p_portfolio_id: request.portfolio_id,
    p_members: request.members,
  });
  if (error) {
    const code = pgErrorCode(error);
    throw new OptimizerRpcError(
      code === '42501'
        ? uiTranslate
          ? uiTranslate('optimizerRpcMemberAccountNotAssigned')
          : "One of these campaigns' accounts isn't assigned to this brand. Assign it in Settings → Integrations."
        : memberRefusal(
            error,
            uiTranslate
              ? uiTranslate('optimizerRpcAddMembersFailed')
              : 'Could not add these campaigns.',
          ),
      code,
    );
  }
  const parsed = AddPortfolioMembersResultSchema.safeParse(data);
  if (!parsed.success) throw new OptimizerRpcError('Malformed add-members response.', null);
  return parsed.data;
}

async function enrollAdsets(
  request: EnrollRequest,
  uiTranslate?: ScaleCopy,
): Promise<EnrollResult> {
  const { data, error } = await getClient().functions.invoke('optimizer-enroll', {
    body: request,
  });
  if (error) {
    // supabase-js rejects a non-2xx edge response with FunctionsHttpError, whose `.message` is
    // ALWAYS the fixed string "Edge Function returned a non-2xx status code". The server's real
    // reason — which ad sets are held, and that you lack edit access where they live — is only
    // in the response body, reachable via error.context. Reading `.message` here is what made
    // every enrollment failure read as one generic sentence no matter what actually happened.
    const detail = await readEdgeErrorMessage(error);
    throw new OptimizerRpcError(
      detail.trim().length > 0
        ? detail
        : uiTranslate
          ? uiTranslate('optimizerRpcEnrollFailed')
          : 'Could not enroll these ad sets.',
      pgErrorCode(error),
    );
  }
  const parsed = EnrollResultSchema.safeParse(data);
  return parsed.success ? parsed.data : { enrolled: 0, moved: [], first_cycle: 'queued' };
}

/** Which portfolio already claims each ad set on this account. An ad set may hold exactly
 *  ONE active enrollment, so the picker needs this to warn before save and the confirm step
 *  needs it to name what will move. */
async function fetchAccountEnrollments(
  brandId: string,
  accountId: string,
): Promise<AccountEnrollment[]> {
  const { data, error } = await getClient().rpc('optimizer_list_account_enrollments', {
    p_brand_id: brandId,
    p_ad_account_id: accountId,
  });
  if (error) throw new Error('optimizer_list_account_enrollments unreachable');
  // An unreadable answer is a failure, not an account with nobody enrolled.
  const enrollments = z.array(AccountEnrollmentSchema).safeParse(data ?? []);
  if (!enrollments.success)
    throw new Error('optimizer_list_account_enrollments returned an unreadable roster');
  return enrollments.data;
}

/** Within-ad-set creative win rates for ONE label dimension. The cohort is a single ad set,
 *  so audience/budget/placement are held roughly constant — the closest thing to a
 *  controlled creative test the account gives away. Deployed and contract-typed since the
 *  paid-creative-intel foundation; this is its first frontend caller. */
async function fetchAdsetCreativeWinrates(
  brandId: string,
  window: string,
  dimension: string,
): Promise<AdsetCreativeWinRateRow[]> {
  const { data, error } = await getClient().rpc('paid_media_get_adset_creative_winrates', {
    p_brand_id: brandId,
    p_window: window,
    p_dimension: dimension,
  });
  if (error) throw new Error('paid_media_get_adset_creative_winrates unreachable');
  // Row-wise parse: a contract lag drops the offending row rather than blanking the panel.
  const rows = Array.isArray(data) ? data : [];
  const out: AdsetCreativeWinRateRow[] = [];
  for (const raw of rows) {
    const parsed = adsetCreativeWinRateRowSchema.safeParse(raw);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

/** Observed events (cycles, applied budgets, pauses, config changes) plotted as flags on
 *  the cost timeline. */
async function fetchTimelineEvents(portfolioId: string): Promise<TimelineEvent[]> {
  const { data, error } = await getClient().rpc('optimizer_get_timeline_events', {
    p_portfolio_id: portfolioId,
    p_limit: 200,
  });
  if (error) throw new Error('optimizer_get_timeline_events unreachable');
  return z
    .array(TimelineEventSchema)
    .catch([])
    .parse(data ?? []);
}

/** Why a "Run now" click could not reach a working service. */
export type RunUnavailableKind =
  | 'not_configured' // 501 — OPTIMIZER_SERVICE_URL is unset on the edge
  | 'timeout' // 504 — the edge gave up waiting on the service
  | 'forbidden' // 403 — the ad account is not connected to this brand
  | 'needs_admin' // 403 needs_admin — an armed autopilot cycle waits for a brand admin
  | 'malformed' // 200, but the body did not match the contract → drift
  | 'unknown';

/** The three honest outcomes of a "Run now" click.
 *
 *  `skipped` is the one that matters: the cycle RAN and correctly did nothing, which is
 *  actionable ("nothing is enrolled") and NOT an outage. runCycle used to return
 *  `RunCycleResponse | null`, and that `null` was the poison — at the call site it was
 *  indistinguishable from an unreachable service, so all three outcomes collapsed into one
 *  message: "Optimizer service not live yet". It was true in none of them. */
export type RunCycleOutcome =
  | {
      status: 'ran';
      run: RunCycleResponse;
      /** The service handed back the run that was ALREADY on screen. optimizer_record_cycle
       *  keeps one run per portfolio per UTC day (`on conflict (portfolio_id, utc_day) do
       *  nothing` returns the existing id), so a second Run now the same day scores nothing
       *  new. Present only when true. */
      alreadyScoredToday?: true;
    }
  | { status: 'skipped'; reason: CycleSkipReason; run: RunCycleResponse }
  | { status: 'unavailable'; kind: RunUnavailableKind };

/** Map an edge-invoke failure to a reason we can actually explain to the user. */
function unavailableFromError(error: unknown): RunCycleOutcome {
  const status = (error as { context?: { status?: number } } | null)?.context?.status;
  const kind: RunUnavailableKind =
    status === 501
      ? 'not_configured'
      : status === 504
        ? 'timeout'
        : status === 403
          ? 'forbidden'
          : 'unknown';
  return { status: 'unavailable', kind };
}

/** Trigger a cycle now. NEVER throws: every failure is a described outcome, because the
 *  caller has to render the difference between "we did nothing, and here is why" and "we
 *  could not reach the service". */
async function runCycle(
  portfolioId: string,
  brandId?: string,
  accountId?: string | null,
  /** latest_run.id on screen when Run now was pressed. */
  runIdOnScreen?: string | null,
): Promise<RunCycleOutcome> {
  // brandId + accountId scope the run to a brand/account the caller can access —
  // the optimizer-run edge verifies them (mirrors optimizer-suggest). Omitted keys
  // keep the request backward-compatible with the portfolio_id-only shape.
  const { data, error } = await getClient().functions.invoke('optimizer-run', {
    body: {
      portfolio_id: portfolioId,
      ...(brandId ? { brandId } : {}),
      ...(accountId ? { accountId } : {}),
    },
  });
  if (error) {
    // A cycle on an armed autopilot writes on its own, so the edge asks for a brand admin.
    if (await edgeNeedsAdmin(error)) return { status: 'unavailable', kind: 'needs_admin' };
    return unavailableFromError(error);
  }

  const parsed = RunCycleResponseSchema.safeParse(data);
  if (!parsed.success) {
    // A malformed body is contract drift between this app and the optimizer service. Say so
    // LOUDLY: swallowing it into a silent null is what hid this exact bug for weeks.
    console.error('optimizer-run returned a body that does not match RunCycleResponseSchema', {
      issues: parsed.error.issues,
      body: data,
    });
    return { status: 'unavailable', kind: 'malformed' };
  }

  const run = parsed.data;
  if (run.skipped) return { status: 'skipped', reason: run.skipped, run };
  if (run.runId === null) {
    // The service's invariant is runId === null ⟺ skipped. A null runId with no reason is a
    // shape we do not understand, and guessing "it worked" would be a lie.
    console.error('optimizer-run returned runId:null with no skip reason', { run });
    return { status: 'unavailable', kind: 'malformed' };
  }
  if (runIdOnScreen && run.runId === runIdOnScreen) {
    return { status: 'ran', run, alreadyScoredToday: true };
  }
  return { status: 'ran', run };
}

/** The latest_run.id of the performance report currently cached for a portfolio. */
function cachedLatestRunId(queryClient: QueryClient, portfolioId: string): string | null {
  const report = queryClient.getQueryData<CycleRunReport | null>(
    optimizerQueryKeys.performance(portfolioId),
  );
  const id = report?.latest_run?.id;
  return typeof id === 'string' ? id : null;
}

/** Convert a CBO ("Advantage Campaign Budget") campaign to ad-set (ABO) budgets via
 *  the optimizer-convert-cbo edge. `dryRun` (default true) returns the per-ad-set
 *  budgets that WOULD be set with ZERO writes to Meta. A real convert (`dryRun:false`)
 *  carries the budgets the person approved in that preview (`expectedAdsetBudgets`), so
 *  the edge writes exactly those or answers `preview_changed`. Returns null when the
 *  response is malformed. */
async function convertCbo(request: ConvertCboRequest): Promise<ConvertCboResponse | null> {
  const { data, error } = await getClient().functions.invoke('optimizer-convert-cbo', {
    body: {
      brandId: request.brandId,
      accountId: request.accountId,
      campaignId: request.campaignId,
      dryRun: request.dryRun ?? true,
      ...(request.expectedAdsetBudgets
        ? { expectedAdsetBudgets: request.expectedAdsetBudgets }
        : {}),
    },
  });
  if (error) throw new Error('optimizer-convert-cbo unreachable');
  const parsed = ConvertCboResponseSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** The FE input to a cycle preview — the service-shaped engine inputs plus the brand +
 *  account the edge scopes the request to. */
export type CyclePreviewInput = CyclePreviewRequest & { brandId: string; accountId: string };

/** The three honest outcomes of an as-if-converted preview. `unavailable` is the one that
 *  matters: the optimizer-cycle-preview edge (or the service behind it) is not deployed yet
 *  (404/501), which the dialog renders as a quiet "not available yet" line rather than an
 *  error wall — the feature ships ahead of the service and must degrade gracefully. */
export type CyclePreviewOutcome =
  | { status: 'ready'; preview: CyclePreviewResponse }
  | { status: 'unavailable' }
  | { status: 'error' };

/** Run the read-only "as-if-converted" full preview via the optimizer-cycle-preview edge.
 *  NEVER throws: a not-yet-deployed edge (404/501) is a described `unavailable` outcome, not
 *  an exception, because the dialog renders that difference. Reads only — zero writes. */
async function fetchCyclePreview(input: CyclePreviewInput): Promise<CyclePreviewOutcome> {
  const { data, error } = await getClient().functions.invoke('optimizer-cycle-preview', {
    body: {
      brandId: input.brandId,
      accountId: input.accountId,
      snapshots: input.snapshots,
      objective: input.objective,
      mode: input.mode,
      total: input.total,
    },
  });
  if (error) {
    const status = (error as { context?: { status?: number } } | null)?.context?.status;
    if (status === 404 || status === 501) return { status: 'unavailable' };
    return { status: 'error' };
  }
  const parsed = CyclePreviewResponseSchema.safeParse(data);
  if (!parsed.success) return { status: 'error' };
  return { status: 'ready', preview: parsed.data };
}

/** Apply (or preview) a scored run's proposed ad-set budgets on Meta via the
 *  optimizer-apply-run edge. `dryRun:true` (default) returns the would-write set with
 *  ZERO writes; `dryRun:false` performs the real Meta write (recommend-mode human apply).
 *  Observe portfolios hard-refuse on the service (`reason: observe_mode`). */
async function applyRunBudgets(request: ApplyRunRequest): Promise<ApplyRunResponse | null> {
  const { data, error } = await getClient().functions.invoke('optimizer-apply-run', {
    body: {
      portfolio_id: request.portfolio_id,
      ...(request.brandId ? { brandId: request.brandId } : {}),
      ...(request.accountId ? { accountId: request.accountId } : {}),
      ...(request.run_id ? { run_id: request.run_id } : {}),
      dryRun: request.dryRun ?? true,
      ...(request.authorized_by ? { authorized_by: request.authorized_by } : {}),
    },
  });
  if (error) throw (await edgeNeedsAdmin(error)) ?? new Error('optimizer-apply-run unreachable');
  const parsed = ApplyRunResponseSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** Revert one prior ad-set budget write to its pre-write value via the
 *  optimizer-apply-revert edge. `dryRun:true` (default) returns the single would-write with
 *  ZERO writes; `dryRun:false` performs the real Meta write back to the recorded prior.
 *  Observe portfolios hard-refuse on the service (`reason: observe_mode`). */
async function revertApplyBudget(request: ApplyRevertRequest): Promise<ApplyRevertResponse | null> {
  const { data, error } = await getClient().functions.invoke('optimizer-apply-revert', {
    body: {
      audit_id: request.audit_id,
      portfolio_id: request.portfolio_id,
      ...(request.brandId ? { brandId: request.brandId } : {}),
      ...(request.accountId ? { accountId: request.accountId } : {}),
      dryRun: request.dryRun ?? true,
    },
  });
  if (error) throw new Error('optimizer-apply-revert unreachable');
  const parsed = ApplyRevertResponseSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** Execute cycle items marked approved_pending (held → human approved) via
 *  optimizer-apply-approved → service /apply/approved. Same response envelope as apply-run. */
async function applyApprovedBudgets(request: ApplyRunRequest): Promise<ApplyRunResponse | null> {
  const { data, error } = await getClient().functions.invoke('optimizer-apply-approved', {
    body: {
      portfolio_id: request.portfolio_id,
      ...(request.brandId ? { brandId: request.brandId } : {}),
      ...(request.accountId ? { accountId: request.accountId } : {}),
      dryRun: request.dryRun ?? true,
    },
  });
  if (error) {
    throw (await edgeNeedsAdmin(error)) ?? new Error('optimizer-apply-approved unreachable');
  }
  const parsed = ApplyRunResponseSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** The single-rec status flip. Only the rec id, the target status, and (for creative kinds)
 *  the fulfilment route reach the RPC — portfolio_id / expected_status on the full request
 *  schema are for the MCP surface, not this write. `route` chooses task vs generation for an
 *  approved creative recommendation; omit it to let the backend follow the portfolio's autogen
 *  config. */
type SetRecommendationStatusInput = Pick<
  SetRecommendationStatusRequest,
  'recommendation_id' | 'status' | 'route'
>;

async function setRecommendationStatus(request: SetRecommendationStatusInput): Promise<void> {
  // The RPC parameter is p_rec_id — p_recommendation_id does not exist and PostgREST
  // rejects the call with PGRST202 (function not found in the schema cache).
  const { error } = await getClient().rpc('optimizer_set_recommendation_status', {
    p_rec_id: request.recommendation_id,
    p_status: request.status,
    ...(request.route ? { p_route: request.route } : {}),
  });
  if (error) throw new Error('Failed to update recommendation');
}

async function setRenewalTaskStatus(taskId: string, status: string): Promise<void> {
  const { error } = await getClient().rpc('optimizer_set_renewal_task_status', {
    p_task_id: taskId,
    p_status: status,
  });
  if (error) throw new Error('Failed to update renewal task');
}

async function updatePortfolio(
  input: {
    portfolio_id: string;
    patch: UpdatePortfolioPatch;
  },
  uiTranslate?: ScaleCopy,
): Promise<void> {
  const { error } = await getClient().rpc('optimizer_update_portfolio', {
    p_portfolio_id: input.portfolio_id,
    p_patch: input.patch,
  });
  if (error) {
    const needsAdmin = rpcNeedsAdmin(error);
    if (needsAdmin) throw needsAdmin;
    const code = pgErrorCode(error);
    // 23505 = unique_violation on (brand, account, name) among non-archived rows.
    const message =
      code === '23505'
        ? uiTranslate
          ? uiTranslate('optimizerRpcNameTaken')
          : 'A portfolio with that name already exists for this ad account.'
        : uiTranslate
          ? uiTranslate('optimizerRpcUpdateFailed')
          : 'Could not update the portfolio. The optimizer backend may not be reachable yet.';
    throw new OptimizerRpcError(message, code);
  }
}

async function unenrollAdset(input: { portfolio_id: string; adset_id: string }): Promise<void> {
  const { error } = await getClient().rpc('optimizer_unenroll_adset', {
    p_portfolio_id: input.portfolio_id,
    p_adset_id: input.adset_id,
  });
  if (error) throw new Error('Failed to remove ad set from the portfolio');
}

/** Persist plain-text ad-set names onto the enrolled roster, filling blanks only
 *  (the RPC never clobbers a real name). Used by the workspace self-heal: rows
 *  enrolled before names were forwarded render raw Meta ids until this fills them
 *  from the account-snapshot read the workspace already loads. Returns rows filled. */
async function backfillAdsetNames(input: {
  portfolio_id: string;
  names: Record<string, string>;
}): Promise<number> {
  const { data, error } = await getClient().rpc('optimizer_backfill_adset_names', {
    p_portfolio_id: input.portfolio_id,
    p_names: input.names,
  });
  if (error) throw new Error('Failed to backfill ad-set names');
  return Number(data ?? 0);
}

/** The autopilot kill-switch — instantly halt (or resume) this portfolio's autonomous
 *  budget writes without losing its apply_mode. Audited server-side (portfolio_audits). */
async function setAutopilotPaused(input: {
  portfolio_id: string;
  paused: boolean;
  reason?: string;
}): Promise<void> {
  const { error } = await getClient().rpc('optimizer_set_autopilot_paused', {
    p_portfolio_id: input.portfolio_id,
    p_paused: input.paused,
    p_reason: input.reason ?? null,
  });
  if (error) throw rpcNeedsAdmin(error) ?? new Error('Could not update the autopilot kill-switch.');
}

/** Approve one proposed budget change (per-item apply). Records the approval intent +
 *  the approver server-side; the optimizer service then executes it through the same
 *  ledger-guarded, audited write path. */
async function requestApplyItem(input: { run_id: string; adset_id: string }): Promise<void> {
  const { error } = await getClient().rpc('optimizer_request_apply_item', {
    p_run_id: input.run_id,
    p_adset_id: input.adset_id,
  });
  if (error) throw rpcNeedsAdmin(error) ?? new Error('Could not approve this budget change.');
}

/** Approve MANY proposed budget changes in ONE round-trip (the Action Log's multi-select
 *  "Approve selected"). Flips every named cycle item to approved_pending; the drain
 *  (optimizer-apply-approved) then writes them as a single batch. Returns how many rows
 *  the RPC actually flipped. */
async function requestApplyItemsBatch(
  input: RequestApplyItemsRequest,
): Promise<{ approved: number }> {
  const { data, error } = await getClient().rpc('optimizer_request_apply_items', {
    p_run_id: input.run_id,
    p_adset_ids: input.adset_ids,
  });
  if (error) throw rpcNeedsAdmin(error) ?? new Error('Could not approve these budget changes.');
  const parsed = z.number().int().nonnegative().safeParse(data);
  return { approved: parsed.success ? parsed.data : 0 };
}

/** Set the status of MANY recommendations at once (the Action Log's multi-select approve
 *  of pause / fatigue recs). Approving a pause rec is what a later "Pause N ad sets" drain
 *  reads back via optimizer_get_approved_pause_recs. Returns the number of rows updated. */
async function setRecommendationStatuses(input: {
  rec_ids: string[];
  status: RecommendationStatus;
}): Promise<{ updated: number }> {
  const { data, error } = await getClient().rpc('optimizer_set_recommendation_statuses', {
    p_rec_ids: input.rec_ids,
    p_status: input.status,
  });
  if (error) throw new Error('Could not update these recommendations.');
  const parsed = z.number().int().nonnegative().safeParse(data);
  return { updated: parsed.success ? parsed.data : 0 };
}

/** Drain APPROVED ad-set pause recommendations into real Meta pauses via
 *  optimizer-apply-adset-status → service /apply/adset-status. `dryRun:true` (default)
 *  returns the would-pause set with ZERO writes; `dryRun:false` performs the real,
 *  ledger-guarded, audited pause. Pause is HUMAN-ONLY in every tier and observe portfolios
 *  hard-refuse on the service (`reason: observe_mode`). Returns null on a malformed body. */
async function applyAdsetStatusDrain(
  request: ApplyAdsetStatusRequest,
): Promise<ApplyAdsetStatusResponse | null> {
  const { data, error } = await getClient().functions.invoke('optimizer-apply-adset-status', {
    body: {
      portfolio_id: request.portfolio_id,
      ...(request.brandId ? { brandId: request.brandId } : {}),
      ...(request.accountId ? { accountId: request.accountId } : {}),
      dryRun: request.dryRun ?? true,
      ...(request.authorized_by ? { authorized_by: request.authorized_by } : {}),
    },
  });
  if (error) throw new Error('optimizer-apply-adset-status unreachable');
  const parsed = ApplyAdsetStatusResponseSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

async function archivePortfolio(portfolioId: string): Promise<void> {
  const { error } = await getClient().rpc('optimizer_archive_portfolio', {
    p_portfolio_id: portfolioId,
  });
  if (error) throw new Error('Failed to archive the portfolio');
}

/** Restore = flip status back to active. Surfaces the name-collision case (an
 *  active portfolio already owns this name) as a clean, actionable message. */
async function restorePortfolio(
  input: { portfolio_id: string; name: string },
  uiTranslate?: ScaleCopy,
): Promise<void> {
  try {
    await updatePortfolio(
      { portfolio_id: input.portfolio_id, patch: { status: 'active' } },
      uiTranslate,
    );
  } catch (err) {
    if (err instanceof OptimizerRpcError && err.code === '23505') {
      throw new OptimizerRpcError(
        uiTranslate
          ? uiTranslate('optimizerRpcRestoreNameTaken', { name: input.name })
          : `A portfolio named "${input.name}" already exists — rename it before restoring.`,
        '23505',
      );
    }
    throw err;
  }
}

// ── Read hooks (React Query) ─────────────────────────────────────────────────

const EMPTY_ACCOUNTS: AdAccount[] = [];
const EMPTY_CPA: CpaSeriesPoint[] = [];
const EMPTY_SPEND_BY_OBJECTIVE: SpendByObjectiveRow[] = [];
const EMPTY_RENEWALS: RenewalTask[] = [];
const EMPTY_LOGS: OptimizerLogRow[] = [];
const EMPTY_ACTIONS: OptimizerActionFeedRow[] = [];
const EMPTY_SNAPSHOTS: AdSetSnapshot[] = [];
const EMPTY_TARGETING: AdsetTargeting[] = [];
const EMPTY_INACTIVE_WINDOWS: InactiveAdsetWindows[] = [];
const EMPTY_ENROLLED: PortfolioAdset[] = [];
const EMPTY_ACCOUNT_ENROLLMENTS: AccountEnrollment[] = [];
const EMPTY_TIMELINE_EVENTS: TimelineEvent[] = [];
const EMPTY_WINRATES: AdsetCreativeWinRateRow[] = [];
const EMPTY_ADS: AdsetAd[] = [];
const EMPTY_AD_TRENDS: AdDailyTrend[] = [];
const EMPTY_AD_ANGLES: PaidAdAngle[] = [];

const FIVE_MINUTES = 5 * 60 * 1_000;
const TEN_MINUTES = 10 * 60 * 1_000;
const THIRTY_MINUTES = 30 * 60 * 1_000;
// Meta throttles on repeated snapshot reads, so a manual refresh is gated behind a
// client-side cooldown. In-memory only (per hook instance) — a page reload clears it.
const SNAPSHOTS_REFRESH_COOLDOWN_MS = 120_000;

/** The shared read bound (src/lib/api/timeout.ts), on the promise rather than the socket: the
 *  Supabase client already bounds the socket, and this keeps a parse or a second hop from
 *  holding a panel past it. A bound that fires is never retried (`retryUnlessTimeout`), so a
 *  dead read reaches OptimizerOffline at the bound, not at the bound times the retries. */
function withReadTimeout<T>(promise: Promise<T>, ms: number = READ_TIMEOUT_MS): Promise<T> {
  return withTimeout(promise, ms, 'optimizer read');
}

type OptimizerReadOptions<T> = {
  queryKey: readonly unknown[];
  queryFn: () => Promise<T>;
  empty: T;
  enabled: boolean;
  staleTime: number;
  gcTime?: number;
  refetchInterval?: number | false;
  /** Shown while the first fetch for this key runs — never cached as the answer. */
  placeholderData?: () => NoInfer<T> | undefined;
  /** The read's bound; READ_TIMEOUT_MS unless the read is known to reach a platform live. */
  timeoutMs?: number;
};

/** A small query adapter keeps the existing surface ergonomics (`data` is always
 * a renderable model) while React Query owns request lifecycle, retries and cache. */
function useOptimizerRead<T>({
  queryKey,
  queryFn,
  empty,
  enabled,
  staleTime,
  gcTime = THIRTY_MINUTES,
  refetchInterval = false,
  placeholderData,
  timeoutMs = READ_TIMEOUT_MS,
}: OptimizerReadOptions<T>) {
  const query = useQuery({
    queryKey,
    queryFn: () => withReadTimeout(queryFn(), timeoutMs),
    enabled,
    staleTime,
    gcTime,
    refetchInterval,
    retry: retryUnlessTimeout(1),
    placeholderData: placeholderData as UseQueryOptions<T>['placeholderData'],
  });

  return { ...query, data: query.data ?? empty };
}

/** The one brand read every portfolio view selects from. */
function brandPortfoliosQuery(brandId: string) {
  return {
    queryKey: optimizerQueryKeys.portfolios(brandId),
    queryFn: () => withReadTimeout(fetchPortfolios(brandId)),
    enabled: Boolean(brandId),
    staleTime: FIVE_MINUTES,
    gcTime: THIRTY_MINUTES,
    retry: retryUnlessTimeout(1),
  };
}

/** The selected account's portfolios. `data` stays the PortfolioListItem[] every
 *  consumer already renders; the scope counts ride alongside so the surface can tell
 *  "this brand has no portfolios" (onboarding) apart from "they are all on another ad
 *  account" (a notice naming that account).
 *
 *  One cache entry per brand: the page shell (account null) and the tab (the selected
 *  account) used to key separately, so the tab re-ran the identical RPC after the shell's
 *  read landed, and every account switch ran it again. `hasAnswer` separates "never read"
 *  from "read once, the latest refresh failed" — React Query keeps the last data on a
 *  failed refetch, and the surface must keep painting it rather than go offline. */
export function useOptimizerPortfolios(brandId: string, adAccountId: string | null) {
  const select = useCallback(
    (brand: BrandPortfolios) => scopeToAccount(brand.rows, adAccountId, brand.dropped),
    [adAccountId],
  );
  const query = useQuery({ ...brandPortfoliosQuery(brandId), select });
  const scope = query.data ?? EMPTY_PORTFOLIO_SCOPE;

  return {
    ...query,
    hasAnswer: query.data !== undefined,
    data: scope.portfolios,
    brandPortfolios: scope.brandPortfolios,
    brandPortfolioCount: scope.brandPortfolioCount,
    otherAccountIds: scope.otherAccountIds,
    droppedRowCount: scope.droppedRowCount,
  };
}

export function useOptimizerAdAccounts(brandId: string) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.adAccounts(brandId),
    queryFn: () => fetchAdAccounts(brandId),
    empty: EMPTY_ACCOUNTS,
    enabled: Boolean(brandId),
    staleTime: FIVE_MINUTES,
  });
}

/**
 * The account a Meta-only read (ad-set or campaign snapshots, the ad-set inventory) may post, or
 * null. paid-media-metrics reads whatever id it is handed as a Meta ad account, and Scale selects
 * a Google customer on its Google platform: every Optimizer view under it posted that id to the
 * Meta reader, two or three 404s on each Marca Rosa and MarcaAzul page
 * (PP-DT-E-optimizer-meta-reads-on-google-account). The brand's account list names each account's
 * platform, so an account it names on any other platform is never posted. An account it does not
 * name (one a portfolio still holds after it was unassigned) is read as before, and so is every
 * account when the list could not be read: `accounts` null.
 */
export function metaReadAccountId(
  adAccountId: string | null,
  accounts: readonly AdAccount[] | null,
): string | null {
  if (!adAccountId) return null;
  const wanted = bareAccountId(adAccountId);
  const listed = accounts?.find((account) => bareAccountId(account.account_id) === wanted);
  return listed && accountPlatform(listed) !== 'meta' ? null : adAccountId;
}

/** `metaReadAccountId` for a hook: nothing is posted until the brand's account list has answered
 *  (`settled`), so a Google customer is never read as Meta on the first render either. */
export function useMetaReadAccount(
  brandId: string,
  adAccountId: string | null,
): { accountId: string | null; settled: boolean } {
  const accounts = useOptimizerAdAccounts(brandId);
  const settled = accounts.isSuccess || accounts.isError;
  return {
    accountId: settled
      ? metaReadAccountId(adAccountId, accounts.isSuccess ? accounts.data : null)
      : null,
    settled,
  };
}

const EMPTY_PORTFOLIOS: PortfolioListItem[] = [];

/** One platform's portfolios for that platform's tab: brand-wide, from the same cached read as
 *  useOptimizerPortfolios, never narrowed to the ad account the page has selected (a Meta
 *  account by default, which hid every Google-only portfolio). */
export function useOptimizerPlatformPortfolios(brandId: string, platform: PlatformId) {
  const accounts = useOptimizerAdAccounts(brandId).data;
  const select = useCallback(
    (brand: BrandPortfolios) => portfoliosOnPlatform(brand.rows, platform, accounts),
    [platform, accounts],
  );
  const query = useQuery({ ...brandPortfoliosQuery(brandId), select });
  return { ...query, data: query.data ?? EMPTY_PORTFOLIOS };
}

const PLATFORM_CARDS_RPC = 'optimizer_get_platform_cards';

/** Still reading; the RPC is not deployed yet (20261015160023 ships separately, never retried);
 *  the read failed or came back in a shape the contract refuses; ready. */
export type PlatformCardsState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error' }
  | { status: 'ready'; cards: AccountCandidate[] };

async function fetchPlatformCards(
  brandId: string,
  platform: PlatformId,
): Promise<AccountCandidate[]> {
  const { data, error } = await getClient().rpc(PLATFORM_CARDS_RPC, {
    p_brand_id: brandId,
    p_platform: platform,
  });
  if (error) {
    if (isMissingRpcError(error)) throw new MissingRpcError(PLATFORM_CARDS_RPC);
    throw new Error(`${PLATFORM_CARDS_RPC} failed: ${rpcErrorText(error)}`);
  }
  // Whole-list parse, unlike the account read's per-row tolerance: one card the contract
  // refuses makes the list an error, never a shorter list that reads as "nothing to decide".
  const parsed = z.array(accountCandidateSchema).safeParse(data);
  if (!parsed.success) {
    console.error(`${PLATFORM_CARDS_RPC} returned cards that do not match accountCandidateSchema`, {
      issues: parsed.error.issues,
    });
    throw new Error(`${PLATFORM_CARDS_RPC} returned cards that no longer match the contract`);
  }
  return parsed.data;
}

/** One platform's pending cards across the brand's portfolios (optimizer_get_platform_cards). */
export function useOptimizerPlatformCards(
  brandId: string,
  platform: PlatformId,
): PlatformCardsState {
  const query = useQuery({
    queryKey: optimizerQueryKeys.platformCards(brandId, platform),
    queryFn: () => withReadTimeout(fetchPlatformCards(brandId, platform)),
    enabled: Boolean(brandId),
    staleTime: FIVE_MINUTES,
    retry: (failures, error) => !(error instanceof MissingRpcError) && failures < 1,
  });
  // One state object per answer, so a reader's memo keyed on it holds between renders.
  const { isError, error, data } = query;
  return useMemo((): PlatformCardsState => {
    if (isError) {
      return error instanceof MissingRpcError ? { status: 'unavailable' } : { status: 'error' };
    }
    return data ? { status: 'ready', cards: data } : { status: 'loading' };
  }, [isError, error, data]);
}

/** Resolve the display currency for a specific ad account. Null when the account row carries
 *  none — the formatters print bare figures for it rather than claiming dollars. */
export function useAdAccountCurrency(brandId: string, adAccountId: string | null): string | null {
  const { data } = useOptimizerAdAccounts(brandId);
  if (!adAccountId) return null;
  const wanted = bareAccountId(adAccountId);
  return data.find((account) => bareAccountId(account.account_id) === wanted)?.currency ?? null;
}

export function useOptimizerPerformance(portfolioId: string | null) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.performance(portfolioId ?? 'none'),
    queryFn: () => fetchPerformance(portfolioId as string),
    empty: null,
    enabled: Boolean(portfolioId),
    staleTime: FIVE_MINUTES,
  });
}

async function fetchSpendByObjective(
  brandId: string,
  days: number,
): Promise<SpendByObjectiveRow[]> {
  const { data, error } = await getClient().rpc('optimizer_get_spend_by_objective', {
    p_brand_id: brandId,
    p_days: days,
  });
  if (error) throw new Error('optimizer_get_spend_by_objective unreachable');
  return z
    .array(SpendByObjectiveRowSchema)
    .catch([])
    .parse(data ?? []);
}

/** Daily spend per portfolio objective across the brand's enrolled ad sets, off the latest
 *  snapshot daily series (no Meta call). Feeds the Overview's spend-by-objective stream. */
/**
 * The account read: one strategic brief spanning every portfolio of an ad account.
 *
 * Tolerant on purpose. The row is written by a worker that may not have run yet, so a
 * missing read is an ABSENT screen section, never an error — and a row whose shape has
 * moved on is dropped rather than taking the page down with it.
 */
/**
 * Drop the rows whose shape has moved on, and KEEP the rest.
 *
 * `z.array(schema).catch([])` puts the catch on the ARRAY, so one row the Frontend does not
 * recognise — a detector the Backend shipped before a Vercel promote — silently empties every
 * other row with it. The screen then renders nothing and says nothing, which reads exactly
 * like "no findings today". Per-row is what the envelope's own comment already promises.
 */
function tolerantRows<T>(schema: z.ZodType<T>) {
  return z
    .array(z.unknown())
    .catch([])
    .transform((rows) =>
      rows.flatMap((row) => {
        const parsed = schema.safeParse(row);
        return parsed.success ? [parsed.data] : [];
      }),
    );
}

/**
 * Whether today's read can be asked for again, and what it is doing right now.
 *
 * `state` describes TODAY's row, which is not necessarily the composition being shown: a
 * re-read that is queued leaves yesterday's words on screen, dated, rather than blanking the
 * section. `stalled` is a row a dead worker left behind that nothing will ever re-claim.
 *
 * The whole block defaults to null, and that is the deploy-ordering case, not a bug: the
 * Frontend promotes before the migration is applied, `optimizer_get_account_read` answers
 * without a `refresh` key, and a screen that cannot ask must offer nothing rather than a
 * control that silently fails.
 */
export const AccountReadRefreshSchema = z
  .object({
    state: z.enum(['none', 'queued', 'generating', 'stalled', 'ready', 'failed']).catch('none'),
    requested_at: z.string().nullable().catch(null),
    requests_used: z.number().catch(0),
    requests_left: z.number().catch(0),
    can_request: z.boolean().catch(false),
    /** When the cooldown lifts. Null unless `reason` is `too_soon`. */
    retry_after: z.string().nullable().catch(null),
    reason: z
      .enum(['already_running', 'too_soon', 'daily_limit', 'no_active_portfolio'])
      .nullable()
      .catch(null),
  })
  .nullable()
  .catch(null);

export type AccountReadRefresh = z.infer<typeof AccountReadRefreshSchema>;

export const AccountReadEnvelopeSchema = z
  .object({
    utc_day: z.string().nullable().default(null),
    read: z
      .object({
        candidates: tolerantRows(accountCandidateSchema),
        guards: tolerantRows(accountCandidateSchema),
        narrative: z.string().catch(''),
        lead_reason: z.string().nullable().catch(null),
        justification_if_not_max: z.string().nullable().catch(null),
        conflicts: z.array(z.object({ a: z.string(), b: z.string(), why: z.string() })).catch([]),
        starved: tolerantRows(z.object({ detector: accountDetectorSchema, missing: z.string() })),
        // How much of the catalogue applies to what this account buys. Tolerant like the rest
        // of this envelope: a read written before the worker carried it must still render, and
        // the screen simply says nothing rather than claiming a deck size it was not told.
        deck: z
          .object({
            applies: z.number(),
            total: z.number(),
            muted: z.array(z.string()).catch([]),
          })
          .nullable()
          .catch(null),
        // What the worker ASSUMED to measure this account — the analog a custom conversion
        // was read as, and why. An assumption the product makes silently is one nobody can
        // correct, so it travels with the read rather than living only in the prompt.
        assumptions: z.array(z.string()).catch([]),
        // The family ceilings this read was composed under. Carried so the screen can
        // re-apply an approval at once rather than waiting for tomorrow's run.
        ceiling_defaults: z.record(z.string(), z.string()).catch({}),
        scale_per_day: z.number().nullable().catch(null),
        currency: z.string().nullable().catch(null),
        model: z.string().catch('deterministic'),
      })
      .nullable()
      .catch(null),
    ready_at: z.string().nullable().default(null),
    refresh: AccountReadRefreshSchema.default(null),
  })
  .nullable();

export type AccountReadEnvelope = z.infer<typeof AccountReadEnvelopeSchema>;

/** A queued or running re-read is worth checking on; anything settled is not. */
const REFRESH_IN_FLIGHT: ReadonlySet<string> = new Set(['queued', 'generating']);

async function fetchAccountRead(
  brandId: string,
  adAccountId: string,
): Promise<AccountReadEnvelope> {
  const { data, error } = await getClient().rpc('optimizer_get_account_read', {
    p_brand_id: brandId,
    p_ad_account_id: adAccountId,
  });
  if (error) throw new Error('optimizer_get_account_read unreachable');
  return AccountReadEnvelopeSchema.catch(null).parse(data ?? null);
}

/** The worker sweeps every ACCOUNT_READ_SWEEP_MS (5 min), so a queued re-read is minutes
 *  away, not seconds. Polling stops on its own: 45 ticks is a quarter of an hour, after which
 *  a row that is still `queued` is a worker problem and no amount of asking will fix it. */
const ACCOUNT_READ_POLL_MS = 20_000;
const ACCOUNT_READ_POLL_MAX_TICKS = 45;

export function useOptimizerAccountRead(brandId: string, adAccountId: string | null) {
  const queryClient = useQueryClient();
  const query = useOptimizerRead({
    queryKey: optimizerQueryKeys.accountRead(brandId, adAccountId ?? 'none'),
    queryFn: () => fetchAccountRead(brandId, adAccountId as string),
    empty: null as AccountReadEnvelope,
    enabled: Boolean(brandId && adAccountId),
    staleTime: FIVE_MINUTES,
  });

  // A re-read someone asked for lands minutes later, in another process. Without this the
  // screen would keep saying "re-reading" until the person reloaded the page — which reads
  // exactly like a request that was swallowed.
  const inFlight = REFRESH_IN_FLIGHT.has(query.data?.refresh?.state ?? 'none');
  useEffect(() => {
    if (!inFlight) return;
    const key = optimizerQueryKeys.accountRead(brandId, adAccountId ?? 'none');
    let ticks = 0;
    const timer = globalThis.setInterval(() => {
      ticks += 1;
      if (ticks > ACCOUNT_READ_POLL_MAX_TICKS) {
        globalThis.clearInterval(timer);
        return;
      }
      // `exact` because the approvals query hangs off this key as a prefix, and it has not
      // changed just because a read is being recomposed.
      void queryClient.invalidateQueries({ queryKey: key, exact: true });
    }, ACCOUNT_READ_POLL_MS);
    return () => globalThis.clearInterval(timer);
  }, [inFlight, brandId, adAccountId, queryClient]);

  return query;
}

/**
 * Asking for today's read to be composed again.
 *
 * The read is a daily snapshot written by a worker at ~00:03 UTC and then served frozen, so a
 * fix deployed at any hour was invisible until the next nightly run. This is the door.
 *
 * It costs a model call, so the server keeps the floor — a 30-minute cooldown and three
 * re-reads per account per UTC day — and answers with what it decided. The button reads
 * `can_request` off the envelope rather than guessing, so it never offers a re-read the
 * server will refuse.
 */
export function useRequestAccountRead(brandId: string, adAccountId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<AccountReadRefresh> => {
      const { data, error } = await getClient().rpc('optimizer_request_account_read', {
        p_brand_id: brandId,
        p_ad_account_id: adAccountId,
      } as never);
      if (error) throw new Error(`Could not ask for a fresh read: ${rpcErrorText(error)}`);
      return AccountReadRefreshSchema.parse(data ?? null);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: optimizerQueryKeys.accountRead(brandId, adAccountId ?? 'none'),
        exact: true,
      });
    },
  });
}

/**
 * Changing what an insight is allowed to do.
 *
 * Two RPCs rather than one polymorphic call, mirroring the migration: a family and a detector
 * are different namespaces, and conflating them is how a mistyped detector name silently
 * becomes a family nobody asked for.
 *
 * Both invalidate the account read, because the resolved state rides on each candidate — the
 * worker applied the ceiling, so the card cannot recompute it locally and be sure it agrees.
 */
/**
 * What someone has changed about what these insights may do.
 *
 * Read separately from the account read because the read is a DAILY SNAPSHOT: the worker
 * bakes `state` into it once a night and `optimizer_get_account_read` serves that frozen
 * row, so a write made at noon was invisible until the next morning. The control worked and
 * looked broken, which is worse than one that refuses.
 *
 * Absent RPCs mean "nobody changed anything", which is what the shipped ceilings already
 * answer — so this fails to an empty pair of maps rather than emptying the screen.
 */
export function useAccountApprovals(brandId: string, adAccountId: string | null) {
  return useQuery({
    queryKey: [...optimizerQueryKeys.accountRead(brandId, adAccountId ?? 'none'), 'approvals'],
    enabled: Boolean(brandId && adAccountId),
    queryFn: async () => {
      const { data, error } = await getClient().rpc('optimizer_get_account_approvals', {
        p_brand_id: brandId,
        p_ad_account_id: adAccountId,
      } as never);
      if (error) return { families: {}, insights: {} };
      return ApprovalMapsSchema.parse(data ?? {});
    },
  });
}

const ApprovalMapsSchema = z
  .object({
    families: z.record(z.string(), z.string()).catch({}),
    insights: z.record(z.string(), z.string()).catch({}),
  })
  .catch({ families: {}, insights: {} });

export function useInsightApprovalMutations(brandId: string, adAccountId: string | null) {
  const queryClient = useQueryClient();
  // Invalidating the read's key prefix covers the approvals query too, since it hangs off
  // the same key. The read itself will not have changed — that is the point of also having
  // the approvals.
  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: optimizerQueryKeys.accountRead(brandId, adAccountId ?? 'none'),
    });
  };
  const setInsight = useMutation({
    mutationFn: async (input: { detector: string; state: InsightState }) => {
      const { error } = await getClient().rpc('optimizer_set_insight_approval', {
        p_brand_id: brandId,
        p_ad_account_id: adAccountId,
        p_detector: input.detector,
        p_state: input.state,
      } as never);
      if (error) throw new Error(`Could not change this insight: ${rpcErrorText(error)}`);
    },
    onSuccess: refresh,
  });
  const setFamily = useMutation({
    mutationFn: async (input: { family: ActionFamily; state: InsightState }) => {
      const { error } = await getClient().rpc('optimizer_set_family_ceiling', {
        p_brand_id: brandId,
        p_ad_account_id: adAccountId,
        p_family: input.family,
        p_state: input.state,
      } as never);
      if (error)
        throw new Error(`Could not change what this family may do: ${rpcErrorText(error)}`);
    },
    onSuccess: refresh,
  });
  return { setInsight, setFamily };
}

export function useOptimizerSpendByObjective(brandId: string, days = 14) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.spendByObjective(brandId, days),
    queryFn: () => fetchSpendByObjective(brandId, days),
    empty: EMPTY_SPEND_BY_OBJECTIVE,
    enabled: Boolean(brandId),
    staleTime: FIVE_MINUTES,
  });
}

export function useOptimizerCpaSeries(
  portfolioId: string | null,
  limit: number = DEFAULT_CPA_SERIES_LIMIT,
) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.cpaSeries(portfolioId ?? 'none', limit),
    queryFn: () => fetchCpaSeries(portfolioId as string, limit),
    empty: EMPTY_CPA,
    enabled: Boolean(portfolioId),
    staleTime: FIVE_MINUTES,
  });
}

/** One efficiency series per portfolio, in the order the ids were given. */
export type PortfolioEfficiencySeries = {
  series: EfficiencySeriesPoint[][];
  /** True while any portfolio's series is still on its way. */
  pending: boolean;
  /** How many portfolios' series could not be read. A sum over the rest is not the account. */
  failed: number;
  /** Ask again for the ones that failed. */
  retryFailed: () => void;
};

function combineEfficiencySeries(
  results: Array<{
    data: EfficiencySeriesPoint[] | undefined;
    isPending: boolean;
    isError: boolean;
    refetch: () => unknown;
  }>,
): PortfolioEfficiencySeries {
  const failed = results.filter((result) => result.isError);
  return {
    series: results.map((result) => result.data ?? EMPTY_CPA),
    pending: results.some((result) => result.isPending),
    failed: failed.length,
    retryFailed: () => {
      for (const result of failed) void result.refetch();
    },
  };
}

/**
 * The efficiency series of every listed portfolio at once — the Overview's source for spend,
 * results and cost per result over the window, per portfolio and summed across the account.
 *
 * Same key and same limit as the detail's own read and the hover prefetch, so the three share
 * one cache entry per portfolio and opening a portfolio paints from what the Overview fetched.
 */
export function useOptimizerPortfolioEfficiency(
  portfolioIds: readonly string[],
): PortfolioEfficiencySeries {
  return useQueries({
    queries: portfolioIds.map((portfolioId) => ({
      queryKey: optimizerQueryKeys.cpaSeries(portfolioId),
      queryFn: () => withReadTimeout(fetchCpaSeries(portfolioId, DEFAULT_CPA_SERIES_LIMIT)),
      staleTime: FIVE_MINUTES,
      gcTime: THIRTY_MINUTES,
      // The Overview fires one of these per portfolio the moment the page mounts, which is
      // also when the session is still settling; two retries ride that out where one did not.
      retry: retryUnlessTimeout(2),
    })),
    combine: combineEfficiencySeries,
  });
}

/** The latest run's pacing block for every listed portfolio that holds a complete flight, by
 *  id. A row without a flight cannot have a stale verdict (`pacingPlanFreshness` reads it as
 *  not_pacing), so it is never asked for — the extra optimizer-status reads are bounded to the
 *  pacing portfolios. Same key as the detail's own read, so opening a portfolio is a cache hit.
 *  A read that fails or has not landed yet is simply absent: the row says nothing. */
export function useOptimizerPortfolioPacing(
  portfolios: readonly Pick<
    PortfolioListItem,
    'id' | 'period_start' | 'period_end' | 'period_budget'
  >[],
): Map<string, CycleRunPacing | null> {
  const flightIds = useMemo(
    () => portfolios.filter((portfolio) => flightOf(portfolio) !== null).map((p) => p.id),
    [portfolios],
  );
  return useQueries({
    queries: flightIds.map((portfolioId) => ({
      queryKey: optimizerQueryKeys.performance(portfolioId),
      queryFn: () => withReadTimeout(fetchPerformance(portfolioId)),
      staleTime: FIVE_MINUTES,
      gcTime: THIRTY_MINUTES,
      retry: retryUnlessTimeout(1),
    })),
    combine: (results) => {
      const byId = new Map<string, CycleRunPacing | null>();
      results.forEach((result, index) => {
        const id = flightIds[index];
        if (!id || result.data === undefined) return;
        const run = CycleRunRowSchema.safeParse(result.data?.latest_run);
        byId.set(id, run.success ? (run.data.pacing ?? null) : null);
      });
      return byId;
    },
  });
}

const EMPTY_SWAP_JOBS: CreativeSwapJobRow[] = [];

async function fetchCreativeSwapJobs(brandId: string): Promise<CreativeSwapJobRow[]> {
  const { data, error } = await getClient().rpc('optimizer_get_creative_swap_jobs', {
    p_brand_id: brandId,
    p_status: null,
    p_limit: 100,
  });
  if (error) throw new Error('optimizer_get_creative_swap_jobs unreachable');
  return z
    .array(CreativeSwapJobRowSchema)
    .catch([])
    .parse(data ?? []);
}

/** Every creative swap job the brand has — the "flash creatives" a recommendation
 *  spawned: queued, generating, generated, publishing, published, failed. One read per
 *  brand; rows are matched to a recommendation / ad set on the client. */
export function useOptimizerCreativeSwapJobs(brandId: string) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.creativeSwapJobs(brandId),
    queryFn: () => fetchCreativeSwapJobs(brandId),
    empty: EMPTY_SWAP_JOBS,
    enabled: Boolean(brandId),
    staleTime: 30_000,
  });
}

// ── Flash creatives ───────────────────────────────────────────────────────────
// A creative recommendation → one job on the brand's chosen Creative+ workflow → each
// variant implemented here or in another ad set. Three RPCs (migration 20260918170000).

const EMPTY_AUDIENCES: PortfolioAudienceRow[] = [];

function rpcErrorText(error: unknown): string {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : 'unknown error';
}

export type PortfolioAudienceRow = {
  adset_id: string;
  adset_name: string | null;
  targeting_hash: string | null;
  age_min?: number | null;
  age_max?: number | null;
  genders?: number[] | null;
  observed_at?: string | null;
};

async function fetchPortfolioAudiences(portfolioId: string): Promise<PortfolioAudienceRow[]> {
  const { data, error } = await getClient().rpc('optimizer_list_portfolio_audiences', {
    p_portfolio_id: portfolioId,
  } as never);
  if (error) throw new Error('optimizer_list_portfolio_audiences unreachable');
  return z
    .array(
      z
        .object({
          adset_id: z.string(),
          adset_name: z.string().nullable().default(null),
          targeting_hash: z.string().nullable().default(null),
          age_min: z.number().nullable().optional(),
          age_max: z.number().nullable().optional(),
          genders: z.array(z.number()).nullable().optional(),
          observed_at: z.string().nullable().optional(),
        })
        .loose(),
    )
    .catch([])
    .parse(data ?? []);
}

export function useOptimizerPortfolioAudiences(portfolioId: string | null) {
  return useOptimizerRead({
    queryKey: ['optimizer', 'portfolio-audiences', portfolioId ?? 'none'] as const,
    queryFn: () => fetchPortfolioAudiences(portfolioId as string),
    empty: EMPTY_AUDIENCES,
    enabled: Boolean(portfolioId),
    staleTime: FIVE_MINUTES,
  });
}

export type RequestFlashCreativesInput = {
  recommendationId: string;
  pipelineId: string;
  prompt: string;
  negativePrompt: string | null;
  referenceAssetIds: string[];
  count: number;
};

async function requestCreativeGeneration(recommendationId: string): Promise<string> {
  const { data, error } = await getClient().rpc('optimizer_request_creative_generation', {
    p_rec_id: recommendationId,
  } as never);
  if (error || !data)
    throw new Error(
      `Could not request creative generation: ${error ? rpcErrorText(error) : 'no job returned'}`,
    );
  return String(data);
}

async function requestFlashCreatives(input: RequestFlashCreativesInput): Promise<string> {
  const { data, error } = await getClient().rpc('optimizer_request_flash_creatives', {
    p_rec_id: input.recommendationId,
    p_pipeline_id: input.pipelineId,
    p_prompt: input.prompt,
    p_negative_prompt: input.negativePrompt,
    p_reference_asset_ids: input.referenceAssetIds,
    p_count: input.count,
  } as never);
  if (error) throw new Error(`Could not request flash creatives: ${rpcErrorText(error)}`);
  return String(data);
}

export type ImplementFlashCreativeInput = {
  manifest: CreativeOutputManifest;
  jobId: string;
  assetId: string;
  targetAdsetId: string;
  predecessorAdId: string | null;
};

async function implementFlashCreative(input: ImplementFlashCreativeInput): Promise<string> {
  const { data, error } = await getClient().rpc('optimizer_implement_flash_creative', {
    p_job_id: input.jobId,
    p_asset_id: input.assetId,
    p_target_adset_id: input.targetAdsetId,
    p_predecessor_ad_id: input.predecessorAdId,
    p_manifest: input.manifest,
  } as never);
  if (error) {
    throw (
      rpcNeedsAdmin(error) ?? new Error(`Could not implement the creative: ${rpcErrorText(error)}`)
    );
  }
  return String(data);
}

export function useFlashCreativeMutations(brandId: string) {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: optimizerQueryKeys.creativeSwapJobs(brandId) });
    void queryClient.invalidateQueries({ queryKey: ['optimizer'] });
  };
  const request = useMutation({ mutationFn: requestFlashCreatives, onSuccess: refresh });
  const generate = useMutation({ mutationFn: requestCreativeGeneration, onSuccess: refresh });
  const implement = useMutation({ mutationFn: implementFlashCreative, onSuccess: refresh });
  /** After a pipeline is published on the brand's behalf, the catalogue is stale. */
  const refreshPipelines = () => {
    void queryClient.invalidateQueries({ queryKey: pipelineCapabilitiesQueryKey(brandId) });
  };
  const retry = useMutation({
    mutationFn: async (jobId: string) => {
      const { error } = await getClient().rpc('optimizer_retry_creative_generation', {
        p_job_id: jobId,
      } as never);
      if (error) throw new Error(rpcErrorText(error));
    },
    onSuccess: refresh,
  });
  return { request, generate, implement, retry, refreshPipelines };
}

// ── Audience proposals ────────────────────────────────────────────────────────
// The daily audience analysis for F2/F3 ad sets, its approval and its read-back result.
// Five RPCs (migration 20260919120000); Meta is touched only by the worker, after a stamp.

const EMPTY_AUDIENCE_PROPOSALS: AudienceProposalRow[] = [];
const AUDIENCE_TRANSIENT_STATUSES = new Set([
  'queued',
  'proposing',
  'approved',
  'executing',
  'activate_requested',
  'activating',
  'undo_requested',
  'undoing',
]);

async function fetchAudienceProposals(brandId: string): Promise<AudienceProposalRow[]> {
  const { data, error } = await getClient().rpc('optimizer_get_audience_proposals', {
    p_brand_id: brandId,
    p_status: null,
    p_limit: 200,
  } as never);
  if (error) throw new Error(`optimizer_get_audience_proposals: ${rpcErrorText(error)}`);
  const rows: AudienceProposalRow[] = [];
  for (const raw of Array.isArray(data) ? data : []) {
    const parsed = audienceProposalRowSchema.safeParse(raw);
    if (parsed.success) rows.push(parsed.data);
  }
  return rows;
}

/** The brand's audience proposals. Polls every 10s while any row is in a worker phase, so
 *  a card watching "proposing…" turns into the plan without a reload. Plain useQuery (not
 *  useOptimizerRead) because the interval depends on the data. */
export function useOptimizerAudienceProposals(brandId: string) {
  const query = useQuery({
    queryKey: optimizerQueryKeys.audienceProposals(brandId),
    queryFn: () => fetchAudienceProposals(brandId),
    enabled: Boolean(brandId),
    staleTime: 10_000,
    refetchInterval: (current) => {
      const rows = (current.state.data ?? []) as AudienceProposalRow[];
      return rows.some((row) => AUDIENCE_TRANSIENT_STATUSES.has(row.status)) ? 10_000 : false;
    },
  });
  return { ...query, data: query.data ?? EMPTY_AUDIENCE_PROPOSALS };
}

async function rpcVoid(name: string, args: Record<string, unknown>, what: string): Promise<void> {
  const { error } = await getClient().rpc(name as never, args as never);
  if (error) throw rpcNeedsAdmin(error) ?? new Error(`${what}: ${rpcErrorText(error)}`);
}

export function useAudienceProposalMutations(brandId: string) {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: optimizerQueryKeys.audienceProposals(brandId) });
  };
  const request = useMutation({
    mutationFn: async (recommendationId: string) => {
      const { data, error } = await getClient().rpc('optimizer_request_audience_proposal', {
        p_rec_id: recommendationId,
      } as never);
      if (error) throw new Error(`Could not ask for an audience proposal: ${rpcErrorText(error)}`);
      return String(data);
    },
    onSuccess: refresh,
  });
  const approve = useMutation({
    mutationFn: (input: {
      proposalId: string;
      budgetMinorUnits: number;
      activate: boolean;
      mode: 'replace' | 'add';
    }) =>
      rpcVoid(
        'optimizer_approve_audience_proposal',
        {
          p_id: input.proposalId,
          p_budget_minor_units: input.budgetMinorUnits,
          p_activate: input.activate,
          p_mode: input.mode,
        },
        'Could not approve the proposal',
      ),
    onSuccess: refresh,
  });
  const cancel = useMutation({
    mutationFn: (proposalId: string) =>
      rpcVoid(
        'optimizer_cancel_audience_proposal',
        { p_id: proposalId },
        'Could not dismiss the proposal',
      ),
    onSuccess: refresh,
  });
  const activate = useMutation({
    mutationFn: (proposalId: string) =>
      rpcVoid(
        'optimizer_request_audience_proposal_activate',
        { p_id: proposalId },
        'Could not request the switch-over',
      ),
    onSuccess: refresh,
  });
  const undo = useMutation({
    mutationFn: (proposalId: string) =>
      rpcVoid(
        'optimizer_request_audience_proposal_undo',
        { p_id: proposalId },
        'Could not request the undo',
      ),
    onSuccess: refresh,
  });
  /** A failed Meta write (execute / activate / undo) on a sound plan goes back to the queue
   *  for the phase that failed; the worker picks it up as if it had never stopped. */
  const retry = useMutation({
    mutationFn: (proposalId: string) =>
      rpcVoid('optimizer_retry_audience_proposal', { p_id: proposalId }, 'Could not retry in Meta'),
    onSuccess: refresh,
  });
  return { request, approve, cancel, activate, undo, retry, refresh };
}

/** While the latest cycle has no brief yet, nudge the performance read every 30s for up
 *  to ten minutes — the worker writes the brief within a few minutes of the cycle. */
export function useHeroBriefWatch(portfolioId: string | null, waiting: boolean) {
  const queryClient = useQueryClient();
  React.useEffect(() => {
    if (!portfolioId || !waiting) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - startedAt > 10 * 60_000) {
        clearInterval(timer);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: optimizerQueryKeys.performance(portfolioId) });
    }, 30_000);
    return () => clearInterval(timer);
  }, [portfolioId, waiting, queryClient]);
}

export function useOptimizerRenewals(brandId: string) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.renewals(brandId),
    queryFn: () => fetchRenewals(brandId),
    empty: EMPTY_RENEWALS,
    enabled: Boolean(brandId),
    staleTime: FIVE_MINUTES,
  });
}

type OptimizerPagedReadOptions<TRow> = {
  queryKey: readonly unknown[];
  fetchPage: (before: string | null) => Promise<FeedPage<TRow>>;
  empty: TRow[];
  enabled: boolean;
  staleTime: number;
  refetchInterval?: number | false;
};

/** The keyset sibling of useOptimizerRead: same timeout, same retry budget, same
 *  "`data` is always a renderable model" contract — but the model grows a page at a time
 *  instead of pretending the first 100 rows are the world. `hasNextPage` is the RPC's own
 *  answer (a null cursor), so "load more" appears only when there really is more. */
function useOptimizerPagedRead<TRow extends { id: string | number }>({
  queryKey,
  fetchPage,
  empty,
  enabled,
  staleTime,
  refetchInterval = false,
}: OptimizerPagedReadOptions<TRow>) {
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => withReadTimeout(fetchPage(pageParam)),
    getNextPageParam: (lastPage: FeedPage<TRow>) => lastPage.nextBefore,
    enabled,
    staleTime,
    gcTime: THIRTY_MINUTES,
    refetchInterval,
    retry: retryUnlessTimeout(1),
  });

  const pages = query.data?.pages;
  const rows = useMemo(() => (pages ? dedupeById(pages) : empty), [pages, empty]);
  return { ...query, data: rows };
}

/** The brand's LIFECYCLE feed — "the machine ran". Money writes, config changes and
 *  recommendation decisions are NOT here; they are actions, and they live in
 *  useOptimizerActions with a before, an after and a revert. */
export function useOptimizerLogs(
  brandId: string,
  windowDays: OptimizerFeedWindowDays = 7,
  options: { archive?: boolean; enabled?: boolean } = {},
) {
  const archive = options.archive === true;
  return useOptimizerPagedRead({
    queryKey: optimizerQueryKeys.logs(brandId, windowDays, archive),
    fetchPage: (before) => fetchLogsPage(brandId, before, windowDays, archive),
    empty: EMPTY_LOGS,
    enabled: Boolean(brandId) && options.enabled !== false,
    staleTime: 30_000,
    refetchInterval: archive ? false : 30_000,
  });
}

/** The brand's ACTION feed — every state change with a before and an after, across money
 *  writes, portfolio settings and recommendation decisions. */
export function useOptimizerActions(brandId: string, windowDays: OptimizerFeedWindowDays = 7) {
  return useOptimizerPagedRead({
    queryKey: optimizerQueryKeys.actions(brandId, windowDays),
    fetchPage: (before) => fetchActionsPage(brandId, before, windowDays),
    empty: EMPTY_ACTIONS,
    enabled: Boolean(brandId),
    staleTime: 30_000,
    refetchInterval: 30_000,
  });
}

export function useOptimizerSuggestions(
  brandId: string,
  adAccountId: string | null,
  level: PortfolioLevel = 'adset',
) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.suggestions(brandId, adAccountId, level),
    queryFn: () => fetchSuggestions(brandId, adAccountId as string, level),
    empty: null,
    enabled: Boolean(brandId && adAccountId),
    staleTime: TEN_MINUTES,
    // A cache miss reads the account's ad sets from Meta live (paid-media-metrics).
    timeoutMs: PLATFORM_READ_TIMEOUT_MS,
  });
}

/** The account snapshot read as query options: one definition for every surface that reads
 *  `optimizerQueryKeys.accountSnapshots`, so the portfolio detail and the portfolio lists
 *  (whose headline figures sum it, see sections/portfolioFigure.ts) share one cache entry. */
export function accountSnapshotsQuery(
  brandId: string,
  adAccountId: string,
  level: PortfolioLevel = 'adset',
) {
  const scope = level === 'campaign' ? 'campaign_snapshots' : 'adset_snapshots';
  return {
    queryKey: optimizerQueryKeys.accountSnapshots(brandId, adAccountId, level),
    queryFn: () => withReadTimeout(fetchAccountSnapshots(brandId, adAccountId, scope, false)),
    staleTime: TEN_MINUTES,
    gcTime: THIRTY_MINUTES,
    retry: retryUnlessTimeout(1),
  };
}

/** The account's snapshots (engine input) — powers the client-side "what-if"
 *  preview. `level` selects ad sets (default) or campaigns; campaign mode reads
 *  the campaign_snapshots scope. Cached like every other read (30-min TTL).
 *
 *  `data` stays the AdSetSnapshot[] every existing consumer reads. Added on top:
 *  `fetchedAt` (the edge's real Meta read time, for the freshness chip) and a
 *  cooldown-gated `refresh()` that forces a fresh (uncached) edge read. Multiple
 *  observers of the same account/level share one React Query entry, so the picker's
 *  chip and the parent panel read the same cache with no extra network fetch. */
export function useOptimizerAccountSnapshots(
  brandId: string,
  adAccountId: string | null,
  level: PortfolioLevel = 'adset',
) {
  const scope = level === 'campaign' ? 'campaign_snapshots' : 'adset_snapshots';
  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => optimizerQueryKeys.accountSnapshots(brandId, adAccountId, level),
    [brandId, adAccountId, level],
  );
  // A Google customer selected on Scale's Google platform has no Meta snapshots to read.
  const target = useMetaReadAccount(brandId, adAccountId);
  const enabled = Boolean(brandId && target.accountId);
  const awaitingAccounts = Boolean(brandId && adAccountId) && !target.settled;

  const query = useQuery({
    ...accountSnapshotsQuery(brandId, adAccountId as string, level),
    queryKey,
    enabled,
  });

  const [cooldownUntil, setCooldownUntil] = useState(0);
  // Re-render exactly once when the cooldown lapses so the refresh control re-enables
  // without the user having to interact. In-memory; nothing persists across reloads.
  const [, forceCooldownTick] = useState(0);
  useEffect(() => {
    const remaining = cooldownUntil - Date.now();
    if (remaining <= 0) return;
    const timer = globalThis.setTimeout(() => forceCooldownTick((n) => n + 1), remaining + 50);
    return () => globalThis.clearTimeout(timer);
  }, [cooldownUntil]);

  const inCooldown = Date.now() < cooldownUntil;
  const canRefresh = enabled && !inCooldown && !query.isFetching;

  const refresh = useCallback(() => {
    if (!enabled || !adAccountId || Date.now() < cooldownUntil) return;
    setCooldownUntil(Date.now() + SNAPSHOTS_REFRESH_COOLDOWN_MS);
    // fetchQuery on the shared key forces a fresh (forceRefresh:true) edge read and
    // writes the result into the same cache both observers render from.
    void queryClient.fetchQuery({
      queryKey,
      queryFn: () => withReadTimeout(fetchAccountSnapshots(brandId, adAccountId, scope, true)),
      staleTime: 0,
    });
  }, [enabled, brandId, adAccountId, scope, cooldownUntil, queryClient, queryKey]);

  return {
    ...query,
    // Still deciding whether this account has Meta snapshots at all is still loading them.
    isLoading: query.isLoading || awaitingAccounts,
    data: query.data?.snapshots ?? EMPTY_SNAPSHOTS,
    targeting: query.data?.targeting ?? EMPTY_TARGETING,
    inactiveWindows: query.data?.inactiveWindows ?? EMPTY_INACTIVE_WINDOWS,
    timezone: query.data?.timezone ?? null,
    fetchedAt: query.data?.fetchedAt ?? null,
    budgetSummary: query.data?.budgetSummary ?? null,
    refresh,
    canRefresh,
    isRefreshing: query.isFetching,
  };
}

/** Account-wide Meta membership inventory. Separate from snapshots so paused/terminal rows
 * can power portfolio editing without ever becoming engine input. */
export function useOptimizerAdsetInventory(
  brandId: string,
  adAccountId: string | null,
  enabled = true,
) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => optimizerQueryKeys.adsetInventory(brandId, adAccountId),
    [brandId, adAccountId],
  );
  // A Google customer selected on Scale's Google platform has no Meta ad sets to list.
  const target = useMetaReadAccount(brandId, adAccountId);
  const canQuery = enabled && Boolean(brandId && target.accountId);
  const awaitingAccounts = enabled && Boolean(brandId && adAccountId) && !target.settled;
  const query = useQuery({
    queryKey,
    queryFn: () => withReadTimeout(fetchAdsetInventory(brandId, adAccountId as string, false)),
    enabled: canQuery,
    staleTime: TEN_MINUTES,
    gcTime: THIRTY_MINUTES,
    retry: retryUnlessTimeout(1),
  });

  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [, forceCooldownTick] = useState(0);
  useEffect(() => {
    const remaining = cooldownUntil - Date.now();
    if (remaining <= 0) return;
    const timer = globalThis.setTimeout(
      () => forceCooldownTick((value) => value + 1),
      remaining + 50,
    );
    return () => globalThis.clearTimeout(timer);
  }, [cooldownUntil]);

  const inCooldown = Date.now() < cooldownUntil;
  const canRefresh = canQuery && !inCooldown && !query.isFetching;
  const refresh = useCallback(() => {
    if (!canQuery || !adAccountId || Date.now() < cooldownUntil) return;
    setCooldownUntil(Date.now() + SNAPSHOTS_REFRESH_COOLDOWN_MS);
    void queryClient.fetchQuery({
      queryKey,
      queryFn: () => withReadTimeout(fetchAdsetInventory(brandId, adAccountId, true)),
      staleTime: 0,
    });
  }, [adAccountId, brandId, canQuery, cooldownUntil, queryClient, queryKey]);

  return {
    ...query,
    isLoading: query.isLoading || awaitingAccounts,
    data: (query.data?.adsets ?? []) as OptimizerAdsetInventoryItem[],
    fetchedAt: query.data?.fetchedAt ?? null,
    partial: query.data?.partial ?? false,
    truncated: query.data?.truncated ?? false,
    refresh,
    canRefresh,
    isRefreshing: query.isFetching,
  };
}

/** The enrolled-roster read as query options: one definition for every surface that reads
 *  `optimizerQueryKeys.enrolledAdsets`, so the detail, its prefetch and the Activity feed's
 *  names share one cache entry. */
export function enrolledAdsetsQuery(portfolioId: string) {
  return {
    queryKey: optimizerQueryKeys.enrolledAdsets(portfolioId),
    queryFn: () => withReadTimeout(fetchEnrolledAdsets(portfolioId)),
    staleTime: TEN_MINUTES,
    gcTime: THIRTY_MINUTES,
    retry: retryUnlessTimeout(1),
  };
}

/** The ad sets enrolled in a portfolio — powers the manage panel's pre-selection
 *  and add/remove diff. */
export function useOptimizerEnrolledAdsets(portfolioId: string | null) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.enrolledAdsets(portfolioId ?? 'none'),
    queryFn: () => fetchEnrolledAdsets(portfolioId as string),
    empty: EMPTY_ENROLLED,
    enabled: Boolean(portfolioId),
    staleTime: TEN_MINUTES,
  });
}

function accountEnrollmentsQuery(brandId: string, accountId: string) {
  return {
    queryKey: optimizerQueryKeys.accountEnrollments(brandId, accountId),
    queryFn: () => withReadTimeout(fetchAccountEnrollments(brandId, accountId)),
    staleTime: FIVE_MINUTES,
    gcTime: THIRTY_MINUTES,
    retry: retryUnlessTimeout(1),
  };
}

/** Who is enrolled in each listed portfolio, by portfolio id; null until known. The portfolios of
 *  the selected account come from ONE account-wide read. Only a portfolio on another account, or
 *  on none, is asked for by itself. */
export function useOptimizerRosters(
  brandId: string,
  accountId: string | null,
  portfolios: readonly Pick<PortfolioListItem, 'id' | 'ad_account_id'>[],
): { memberIds: Map<string, string[] | null>; pending: boolean } {
  const bareAccount = accountId ? bareAccountId(accountId) : null;
  const onAccount = (portfolio: Pick<PortfolioListItem, 'ad_account_id'>) =>
    Boolean(
      bareAccount &&
        portfolio.ad_account_id &&
        bareAccountId(portfolio.ad_account_id) === bareAccount,
    );
  const elsewhere = portfolios.filter((portfolio) => !onAccount(portfolio));
  const account = useQuery({
    ...accountEnrollmentsQuery(brandId, accountId ?? 'none'),
    enabled: Boolean(brandId && accountId) && elsewhere.length < portfolios.length,
  });
  const single = useQueries({ queries: elsewhere.map(({ id }) => enrolledAdsetsQuery(id)) });

  const memberIds = new Map<string, string[] | null>();
  for (const portfolio of portfolios) {
    if (!onAccount(portfolio)) continue;
    memberIds.set(
      portfolio.id,
      account.data
        ?.filter((enrollment) => enrollment.portfolio_id === portfolio.id)
        .map((enrollment) => enrollment.adset_id) ?? null,
    );
  }
  elsewhere.forEach((portfolio, index) => {
    memberIds.set(portfolio.id, single[index]?.data?.map((member) => member.adset_id) ?? null);
  });
  return {
    memberIds,
    pending: (account.isPending && account.isEnabled) || single.some((read) => read.isPending),
  };
}

/** Account-wide ad-set → owning-portfolio map. Backs the picker's "already in X" badge and
 *  the move disclosure on save. */
export function useOptimizerAccountEnrollments(brandId: string | null, accountId: string | null) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.accountEnrollments(brandId ?? 'none', accountId ?? 'none'),
    queryFn: () => fetchAccountEnrollments(brandId as string, accountId as string),
    empty: EMPTY_ACCOUNT_ENROLLMENTS,
    enabled: Boolean(brandId && accountId),
    staleTime: FIVE_MINUTES,
  });
}

/**
 * The latest cycle's moves this portfolio can still make, and why the rest are withdrawn
 * (see currentMoves). The membership map is read only when a move's ad set has left the
 * roster, to name where it went; until then no second read is paid for.
 */
export function useCurrentMoves(
  portfolio: PortfolioListItem,
  brandId: string,
  adAccountId: string,
  items: CycleItemRow[],
): CurrentMoves {
  const uiText = useTranslations('scale');
  const uiLocale = useLocale();
  const enrolled = useOptimizerEnrolledAdsets(portfolio.id);
  const rosterIds = useMemo(
    () => (enrolled.isSuccess ? new Set(enrolled.data.map((row) => row.adset_id)) : null),
    [enrolled.isSuccess, enrolled.data],
  );
  const unnamed = useMemo(
    () => currentMoves(items, portfolio, rosterIds, undefined, uiText, uiLocale),
    [items, portfolio, rosterIds, uiText, uiLocale],
  );
  const leftRoster = unnamed.notes.size > 0;
  const enrollments = useOptimizerAccountEnrollments(leftRoster ? brandId : null, adAccountId);
  return useMemo(
    () =>
      leftRoster
        ? currentMoves(items, portfolio, rosterIds, enrollments.data, uiText, uiLocale)
        : unnamed,
    [leftRoster, items, portfolio, rosterIds, enrollments.data, unnamed, uiText, uiLocale],
  );
}

export function useOptimizerAdsetCreativeWinrates(
  brandId: string | null,
  window: string,
  dimension: string,
) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.adsetWinrates(brandId ?? 'none', window, dimension),
    queryFn: () => fetchAdsetCreativeWinrates(brandId as string, window, dimension),
    empty: EMPTY_WINRATES,
    enabled: Boolean(brandId),
    staleTime: FIVE_MINUTES,
  });
}

export function useOptimizerTimelineEvents(portfolioId: string | null) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.timelineEvents(portfolioId ?? 'none'),
    queryFn: () => fetchTimelineEvents(portfolioId as string),
    empty: EMPTY_TIMELINE_EVENTS,
    enabled: Boolean(portfolioId),
    staleTime: FIVE_MINUTES,
  });
}

/** Self-heal for missing ad-set names: fills blank roster names from the names the
 *  caller already has (the account-snapshot read), then re-reads the roster so the
 *  labels update. No-ops when nothing was filled. */
export function useOptimizerBackfillAdsetNames(portfolioId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (names: Record<string, string>) =>
      backfillAdsetNames({ portfolio_id: portfolioId, names }),
    onSuccess: (filled) => {
      if (filled > 0) {
        queryClient.invalidateQueries({
          queryKey: optimizerQueryKeys.enrolledAdsets(portfolioId),
        });
      }
    },
  });
}

/** Archived portfolios for the "Archived" view — same account scoping as the active list. */
export function useOptimizerArchivedPortfolios(brandId: string, adAccountId: string | null) {
  const query = useOptimizerRead({
    queryKey: optimizerQueryKeys.archivedPortfolios(brandId, adAccountId),
    queryFn: () => fetchArchivedPortfolios(brandId, adAccountId),
    empty: EMPTY_PORTFOLIO_SCOPE,
    enabled: Boolean(brandId),
    staleTime: FIVE_MINUTES,
  });

  return {
    ...query,
    data: query.data.portfolios,
    brandPortfolios: query.data.brandPortfolios,
    brandPortfolioCount: query.data.brandPortfolioCount,
    otherAccountIds: query.data.otherAccountIds,
    droppedRowCount: query.data.droppedRowCount,
  };
}

/** The ads inside one ad set — lazy: pass adsetId=null to keep the read disabled
 *  until the ad-set node is expanded. */
export function useOptimizerAdsetAds(
  brandId: string,
  accountId: string | null,
  adsetId: string | null,
) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.adsetAds(adsetId ?? 'none'),
    queryFn: () => fetchAdsetAds(brandId, accountId as string, adsetId as string),
    empty: EMPTY_ADS,
    enabled: Boolean(brandId && accountId && adsetId),
    staleTime: TEN_MINUTES,
  });
}

/** Per-ad daily trends for one ad set — lazy: pass adsetId=null to keep the read
 *  disabled until an ad set is in focus. Returns [] when the scope isn't deployed
 *  yet (graceful — the creative HoverCard then shows aggregate only). */
export function useOptimizerAdDailyTrends(
  brandId: string,
  accountId: string | null,
  adsetId: string | null,
) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.adDailyTrends(adsetId ?? 'none'),
    queryFn: () => fetchAdDailyTrends(brandId, accountId as string, adsetId as string),
    empty: EMPTY_AD_TRENDS,
    enabled: Boolean(brandId && accountId && adsetId),
    staleTime: TEN_MINUTES,
  });
}

/** The creative angle labels for one ad set's ads (paid-creative-intel), read
 *  under RLS via the brand-asserting RPC. Empty until the labeling worker has
 *  processed the brand — the HoverCard then simply omits the angle line. */
async function fetchAdAngles(brandId: string, adsetId: string): Promise<PaidAdAngle[]> {
  const { data, error } = await getClient().rpc('paid_media_get_ad_angles', {
    p_brand_id: brandId,
    p_adset_ids: [adsetId],
  });
  if (error) throw new Error('paid_media_get_ad_angles unreachable');
  return z
    .array(PaidAdAngleSchema)
    .catch([])
    .parse(data ?? []);
}

/** Angle labels for the focused ad set — lazy like the other per-adset reads. */
export function useOptimizerAdAngles(
  brandId: string,
  accountId: string | null,
  adsetId: string | null,
) {
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.adAngles(adsetId ?? 'none'),
    queryFn: () => fetchAdAngles(brandId, adsetId as string),
    empty: EMPTY_AD_ANGLES,
    enabled: Boolean(brandId && accountId && adsetId),
    staleTime: TEN_MINUTES,
  });
}

/** Generate/fetch a plain-language insight for one recommendation via the
 *  optimizer-insight edge fn (durable read-through cache → Gemini on miss).
 *  Throws only on a transport failure — the edge never 500s on a Gemini problem
 *  (it returns the deterministic reason), so the tooltip always resolves. */
async function fetchOptimizerInsight(
  request: OptimizerInsightRequest,
): Promise<OptimizerInsightResponse | null> {
  const { data, error } = await getClient().functions.invoke('optimizer-insight', {
    body: request,
  });
  if (error) throw new Error('optimizer-insight unreachable');
  const parsed = OptimizerInsightResponseSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** One recommendation's insight — lazy: pass enabled=false to keep the read
 *  disabled until the tooltip opens; the result is then cached (30-min TTL) so a
 *  re-hover is instant and never re-generates. Serves enrolled recs (DB id) and
 *  what-if recs (content hash) uniformly via recommendationInsightKey. */
export function useOptimizerInsight(
  input: {
    brandId: string;
    id?: string | null;
    adsetId: string;
    kind: string;
    trigger: string;
    severity?: string | null;
    reason: string;
  },
  enabled: boolean,
) {
  const insightKey = recommendationInsightKey(input);
  return useOptimizerRead({
    queryKey: optimizerQueryKeys.insight(insightKey),
    queryFn: () =>
      fetchOptimizerInsight({
        brandId: input.brandId,
        insightKey,
        adsetId: input.adsetId,
        reason: input.reason,
        kind: input.kind,
        trigger: input.trigger,
        severity: input.severity ?? null,
      }),
    empty: null,
    enabled: Boolean(enabled && input.brandId && input.reason),
    staleTime: THIRTY_MINUTES,
  });
}

/** Poll a freshly-enrolled portfolio every five seconds for at most two minutes.
 * The scheduler remains the source of truth; polling only removes the manual
 * refresh tax while its first real cycle lands.
 *
 * Returns whether that two-minute window has LAPSED with the wait still on. The caller
 * needs it because the spinner outlives the poll: past 120s nothing is refreshing, so an
 * animation is a lie about work in progress. Report the stall and offer a retry instead. */
export function useOptimizerFirstRunPoll(active: boolean, refetch: () => unknown): boolean {
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (!active) {
      setExpired(false);
      return;
    }
    const interval = window.setInterval(() => {
      void refetchRef.current();
    }, 5_000);
    const stop = window.setTimeout(() => {
      window.clearInterval(interval);
      setExpired(true);
    }, 120_000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(stop);
    };
  }, [active]);

  return expired;
}

/** Warm the lightweight overview reads before the Optimization tab mounts. `_adAccountId`
 *  stays in the signature the page shell calls with: the portfolio read is brand-scoped, so
 *  every account view is warmed by the same entry. */
export function usePrefetchOptimizerOverview(brandId: string, _adAccountId: string | null) {
  const queryClient = useQueryClient();

  return useCallback(() => {
    void prefetchOptimizerOverview(queryClient, brandId);
  }, [brandId, queryClient]);
}

/** The Optimizer's route loader: also run from the sidebar on intent, before /scale mounts.
 *  The portfolio read uses the exact options its hook reads with, so both share one entry. */
export function prefetchOptimizerOverview(queryClient: QueryClient, brandId: string) {
  if (!brandId) return Promise.resolve();
  return Promise.all([
    queryClient.prefetchQuery(brandPortfoliosQuery(brandId)),
    queryClient.prefetchQuery({
      queryKey: optimizerQueryKeys.renewals(brandId),
      queryFn: () => withReadTimeout(fetchRenewals(brandId)),
      staleTime: FIVE_MINUTES,
    }),
  ]);
}

/** Warm a portfolio's detail-workspace reads before it opens — fired from a card's
 *  hover/focus so the workspace paints from cache instead of running its read fan-out
 *  on click. Uses the SAME query keys + staleTimes the detail hooks use, so the
 *  prefetch and the real read share one cache entry (no duplicate fetch). */
export function usePrefetchPortfolioDetail(brandId: string) {
  const queryClient = useQueryClient();

  return useCallback(
    (portfolioId: string) => {
      if (!brandId || !portfolioId) return;
      void queryClient.prefetchQuery({
        queryKey: optimizerQueryKeys.performance(portfolioId),
        queryFn: () => withReadTimeout(fetchPerformance(portfolioId)),
        staleTime: FIVE_MINUTES,
      });
      void queryClient.prefetchQuery({
        queryKey: optimizerQueryKeys.cpaSeries(portfolioId),
        queryFn: () => withReadTimeout(fetchCpaSeries(portfolioId, DEFAULT_CPA_SERIES_LIMIT)),
        staleTime: FIVE_MINUTES,
      });
      void queryClient.prefetchQuery({
        queryKey: optimizerQueryKeys.timelineEvents(portfolioId),
        queryFn: () => withReadTimeout(fetchTimelineEvents(portfolioId)),
        staleTime: FIVE_MINUTES,
      });
      void queryClient.prefetchQuery(enrolledAdsetsQuery(portfolioId));
    },
    [brandId, queryClient],
  );
}

/** Warm the performance read for every portfolio that has pending work, so the Actions
 *  queue lands from cache instead of firing one optimizer-status invoke per portfolio on
 *  tab entry. Fired from the Actions tab trigger's hover/focus. Must use the SAME predicate
 *  the tab filters on — warming only rec-bearing portfolios left every money-only group
 *  cold on entry. */
export function useWarmActionsQueue(brandId: string) {
  const queryClient = useQueryClient();

  return useCallback(
    (portfolios: PortfolioListItem[]) => {
      if (!brandId) return;
      for (const portfolio of portfolios) {
        if (!hasPendingWork(portfolio)) continue;
        void queryClient.prefetchQuery({
          queryKey: optimizerQueryKeys.performance(portfolio.id),
          queryFn: () => withReadTimeout(fetchPerformance(portfolio.id)),
          staleTime: FIVE_MINUTES,
        });
      }
    },
    [brandId, queryClient],
  );
}

// ── Mutations ───────────────────────────────────────────────────────────────

export function useOptimizerMutations(brandId: string, adAccountId: string | null) {
  const queryClient = useQueryClient();
  // The write failures below are said in the page's language where they are thrown.
  const uiText = useTranslations('scale');
  const invalidateOptimizer = () =>
    queryClient.invalidateQueries({ queryKey: optimizerQueryKeys.root });

  const create = useMutation({
    mutationFn: (request: CreatePortfolioRequest) => createPortfolio(request, uiText),
    onSuccess: invalidateOptimizer,
  });

  const enroll = useMutation({
    mutationFn: (request: EnrollRequest) => enrollAdsets(request, uiText),
    onSuccess: invalidateOptimizer,
  });

  const createPlatform = useMutation({
    mutationFn: (request: CreatePlatformPortfolioRequest) =>
      createPlatformPortfolio(request, uiText),
    onSuccess: invalidateOptimizer,
  });

  const addMembers = useMutation({
    mutationFn: (request: AddPortfolioMembersRequest) => addPortfolioMembers(request, uiText),
    onSuccess: invalidateOptimizer,
  });

  const update = useMutation({
    mutationFn: (input: Parameters<typeof updatePortfolio>[0]) => updatePortfolio(input, uiText),
    onSuccess: invalidateOptimizer,
  });

  const unenroll = useMutation({
    mutationFn: unenrollAdset,
    onSuccess: invalidateOptimizer,
  });

  const archive = useMutation({
    mutationFn: archivePortfolio,
    onSuccess: invalidateOptimizer,
  });

  const restore = useMutation({
    mutationFn: (input: { portfolio_id: string; name: string }) => restorePortfolio(input, uiText),
    onSuccess: invalidateOptimizer,
  });

  const run = useMutation({
    mutationFn: (portfolioId: string) =>
      runCycle(portfolioId, brandId, adAccountId, cachedLatestRunId(queryClient, portfolioId)),
    // Only a cycle that actually persisted a run changed anything worth re-reading. A skip
    // wrote nothing, and an unreachable service wrote nothing either.
    onSuccess: (outcome) => {
      if (outcome.status === 'ran') invalidateOptimizer();
    },
  });

  const setStatus = useMutation({
    mutationFn: setRecommendationStatus,
    onSuccess: invalidateOptimizer,
  });

  const renewal = useMutation({
    mutationFn: ({ taskId, status }: { taskId: string; status: string }) =>
      setRenewalTaskStatus(taskId, status),
    onSuccess: invalidateOptimizer,
  });

  const setPaused = useMutation({
    mutationFn: setAutopilotPaused,
    onSuccess: invalidateOptimizer,
  });

  const requestApply = useMutation({
    mutationFn: requestApplyItem,
    onSuccess: invalidateOptimizer,
  });

  // The Action Log's multi-select budget approve (one round-trip for N ad sets).
  const requestApplyItems = useMutation({
    mutationFn: requestApplyItemsBatch,
    onSuccess: invalidateOptimizer,
  });

  // The Action Log's multi-select rec approve (pause / fatigue recs in one round-trip).
  const setStatuses = useMutation({
    mutationFn: setRecommendationStatuses,
    onSuccess: invalidateOptimizer,
  });

  return {
    create,
    enroll,
    createPlatform,
    addMembers,
    update,
    unenroll,
    archive,
    restore,
    run,
    setStatus,
    setStatuses,
    renewal,
    setPaused,
    requestApply,
    requestApplyItems,
  };
}

/** Preview or apply a CBO→ABO conversion for one campaign. Instantiated PER CBO
 *  campaign row so each keeps its own pending/preview/error state. The convert dialog
 *  previews with `dryRun:true`; its Apply sends the real conversion (`dryRun:false`, bound
 *  to the previewed budgets), which makes the campaign's ad sets ABO — so a real success
 *  marks the account snapshots + suggestions stale so the now-optimizable ad sets
 *  reappear. A dry-run preview writes nothing and skips it. */
export function useConvertCbo(_brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: convertCbo,
    onSuccess: (data) => {
      if (data?.ok && data.dryRun !== true) {
        void queryClient.invalidateQueries({ queryKey: optimizerQueryKeys.root });
      }
    },
  });
}

/** The read-only "as-if-converted" full preview — run the ACTUAL optimizer engine over
 *  the synthesized post-convert ad sets and see what it WOULD reallocate. Instantiated per
 *  CBO campaign row, lazily on expander open. Writes nothing (no invalidation): it is a
 *  pure preview and never throws — the outcome carries `unavailable` when the service is
 *  not yet deployed so the dialog degrades quietly. */
export function useCyclePreview() {
  return useMutation({ mutationFn: fetchCyclePreview });
}

/** Preview or apply a portfolio's proposed reallocation. Instantiated per dialog so
 *  each keeps its own pending/preview/error state. dryRun:true = preview; dryRun:false
 *  writes budgets on Meta and invalidates the performance report. */
export function useApplyRun() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: applyRunBudgets,
    onSuccess: (data, request) => {
      if (data?.ok && data.dryRun !== true) {
        void queryClient.invalidateQueries({
          queryKey: optimizerQueryKeys.performance(request.portfolio_id),
        });
        void queryClient.invalidateQueries({ queryKey: optimizerQueryKeys.root });
      }
    },
  });
}

/** Revert one prior ad-set budget write to its recorded pre-write value. Instantiated per
 *  money log row so each keeps its own pending/preview/error state. dryRun:true = preview;
 *  dryRun:false writes the prior budget on Meta and invalidates the performance report. */
export function useRevertApply() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revertApplyBudget,
    onSuccess: (data, request) => {
      if (data?.ok && data.dryRun !== true) {
        void queryClient.invalidateQueries({
          queryKey: optimizerQueryKeys.performance(request.portfolio_id),
        });
        void queryClient.invalidateQueries({ queryKey: optimizerQueryKeys.root });
      }
    },
  });
}

/** Apply human-approved held budget changes (approved_pending → Meta). */
export function useApplyApproved() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: applyApprovedBudgets,
    onSuccess: (data, request) => {
      if (data?.ok && data.dryRun !== true) {
        void queryClient.invalidateQueries({
          queryKey: optimizerQueryKeys.performance(request.portfolio_id),
        });
        void queryClient.invalidateQueries({ queryKey: optimizerQueryKeys.root });
      }
    },
  });
}

/** One action's verdict from the service's POST /apply/actions
 *  (Continuum-Optimizer/src/multiplatform/actions/route.ts). Read loosely on purpose: the card
 *  needs the status and the refusal in words, and a field the service adds later must not turn
 *  Google's verdict into a parse failure. */
const ApplyActionResultSchema = z
  .object({
    status: z.string(),
    kind: z.string().nullable(),
    reason: z.string().optional(),
    detail: z.string().optional(),
    legs: z
      .array(
        z
          .object({
            status: z.string(),
            /** The leg's apply_audits row: what a same-day undo names. */
            auditId: z.string().nullable().optional(),
            error: z.string().optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();
export type ApplyActionResult = z.infer<typeof ApplyActionResultSchema>;

const ApplyActionsResponseSchema = z
  .object({
    ok: z.boolean(),
    dryRun: z.boolean(),
    results: z.array(ApplyActionResultSchema),
  })
  .passthrough();
export type ApplyActionsResponse = z.infer<typeof ApplyActionsResponseSchema>;

export type ApplyActionsRequest = {
  portfolio_id: string;
  actions: OptimizerAction[];
  dryRun: boolean;
  /** The recommendation the actions came from, for the ledger row. */
  recommendation_id?: string;
};

/** A platform card's approved actions through optimizer-apply-actions → service
 *  /apply/actions. dryRun:true asks Google's validate_only and reads the live value, writing
 *  nothing; dryRun:false writes, attributed to the signed-in person by the route. */
async function applyOptimizerActions(
  request: ApplyActionsRequest,
): Promise<ApplyActionsResponse | null> {
  const { data, error } = await getClient().functions.invoke('optimizer-apply-actions', {
    body: {
      portfolio_id: request.portfolio_id,
      actions: request.actions,
      dryRun: request.dryRun,
      ...(request.recommendation_id ? { recommendation_id: request.recommendation_id } : {}),
    },
  });
  if (error) throw new Error('optimizer-apply-actions unreachable');
  const parsed = ApplyActionsResponseSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export function useApplyOptimizerActions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: applyOptimizerActions,
    onSuccess: (data) => {
      if (data && data.dryRun === false) {
        void queryClient.invalidateQueries({ queryKey: optimizerQueryKeys.root });
      }
    },
  });
}

/** Undo one applied Google write (an /apply/actions leg's auditId) through
 *  optimizer-apply-action-revert → service /apply/actions/revert. dryRun:true checks every guard
 *  and Google's validate_only, writing nothing; dryRun:false writes the recorded before back.
 *  authorized_by is never sent: the edge names the signed-in person. */
async function revertOptimizerAction(
  request: ActionRevertRequest,
): Promise<ActionRevertResponse | null> {
  const { data, error } = await getClient().functions.invoke('optimizer-apply-action-revert', {
    body: {
      portfolio_id: request.portfolio_id,
      audit_id: request.audit_id,
      dryRun: request.dryRun ?? true,
    },
  });
  if (error) throw new Error('optimizer-apply-action-revert unreachable');
  const parsed = ActionRevertResponseSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export function useRevertOptimizerAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revertOptimizerAction,
    onSuccess: (data) => {
      if (data?.ok && data.dryRun === false) {
        void queryClient.invalidateQueries({ queryKey: optimizerQueryKeys.root });
      }
    },
  });
}

/** Drain approved ad-set pause recommendations into real Meta pauses. Mirrors
 *  useApplyApproved: dryRun:true previews (0 writes), dryRun:false performs the audited
 *  pause and invalidates the portfolio's performance + the whole optimizer tree so the
 *  paused ad sets and their recs re-read. */
export function useApplyAdsetStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: applyAdsetStatusDrain,
    onSuccess: (data, request) => {
      if (data?.ok && data.dryRun !== true) {
        void queryClient.invalidateQueries({
          queryKey: optimizerQueryKeys.performance(request.portfolio_id),
        });
        void queryClient.invalidateQueries({ queryKey: optimizerQueryKeys.root });
      }
    },
  });
}
