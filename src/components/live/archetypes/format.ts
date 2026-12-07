// How a LiveFigure reads on screen, in es or en. Pure, so every renderer and its tests spell a
// figure one way. Money follows the product's money rule through the shared helpers
// (`@/lib/money/display`, `@/lib/home/format`): the currency's own symbol and its ISO code, never
// a guessed "$". A null value is "not measured", drawn as an em dash beside words that say so —
// never a zero.
//
// Units (the contract's LiveUnit):
//   count      — a whole count, compact from 10,000 when asked ("12.4K")
//   currency   — money in `currency`
//   percent    — display units: 22 means 22 %
//   ratio      — a share 0..1 (hook rate 0.25), shown as a percent
//   multiplier — "2.35×" (ROAS, lift against a median)
//   seconds    — a duration
//   days       — a count of days
//   score      — a 0..100 score, whole

import type { LiveDelta, LiveFigure, LiveTone, LiveUnit } from '@continuum/contracts';
import { formatMoney } from '@/lib/home/format';
import { formatCurrency, joinMoneyInColumn, moneyParts } from '@/lib/money/display';
import type { ArchetypeLocale } from './copy';

export const NOT_MEASURED_GLYPH = '—';

type FigureLike = Pick<LiveFigure, 'value' | 'unit' | 'currency'>;

const numberFormatters = new Map<string, Intl.NumberFormat>();

function numberFormat(
  locale: ArchetypeLocale,
  options: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = numberFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, options);
    numberFormatters.set(key, formatter);
  }
  return formatter;
}

function countBody(value: number, locale: ArchetypeLocale, compact: boolean): string {
  // A count stays whole up to six digits (14,956 credits, not 15K); compact only beyond.
  if (compact && Math.abs(value) >= 100_000) {
    return numberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
  }
  return numberFormat(locale, {
    maximumFractionDigits: Number.isInteger(value) ? 0 : Math.abs(value) < 10 ? 2 : 1,
  }).format(value);
}

function percentOf(fraction: number, locale: ArchetypeLocale): string {
  const magnitude = Math.abs(fraction * 100);
  return numberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: magnitude > 0 && magnitude < 1 ? 2 : 1,
  }).format(fraction);
}

function unitPart(
  value: number,
  unit: 'second' | 'minute' | 'hour',
  locale: ArchetypeLocale,
): string {
  return numberFormat(locale, {
    style: 'unit',
    unit,
    unitDisplay: 'narrow',
    maximumFractionDigits: unit === 'second' ? 1 : 0,
  }).format(value);
}

/** "45s", "4m 59s", "2h 5m": the two largest units, so a duration keeps its precision. */
function durationOf(seconds: number, locale: ArchetypeLocale): string {
  const sign = seconds < 0 ? '-' : '';
  const total = Math.abs(seconds);
  if (total < 60) return `${sign}${unitPart(total, 'second', locale)}`;
  if (total < 3600) {
    const minutes = Math.floor(total / 60);
    const rest = Math.round(total - minutes * 60);
    const tail = rest > 0 ? ` ${unitPart(rest, 'second', locale)}` : '';
    return `${sign}${unitPart(minutes, 'minute', locale)}${tail}`;
  }
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total - hours * 3600) / 60);
  const tail = minutes > 0 ? ` ${unitPart(minutes, 'minute', locale)}` : '';
  return `${sign}${unitPart(hours, 'hour', locale)}${tail}`;
}

/** The value of a figure in its unit; the em dash when it was not measured. */
export function formatFigureValue(
  figure: FigureLike,
  locale: ArchetypeLocale,
  options: { compact?: boolean } = {},
): string {
  const { value, unit, currency } = figure;
  if (value == null || !Number.isFinite(value)) return NOT_MEASURED_GLYPH;
  const compact = options.compact ?? false;
  switch (unit) {
    case 'currency':
      return compact
        ? formatMoney(value, currency ?? null, locale)
        : formatCurrency(value, currency ?? null, locale);
    case 'percent':
      return percentOf(value / 100, locale);
    case 'ratio':
      return percentOf(value, locale);
    case 'multiplier':
      return `${numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}×`;
    case 'seconds':
      return durationOf(value, locale);
    case 'days':
      return numberFormat(locale, {
        style: 'unit',
        unit: 'day',
        unitDisplay: 'long',
        maximumFractionDigits: 1,
      }).format(value);
    case 'score':
      return numberFormat(locale, { maximumFractionDigits: 0 }).format(value);
    default:
      return countBody(value, locale, compact);
  }
}

/** A plain number in a figure's unit (axis ticks, gauge ends). */
export function formatInUnit(
  value: number,
  unit: LiveUnit,
  currency: string | undefined,
  locale: ArchetypeLocale,
  compact = true,
): string {
  return formatFigureValue({ value, unit, currency }, locale, { compact });
}

/** A change, signed: "+12.5%" for a relative delta, "+$1,200 MXN" for an absolute one. */
export function formatDelta(delta: LiveDelta, figure: FigureLike, locale: ArchetypeLocale): string {
  const sign = delta.value > 0 ? '+' : delta.value < 0 ? '−' : '';
  const magnitude = Math.abs(delta.value);
  const body =
    delta.kind === 'percent'
      ? percentOf(magnitude / 100, locale)
      : formatFigureValue(
          { value: magnitude, unit: figure.unit, currency: figure.currency },
          locale,
          {
            compact: true,
          },
        );
  return `${sign}${body}`;
}

/** The tone a delta reads in: good when the brand wants this direction, bad when it does not. */
export function deltaTone(delta: LiveDelta): LiveTone {
  if (delta.good === true) return 'good';
  if (delta.good === false) return 'bad';
  return 'neutral';
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function dateFormat(
  locale: ArchetypeLocale,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    dateFormatters.set(key, formatter);
  }
  return formatter;
}

export function isDateOnly(value: string): boolean {
  return DATE_ONLY.test(value);
}

/** A `YYYY-MM-DD` day as a Date at UTC noon, so no zone moves it to another day. */
export function dayToDate(day: string): Date {
  return new Date(`${day.slice(0, 10)}T12:00:00Z`);
}

/** A date or datetime as a short label: "2 dic" / "Dec 2"; a datetime adds the time. */
export function formatLiveDate(
  value: string,
  locale: ArchetypeLocale,
  options: { withTime?: boolean; withYear?: boolean; weekday?: boolean } = {},
): string {
  const dateOnly = isDateOnly(value);
  const date = dateOnly ? dayToDate(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const format: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    ...(options.withYear ? { year: 'numeric' } : {}),
    ...(options.weekday ? { weekday: 'short' } : {}),
    ...(dateOnly ? { timeZone: 'UTC' } : {}),
    ...(!dateOnly && options.withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  };
  return dateFormat(locale, format).format(date);
}

/** A point on a time axis at its granularity. */
export function formatTick(
  t: string,
  granularity: 'hour' | 'day' | 'week' | 'month' | 'cycle',
  locale: ArchetypeLocale,
): string {
  const dateOnly = isDateOnly(t);
  const date = dateOnly ? dayToDate(t) : new Date(t);
  // A cycle is labelled by its own name unless the read labelled it with the time it ran.
  if (Number.isNaN(date.getTime()) || (granularity === 'cycle' && !/^\d{4}-\d{2}-\d{2}/.test(t)))
    return t;
  const zone = dateOnly ? { timeZone: 'UTC' } : {};
  if (granularity === 'hour')
    return dateFormat(locale, { hour: '2-digit', minute: '2-digit', ...zone }).format(date);
  if (granularity === 'month')
    return dateFormat(locale, { month: 'short', year: '2-digit', ...zone }).format(date);
  return dateFormat(locale, { month: 'short', day: 'numeric', ...zone }).format(date);
}

/** An axis tick: compact, and money without its ISO code (the legend and summary carry it). */
export function formatAxisValue(
  value: number,
  unit: LiveUnit,
  currency: string | undefined,
  locale: ArchetypeLocale,
): string {
  if (unit !== 'currency') return formatInUnit(value, unit, currency, locale);
  const magnitude = Math.abs(value);
  const body =
    magnitude >= 1000
      ? numberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(magnitude)
      : numberFormat(locale, { maximumFractionDigits: magnitude >= 10 ? 0 : 2 }).format(magnitude);
  return joinMoneyInColumn(moneyParts(value < 0, body, currency));
}

/** Data attributes that let a bench read back exactly which figure a node draws. */
export function figureAttributes(figure: LiveFigure): Record<string, string> {
  return {
    'data-live-figure': figure.label,
    'data-figure-raw': figure.value == null ? '' : String(figure.value),
    'data-figure-unit': figure.unit,
    'data-figure-currency': figure.currency ?? 'none',
  };
}

/** The largest measured value among figures, for bars drawn against each other. */
export function maxMeasured(values: ReadonlyArray<number | null | undefined>): number | null {
  let max: number | null = null;
  for (const value of values) {
    if (value == null || !Number.isFinite(value)) continue;
    const magnitude = Math.abs(value);
    if (max === null || magnitude > max) max = magnitude;
  }
  return max;
}

/** A 0..100 width for a bar against the largest measured value; null when it cannot be said. */
export function barPercent(value: number | null | undefined, max: number | null): number | null {
  if (value == null || !Number.isFinite(value) || max === null || max <= 0) return null;
  return Math.max(0, Math.min(100, (Math.abs(value) / max) * 100));
}
