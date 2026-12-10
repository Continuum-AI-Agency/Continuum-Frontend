// Pure model behind the ad replay: one ad's daily series played back day by day, a row of
// day-bars per KPI, and the optimizer actions that touched the ad (or its ad set) pinned to
// the day they landed.
//
// A day is judged against the ad's OWN recent past — the median of up to the seven prior
// days — never against a target, because a replay answers "when did this ad turn", not "is
// it on plan". Volume KPIs (spend, impressions) are not judged at all: more spend is neither
// good nor bad on its own, so they render as delivered/undelivered only. Polarity comes from
// `paidDeltaIsGood`, so a falling CPA or CPC is the good outcome.

import type { AdDailyTrendPoint } from '@continuum/contracts';
import { paidDeltaIsGood } from '../../metricDelta';
import type { OptimizerActionFeedRow } from '../useOptimizerData';

export type ReplayKpi = 'spend' | 'impressions' | 'ctr' | 'cpc' | 'purchases' | 'cpa' | 'roas';

/** good/bad = judged against the trailing baseline; flat = delivered but not judged (volume
 *  KPI, or too little history); none = no value that day. */
export type DayVerdict = 'good' | 'bad' | 'flat' | 'none';

export const REPLAY_KPIS: { key: ReplayKpi; label: string; judged: boolean }[] = [
  { key: 'spend', label: 'Spend', judged: false },
  { key: 'impressions', label: 'Impressions', judged: false },
  { key: 'ctr', label: 'CTR', judged: true },
  { key: 'cpc', label: 'CPC', judged: true },
  { key: 'purchases', label: 'Purchases', judged: true },
  { key: 'cpa', label: 'CPA', judged: true },
  { key: 'roas', label: 'ROAS', judged: true },
];

/** A move smaller than this, either way, is noise and stays good. */
export const BAD_DAY_THRESHOLD_PCT = 20;
const BASELINE_DAYS = 7;
const MIN_BASELINE_DAYS = 3;

export function kpiValue(point: AdDailyTrendPoint, kpi: ReplayKpi): number | null {
  // The ledger writes a zero ratio on a zero-denominator day (cpc 0 with no clicks, ctr 0 with
  // no impressions). That is "undefined", not "free" — judged, it would paint the day green.
  if (kpi === 'cpc' && point.clicks <= 0) return null;
  if (kpi === 'ctr' && point.impressions <= 0) return null;
  const value = point[kpi];
  return value == null || !Number.isFinite(value) ? null : value;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** One verdict per day for one KPI. */
export function judgeKpiDays(series: AdDailyTrendPoint[], kpi: ReplayKpi): DayVerdict[] {
  const def = REPLAY_KPIS.find((candidate) => candidate.key === kpi);
  const values = series.map((point) => kpiValue(point, kpi));
  return values.map((value, index) => {
    if (value == null) return 'none';
    if (!def?.judged) return value > 0 ? 'flat' : 'none';
    const prior = values
      .slice(Math.max(0, index - BASELINE_DAYS), index)
      .filter((v): v is number => v != null);
    if (prior.length < MIN_BASELINE_DAYS) return 'flat';
    const base = median(prior);
    if (base === 0) return value > 0 ? 'good' : 'flat';
    const deltaPct = ((value - base) / Math.abs(base)) * 100;
    if (Math.abs(deltaPct) < BAD_DAY_THRESHOLD_PCT) return 'good';
    return paidDeltaIsGood(def.label, deltaPct) ? 'good' : 'bad';
  });
}

/** The KPI over the whole played window (or up to `throughDay`), recomputed from the sums so a
 *  ratio is never an average of daily ratios. */
export function kpiAggregate(
  series: AdDailyTrendPoint[],
  kpi: ReplayKpi,
  throughDay = series.length - 1,
): number | null {
  const window = series.slice(0, throughDay + 1);
  if (window.length === 0) return null;
  const sum = (pick: (point: AdDailyTrendPoint) => number) =>
    window.reduce((total, point) => total + pick(point), 0);
  const spend = sum((p) => p.spend);
  const impressions = sum((p) => p.impressions);
  const clicks = sum((p) => p.clicks);
  const purchases = sum((p) => p.purchases);
  switch (kpi) {
    case 'spend':
      return spend;
    case 'impressions':
      return impressions;
    case 'purchases':
      return purchases;
    case 'ctr':
      return impressions > 0 ? (clicks / impressions) * 100 : null;
    case 'cpc':
      return clicks > 0 ? spend / clicks : null;
    case 'cpa':
      return purchases > 0 ? spend / purchases : null;
    case 'roas':
      return spend > 0 ? sum((p) => p.purchase_value) / spend : null;
  }
}

export type ReplayAction = { dayIndex: number; row: OptimizerActionFeedRow };

/**
 * The actions that touched this ad or its ad set, pinned to the first series day on or after
 * the day they landed. Settings rows are dropped: their `entity_id` is a column name, not an
 * entity. Rows outside the series window are dropped.
 */
export function placeReplayActions(
  series: AdDailyTrendPoint[],
  actions: readonly OptimizerActionFeedRow[],
  entityIds: readonly (string | null | undefined)[],
): ReplayAction[] {
  if (series.length === 0) return [];
  const ids = new Set(entityIds.filter((id): id is string => Boolean(id)));
  const first = series[0].date;
  const last = series.at(-1)?.date ?? first;
  return actions
    .filter((row) => row.op !== 'setting' && row.entity_id != null && ids.has(row.entity_id))
    .flatMap((row) => {
      // ponytail: the action's UTC day vs the series' account-local day — can land one day
      // early/late near midnight; use the account timezone if that ever misleads.
      const day = row.ts.slice(0, 10);
      if (day < first || day > last) return [];
      const dayIndex = series.findIndex((point) => point.date >= day);
      return dayIndex < 0 ? [] : [{ dayIndex, row }];
    })
    .sort((a, b) => a.dayIndex - b.dayIndex || a.row.ts.localeCompare(b.row.ts));
}

/** The KPI the chart plots by default: ROAS when the ad has any, else spend. */
export function defaultPrimaryKpi(series: AdDailyTrendPoint[]): ReplayKpi {
  return series.some((point) => point.roas != null) ? 'roas' : 'spend';
}
