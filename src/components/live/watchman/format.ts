// Pure wording for the Watchman overlay: a rule as one sentence, a threshold in its unit. Unit
// tested; no figure is made up here — every number comes from the rule or the alert.

import type {
  PaidWatchAlert,
  PaidWatchMetric,
  PaidWatchOp,
  PaidWatchRule,
} from '@continuum/contracts';
import { WATCHMAN_COPY, type WatchmanLocale } from './copy';

const isChangeOp = (op: PaidWatchOp) => op === 'change_up_pct' || op === 'change_down_pct';

function trimNumber(value: number, locale: WatchmanLocale): string {
  return new Intl.NumberFormat(locale === 'es' ? 'es-MX' : 'en-US', {
    maximumFractionDigits: 2,
  }).format(value);
}

/** A threshold in the metric's own unit: `20`, `1.5%`, `2.5x`; a % change as a percent. */
export function formatThreshold(
  metric: PaidWatchMetric,
  op: PaidWatchOp,
  value: number,
  locale: WatchmanLocale,
): string {
  if (isChangeOp(op)) return `${trimNumber(Math.abs(value), locale)}%`;
  if (metric === 'ctr' || metric === 'pace_pct') return `${trimNumber(value, locale)}%`;
  if (metric === 'roas') return `${trimNumber(value, locale)}x`;
  return trimNumber(value, locale);
}

/** "If CPL (cost per lead) on Brand A goes over 20 (yesterday)". */
export function ruleSentence(
  rule: Pick<PaidWatchRule, 'metric' | 'op' | 'threshold' | 'window' | 'scope'>,
  locale: WatchmanLocale,
): string {
  const copy = WATCHMAN_COPY[locale];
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
  locale: WatchmanLocale,
): string {
  const copy = WATCHMAN_COPY[locale];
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
