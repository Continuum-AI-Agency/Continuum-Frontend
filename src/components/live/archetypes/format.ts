// How a LiveFigure reads on screen, in es or en. The spelling is @continuum/contracts'
// (live/format.ts) — one formatter shared with the Backend and the Claude MCP card, so a figure
// reads the same on the board and in chat. Money follows the product's money rule (M1): the
// currency's own symbol and its ISO code, never a guessed "$". A null value is "not measured",
// drawn as an em dash beside words that say so — never a zero. This file keeps the board's call
// shapes (a figure object, ArchetypeLocale) and the bar helpers.

import {
  formatLiveAxisValue,
  formatLiveDate,
  formatLiveDelta,
  formatLiveTick,
  isLiveDay,
  LIVE_NOT_MEASURED,
  type LiveDelta,
  type LiveFigure,
  type LiveTone,
  type LiveUnit,
  liveDayToDate,
  formatFigureValue as sharedFigureValue,
} from '@continuum/contracts';
import type { ArchetypeLocale } from './copy';

export const NOT_MEASURED_GLYPH = LIVE_NOT_MEASURED;

type FigureLike = Pick<LiveFigure, 'value' | 'unit' | 'currency'>;

/** The value of a figure in its unit; the em dash when it was not measured. */
export function formatFigureValue(
  figure: FigureLike,
  locale: ArchetypeLocale,
  options: { compact?: boolean } = {},
): string {
  return sharedFigureValue(figure.value, figure.unit, figure.currency, locale, options);
}

/** A plain number in a figure's unit (axis ticks, gauge ends). */
export function formatInUnit(
  value: number,
  unit: LiveUnit,
  currency: string | undefined,
  locale: ArchetypeLocale,
  compact = true,
): string {
  return sharedFigureValue(value, unit, currency, locale, { compact });
}

/** A change, signed: "+12.5%" for a relative delta, "+$1,200 MXN" for an absolute one. */
export function formatDelta(delta: LiveDelta, figure: FigureLike, locale: ArchetypeLocale): string {
  return formatLiveDelta(delta, figure.unit, figure.currency, locale);
}

/** The tone a delta reads in: good when the brand wants this direction, bad when it does not. */
export function deltaTone(delta: LiveDelta): LiveTone {
  if (delta.good === true) return 'good';
  if (delta.good === false) return 'bad';
  return 'neutral';
}

export function isDateOnly(value: string): boolean {
  return isLiveDay(value);
}

/** A `YYYY-MM-DD` day as a Date at UTC noon, so no zone moves it to another day. */
export function dayToDate(day: string): Date {
  return liveDayToDate(day);
}

/** A date or datetime as a short label: "2 dic" / "Dec 2"; a datetime adds the time. */
export { formatLiveDate };

/** A point on a time axis at its granularity. */
export function formatTick(
  t: string,
  granularity: 'hour' | 'day' | 'week' | 'month' | 'cycle',
  locale: ArchetypeLocale,
): string {
  return formatLiveTick(t, granularity, locale);
}

/** An axis tick: compact, and money without its ISO code (the legend and summary carry it). */
export function formatAxisValue(
  value: number,
  unit: LiveUnit,
  currency: string | undefined,
  locale: ArchetypeLocale,
): string {
  return formatLiveAxisValue(value, unit, currency, locale);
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
