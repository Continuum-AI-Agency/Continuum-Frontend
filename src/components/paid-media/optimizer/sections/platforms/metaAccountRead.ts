// Meta for the overview when no Meta portfolio cycled in the window.
//
// The producer (optimizer_get_account_platform_metrics) measures Meta through the snapshots of
// ACTIVE portfolios whose last cycle lands on the window's anchor. A paused portfolio stops
// cycling, and one that has not started has never cycled, so an account whose Meta portfolios
// are all paused or new comes back connected with nothing read — while its campaigns keep
// spending. No portfolio snapshot covers that window, so including paused portfolios in the
// producer would not give the window's figure either.
//
// The ad account's own insights for the same window do: paid-media-metrics' `account_overview`
// scope, the read the Google tab already makes (fetchPaidAccountOverview). This folds that read
// in as Meta at account coverage and recomputes every figure the contract ties to it: the
// account's spend per currency, each platform's share, the top-spend fact, the kind rows and
// the cheapest facts. It only ever runs when Meta has no counted portfolio, so a portfolio
// figure and an account figure are never added together.

import {
  type AccountPlatformMetrics,
  cheapestPlatformByKind,
  type KindAcrossPlatforms,
  type PaidAccountOverview,
  type PlatformId,
  type PlatformKindResult,
  type PlatformTotals,
  type PortfolioListItem,
  portfolioMetric,
} from '@continuum/contracts';
import { portfolioPlatforms } from './platformTabsModel';

export type MetaAccountRead = { accountId: string; overview: PaidAccountOverview };

/** What this file reads of a portfolio list row. */
export type MetaPortfolioRef = Pick<
  PortfolioListItem,
  'name' | 'status' | 'ad_account_id' | 'platforms' | 'objective' | 'target_metric'
>;

/** The account_overview metric that counts each result kind. A kind with no row here (link
 *  clicks, landing-page views, …) keeps its spend unclassified rather than borrow a neighbour. */
const OVERVIEW_FIELD: Partial<Record<string, 'purchases' | 'leads' | 'conversations'>> = {
  purchases: 'purchases',
  leads: 'leads',
  conversations: 'conversations',
};

const READ_STATUSES = new Set(['active', 'paused']);
const PLATFORM_ORDER: Record<PlatformId, number> = { meta: 0, google_ads: 1, tiktok_ads: 2 };

/** optimizer._account_key for Meta: the bare account number, without Graph's `act_` prefix. */
export function metaAccountKey(accountId: string): string {
  return accountId.trim().replace(/^act_/, '');
}

function metaPortfolios(portfolios: readonly MetaPortfolioRef[]): MetaPortfolioRef[] {
  return portfolios.filter(
    (portfolio) =>
      READ_STATUSES.has(portfolio.status) &&
      portfolio.ad_account_id != null &&
      portfolio.ad_account_id.trim() !== '' &&
      portfolioPlatforms(portfolio.platforms).includes('meta'),
  );
}

/** True when the frame has Meta connected and measured nothing for it: no portfolio counted. */
export function needsMetaAccountRead(metrics: AccountPlatformMetrics): boolean {
  const meta = metrics.totals_by_platform.find((row) => row.platform === 'meta');
  return (
    meta?.connected === true &&
    meta.coverage === 'portfolios' &&
    metrics.portfolios.counted === 0
  );
}

/** The Meta ad accounts to read whole: those of the brand's active and paused Meta portfolios,
 *  once each, as the portfolios spell them. Empty when the producer already read Meta. */
export function metaAccountsToRead(
  metrics: AccountPlatformMetrics,
  portfolios: readonly MetaPortfolioRef[],
): string[] {
  if (!needsMetaAccountRead(metrics)) return [];
  const byKey = new Map<string, string>();
  for (const portfolio of metaPortfolios(portfolios)) {
    const accountId = (portfolio.ad_account_id ?? '').trim();
    if (!byKey.has(metaAccountKey(accountId))) byKey.set(metaAccountKey(accountId), accountId);
  }
  return [...byKey.values()];
}

/** The one result kind those portfolios count, or null when they count more than one (an
 *  account-level read cannot split its spend between two kinds). */
export function metaKindOf(portfolios: readonly MetaPortfolioRef[]): string | null {
  const kinds = new Set(metaPortfolios(portfolios).map((p) => portfolioMetric(p).kpiField));
  return kinds.size === 1 ? ([...kinds][0] ?? null) : null;
}

/** Names of the brand's paused Meta portfolios, for the meta line. */
export function pausedMetaPortfolios(portfolios: readonly MetaPortfolioRef[]): string[] {
  return metaPortfolios(portfolios)
    .filter((portfolio) => portfolio.status === 'paused')
    .map((portfolio) => portfolio.name);
}

function costOf(spend: number, results: number): number | null {
  return spend > 0 && results > 0 ? spend / results : null;
}

function sum(values: readonly number[]): number {
  return values.reduce((acc, value) => acc + value, 0);
}

function previousOf(read: MetaAccountRead, metric: string): number | null {
  const previous = read.overview.comparison?.[metric]?.previous;
  return typeof previous === 'number' && Number.isFinite(previous) ? previous : null;
}

function metaKindRow(
  reads: readonly MetaAccountRead[],
  kind: string | null,
  spend: number,
  priorSpend: number | null,
): PlatformKindResult | null {
  const field = kind ? OVERVIEW_FIELD[kind] : undefined;
  if (!kind || !field) return null;
  const counts = reads.map((read) => read.overview.metrics[field]);
  if (counts.some((count) => typeof count !== 'number')) return null;
  const results = sum(counts as number[]);
  const priors = reads.map((read) => previousOf(read, field));
  const priorResults =
    priorSpend != null && priors.every((value) => value != null) ? sum(priors as number[]) : null;
  return {
    kind,
    results,
    spend,
    cost_per_result: costOf(spend, results),
    prior_results: priorResults,
    prior_cost_per_result:
      priorResults == null || priorSpend == null ? null : costOf(priorSpend, priorResults),
  };
}

function withKind(
  kinds: readonly KindAcrossPlatforms[],
  row: PlatformKindResult,
  currency: string,
): KindAcrossPlatforms[] {
  const entry = {
    platform: 'meta' as const,
    results: row.results,
    spend: row.spend,
    cost_per_result: row.cost_per_result,
  };
  const at = kinds.findIndex((kind) => kind.kind === row.kind && kind.currency === currency);
  if (at < 0) {
    return [
      ...kinds,
      {
        kind: row.kind,
        currency,
        results: row.results,
        spend: row.spend,
        cost_per_result: row.cost_per_result,
        platforms: [entry],
      },
    ];
  }
  return kinds.map((kind, index) => {
    if (index !== at) return kind;
    const platforms = [...kind.platforms.filter((p) => p.platform !== 'meta'), entry].sort(
      (a, b) => PLATFORM_ORDER[a.platform] - PLATFORM_ORDER[b.platform],
    );
    const results = sum(platforms.map((p) => p.results));
    const spend = sum(platforms.map((p) => p.spend));
    return { ...kind, results, spend, cost_per_result: costOf(spend, results), platforms };
  });
}

/**
 * The frame with Meta measured from its ad accounts' own insights over the frame's window.
 * Returns the frame unchanged when Meta was already measured, nothing was read, or the accounts
 * bill in more than one currency (one Meta figure cannot add two currencies; Meta then stays
 * "not read" rather than become a sum that means nothing).
 */
export function withMetaAccountRead(
  metrics: AccountPlatformMetrics,
  reads: readonly MetaAccountRead[],
  kind: string | null,
): AccountPlatformMetrics {
  if (!needsMetaAccountRead(metrics) || reads.length === 0) return metrics;
  const currencies = new Set(reads.map((read) => read.overview.currency ?? null));
  const currency = currencies.size === 1 ? [...currencies][0] : null;
  if (!currency) return metrics;

  const spend = sum(reads.map((read) => read.overview.metrics.spend));
  const priors = reads.map((read) => previousOf(read, 'spend'));
  const priorSpend =
    metrics.prior_window != null && priors.every((value) => value != null)
      ? sum(priors as number[])
      : null;
  const kindRow = metaKindRow(reads, kind, spend, priorSpend);

  const readKeys = new Map(reads.map((read) => [metaAccountKey(read.accountId), read]));
  const listed = new Set<string>();
  const totals = metrics.totals_by_platform.map((row): PlatformTotals => {
    if (row.platform !== 'meta') return row;
    const accounts = row.accounts.map((account) => {
      const read = readKeys.get(account.account_id);
      if (!read) return account;
      listed.add(account.account_id);
      return {
        ...account,
        ingested: true,
        currency: account.currency ?? currency,
      };
    });
    for (const key of readKeys.keys()) {
      if (!listed.has(key)) accounts.push({ account_id: key, currency, ingested: true });
    }
    return {
      ...row,
      coverage: 'account',
      currency,
      accounts,
      spend,
      share_of_spend: null,
      prior_spend: priorSpend,
      spend_delta_pct:
        priorSpend != null && priorSpend > 0 ? (spend - priorSpend) / priorSpend : null,
      unclassified_spend: kindRow ? 0 : spend,
      results_by_kind: kindRow ? [kindRow] : [],
    };
  });

  const byCurrency = new Map(metrics.spend_by_currency.map((row) => [row.currency, row.spend]));
  byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + spend);
  const spendByCurrency = [...byCurrency.entries()]
    .map(([code, value]) => ({ currency: code, spend: value }))
    .sort((a, b) =>
      a.currency == null ? 1 : b.currency == null ? -1 : a.currency.localeCompare(b.currency),
    );

  const oneCurrency = spendByCurrency.length === 1 && spendByCurrency[0]?.currency != null;
  const accountSpend = oneCurrency ? (spendByCurrency[0]?.spend ?? 0) : 0;
  const shared = totals.map((row) => ({
    ...row,
    share_of_spend:
      oneCurrency && accountSpend > 0 && row.connected && row.spend != null
        ? row.spend / accountSpend
        : null,
  }));
  const top = shared
    .filter((row) => row.share_of_spend != null && row.spend != null)
    .sort(
      (a, b) =>
        (b.spend ?? 0) - (a.spend ?? 0) || PLATFORM_ORDER[a.platform] - PLATFORM_ORDER[b.platform],
    )[0];

  const kinds = kindRow
    ? withKind(metrics.results_by_kind, kindRow, currency)
    : metrics.results_by_kind;

  return {
    ...metrics,
    spend_by_currency: spendByCurrency,
    totals_by_platform: shared,
    results_by_kind: kinds,
    headline_facts: {
      top_spend:
        top?.share_of_spend != null
          ? { platform: top.platform, share_of_spend: top.share_of_spend }
          : null,
      cheapest: cheapestPlatformByKind(kinds),
    },
  };
}
