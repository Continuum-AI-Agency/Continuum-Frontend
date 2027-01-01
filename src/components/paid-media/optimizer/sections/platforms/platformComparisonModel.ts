import type { useTranslations as ScaleTranslationHook } from 'next-intl';
import type { UiLocale } from '@/i18n/config';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

// The MP3 comparison row (frontend.html §7, feature 23; prototipo MP3): one column per connected
// platform, the same four figures in the same order — spend, results, cost per result, share of
// results — for the one result the platforms most often buy together. It is a block of text,
// not a chart: the cheapest platform is NAMED in a sentence and marked with a word in its
// column, never by colour alone.
//
// Read from the multi-platform producer, so it never adds what the producer keeps apart: each
// column is in its own platform's currency, and when two currencies meet there are no totals,
// no shares and no cheapest — the row says why instead.

import type { AccountPlatformMetrics, PlatformTotals } from '@continuum/contracts';
import { formatCurrency } from '../../format';
import {
  connectedTotals,
  kindWords,
  platformList,
  platformSpendFigure,
  rankedKinds,
  unreadPlatforms,
} from './accountPlatformMetricsModel';
import { AD_PLATFORMS, type AdPlatform, PLATFORM_NAMES } from './platformTabsModel';

export type ComparisonColumn = {
  platform: AdPlatform;
  /** The platform's one currency; null when its accounts bill in several. */
  currency: string | null;
  /** The platform's spend in the window; null when its accounts disagree on currency. */
  spend: number | null;
  /** This result on this platform; null when the platform bought none of it. */
  results: number | null;
  costPerResult: number | null;
  /** This platform's results over the payload's total for the compared kind
   *  (`results_by_kind[kind].results`) — only when the whole row is one currency. */
  shareOfResults: number | null;
  cheapest: boolean;
  /** The producer read nothing from this platform in the window: no figure, not "0". */
  unread: boolean;
};

export type PlatformComparison = {
  /** The compared result's KPI field ('leads', 'conversations', …); null when none is bought. */
  kind: string | null;
  /** What every share in the row is a share of: the compared kind, by name. A share without
   *  its basis read as a share of everything the account bought (PP-L3-overview-meta-share-
   *  100-where-results-say-89); null when nothing is compared or the row has no one currency. */
  shareOf: string | null;
  columns: ComparisonColumn[];
  /** Every currency the columns bill in, in column order. */
  currencies: string[];
  /** The row's one currency, or null when the columns do not share one. */
  currency: string | null;
  cheapest: { platform: AdPlatform; costPerResult: number } | null;
  /** Connected platforms the producer did not read in the window, in column order. */
  unread: AdPlatform[];
  /** Only when the row is one currency and every column was read. */
  totals: {
    currency: string;
    spend: number;
    results: number;
    costPerResult: number | null;
  } | null;
};

function byPlatformOrder(a: PlatformTotals, b: PlatformTotals): number {
  return AD_PLATFORMS.indexOf(a.platform) - AD_PLATFORMS.indexOf(b.platform);
}

/** The result most connected platforms buy; ties go to the account's largest-spend kind. */
function comparedKind(metrics: AccountPlatformMetrics, rows: PlatformTotals[]): string | null {
  const ranked = rankedKinds(metrics).map((kind) => kind.kind);
  const seen: string[] = [];
  for (const row of rows) {
    for (const kind of row.results_by_kind) if (!seen.includes(kind.kind)) seen.push(kind.kind);
  }
  const buyers = (kind: string) =>
    rows.filter((row) => row.results_by_kind.some((entry) => entry.kind === kind)).length;
  const rank = (kind: string) => {
    const index = ranked.indexOf(kind);
    return index === -1 ? ranked.length + seen.indexOf(kind) : index;
  };
  return [...seen].sort((a, b) => buyers(b) - buyers(a) || rank(a) - rank(b))[0] ?? null;
}

/** The comparison for the "All" tab, or null with fewer than two connected platforms. */
export function buildPlatformComparison(
  metrics: AccountPlatformMetrics,
): PlatformComparison | null {
  const rows = [...connectedTotals(metrics)].sort(byPlatformOrder);
  if (rows.length < 2) return null;
  const kind = comparedKind(metrics, rows);
  // A platform that was not read has no figures to bill: its accounts' currencies (a Meta
  // brand with USD and MXN accounts linked) never make the read columns "several currencies".
  const unreadSet = new Set(unreadPlatforms(metrics));
  const unread = rows.map((row) => row.platform).filter((platform) => unreadSet.has(platform));
  const billed = rows.filter((row) => !unreadSet.has(row.platform));

  const currencies = [
    ...new Set(billed.flatMap((row) => (row.currency == null ? [] : [row.currency]))),
  ];
  const oneCurrency =
    billed.length > 0 && billed.every((row) => row.currency != null) && currencies.length === 1
      ? (currencies[0] ?? null)
      : null;

  const kindOf = (row: PlatformTotals) =>
    kind == null ? null : (row.results_by_kind.find((entry) => entry.kind === kind) ?? null);
  // The denominator is the producer's figure for the kind, not a sum recomputed over the
  // columns on screen: the two agree only when every buyer of the kind is a connected column.
  const kindTotal =
    kind == null
      ? null
      : (metrics.results_by_kind.find(
          (entry) => entry.kind === kind && (oneCurrency == null || entry.currency === oneCurrency),
        ) ?? null);
  const totalResults = kindTotal?.results ?? 0;

  const priced = rows
    .flatMap((row) => {
      const cost = kindOf(row)?.cost_per_result;
      return cost == null ? [] : [{ platform: row.platform, costPerResult: cost }];
    })
    .sort((a, b) => a.costPerResult - b.costPerResult);
  const cheapest = oneCurrency != null && priced.length >= 2 ? (priced[0] ?? null) : null;

  // A share of results leaves out what the unread platform bought: none is given then.
  const shares = oneCurrency != null && totalResults > 0 && unread.length === 0;
  const columns = rows.map((row): ComparisonColumn => {
    const entry = kindOf(row);
    const notRead = unreadSet.has(row.platform);
    return {
      platform: row.platform,
      currency: notRead ? null : row.currency,
      spend: notRead ? null : platformSpendFigure(row),
      results: notRead ? null : (entry?.results ?? null),
      costPerResult: notRead ? null : (entry?.cost_per_result ?? null),
      shareOfResults: shares ? (entry?.results ?? 0) / totalResults : null,
      cheapest: cheapest?.platform === row.platform,
      unread: notRead,
    };
  });

  const kindSpend = rows.reduce((sum, row) => sum + (kindOf(row)?.spend ?? 0), 0);
  const accountSpend = metrics.spend_by_currency[0]?.spend ?? 0;
  const totals =
    oneCurrency != null && metrics.spend_by_currency.length === 1 && unread.length === 0
      ? {
          currency: oneCurrency,
          spend: accountSpend,
          results: totalResults,
          costPerResult: totalResults > 0 && kindSpend > 0 ? kindSpend / totalResults : null,
        }
      : null;

  const shareOf = shares && kindTotal != null ? kind : null;
  return { kind, shareOf, columns, currencies, currency: oneCurrency, cheapest, unread, totals };
}

function listed(parts: string[], uiTranslate?: ScaleCopy): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return uiTranslate
    ? uiTranslate('helper_c6a22df1409d', {
        v0: parts.slice(0, -1).join(', '),
        v1: parts[parts.length - 1],
      })
    : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** The row's one sentence: who buys the result cheapest, in words — or why nobody is named. */
export function cheapestSentence(
  row: PlatformComparison,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string {
  // With fewer than two platforms read there is nothing to compare: say which one was not read
  // rather than a billing sentence about the accounts of a platform that has no figures.
  if (row.unread.length > 0 && row.columns.length - row.unread.length < 2) {
    const unread = platformList(row.unread, uiLocale);
    return uiTranslate
      ? uiTranslate('platformComparisonUnread', { unread, count: row.unread.length })
      : `${unread} ${row.unread.length === 1 ? 'was' : 'were'} not read in the window, so the platforms are not compared.`;
  }
  if (row.currency == null) {
    const bills = row.columns
      .filter((column) => !column.unread)
      .map((column, index) => {
        const where =
          column.currency ??
          (uiTranslate ? uiTranslate('several_currencies_084d637') : 'several currencies');
        if (uiTranslate)
          return uiTranslate('platformBillingPart', {
            first: index === 0 ? 'yes' : 'no',
            platform: PLATFORM_NAMES[column.platform],
            currency: where,
          });
        return index === 0
          ? `${PLATFORM_NAMES[column.platform]} bills in ${where}`
          : `${PLATFORM_NAMES[column.platform]} in ${where}`;
      });
    return uiTranslate
      ? uiTranslate('helper_3ba1c64b76da', { v0: listed(bills, uiTranslate) })
      : `${listed(bills, uiTranslate)}, so their costs are not compared and nothing is added up.`;
  }
  if (row.kind == null)
    return uiTranslate
      ? uiTranslate('no_platform_bought_a_result_in_the_window_94fdf3c')
      : 'No platform bought a result in the window.';
  const words = kindWords(row.kind, uiTranslate);
  if (row.cheapest) {
    const best = row.cheapest;
    const others = row.columns
      .filter((column) => column.platform !== best.platform && column.costPerResult != null)
      .map((column) =>
        uiTranslate
          ? uiTranslate('helper_fd32956785c1', {
              v0: formatCurrency(column.costPerResult, row.currency, uiLocale),
              v1: PLATFORM_NAMES[column.platform],
            })
          : `${formatCurrency(column.costPerResult, row.currency, uiLocale)} on ${PLATFORM_NAMES[column.platform]}`,
      );
    return uiTranslate
      ? uiTranslate('helper_f7ef1d93158a', {
          v0: PLATFORM_NAMES[best.platform],
          v1: words.many,
          v2: formatCurrency(best.costPerResult, row.currency, uiLocale),
          v3: words.one,
          v4: listed(others, uiTranslate),
        })
      : `${PLATFORM_NAMES[best.platform]} buys ${words.many} cheapest: ${formatCurrency(best.costPerResult, row.currency, uiLocale)} per ${words.one}, against ${listed(others, uiTranslate)}.`;
  }
  const buyer = row.columns.find((column) => column.costPerResult != null);
  if (uiTranslate)
    return buyer
      ? uiTranslate('platformOnlyBuyer', {
          platform: PLATFORM_NAMES[buyer.platform],
          kind: words.many,
        })
      : uiTranslate('platformNoBuyer', { kind: words.many });
  return buyer
    ? `Only ${PLATFORM_NAMES[buyer.platform]} bought ${words.many} at a cost in the window.`
    : `No platform bought ${words.many} at a cost in the window.`;
}
