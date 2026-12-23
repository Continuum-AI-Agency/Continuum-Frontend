// The drawing kit every form shares: a viewBox that scales to the card, theme tokens for every
// colour (the series palette, success/destructive for good/bad, muted for the rest), and text that
// never overflows its slot. A form draws to scale and names only values it reaches.
//
// Two ways to draw. A fixed form draws in a 320-unit-wide box that the card scales down whole
// (letterboxed when the card is wider). A fitted form (owner rule 2026-12-11: no grey margins)
// reads the measured box of its card's chart slot (useChartBox, in viewBox units, UNIT_PX pixels
// each) and draws to its full width and as much of its height as its content can use, passing that
// width to <Chart>. Forms move to fitted one family at a time; both draw correctly meanwhile.

import { createContext, type ReactNode, useContext } from 'react';
import type { ArchetypeLocale } from '../archetypes/copy';
import { formatAxisValue, formatFigureValue } from '../archetypes/format';
import { HOVER_DIM_CLASS, HotSeriesProvider } from './motion';
import type { VisualMetric } from './shape';

export const VIEW_W = 320;

/** Pixels per viewBox unit a fitted form draws at: a 10.5-unit label reads about 12px. */
export const UNIT_PX = 1.15;

/** The share of the measured slot height a fitted form draws in. */
const SLOT_SHARE = 0.92;

/** The chart slot's box in viewBox units. `h` is 0 when it has not been measured (server render,
 *  a test, a flowing card with no height of its own): a fitted form then uses its own height. */
export type ChartBox = { w: number; h: number };

const ChartBoxContext = createContext<ChartBox>({ w: VIEW_W, h: 0 });
export const ChartBoxProvider = ChartBoxContext.Provider;

export function useChartBox(): ChartBox {
  return useContext(ChartBoxContext);
}

/** A measured slot in pixels as the box a fitted form draws in: never narrower than VIEW_W. */
export function chartBoxOf(px: { width: number; height: number }): ChartBox {
  return {
    w: Math.max(VIEW_W, Math.round(px.width / UNIT_PX)),
    // A little short of the slot: a drawing that took every pixel would push the line under it
    // and the card would cut its last row.
    h: Math.max(0, Math.round((px.height * SLOT_SHARE) / UNIT_PX)),
  };
}

/** A fitted form's height: the room the slot offers, held between what its content needs and
 *  the most it can use; its own `fallback` when the slot was not measured. */
export function fitHeight(box: ChartBox, fallback: number, min: number, max: number): number {
  if (box.h <= 0) return fallback;
  return Math.round(Math.min(max, Math.max(min, box.h)));
}

export const INK = {
  accent: 'var(--live-series-1)',
  good: 'var(--live-good, var(--success))',
  bad: 'var(--live-bad, var(--destructive))',
  /** The verdicts as TEXT: the base tokens are fills and fall under 4.5:1 on the light card at
   *  caption sizes; the ink steps (globals.css) are the same hues, darkened in light only. */
  goodText: 'var(--live-good-ink, var(--success-ink))',
  badText: 'var(--live-bad-ink, var(--destructive-ink))',
  warn: 'var(--live-warn, var(--warning))',
  dim: 'color-mix(in srgb, var(--muted-foreground) 28%, transparent)',
  track: 'var(--muted)',
  line: 'var(--border)',
  text: 'var(--foreground)',
  muted: 'var(--muted-foreground)',
  card: 'var(--card)',
} as const;

const SERIES = [
  'var(--live-series-1)',
  'var(--live-series-2)',
  'var(--live-series-3)',
  'var(--live-series-4)',
  'var(--live-series-5)',
];

/** The categorical colour of the i-th part; parts past the fifth share the muted ink. */
/** A platform is always drawn in its own colour, whatever its place in the chart. Only the
 *  ad platforms' own names: Facebook and Instagram are both Meta and would share one. */
const PLATFORM_COLORS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^meta( ads)?$/i, 'var(--platform-meta)'],
  [/^google( ads)?$/i, 'var(--platform-google)'],
  [/^tiktok( ads)?$/i, 'var(--platform-tiktok)'],
];

/** The colour of the n-th part, or its platform's when the part is a platform. */
export function partColor(index: number, label?: string): string {
  const named = label?.trim();
  const platform = named ? PLATFORM_COLORS.find(([match]) => match.test(named)) : undefined;
  return platform?.[1] ?? SERIES[index] ?? INK.dim;
}

/** A number rounded to one decimal for SVG attributes. */
export const n1 = (value: number): string => String(Math.round(value * 10) / 10);

/**
 * A drawing gives up height before anything drawn beside it does. A form often draws its chart and
 * then HTML under it (a legend, a row of figures) in the card's chart slot, a column: the chart
 * took the slot's whole height (`max-h-full`, its fitted height) and, as a flex item that never
 * shrinks below its content, pushed the legend past the card, where the module's body cut it
 * (a donut's legend, grouped columns' legend). Shrinkable, the drawing scales down inside its
 * viewBox (`meet`) and whatever sits with it keeps its own height.
 */
const SHRINKS = 'min-h-0 shrink';

export function Chart({
  height,
  width,
  label,
  interactive = false,
  children,
}: {
  height: number;
  /** A fitted form's width (useChartBox().w); absent for a fixed 320-unit form. */
  width?: number;
  label: string;
  /** The drawing holds its own controls (a DayReader's slots). An `img` is one opaque picture
   *  whose children are presentational, so it may not contain a button: such a chart is a
   *  labelled `group` instead. useFormPointing makes the same switch when it marks pointables. */
  interactive?: boolean;
  children: ReactNode;
}) {
  const fitted = width !== undefined;
  return (
    <svg
      aria-label={label}
      className={`${
        fitted
          ? `${SHRINKS} block h-auto max-h-full w-full overflow-visible [&_text]:pointer-events-none`
          : `${SHRINKS} mx-auto block h-auto max-h-full w-full max-w-[34rem] overflow-visible [&_text]:pointer-events-none`
      } ${HOVER_DIM_CLASS}`}
      // A fixed form takes at most about half the piece's height, so the hero, the line and
      // "Ver datos" always fit under it. A fitted form was drawn to the slot's own height.
      style={fitted ? undefined : { maxHeight: 'min(48cqh, 26rem)' }}
      data-testid="live-form-chart"
      data-fitted={fitted ? 'true' : undefined}
      preserveAspectRatio="xMidYMid meet"
      role={interactive ? 'group' : 'img'}
      viewBox={`0 0 ${fitted ? width : VIEW_W} ${height}`}
    >
      <HotSeriesProvider>{children}</HotSeriesProvider>
    </svg>
  );
}

type TextProps = {
  x: number;
  y: number;
  children: string;
  anchor?: 'start' | 'middle' | 'end';
  tone?: 'muted' | 'text' | 'value' | 'inverse';
  size?: number;
  /** Characters before the label is cut with an ellipsis. */
  max?: number;
  /** Width, in viewBox units, the label is cut to: a name in capitals takes half again as much
   *  room as the same letters in lower case, so a column of names is cut by width. */
  fit?: number;
  /** The label already cut (`clipNames`); `children` stays the whole name, one hover away. */
  short?: string;
  /** Clears what runs behind the text (a reference line) so the figure stays readable. */
  halo?: boolean;
};

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…` : text;
}

/** How wide a character of the card's sans draws, in em; capitals and round letters run wide. */
function charEm(char: string): number {
  if (/[\s.,:;|!'’iíjlIÍ]/.test(char)) return 0.3;
  if (/[/()[\]\-–·frt]/.test(char)) return 0.4;
  if (/[MW@%mw]/.test(char)) return 0.9;
  return char !== char.toLowerCase() ? 0.69 : 0.56;
}

const wide = (chars: readonly string[], size: number): number =>
  chars.reduce((sum, char) => sum + charEm(char), 0) * size;

/** How wide a label draws, in viewBox units: the estimate clipToWidth cuts by. */
export function labelWidth(text: string, size = 11): number {
  return wide([...text], size);
}

/**
 * The opacity of a part's fill when text is printed on it (a treemap tile, a stacked bar's
 * segment, a funnel's last stage). The text is then the card's own ink (INK.text), which reads at
 * 4.5:1 or better on every series colour tinted this far, light and dark (dark ink on a light tint,
 * light ink on a dark one). A full-strength series colour has no ink that passes on all five in
 * both themes: white fell to 2:1 on yellow in light, the dark ink to 3.8:1 on orange in dark.
 */
export const TINT_UNDER_TEXT = 0.55;

/** The longest start of a label that fits a width, with an ellipsis when it was cut. */
export function clipToWidth(text: string, width: number, size = 11): string {
  const chars = [...text];
  if (wide(chars, size) <= width) return text;
  let end = chars.length;
  while (end > 1 && wide(chars.slice(0, end), size) + size > width) end -= 1;
  return `${chars.slice(0, end).join('').trimEnd()}…`;
}

/** Where names that start alike stop being alike, at the start of that word. */
function partingWord(names: readonly string[]): number {
  const [first = '', ...rest] = names;
  let at = 0;
  while (at < first.length && rest.every((name) => name[at] === first[at])) at += 1;
  while (at > 0 && !/\s/.test(first[at - 1] as string)) at -= 1;
  return at;
}

/** A column of names cut to a width. Names that start alike ("North // Nov - Broad", "North // Nov
 *  - Lookalike") would be cut to the same text, so those show their start and where they part. */
export function clipNames(names: readonly string[], width: number, size = 11): string[] {
  const cut = names.map((name) => clipToWidth(name, width, size));
  return names.map((name, index) => {
    const shown = cut[index] as string;
    const alike = names.filter((_, at) => cut[at] === shown);
    if (new Set(alike).size < 2) return shown;
    const start = clipToWidth(name, width * 0.45, size);
    const rest = name.slice(partingWord(alike));
    return `${start}${clipToWidth(rest, width - wide([...start], size), size)}`;
  });
}

export function Label({
  x,
  y,
  children,
  anchor = 'start',
  tone = 'muted',
  size,
  max,
  fit,
  short,
  halo = false,
}: TextProps) {
  const clipped = max ? clip(children, max) : children;
  const shown = short ?? (fit ? clipToWidth(clipped, fit, size ?? 11) : clipped);
  const fill =
    tone === 'inverse' ? 'var(--live-on-primary)' : tone === 'muted' ? INK.muted : INK.text;
  return (
    <text
      fill={fill}
      fontFamily={tone === 'value' ? 'var(--font-mono, ui-monospace, monospace)' : undefined}
      fontSize={size ?? (tone === 'value' ? 11.5 : 11)}
      fontWeight={tone === 'value' || tone === 'inverse' ? 600 : 400}
      textAnchor={anchor}
      x={n1(x)}
      y={n1(y)}
      {...(halo ? { paintOrder: 'stroke', stroke: INK.card, strokeWidth: 4 } : {})}
    >
      {shown}
      {shown === children ? null : <title>{children}</title>}
    </text>
  );
}

/** An annular sector from angle a0 to a1 (radians, 0 = 3 o'clock, clockwise on screen). */
export function arcPath(
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  a0: number,
  a1: number,
): string {
  const p = (r: number, a: number) => `${n1(cx + r * Math.cos(a))},${n1(cy + r * Math.sin(a))}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(r1, a0)} A${r1},${r1} 0 ${large} 1 ${p(r1, a1)} L${p(r0, a1)} A${r0},${r0} 0 ${large} 0 ${p(r0, a0)} Z`;
}

/** A value drawn inside a chart: compact, and money without its ISO code (the card's hero carries
 *  it), the same rule as an axis tick. */
export function fmt(
  metric: Pick<VisualMetric, 'unit' | 'currency'>,
  value: number,
  locale: ArchetypeLocale,
): string {
  return formatAxisValue(value, metric.unit, metric.currency, locale);
}

/** Roughly how wide a label is in viewBox units: mono values run ~0.6 em a character. */
export function textWidth(text: string, size = 11.5): number {
  return text.length * size * 0.6;
}

/** A value in a metric's unit, in full ("$22,357 MXN"). */
export function fmtFull(
  metric: Pick<VisualMetric, 'unit' | 'currency'>,
  value: number,
  locale: ArchetypeLocale,
): string {
  return formatFigureValue({ value, unit: metric.unit, currency: metric.currency }, locale);
}

/** Relative difference of a against b, rounded: 12 means a is 12% above b. */
export function pctDiff(a: number, b: number): number {
  return b === 0 ? 0 : Math.round((a / b - 1) * 100);
}

export function pctOf(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

/** A legend under a chart: a swatch and a name per entry. */
export function Legend({ entries }: { entries: ReadonlyArray<{ label: string; color: string }> }) {
  return (
    <div
      className="flex shrink-0 flex-wrap gap-x-3 gap-y-1 text-muted-foreground text-xs"
      data-testid="live-form-legend"
    >
      {entries.map((entry) => (
        <span className="inline-flex min-w-0 items-center gap-1.5" key={entry.label}>
          <i
            aria-hidden="true"
            className="inline-block size-2.5 shrink-0 rounded-sm"
            style={{ background: entry.color }}
          />
          <span className="truncate">{entry.label}</span>
        </span>
      ))}
    </div>
  );
}
