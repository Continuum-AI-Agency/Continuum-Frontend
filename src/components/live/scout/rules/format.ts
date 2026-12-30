// Pure wording for the Scout overlay: a rule as one sentence, a threshold in its unit. Unit
// tested; no figure is made up here — every number comes from the rule or the alert.

import {
  formatFigureValue,
  type LiveUnit,
  type PaidWatchAlert,
  type PaidWatchMetric,
  type PaidWatchOp,
  type PaidWatchRule,
} from '@continuum/contracts';
import { SCOUT_RULES_COPY, type ScoutRulesLocale } from './copy';

const isChangeOp = (op: PaidWatchOp) => op === 'change_up_pct' || op === 'change_down_pct';

/** The Live unit a metric's value is in. Money metrics carry no currency here (rules are
 *  account-agnostic), so they read as a bare figure — never a guessed "$". */
function metricUnit(metric: PaidWatchMetric): LiveUnit {
  if (metric === 'ctr' || metric === 'pace_pct') return 'percent';
  if (metric === 'roas') return 'multiplier';
  return 'count';
}

/** A plain number in the shared Live spelling (contracts live/format). */
function trimNumber(value: number, locale: ScoutRulesLocale): string {
  return formatFigureValue(value, 'count', undefined, locale);
}

/** A threshold in the metric's own unit: `20`, `1.5%`, `2.50×`; a % change as a percent. */
export function formatThreshold(
  metric: PaidWatchMetric,
  op: PaidWatchOp,
  value: number,
  locale: ScoutRulesLocale,
): string {
  if (isChangeOp(op)) return formatFigureValue(Math.abs(value), 'percent', undefined, locale);
  return formatFigureValue(value, metricUnit(metric), undefined, locale);
}

/** "If CPL (cost per lead) on Brand A goes over 20 (yesterday)". */
export function ruleSentence(
  rule: Pick<PaidWatchRule, 'metric' | 'op' | 'threshold' | 'window' | 'scope'>,
  locale: ScoutRulesLocale,
): string {
  const copy = SCOUT_RULES_COPY[locale];
  return copy.sentence({
    metric: copy.metric[rule.metric].split(' (')[0] ?? rule.metric,
    scope: rule.scope.name,
    op: copy.opShort[rule.op],
    threshold: formatThreshold(rule.metric, rule.op, rule.threshold, locale),
    window: copy.window[rule.window],
  });
}

/** The observed value of an alert, read against its rule's threshold. */
export function alertLine(
  alert: PaidWatchAlert,
  rule: PaidWatchRule | undefined,
  locale: ScoutRulesLocale,
): string {
  const copy = SCOUT_RULES_COPY[locale];
  if (!rule)
    return copy.observedVs(trimNumber(alert.observed, locale), trimNumber(alert.threshold, locale));
  const observed = isChangeOp(rule.op)
    ? trimNumber(alert.observed, locale)
    : formatThreshold(rule.metric, 'above', alert.observed, locale);
  return copy.observedVs(observed, formatThreshold(rule.metric, rule.op, alert.threshold, locale));
}

/** Alerts fired in the last day, for the button's badge. */
export function recentAlertCount(
  alerts: readonly PaidWatchAlert[],
  now: number = Date.now(),
): number {
  return alerts.filter((alert) => now - Date.parse(alert.firedAt) < 86_400_000).length;
}
