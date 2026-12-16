'use client';

// A trend's projection (stage 6.7, contracts projection.ts), drawn once for every chart that has
// a trend: the timeseries data view (TrendPlot) and the time forms on the canvas (area-peak, band).
// A ready projection sits after the last actual day as a soft band and a dashed line from the last
// measured point, labelled "Proyección ±N%", past a faint divider, so it never reads as an actual.
// A skipped one draws nothing; its reason is the chart's <desc>.
//
// Motion (owner rules, motion.tsx): the projection fades in once the actual line has drawn, on the
// chart's entrance only; a refresh and reduced motion show it at once.

import type {
  LiveProjection,
  LiveProjectionReady,
  LiveProjectionSkipped,
  LiveUnit,
} from '@continuum/contracts';
import type { ArchetypeLocale } from '../archetypes/copy';
import { formatInUnit } from '../archetypes/format';
import { FadeInAfterDraw } from './motion';
import { INK, Label, n1 } from './svg';

type ProjectedPoint = LiveProjectionReady['points'][number];

/** Where a projection lands on a plot: its days after the actual ones, and every day drawn. */
export type ProjectionPlan = {
  ahead: LiveProjectionReady | null;
  /** The projected days not already among the actuals, in order. */
  future: readonly ProjectedPoint[];
  /** The actual instants followed by the projected ones. */
  plotted: readonly string[];
};

export function planProjection(
  projection: LiveProjection | null | undefined,
  instants: readonly string[],
): ProjectionPlan {
  const ahead = projection?.status === 'ready' ? projection : null;
  const known = new Set(instants);
  const future = ahead ? ahead.points.filter((point) => !known.has(point.t)) : [];
  return {
    ahead,
    future,
    plotted: future.length ? [...instants, ...future.map((point) => point.t)] : instants,
  };
}

/** The values the projection needs the value axis to hold (both band edges). */
export function projectionExtent(plan: ProjectionPlan): number[] {
  return plan.future.flatMap((point) => [point.low, point.high]);
}

/** A skipped projection: the chart draws none and says why. */
export function skippedOf(
  projection: LiveProjection | null | undefined,
): LiveProjectionSkipped | null {
  return projection?.status === 'skipped' ? projection : null;
}

/** "Proyección ±12%": the projection's name and its margin at the horizon. */
export function projectionLabel(
  projection: LiveProjectionReady,
  unit: LiveUnit,
  currency: string | undefined,
  locale: ArchetypeLocale,
): string {
  const name = locale === 'es' ? 'Proyección' : 'Projection';
  const { percent, absolute } = projection.margin;
  const margin =
    percent !== null
      ? `${Math.round(percent * 100)}%`
      : formatInUnit(absolute, unit, currency, locale);
  return `${name} ±${margin}`;
}

/** The readout line of a projected day: its value and its band. */
export function projectedNote(
  point: ProjectedPoint,
  projection: LiveProjectionReady,
  unit: LiveUnit,
  currency: string | undefined,
  locale: ArchetypeLocale,
): string {
  const say = (value: number) => formatInUnit(value, unit, currency, locale);
  const level = Math.round(projection.level * 100);
  const name = locale === 'es' ? 'Proyección' : 'Projection';
  return `${name} ${say(point.value)} (${level}%: ${say(point.low)}–${say(point.high)})`;
}

/** Where the projection leaves the actuals: the line's last measured point before `actualCount`. */
export function projectionStart(
  values: readonly (number | null | undefined)[],
  actualCount: number,
): { index: number; value: number } | null {
  for (let index = Math.min(actualCount, values.length) - 1; index >= 0; index -= 1) {
    const value = values[index];
    if (value != null && Number.isFinite(value)) return { index, value };
  }
  return null;
}

/** Why a skipped projection is not drawn, as the chart's description. */
export function ProjectionWhy({
  projection,
  locale,
}: {
  projection: LiveProjection | null | undefined;
  locale: ArchetypeLocale;
}) {
  const skipped = skippedOf(projection);
  if (!skipped) return null;
  return (
    <desc data-projection-skipped={skipped.reason}>
      {locale === 'es' ? skipped.detail.es : skipped.detail.en}
    </desc>
  );
}

/** The projection: a faint divider after the last actual day, a soft band and a dashed line. */
export function ProjectionLayer({
  actualCount,
  future,
  start,
  color,
  label,
  x,
  y,
  top,
  bottom,
}: {
  actualCount: number;
  future: readonly ProjectedPoint[];
  start: { index: number; value: number } | null;
  color: string;
  label: string | null;
  x: (index: number) => number;
  y: (value: number) => number;
  top: number;
  bottom: number;
}) {
  if (future.length === 0) return null;
  const at = (offset: number) => x(actualCount + offset);
  const anchor = start ? [{ px: x(start.index), value: start.value }] : [];
  const line = [...anchor, ...future.map((point, i) => ({ px: at(i), value: point.value }))];
  const highs = [
    ...anchor.map((point) => `${n1(point.px)},${n1(y(point.value))}`),
    ...future.map((point, i) => `${n1(at(i))},${n1(y(point.high))}`),
  ];
  const lows = [
    ...future.map((point, i) => `${n1(at(i))},${n1(y(point.low))}`).reverse(),
    ...anchor.map((point) => `${n1(point.px)},${n1(y(point.value))}`),
  ];
  const last = future[future.length - 1];
  const edge = x(actualCount - 1 + 0.5);
  return (
    <FadeInAfterDraw>
      <g data-trend-projection="" pointerEvents="none">
        <line
          stroke={INK.line}
          strokeDasharray="1 3"
          x1={n1(edge)}
          x2={n1(edge)}
          y1={n1(top)}
          y2={n1(bottom)}
        />
        <polygon
          data-projection-band=""
          fill={color}
          fillOpacity={0.12}
          points={[...highs, ...lows].join(' ')}
        />
        <polyline
          data-projection-line=""
          fill="none"
          points={line.map((point) => `${n1(point.px)},${n1(y(point.value))}`).join(' ')}
          stroke={color}
          strokeDasharray="5 4"
          strokeLinecap="round"
          strokeOpacity={0.85}
          strokeWidth={1.75}
        />
        {label && last ? (
          <Label
            anchor="end"
            halo
            size={10}
            x={at(future.length - 1)}
            y={Math.max(top + 9, y(last.high) - 5)}
          >
            {label}
          </Label>
        ) : null}
        {label ? <title>{label}</title> : null}
      </g>
    </FadeInAfterDraw>
  );
}
