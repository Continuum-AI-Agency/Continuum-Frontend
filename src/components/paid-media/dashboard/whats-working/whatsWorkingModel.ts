// Shared vocabulary and pure selectors for the two "What's Working — Ads"
// surfaces: the compact verdict strip that stays on the dashboard and the
// win-rate explorer that pops out of the Scale toolbar. Both read the same
// materialized paid_media.creative_reports row, so the funnel filter, the
// labels, and the formatters live here rather than being duplicated per surface.

import type { useTranslations } from 'next-intl';
import type { UiLocale } from '@/i18n/config';
import { formatDecimal } from '@/lib/format/decimal';

type ScaleCopy = ReturnType<typeof useTranslations<'scale'>>;

import {
  type CreativeWinRateFlag,
  type CreativeWinRateRow,
  GLOBAL_ANGLE_LABELS,
  type GlobalAngleId,
  hasThinEvidence,
  type PaidCreativeVerdict,
} from '@continuum/contracts';
import { formatCurrency } from '@/components/paid-media/optimizer/format';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import { creativeAngleLabel } from '@/lib/paid-media/creativeDisplayLabels';

// The funnel filter, the thin-evidence rule and the two selectors moved into
// `@continuum/contracts` when the automations `whats_working` source began
// reading the same paid_media.creative_reports row. Re-exported here so every
// existing call site and spec in this directory is unchanged — if the dashboard
// and a scheduled report disagreed about what counts as evidence, one of them
// would be lying.
export {
  FUNNEL_TABS,
  type FunnelTab,
  hasThinEvidence,
  MIN_TRUSTWORTHY_COHORT,
  selectVerdictsByKind,
  selectWinRateRows,
  type VerdictsByKind,
} from '@continuum/contracts';

export const FLAG_LABEL: Record<CreativeWinRateFlag, string> = {
  low_evidence: 'low evidence',
  spend_concentrated: 'spend concentrated',
  warm_audience_skew: 'warm-audience skew',
  confounded: 'confounded',
  thumbnail_derived: 'thumbnail-derived',
};

// One-line "why this flag matters" copy for the explorer tooltip. Only flags that
// need explaining live here; a missing entry renders the label alone.
export const FLAG_TOOLTIP: Partial<Record<CreativeWinRateFlag, string>> = {
  thumbnail_derived:
    'Some labels here were read from Meta’s 64×64 thumbnail. Treat the visual attribute as inferred from the ad copy, not observed.',
};

export const DIMENSION_LABEL: Record<CreativeWinRateRow['dimension'], string> = {
  hook_archetype: 'Hook',
  angle: 'Angle (free text)',
  angle_id: 'Angle',
  asset_type: 'Asset',
  theme: 'Theme',
  funnel_stage: 'Funnel',
  visual_style: 'Visual style',
};

export const VERDICT_STYLE: Record<PaidCreativeVerdict['verdict'], string> = {
  // The ink of each hue on its own 10% tint: the fill colours read 2.9-3.3:1 there.
  kill: 'bg-destructive/10 text-destructive-ink',
  scale: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  iterate: 'bg-amber-500/10 text-amber-800 dark:text-amber-400',
  watch: 'bg-muted text-muted-foreground',
};

export const humanize = (value: string): string => value.replace(/_/g, ' ');

/** A closed angle id reads by its display name; every other value is humanized. */
export const categoryValueLabel = (
  row: Pick<CreativeWinRateRow, 'dimension' | 'value'>,
  uiTranslate?: ScaleCopy,
): string =>
  row.dimension === 'angle_id' && row.value in GLOBAL_ANGLE_LABELS
    ? uiTranslate
      ? creativeAngleLabel(row.value as GlobalAngleId, uiTranslate)
      : GLOBAL_ANGLE_LABELS[row.value as GlobalAngleId]
    : humanize(row.value);

export const percent = (value: number | null, locale: UiLocale = 'en'): string =>
  value === null
    ? '—'
    : new Intl.NumberFormat(intlNumberLocale(locale), {
        style: 'percent',
        maximumFractionDigits: 0,
      }).format(Math.round(value * 100) / 100);

// Money in the AD ACCOUNT's currency, through the optimizer's formatter: an unknown code
// prints the bare figure rather than "$", because "$" on a peso account misreads by ~20x.
// The report itself carries no money currency (its win-rate rows do, per account; its
// verdicts do not), so callers pass the account's code — useAdAccountCurrency on a page,
// row.currency in the explorer.
export const money = (
  value: number | null,
  currency: string | null | undefined,
  locale: UiLocale = 'en',
): string => formatCurrency(value, currency, locale);

export const isHttpUrl = (value: string | null | undefined): value is string =>
  typeof value === 'string' && /^https?:\/\//.test(value);

/** CPA read against its cohort median, e.g. "0.6x cohort median". */
export const cohortMultipleLabel = (
  verdict: PaidCreativeVerdict,
  uiTranslate?: ScaleCopy,
  locale: UiLocale = 'en',
): string | null =>
  verdict.cpaVsCohortMedian === null || verdict.cpaVsCohortMedian === undefined
    ? null
    : uiTranslate
      ? uiTranslate('chartCohortMultiple', {
          multiple: formatDecimal(verdict.cpaVsCohortMedian, 1, locale),
        })
      : `${verdict.cpaVsCohortMedian.toFixed(1)}x cohort median`;

// Explorer sections, most-decision-worthy first. Free-text angle sits last: it is
// the long tail (one ad per value, mostly) the closed `angle_id` replaced.
const DIMENSION_ORDER: CreativeWinRateRow['dimension'][] = [
  'angle_id',
  'hook_archetype',
  'theme',
  'asset_type',
  'visual_style',
  'angle',
];

export type WinRateGroup = {
  dimension: CreativeWinRateRow['dimension'];
  rows: CreativeWinRateRow[];
};

/** Rows grouped by dimension; inside a group, trustworthy cohorts first, then win rate. */
export function groupWinRatesByDimension(rows: CreativeWinRateRow[]): WinRateGroup[] {
  return DIMENSION_ORDER.map((dimension) => ({
    dimension,
    rows: rows
      .filter((row) => row.dimension === dimension)
      .sort(
        (a, b) =>
          Number(hasThinEvidence(a)) - Number(hasThinEvidence(b)) ||
          (b.winRate ?? -1) - (a.winRate ?? -1) ||
          b.eligibleAds - a.eligibleAds,
      ),
  })).filter((group) => group.rows.length > 0);
}
