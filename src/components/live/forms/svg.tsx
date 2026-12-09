// The drawing kit every form shares: one 320-unit-wide viewBox that scales to the card, theme
// tokens for every colour (the series palette, success/destructive for good/bad, muted for the
// rest), and text that never overflows its slot. A form draws to scale and names only values it
// reaches.

import type { ReactNode } from 'react';
import type { ArchetypeLocale } from '../archetypes/copy';
import { formatAxisValue, formatFigureValue } from '../archetypes/format';
import type { VisualMetric } from './shape';

export const VIEW_W = 320;

export const INK = {
  accent: 'var(--live-series-1)',
  good: 'var(--success)',
  bad: 'var(--destructive)',
  warn: 'var(--warning)',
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
export function partColor(index: number): string {
  return SERIES[index] ?? INK.dim;
}

/** A number rounded to one decimal for SVG attributes. */
export const n1 = (value: number): string => String(Math.round(value * 10) / 10);

export function Chart({
  height,
  label,
  children,
}: {
  height: number;
  label: string;
  children: ReactNode;
}) {
  return (
    <svg
      aria-label={label}
      className="mx-auto block h-auto max-h-full w-full max-w-[34rem] overflow-visible [&_text]:pointer-events-none"
      // On the fitted canvas the piece is a size container: the drawing takes at most about half
      // its height, so the hero, the line and "Ver datos" always fit under it.
      style={{ maxHeight: 'min(48cqh, 26rem)' }}
      data-testid="live-form-chart"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      viewBox={`0 0 ${VIEW_W} ${height}`}
    >
      {children}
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
};

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…` : text;
}

export function Label({ x, y, children, anchor = 'start', tone = 'muted', size, max }: TextProps) {
  const fill = tone === 'inverse' ? '#fff' : tone === 'muted' ? INK.muted : INK.text;
  return (
    <text
      fill={fill}
      fontFamily={tone === 'value' ? 'var(--font-mono, ui-monospace, monospace)' : undefined}
      fontSize={size ?? (tone === 'value' ? 11.5 : 11)}
      fontWeight={tone === 'value' || tone === 'inverse' ? 600 : 400}
      textAnchor={anchor}
      x={n1(x)}
      y={n1(y)}
    >
      {max ? clip(children, max) : children}
      {max && children.length > max ? <title>{children}</title> : null}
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
      className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground text-xs"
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
