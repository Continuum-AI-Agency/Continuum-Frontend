// How a Live figure reads, in es or en — the ONE spelling the web board, the Backend and the
// Claude MCP card share, so a number never reads two ways. Byte-identical in both contracts copies.
//
// Words and marks follow different things. The words ("mil", "días", "M") are the language's; the
// marks — how digits group and which sign is the decimal — are Mexico's for every Spanish read,
// whatever the brand's country or currency (owner, 2026-12-29): "1,200", "30,000", "$80.00 MXN",
// "$1,200 ARS", "48.2 mil", "−10%". A negative reads with the minus sign «−» (U+2212), never the
// hyphen, and a value that rounds to zero carries no sign (liveMinus).
//
// Units (LiveUnit):
//   count      — a whole count; compact from 100,000 when asked ("152.3K" / "152.3 mil")
//   currency   — money under the product's money rule (optimization/money.ts, M1): the symbol
//                before the figure and the ISO code after it ("$1,234 MXN"); an unknown currency
//                prints the bare figure, never a guessed "$". Two decimals under 100, none above.
//   percent    — display units: 22 means 22 %
//   ratio      — a share 0..1 (hook rate 0.25), shown as a percent
//   multiplier — "2.35×" (ROAS, lift against a median)
//   seconds    — a duration in its two largest units ("45s", "4m 59s", "2h 5m")
//   days       — a count of days ("3 days" / "3 días")
//   score      — a 0..100 score, whole
// A null (or non-finite) value is "not measured": the em dash, never a zero.
//
// SHIPPED AS SOURCE. The MCP card (Continuum-Backend App/mcp/ui/live-panel) sends these functions
// to its iframe as their own text (`fn.toString()`), so every function here is a self-contained
// `function` declaration: it may call only the other functions in LIVE_FORMAT_FUNCTIONS and
// browser globals (Intl, Math, Number, Date, globalThis) — never a module-level constant, an
// import, or a helper outside that list. Comments stay outside function bodies.

import type { LiveUnit } from './archetypes';

/** The "not measured" glyph: drawn beside words that say so, never a zero. */
export const LIVE_NOT_MEASURED = '—';

/** The two languages a Live figure is spelled in. */
export type LiveFormatLocale = 'es' | 'en';

/** Any locale tag ("es-MX", "en-US", "es") as the language a figure is spelled in. */
export function liveFormatLocale(locale: string | null | undefined): LiveFormatLocale {
  return typeof locale === 'string' && locale.toLowerCase().startsWith('es') ? 'es' : 'en';
}

/**
 * The Intl tag a figure's digits are written in — its grouping and decimal marks, never its words.
 * English reads "en" ("1,200", "$80.00"). Spanish reads Mexico's marks for every brand, whatever
 * its country or currency ("1,200", "30,000", "$80.00 USD", "$1,200 ARS", "€25.50 EUR"): the
 * owner's rule of 2026-12-29, which replaced a country picked by the money (ARS read "$1.200").
 * The currency stays in the signature so every caller keeps passing what it has.
 */
export function liveNumberLocale(
  locale: string | null | undefined,
  _currency?: string | null,
): string {
  return liveFormatLocale(locale) === 'es' ? 'es-MX' : 'en';
}

/**
 * A formatted figure with the minus sign «−» (U+2212) in place of Intl's hyphen; a figure that
 * rounds to zero ("-0", "-0.00", "-$0") loses its sign, so nothing reads "−0".
 */
export function liveMinus(text: string): string {
  if (text.charAt(0) !== '-') return text;
  return /[1-9]/.test(text) ? `\u2212${text.slice(1)}` : text.slice(1);
}

/** A cached Intl.NumberFormat in the locale's marks (cached on globalThis: self-contained). */
export function liveNumberFormat(
  locale: string,
  options: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const tag = liveNumberLocale(locale);
  const key = `${tag}|${JSON.stringify(options)}`;
  const holder = globalThis as { __liveNumberFormats?: Map<string, Intl.NumberFormat> };
  if (!holder.__liveNumberFormats) holder.__liveNumberFormats = new Map();
  let formatter = holder.__liveNumberFormats.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(tag, options);
    holder.__liveNumberFormats.set(key, formatter);
  }
  return formatter;
}

/** A cached Intl.DateTimeFormat. */
export function liveDateFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${liveFormatLocale(locale)}|${JSON.stringify(options)}`;
  const holder = globalThis as { __liveDateFormats?: Map<string, Intl.DateTimeFormat> };
  if (!holder.__liveDateFormats) holder.__liveDateFormats = new Map();
  let formatter = holder.__liveDateFormats.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(liveFormatLocale(locale), options);
    holder.__liveDateFormats.set(key, formatter);
  }
  return formatter;
}

/** The ISO code, or null when the value is not one (normalizeCurrencyCode's rule). */
export function liveCurrencyCode(currency: string | null | undefined): string | null {
  const trimmed = (currency ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(trimmed) ? trimmed : null;
}

/** The currency's narrow symbol ("$", "€", "R$"), or null when it has none but its code. */
export function liveCurrencyGlyph(code: string): string | null {
  try {
    const part = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((p) => p.type === 'currency')?.value;
    return part && part !== code && !/^[A-Z]{3}$/.test(part) ? part : null;
  } catch {
    return null;
  }
}

/** Money around an already-formatted magnitude: "−" + symbol + body + " CODE" (code optional). */
export function liveJoinMoney(
  negative: boolean,
  body: string,
  currency: string | null | undefined,
  withCode: boolean,
): string {
  const code = liveCurrencyCode(currency);
  const glyph = code ? liveCurrencyGlyph(code) : null;
  const sign = negative && /[1-9]/.test(body) ? '\u2212' : '';
  return `${sign}${glyph ?? ''}${body}${code && withCode ? ` ${code}` : ''}`;
}

/** Money: the digit rule (two decimals under 100, none at or above); compact from 10,000. */
export function formatLiveMoney(
  value: number,
  currency: string | null | undefined,
  locale: string,
  options: { compact?: boolean } = {},
): string {
  const tag = liveNumberLocale(locale, currency);
  const magnitude = Math.abs(value);
  const digits = magnitude >= 100 ? 0 : 2;
  const body =
    options.compact && magnitude >= 10_000
      ? formatLiveCompact(magnitude, tag)
      : liveNumberFormat(tag, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }).format(magnitude);
  return liveJoinMoney(value < 0, body, currency, true);
}

/**
 * Compact notation, one decimal at most: "1.2K" in English; "1.2 mil" and "3.4 M" in Spanish.
 * Spanish is spelled here rather than by Intl, whose Latin American locales write "1.2 k" — the
 * word stays "mil".
 */
export function formatLiveCompact(value: number, locale: string): string {
  if (liveFormatLocale(locale) !== 'es')
    return liveMinus(
      liveNumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value),
    );
  const tenths = (n: number) => Math.round(n * 10) / 10;
  const magnitude = Math.abs(value);
  const scale = tenths(magnitude / 1000) >= 1000 ? 1_000_000 : tenths(magnitude) >= 1000 ? 1000 : 1;
  const body = liveNumberFormat(locale, { maximumFractionDigits: 1 }).format(value / scale);
  return liveMinus(scale === 1 ? body : `${body}\u00a0${scale === 1000 ? 'mil' : 'M'}`);
}

/** A count: whole up to six digits (14,956), compact beyond 100,000 when asked. */
export function formatLiveCount(value: number, locale: string, compact = false): string {
  if (compact && Math.abs(value) >= 100_000) return formatLiveCompact(value, locale);
  return liveMinus(
    liveNumberFormat(locale, {
      maximumFractionDigits: Number.isInteger(value) ? 0 : Math.abs(value) < 10 ? 2 : 1,
    }).format(value),
  );
}

/** A share 0..1 as a percent: one decimal, two under 1 %. */
export function formatLivePercent(fraction: number, locale: string): string {
  const magnitude = Math.abs(fraction * 100);
  return liveMinus(
    liveNumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: magnitude > 0 && magnitude < 1 ? 2 : 1,
    }).format(fraction),
  );
}

/** One part of a duration ("45s", "4m", "2h"). */
export function liveDurationPart(
  value: number,
  unit: 'second' | 'minute' | 'hour',
  locale: string,
): string {
  return liveNumberFormat(locale, {
    style: 'unit',
    unit,
    unitDisplay: 'narrow',
    maximumFractionDigits: unit === 'second' ? 1 : 0,
  }).format(value);
}

/** "45s", "4m 59s", "2h 5m": the two largest units, so a duration keeps its precision. */
export function formatLiveDuration(seconds: number, locale: string): string {
  const sign = seconds < 0 ? '-' : '';
  const total = Math.abs(seconds);
  if (total < 60) return liveMinus(`${sign}${liveDurationPart(total, 'second', locale)}`);
  if (total < 3600) {
    const minutes = Math.floor(total / 60);
    const rest = Math.round(total - minutes * 60);
    const tail = rest > 0 ? ` ${liveDurationPart(rest, 'second', locale)}` : '';
    return liveMinus(`${sign}${liveDurationPart(minutes, 'minute', locale)}${tail}`);
  }
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total - hours * 3600) / 60);
  const tail = minutes > 0 ? ` ${liveDurationPart(minutes, 'minute', locale)}` : '';
  return liveMinus(`${sign}${liveDurationPart(hours, 'hour', locale)}${tail}`);
}

/** A figure's value in its unit; the em dash when it was not measured. */
export function formatFigureValue(
  value: number | null | undefined,
  unit: LiveUnit | string | null | undefined,
  currency: string | null | undefined,
  locale: string,
  options: { compact?: boolean } = {},
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const compact = options.compact === true;
  const tag = liveNumberLocale(locale, currency);
  switch (unit) {
    case 'currency':
      return formatLiveMoney(value, currency, tag, { compact });
    case 'percent':
      return formatLivePercent(value / 100, tag);
    case 'ratio':
      return formatLivePercent(value, tag);
    case 'multiplier':
      return `${liveMinus(liveNumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value))}×`;
    case 'seconds':
      return formatLiveDuration(value, tag);
    case 'days':
      return liveMinus(
        liveNumberFormat(tag, {
          style: 'unit',
          unit: 'day',
          unitDisplay: 'long',
          maximumFractionDigits: 1,
        }).format(value),
      );
    case 'score':
      return liveMinus(liveNumberFormat(tag, { maximumFractionDigits: 0 }).format(value));
    default:
      return formatLiveCount(value, tag, compact);
  }
}

/**
 * A change, signed with + / − (U+2212): "+12.5%" when relative, "−$1,200 MXN" in the unit. When
 * the delta names its direction, the direction signs it — the arrow beside it is drawn from the
 * direction, so a fall written as a bare magnitude (`value: 7, direction: 'down'`) reads "−7%",
 * never a "+" under a down arrow. Flat, or no direction, signs by the value.
 */
export function formatLiveDelta(
  delta: { value: number; kind: 'percent' | 'absolute' | string; direction?: string },
  unit: LiveUnit | string | null | undefined,
  currency: string | null | undefined,
  locale: string,
): string {
  const tag = liveNumberLocale(locale, currency);
  const magnitude = Math.abs(delta.value);
  const sign =
    magnitude === 0
      ? ''
      : delta.direction === 'up'
        ? '+'
        : delta.direction === 'down'
          ? '−'
          : delta.value > 0
            ? '+'
            : '−';
  const body =
    delta.kind === 'percent'
      ? formatLivePercent(magnitude / 100, tag)
      : formatFigureValue(magnitude, unit, currency, tag, { compact: true });
  return `${sign}${body}`;
}

/** An axis tick: compact, and money without its ISO code (the legend carries it). */
export function formatLiveAxisValue(
  value: number,
  unit: LiveUnit | string | null | undefined,
  currency: string | null | undefined,
  locale: string,
): string {
  if (unit !== 'currency')
    return formatFigureValue(value, unit, currency, locale, { compact: true });
  const tag = liveNumberLocale(locale, currency);
  const magnitude = Math.abs(value);
  const body =
    magnitude >= 1000
      ? formatLiveCompact(magnitude, tag)
      : liveNumberFormat(tag, { maximumFractionDigits: magnitude >= 10 ? 0 : 2 }).format(magnitude);
  return liveJoinMoney(value < 0, body, currency, false);
}

/** Whether a string is a bare `YYYY-MM-DD` day. */
export function isLiveDay(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** A `YYYY-MM-DD` day (or the day part of a datetime) as a Date at UTC noon. */
export function liveDayToDate(day: string): Date {
  return new Date(`${day.slice(0, 10)}T12:00:00Z`);
}

/** A date or datetime as a short label: "2 dic" / "Dec 2"; a datetime may add the time. */
export function formatLiveDate(
  value: string,
  locale: string,
  options: { withTime?: boolean; withYear?: boolean; weekday?: boolean } = {},
): string {
  const dateOnly = isLiveDay(value);
  const date = dateOnly ? liveDayToDate(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const format: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    ...(options.withYear ? { year: 'numeric' } : {}),
    ...(options.weekday ? { weekday: 'short' } : {}),
    ...(dateOnly ? { timeZone: 'UTC' } : {}),
    ...(!dateOnly && options.withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  };
  return liveDateFormat(locale, format).format(date);
}

/** A point on a time axis at its granularity; a cycle keeps its own name. */
export function formatLiveTick(
  t: string,
  granularity: 'hour' | 'day' | 'week' | 'month' | 'cycle',
  locale: string,
): string {
  const dateOnly = isLiveDay(t);
  const date = dateOnly ? liveDayToDate(t) : new Date(t);
  if (Number.isNaN(date.getTime()) || (granularity === 'cycle' && !/^\d{4}-\d{2}-\d{2}/.test(t)))
    return t;
  const zone: Intl.DateTimeFormatOptions = dateOnly ? { timeZone: 'UTC' } : {};
  if (granularity === 'hour')
    return liveDateFormat(locale, { hour: '2-digit', minute: '2-digit', ...zone }).format(date);
  if (granularity === 'month')
    return liveDateFormat(locale, { month: 'short', year: '2-digit', ...zone }).format(date);
  return liveDateFormat(locale, { month: 'short', day: 'numeric', ...zone }).format(date);
}

/**
 * A pointed-at element's value ("ask about this"), spelled the way the module drew it. The
 * selection carries the unit as the surface names it: an ISO code for money ("MXN"), the web's
 * unit names ("count", "percent"), or the Claude card's marks ("%", "x"). Any other unit is said
 * after the number. Before this, the agent's context line carried the raw value, with every
 * decimal the read had and no currency symbol, where the module drew it rounded and with its «$».
 */
export function formatLiveSelectionValue(
  value: number,
  unit: string | null | undefined,
  locale: string,
): string {
  if (!unit) return formatFigureValue(value, 'count', null, locale);
  if (/^[A-Z]{3}$/.test(unit)) return formatFigureValue(value, 'currency', unit, locale);
  if (unit === '%') return formatFigureValue(value, 'percent', null, locale);
  if (unit === 'x') return formatFigureValue(value, 'multiplier', null, locale);
  if (
    unit === 'count' ||
    unit === 'currency' ||
    unit === 'percent' ||
    unit === 'ratio' ||
    unit === 'multiplier' ||
    unit === 'seconds' ||
    unit === 'days' ||
    unit === 'score'
  )
    return formatFigureValue(value, unit, null, locale);
  return `${formatFigureValue(value, 'count', null, locale)} ${unit}`;
}

/**
 * Every function above, for a view that ships them as source (the MCP card). Order does not
 * matter: they are function declarations, hoisted in the script that carries them.
 */
export const LIVE_FORMAT_FUNCTIONS: ReadonlyArray<(...args: never[]) => unknown> = [
  liveFormatLocale,
  liveNumberLocale,
  liveMinus,
  liveNumberFormat,
  liveDateFormat,
  liveCurrencyCode,
  liveCurrencyGlyph,
  liveJoinMoney,
  formatLiveMoney,
  formatLiveCompact,
  formatLiveCount,
  formatLivePercent,
  liveDurationPart,
  formatLiveDuration,
  formatFigureValue,
  formatLiveSelectionValue,
  formatLiveDelta,
  formatLiveAxisValue,
  isLiveDay,
  liveDayToDate,
  formatLiveDate,
  formatLiveTick,
];
