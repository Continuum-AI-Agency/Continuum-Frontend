// Ejecutar's dates, figures and metric names, in the mockup's short forms: "mié 17", "1 dic",
// "mié 17 · 10:00", "$468 MXN", "−10%". Read in the viewer's own time zone. Figures read like the
// rest of Live (owner, 2026-12-29): money by Live's money rule, no space before a percent sign.

import {
  type ExecutionDiffRow,
  type ExecutionTarget,
  executionDiffRowWords,
  formatLiveMoney,
  liveNumberFormat,
} from '@continuum/contracts';
import type { ExecuteLocale } from './copy';

const intlLocale = (locale: ExecuteLocale) => (locale === 'es' ? 'es-AR' : 'en-US');
const clean = (text: string) => text.replace(/\./g, '').replace(/,/g, '');

/** "mié 17" / "Wed 17". */
export function shortDay(iso: string, locale: ExecuteLocale): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const weekday = clean(at.toLocaleDateString(intlLocale(locale), { weekday: 'short' }));
  return `${weekday} ${at.getDate()}`;
}

/** "1 dic" / "Dec 1". */
export function dayMonth(iso: string, locale: ExecuteLocale): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const month = clean(at.toLocaleDateString(intlLocale(locale), { month: 'short' }));
  return locale === 'es' ? `${at.getDate()} ${month}` : `${month} ${at.getDate()}`;
}

/** Since when a card has run, as its copy reads it: «desde el 17» / "since Dec 17". */
export function sinceDay(iso: string, locale: ExecuteLocale): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return locale === 'es' ? String(at.getDate()) : dayMonth(iso, locale);
}

/** "mié 17 · 10:00". */
export function dayTime(iso: string, locale: ExecuteLocale): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const time = at.toLocaleTimeString(intlLocale(locale), {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${shortDay(iso, locale)} · ${time}`;
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** "hoy", "ayer", else "mié 17". */
export function relativeDay(
  iso: string,
  locale: ExecuteLocale,
  now: Date,
  words: { today: string; yesterday: string },
): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  if (sameDay(at, now)) return words.today;
  if (sameDay(at, new Date(now.getTime() - 86_400_000))) return words.yesterday;
  return shortDay(iso, locale);
}

const METRIC_WORDS: Record<string, { es: string; en: string; money?: boolean; percent?: boolean }> =
  {
    cost_per_result: { es: 'Costo por resultado', en: 'Cost per result', money: true },
    cpa: { es: 'Costo por resultado', en: 'Cost per result', money: true },
    cost_per_lead: { es: 'Costo por lead', en: 'Cost per lead', money: true },
    cpl: { es: 'Costo por lead', en: 'Cost per lead', money: true },
    cost_per_purchase: { es: 'Costo por compra', en: 'Cost per purchase', money: true },
    cost_per_conversion: { es: 'Costo por conversión', en: 'Cost per conversion', money: true },
    purchases: { es: 'Compras', en: 'Purchases' },
    frequency: { es: 'Frecuencia', en: 'Frequency' },
    spend: { es: 'Inversión', en: 'Spend', money: true },
    results: { es: 'Resultados', en: 'Results' },
    conversions: { es: 'Conversiones', en: 'Conversions' },
    leads: { es: 'Leads', en: 'Leads' },
    reach: { es: 'Alcance', en: 'Reach' },
    impressions: { es: 'Impresiones', en: 'Impressions' },
    clicks: { es: 'Clics', en: 'Clicks' },
    ctr: { es: 'CTR', en: 'CTR', percent: true },
    cpc: { es: 'CPC', en: 'CPC', money: true },
    cpm: { es: 'CPM', en: 'CPM', money: true },
    roas: { es: 'ROAS', en: 'ROAS' },
  };

/** The metric's name as people say it ("cost_per_result" → "Costo por resultado"). */
export function metricName(metric: string | null, locale: ExecuteLocale): string {
  if (!metric) return '—';
  const known = METRIC_WORDS[metric.toLowerCase()];
  if (known) return known[locale];
  const words = metric.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * A measured figure, as the metric reads: "$468 MXN", "1.21%", "74"; digits in the brand's marks.
 * Money is said by Live's money rule (contracts formatLiveMoney) in the account's currency
 * (executionMoneyCurrency); with no known currency it is the bare figure, never a guessed "$".
 */
export function metricValue(
  value: number | null,
  metric: string | null,
  locale: ExecuteLocale,
  currency: string | null = null,
): string {
  if (value === null) return '—';
  const known = metric ? METRIC_WORDS[metric.toLowerCase()] : undefined;
  if (known?.money) return formatLiveMoney(value, currency, locale);
  const number = liveNumberFormat(locale, {
    maximumFractionDigits: Math.abs(value) < 10 ? 2 : 0,
  }).format(value);
  if (known?.percent) return `${number}%`;
  return number;
}

/** "−10%" / "+12%" (a real minus sign, as the mockup). */
export function signedPercent(change: number): string {
  if (change === 0) return '0%';
  return `${change > 0 ? '+' : '−'}${Math.abs(change)}%`;
}

/** "14 al 20 de diciembre" / "December 14 to 20": the week, its month said once when it can be. */
export function weekRange(from: Date, to: Date, locale: ExecuteLocale): string {
  const month = (at: Date) =>
    at.toLocaleDateString(intlLocale(locale), { month: 'long', timeZone: 'UTC' });
  const sameMonth = from.getUTCMonth() === to.getUTCMonth();
  if (locale === 'es')
    return sameMonth
      ? `${from.getUTCDate()} al ${to.getUTCDate()} de ${month(to)}`
      : `${from.getUTCDate()} de ${month(from)} al ${to.getUTCDate()} de ${month(to)}`;
  return sameMonth
    ? `${month(from)} ${from.getUTCDate()} to ${to.getUTCDate()}`
    : `${month(from)} ${from.getUTCDate()} to ${month(to)} ${to.getUTCDate()}`;
}

/**
 * A plan's diff row as the person reads it: "Presupuesto diario · $1.00 USD → $1.20 USD",
 * "Estado · Activa → Pausada". The words and the platform's scale are the contracts'
 * (executionDiffRowWords: Meta's own currency offsets, Google's micros); the money is spelled by
 * Live's money rule (contracts formatLiveMoney), digits in the brand's country's marks.
 */
export function diffRowWords(
  row: ExecutionDiffRow,
  target: ExecutionTarget | null,
  language: ExecuteLocale,
): { label: string; before: string; after: string } {
  return executionDiffRowWords(row, target, language, (major, currency) =>
    formatLiveMoney(major, currency, language),
  );
}
