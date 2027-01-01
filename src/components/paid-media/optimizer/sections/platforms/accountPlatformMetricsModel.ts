import type { useTranslations as ScaleTranslationHook } from 'next-intl';
import type { UiLocale } from '@/i18n/config';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

// The Overview's MP1 frame read from ONE producer — public.optimizer_get_account_platform_metrics
// (docs/optimizer-multiplatform/frontend.html §2, decisiones 3, 16, 24). Everything here is a
// pure function of that payload, so the headline, the "All" tiles and each platform tab say
// the same figures and a test can pin each sentence against the row it came from.
//
// Two rules the producer already holds, and this file never undoes: different currencies are
// never one figure (spend is per currency, a result kind is per (kind, currency)), and different
// result kinds are never one count. A share of spend exists only when the producer gave one.

import type {
  AccountPlatformMetrics,
  CheapestFact,
  KindAcrossPlatforms,
  PlatformKindResult,
  PlatformTotals,
} from '@continuum/contracts';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import { type FigureWindow, figureProps, formatCurrency } from '../../format';
import {
  accountHeadlineSegments,
  type HeadlineSegment,
  resultWords,
} from '../account/overviewModel';
import { AD_PLATFORMS, type AdPlatform, PLATFORM_NAMES } from './platformTabsModel';

/** Room for six tiles on "All": spend, up to three result kinds, decisions, autopilot. */
export const MAX_KIND_TILES = 3;
/** The frame never shows fewer than four tiles; a fourth says how many platforms read. */
export const MIN_TILES = 4;

export function figureWindowOfMetrics(metrics: AccountPlatformMetrics): FigureWindow {
  const label = metrics.window.label;
  return label === 'd3' || label === 'd7' || label === 'd14' || label === 'd30' ? label : 'none';
}

/** "7 days" — the producer's own window, never assumed. */
export function windowDaysLabel(metrics: AccountPlatformMetrics, uiTranslate?: ScaleCopy): string {
  const since = Date.parse(`${metrics.window.since}T00:00:00Z`);
  const until = Date.parse(`${metrics.window.until}T00:00:00Z`);
  const days = Math.round((until - since) / 86_400_000) + 1;
  return uiTranslate
    ? uiTranslate('platformWindowDays', { days })
    : `${days} ${days === 1 ? 'day' : 'days'}`;
}

export function kindWords(kind: string, uiTranslate?: ScaleCopy): { one: string; many: string } {
  return resultWords(kind, kind.replace(/[_-]+/g, ' '), uiTranslate);
}

export function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function platformName(platform: AdPlatform): string {
  return PLATFORM_NAMES[platform];
}

export function formatResults(count: number, uiLocale: UiLocale = 'en'): string {
  return Number.isInteger(count)
    ? count.toLocaleString(intlNumberLocale(uiLocale))
    : count.toLocaleString(intlNumberLocale(uiLocale), { maximumFractionDigits: 1 });
}

/** Every currency the account spent in, each its own figure: "23,911 MXN and 1,200 USD". */
export function spendByCurrencyLabel(
  metrics: AccountPlatformMetrics,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string {
  const parts = metrics.spend_by_currency.map((row) =>
    formatCurrency(row.spend, row.currency, uiLocale),
  );
  if (parts.length === 0) return formatCurrency(0, null, uiLocale);
  if (parts.length === 1) return parts[0] as string;
  return uiTranslate
    ? uiTranslate('helper_c6a22df1409d', {
        v0: parts.slice(0, -1).join(', '),
        v1: parts[parts.length - 1],
      })
    : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export function oneCurrency(metrics: AccountPlatformMetrics): string | null {
  const [only, ...rest] = metrics.spend_by_currency;
  return only && rest.length === 0 ? only.currency : null;
}

export function connectedTotals(metrics: AccountPlatformMetrics): PlatformTotals[] {
  return metrics.totals_by_platform.filter((row) => row.connected);
}

/**
 * Connected platforms the producer read nothing from in this window. Meta's figures come only
 * from the portfolios it counted (`coverage: 'portfolios'`), so with none counted — the one
 * Meta portfolio that cycles is paused, the active one has not cycled yet — Meta is unread,
 * whatever Meta itself spent — unless its ad accounts were then read whole (metaAccountRead.ts,
 * `coverage: 'account'`). Another platform is unread when it has no spend and none of its
 * accounts was ever ingested. An unread platform is absent from `spend_by_currency`, so a
 * total over that list is the read platforms' total, never the account's.
 */
export function unreadPlatforms(metrics: AccountPlatformMetrics): AdPlatform[] {
  return connectedTotals(metrics)
    .filter((row) =>
      row.platform === 'meta'
        ? row.coverage === 'portfolios' && metrics.portfolios.counted === 0
        : row.spend == null && row.accounts.every((account) => !account.ingested),
    )
    .map((row) => row.platform);
}

/** Connected platforms whose figures are in the frame. */
export function readPlatforms(metrics: AccountPlatformMetrics): AdPlatform[] {
  const unread = new Set(unreadPlatforms(metrics));
  return connectedTotals(metrics)
    .map((row) => row.platform)
    .filter((platform) => !unread.has(platform));
}

/** "Meta", "Meta and TikTok", in the reader's language. */
export function platformList(platforms: readonly AdPlatform[], uiLocale: UiLocale = 'en'): string {
  return new Intl.ListFormat(uiLocale, { style: 'long', type: 'conjunction' }).format(
    platforms.map(platformName),
  );
}

export function platformTotals(
  metrics: AccountPlatformMetrics,
  platform: AdPlatform,
): PlatformTotals | null {
  return metrics.totals_by_platform.find((row) => row.platform === platform) ?? null;
}

/** Which platforms the producer says are connected — the tab row's "Connect" marks. */
export function connectedFromMetrics(metrics: AccountPlatformMetrics): Record<AdPlatform, boolean> {
  const connected = (platform: AdPlatform) => platformTotals(metrics, platform)?.connected ?? false;
  return {
    meta: connected('meta'),
    google_ads: connected('google_ads'),
    tiktok_ads: connected('tiktok_ads'),
  };
}

function pct(share: number): string {
  return `${Math.round(share * 100)}%`;
}

/** The spend tile's second line: each platform's share when the account is one currency,
 *  each platform's own spend in its own currency when it is not. */
export function spendSplitLabel(
  metrics: AccountPlatformMetrics,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string {
  const unread = unreadPlatforms(metrics);
  const read = readPlatforms(metrics);
  const unreadPart =
    unread.length === 0
      ? null
      : uiTranslate
        ? uiTranslate('platformUnreadShort', { unread: platformList(unread, uiLocale) })
        : `${platformList(unread, uiLocale)} not read`;
  const spending = connectedTotals(metrics).filter((row) => row.spend != null && row.spend > 0);
  if (spending.length === 0) {
    // A platform that was not read may well have spent: "no platform spent" would say it did not.
    if (unreadPart == null)
      return uiTranslate
        ? uiTranslate('no_platform_spent_in_the_window_4b5a1f6')
        : 'no platform spent in the window';
    if (read.length === 0) return unreadPart;
    const quiet = uiTranslate
      ? uiTranslate('platformReadNoSpend', { platforms: platformList(read, uiLocale) })
      : `${platformList(read, uiLocale)}: no spend in the window`;
    return `${quiet} · ${unreadPart}`;
  }
  const split =
    oneCurrency(metrics) != null && spending.every((row) => row.share_of_spend != null)
      ? spending
          .map((row) => `${platformName(row.platform)} ${pct(row.share_of_spend as number)}`)
          .join(' · ')
      : spending
          .map(
            (row) =>
              `${platformName(row.platform)} ${formatCurrency(row.spend, row.currency, uiLocale)}`,
          )
          .join(' · ');
  return unreadPart == null ? split : `${split} · ${unreadPart}`;
}

/** The spend tile's label: "Spend · 7 days", or "Spend · Google · 7 days" when a connected
 *  platform was not read, so the figure under it is never taken for the account's. */
export function spendTileLabel(
  metrics: AccountPlatformMetrics,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string {
  const window = windowDaysLabel(metrics, uiTranslate);
  const read = readPlatforms(metrics);
  if (unreadPlatforms(metrics).length === 0 || read.length === 0) {
    return uiTranslate ? uiTranslate('template_d02860d6eac6', { v0: window }) : `Spend · ${window}`;
  }
  const platforms = platformList(read, uiLocale);
  return uiTranslate
    ? uiTranslate('platformSpendTileOf', { platforms, window })
    : `Spend · ${platforms} · ${window}`;
}

/** Why Meta is not in the figures, for the meta line: its figures come from active portfolios
 *  that cycled in the window, and there was none. Null when Meta was read or is not connected. */
export function metaUnreadReason(
  metrics: AccountPlatformMetrics,
  uiTranslate?: ScaleCopy,
): string | null {
  if (!unreadPlatforms(metrics).includes('meta')) return null;
  return uiTranslate
    ? uiTranslate('platformMetaUnreadWhy')
    : 'Meta is read from active portfolios that cycled in the window, and none did';
}

/** What the meta line says about Meta's coverage: read from the whole ad account (no portfolio
 *  cycled, metaAccountRead.ts), and which Meta portfolios are paused — the producer leaves a
 *  paused portfolio out of the frame without a word, so the page names it. */
export function metaCoverageNotes(
  metrics: AccountPlatformMetrics,
  pausedPortfolios: readonly string[] = [],
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string[] {
  const meta = metrics.totals_by_platform.find((row) => row.platform === 'meta');
  if (!meta?.connected) return [];
  const notes: string[] = [];
  if (meta.coverage === 'account') {
    notes.push(
      uiTranslate
        ? uiTranslate('platformMetaAccountRead')
        : 'Meta read from the whole ad account, since no portfolio cycled in the window',
    );
  }
  if (pausedPortfolios.length > 0) {
    const names = new Intl.ListFormat(uiLocale, { style: 'long', type: 'conjunction' }).format(
      pausedPortfolios,
    );
    notes.push(
      uiTranslate
        ? uiTranslate('platformMetaPaused', { count: pausedPortfolios.length, names })
        : `${pausedPortfolios.length === 1 ? '1 paused Meta portfolio' : `${pausedPortfolios.length} paused Meta portfolios`}: ${names}`,
    );
  }
  return notes;
}

/** The account's kinds, largest spend first: what the tiles and the sentence lead with. */
export function rankedKinds(metrics: AccountPlatformMetrics): KindAcrossPlatforms[] {
  return [...metrics.results_by_kind].sort((a, b) => b.spend - a.spend);
}

export function cheapestFor(
  metrics: AccountPlatformMetrics,
  kind: KindAcrossPlatforms,
): CheapestFact | null {
  return (
    metrics.headline_facts.cheapest.find(
      (fact) => fact.kind === kind.kind && fact.currency === kind.currency,
    ) ?? null
  );
}

/** A kind bought in two currencies is two tiles; the label says which is which. */
function kindIsSplitByCurrency(metrics: AccountPlatformMetrics, kind: string): boolean {
  return metrics.results_by_kind.filter((row) => row.kind === kind).length > 1;
}

/** "Leads · 3 platforms", "Conversations · Meta", "Leads · USD". */
export function kindTileLabel(
  metrics: AccountPlatformMetrics,
  kind: KindAcrossPlatforms,
  uiTranslate?: ScaleCopy,
): string {
  const words = capitalise(kindWords(kind.kind, uiTranslate).many);
  if (kindIsSplitByCurrency(metrics, kind.kind) && kind.currency) {
    return `${words} · ${kind.currency}`;
  }
  const [only, ...rest] = kind.platforms;
  if (only && rest.length === 0) return `${words} · ${platformName(only.platform)}`;
  return uiTranslate
    ? uiTranslate('helper_10286dd3732c', { v0: words, v1: kind.platforms.length })
    : `${words} · ${kind.platforms.length} platforms`;
}

/** "41.20 MXN each · no target · Google cheapest at 31.40 MXN" — or why there is no cost.
 *  Targets belong to portfolios, so an account-wide result has none, and the tile says so
 *  rather than leaving a neutral border unexplained. */
export function kindTileSub(
  metrics: AccountPlatformMetrics,
  kind: KindAcrossPlatforms,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string {
  if (kind.cost_per_result == null) {
    return kind.spend > 0
      ? uiTranslate
        ? uiTranslate('platformSpentNoResults', {
            spend: formatCurrency(kind.spend, kind.currency, uiLocale),
          })
        : `${formatCurrency(kind.spend, kind.currency, uiLocale)} spent, no results`
      : uiTranslate
        ? uiTranslate('platformNoSpendNoTarget')
        : 'no spend · no target';
  }
  const parts = [
    uiTranslate
      ? uiTranslate('platformEach', {
          cost: formatCurrency(kind.cost_per_result, kind.currency, uiLocale),
        })
      : `${formatCurrency(kind.cost_per_result, kind.currency, uiLocale)} each`,
    uiTranslate ? uiTranslate('no_target_8581bd7') : 'no target',
  ];
  const cheapest = cheapestFor(metrics, kind);
  if (cheapest) {
    parts.push(
      uiTranslate
        ? uiTranslate('helper_b69bb763a8a8', {
            v0: platformName(cheapest.platform),
            v1: formatCurrency(cheapest.cost_per_result, cheapest.currency, uiLocale),
          })
        : `${platformName(cheapest.platform)} cheapest at ${formatCurrency(cheapest.cost_per_result, cheapest.currency, uiLocale)}`,
    );
  }
  return parts.join(' · ');
}

/** A result tile's per-platform line, Meta then Google then TikTok: "Meta · 78 · Google · 118".
 *  Null when one platform alone bought the kind — the label already names it. */
export function kindPlatformSplit(
  kind: KindAcrossPlatforms,
  uiLocale: UiLocale = 'en',
): string | null {
  if (kind.platforms.length < 2) return null;
  return AD_PLATFORMS.flatMap((platform) => {
    const row = kind.platforms.find((entry) => entry.platform === platform);
    return row ? [`${platformName(platform)} · ${formatResults(row.results, uiLocale)}`] : [];
  }).join(' · ');
}

/** The "All" sentence: the account's spend per currency, the window and the platforms it
 *  spans, and the decisions waiting. What each kind cost is on its tile.
 *
 *  `decisionsWaiting` is the actions queue the screen's Review button opens — the portfolio
 *  list's pending recommendations and budget moves — not the producer's own
 *  `decisions_waiting`, so the sentence, the tile and the bar's "Review N" count one thing. */
export function allPlatformsHeadlineSegments(
  metrics: AccountPlatformMetrics,
  decisionsWaiting: number,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): HeadlineSegment[] {
  const window = figureWindowOfMetrics(metrics);
  const unread = unreadPlatforms(metrics);
  const read = readPlatforms(metrics);
  return accountHeadlineSegments(
    {
      partial:
        unread.length === 0
          ? undefined
          : {
              platforms: platformList(read, uiLocale),
              readCount: read.length,
              unread: platformList(unread, uiLocale),
              unreadCount: unread.length,
              window: windowDaysLabel(metrics, uiTranslate),
            },
      spends: metrics.spend_by_currency.map((row) => ({
        text: formatCurrency(row.spend, row.currency, uiLocale),
        figure: figureProps(
          `overview.spend.${row.currency ?? 'none'}`,
          row.spend,
          row.currency,
          window,
        ),
      })),
      span: uiTranslate
        ? uiTranslate('platformWindowSpan', {
            window: windowDaysLabel(metrics, uiTranslate),
            platforms: platformCountLabel(metrics, uiTranslate),
          })
        : `in ${windowDaysLabel(metrics)} ${platformCountLabel(metrics, uiTranslate)}`,
      decisions: decisionsWaiting,
    },
    uiLocale,
    uiTranslate,
  );
}

function pctMove(value: number, base: number): number | null {
  if (base <= 0) return null;
  return Math.round((value / base - 1) * 100);
}

/**
 * The account's spend against the producer's prior window, in whole percent. Only when the
 * account is one currency and every connected platform that was read carries its prior —
 * a sum missing one platform's last week would read as growth that never happened.
 */
export function accountSpendDeltaPct(metrics: AccountPlatformMetrics): number | null {
  const currency = oneCurrency(metrics);
  const total = metrics.spend_by_currency[0]?.spend;
  if (currency == null || total == null || metrics.prior_window == null) return null;
  const read = connectedTotals(metrics).filter((row) => row.spend != null);
  if (read.length === 0 || read.some((row) => row.prior_spend == null)) return null;
  const prior = read.reduce((sum, row) => sum + (row.prior_spend ?? 0), 0);
  return pctMove(total, prior);
}

export type KindPriorMove = {
  /** The kind's cost per result over the prior window, across the platforms that buy it. */
  priorCostPerResult: number;
  /** Whole-percent move of this window's cost against it: negative is cheaper. */
  pct: number;
};

/**
 * One kind's cost against the prior window, from each platform's own prior. A platform's prior
 * spend on the kind is its prior cost times its prior results; the producer sends no prior
 * spend per kind, so a platform with no prior results (or no prior at all) leaves the account's
 * prior unknown, and then there is no move rather than one computed from part of the account.
 */
export function kindPriorMove(
  metrics: AccountPlatformMetrics,
  kind: KindAcrossPlatforms,
): KindPriorMove | null {
  if (kind.cost_per_result == null || metrics.prior_window == null) return null;
  let priorSpend = 0;
  let priorResults = 0;
  for (const entry of kind.platforms) {
    const row = platformTotals(metrics, entry.platform)?.results_by_kind.find(
      (candidate) => candidate.kind === kind.kind,
    );
    if (!row?.prior_results || row.prior_cost_per_result == null) return null;
    priorSpend += row.prior_cost_per_result * row.prior_results;
    priorResults += row.prior_results;
  }
  if (priorResults === 0) return null;
  const priorCostPerResult = priorSpend / priorResults;
  const pct = pctMove(kind.cost_per_result, priorCostPerResult);
  return pct == null ? null : { priorCostPerResult, pct };
}

/** "Google takes 29% of the spend" — only when the producer could say it (one currency), and
 *  only between two platforms or more: with one connected, "Meta takes 100%" says nothing the
 *  headline's "on Meta" did not, and the line it added wrapped the meta line past where its
 *  one-platform placeholder ends (Overview 768 CLS 0.316). */
export function topSpendLabel(
  metrics: AccountPlatformMetrics,
  uiTranslate?: ScaleCopy,
): string | null {
  const top = metrics.headline_facts.top_spend;
  if (!top || connectedTotals(metrics).length < 2) return null;
  return uiTranslate
    ? uiTranslate('helper_2bace98c2300', {
        v0: platformName(top.platform),
        v1: pct(top.share_of_spend),
      })
    : `${platformName(top.platform)} takes ${pct(top.share_of_spend)} of the spend`;
}

export function platformCountLabel(
  metrics: AccountPlatformMetrics,
  uiTranslate?: ScaleCopy,
): string {
  const count = connectedTotals(metrics).length;
  if (count === 0) return uiTranslate ? uiTranslate('no_platform_d5d936b') : 'no platform';
  if (count === 1)
    return uiTranslate
      ? uiTranslate('helper_961d172ff2f7', {
          v0: platformName(connectedTotals(metrics)[0]?.platform as AdPlatform),
        })
      : `on ${platformName(connectedTotals(metrics)[0]?.platform as AdPlatform)}`;
  return uiTranslate
    ? uiTranslate('platformConnectedCount', { count })
    : count === 2
      ? 'across two platforms'
      : 'across three platforms';
}

/** What the frame left out, said once: Meta counts what its portfolios hold, and a
 *  portfolio on a different window (or with no cycle) is not in the sum. */
export function coverageNote(
  metrics: AccountPlatformMetrics,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string | null {
  const { excluded } = metrics.portfolios;
  if (excluded.length === 0) return null;
  // Meta read from the whole ad account leaves no portfolio's spend out of the figures.
  const meta = metrics.totals_by_platform.find((row) => row.platform === 'meta');
  if (meta?.coverage === 'account') return null;
  const noCycle = excluded.filter((row) => row.reason === 'no_cycle').length;
  if (uiTranslate) {
    const reasons = [
      noCycle > 0 ? uiTranslate('platformCoverageNoCycle', { count: noCycle }) : null,
      excluded.length - noCycle > 0
        ? uiTranslate('platformCoverageOtherWindow', { count: excluded.length - noCycle })
        : null,
    ].filter((value): value is string => value !== null);
    return uiTranslate('platformCoverageSummary', {
      count: excluded.length,
      reasons: new Intl.ListFormat(uiLocale, { style: 'long', type: 'conjunction' }).format(
        reasons,
      ),
    });
  }
  const reasons = [
    noCycle > 0 ? `${noCycle} without a cycle yet` : null,
    excluded.length - noCycle > 0 ? `${excluded.length - noCycle} on a different window` : null,
  ].filter(Boolean);
  return `${excluded.length} Meta ${excluded.length === 1 ? 'portfolio' : 'portfolios'} not counted: ${reasons.join(', ')}`;
}

// ── One platform's tab ────────────────────────────────────────────────────────────────

/** The platform's spend in its own currency, or null when its accounts bill in different
 *  currencies — then no single figure is honest. */
export function platformSpendFigure(row: PlatformTotals): number | null {
  if (row.spend == null) return null;
  const currencies = new Set(row.accounts.map((account) => account.currency));
  if (row.currency == null && currencies.size > 1) return null;
  return row.spend;
}

/** "29% of the account · +12% on the period before". */
export function platformSpendSub(
  row: PlatformTotals,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string {
  const parts: string[] = [];
  if (platformSpendFigure(row) == null && row.spend != null) {
    const codes = [...new Set(row.accounts.map((account) => account.currency ?? '?'))];
    return uiTranslate
      ? uiTranslate('helper_9e804316163e', {
          v0: new Intl.ListFormat(uiLocale, { style: 'long', type: 'conjunction' }).format(codes),
        })
      : `accounts bill in ${codes.join(' and ')} — not added up`;
  }
  if (row.share_of_spend != null)
    parts.push(
      uiTranslate
        ? uiTranslate('helper_6bce4f5b4d87', { v0: pct(row.share_of_spend) })
        : `${pct(row.share_of_spend)} of the account`,
    );
  if (row.spend_delta_pct != null) {
    const delta = Math.round(row.spend_delta_pct * 100);
    parts.push(
      uiTranslate
        ? uiTranslate('helper_01be1c360fa3', { v0: delta > 0 ? '+' : '', v1: delta })
        : `${delta > 0 ? '+' : ''}${delta}% on the period before`,
    );
  } else {
    parts.push(uiTranslate ? uiTranslate('platformNoPriorPeriod') : 'no prior period to compare');
  }
  return parts.join(' · ');
}

/** "31.40 MXN each · prev. 33.10 MXN" for one kind on one platform. */
export function platformKindSub(
  kind: PlatformKindResult,
  currency: string | null,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string {
  if (kind.cost_per_result == null) {
    return kind.spend > 0
      ? uiTranslate
        ? uiTranslate('platformSpentNoResults', {
            spend: formatCurrency(kind.spend, currency, uiLocale),
          })
        : `${formatCurrency(kind.spend, currency, uiLocale)} spent, no results`
      : uiTranslate
        ? uiTranslate('platformNoSpend')
        : 'no spend';
  }
  const parts = [
    uiTranslate
      ? uiTranslate('platformEach', {
          cost: formatCurrency(kind.cost_per_result, currency, uiLocale),
        })
      : `${formatCurrency(kind.cost_per_result, currency, uiLocale)} each`,
  ];
  if (kind.prior_cost_per_result != null) {
    parts.push(
      uiTranslate
        ? uiTranslate('helper_65ca0dc7d372', {
            v0: formatCurrency(kind.prior_cost_per_result, currency, uiLocale),
          })
        : `prev. ${formatCurrency(kind.prior_cost_per_result, currency, uiLocale)}`,
    );
  }
  return parts.join(' · ');
}

export function platformKinds(row: PlatformTotals): PlatformKindResult[] {
  return [...row.results_by_kind].sort((a, b) => b.spend - a.spend);
}

export function accountsReadLabel(row: PlatformTotals, uiTranslate?: ScaleCopy): string {
  const read = row.accounts.filter((account) => account.ingested).length;
  return uiTranslate
    ? uiTranslate('platformAccountsRead', { read, total: row.accounts.length })
    : `${read} of ${row.accounts.length} ${row.accounts.length === 1 ? 'account' : 'accounts'} read`;
}
