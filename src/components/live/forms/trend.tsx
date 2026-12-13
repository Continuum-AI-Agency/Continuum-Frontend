'use client';

// A trend with its axes: the chart every data view of a series draws (the timeseries renderer, a
// Watchman threshold over it, a scenario's what-if, a compare pair on one scale). Lines share one
// axis (never two scales); an unmeasured point is a gap, never a zero. It carries what a series can
// carry: a reference line, Watchman thresholds, dated event marks, a projection band and the
// out-of-normal points, and it is read instant by instant with the DayReader (mouse, touch, arrows).
//
// A trend's projection (stage 6.7, contracts projection.ts) is drawn after the last actual day as
// a soft band and a dashed line from the last measured point, labelled "Proyección ±N%", past a
// faint divider: it never reads as an actual (the day readout says "sin dato" for those days and
// names the projection and its band beside it).
//
// The value axis starts at zero when every value is zero or more, so a row and a value are
// proportional: ThresholdTimeseries reads a dragged threshold back from that (`data-plot-*`).

import type {
  LiveAnomaly,
  LiveEventMark,
  LiveProjection,
  LiveProjectionReady,
  LiveThresholdMark,
  LiveUnit,
} from '@continuum/contracts';
import type { ArchetypeLocale } from '../archetypes/copy';
import { formatAxisValue, formatInUnit, formatTick } from '../archetypes/format';
import { TONE_STROKE } from '../archetypes/primitives';
import type { ArchetypeSize } from '../archetypes/types';
import { AnomalyMarks, DayReader } from './DayReader';
import { type DrawnLine, LineLayer, runsOf } from './lines';
import { metricOf, type SeriesShape, type VisualPoint } from './shape';
import { Chart, fitHeight, INK, Label, n1, partColor, textWidth, useChartBox } from './svg';

export type TrendLine = {
  key: string;
  label: string;
  /** One value per instant of the plot, null where the line has no measure. */
  values: readonly (number | null)[];
  color?: string;
  dash?: readonly number[];
};

export type TrendBand = {
  low: readonly (number | null)[];
  high: readonly (number | null)[];
  color: string;
};

export type TrendPlotProps = {
  label: string;
  unit: LiveUnit;
  currency?: string;
  granularity: SeriesShape['granularity'];
  locale: ArchetypeLocale;
  size: ArchetypeSize;
  /** The instants across the plot, in order. */
  instants: readonly string[];
  lines: readonly TrendLine[];
  band?: TrendBand;
  reference?: { value: number; label: string };
  thresholds?: readonly LiveThresholdMark[];
  /** Events placed on an instant (snapEventsToInstants). */
  events?: ReadonlyMap<string, readonly LiveEventMark[]>;
  anomalies?: readonly LiveAnomaly[];
  /** A fixed value range (a shared scale); otherwise the plot's own. */
  domain?: { min: number; max: number };
  /** Words for an instant on the axis and in the readout; formatTick by default. */
  when?: (t: string) => string;
  /** Draw the value axis and the dates (the S size draws the lines alone). */
  axes?: boolean;
  /** The colour a dated event wears. */
  eventStroke?: (event: LiveEventMark) => string;
  /** A drawing whose data is read elsewhere (a table): the pointer reads it, the keyboard skips it. */
  decorative?: boolean;
  /** The week ahead (data.projection): drawn when ready; a skipped one only says why. */
  projection?: LiveProjection | null;
};

/** The drawn height of a plot when the slot gives none: what each module size had before. */
const FALLBACK_HEIGHT: Record<ArchetypeSize, number> = { S: 70, M: 125, L: 195, XL: 223 };

function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const nice =
    fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * power;
}

/** A value range on round numbers, with about `count` ticks; from zero when nothing is negative. */
export function niceDomain(
  values: readonly number[],
  count = 4,
): { min: number; max: number; ticks: number[] } {
  const finite = values.filter((value) => Number.isFinite(value));
  const low = Math.min(0, ...finite);
  let high = Math.max(...finite, 0);
  if (high === low) high = low + 1;
  const step = niceStep((high - low) / (count - 1));
  const min = Math.floor(low / step) * step;
  const max = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let tick = min; tick <= max + step / 2; tick += step) ticks.push(Number(tick.toFixed(10)));
  return { min, max, ticks };
}

/** The instants where a band has both edges, as runs of consecutive indices. */
function bandRuns(band: TrendBand): number[][] {
  const runs: number[][] = [];
  let run: number[] = [];
  band.low.forEach((low, index) => {
    if (low == null || band.high[index] == null) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push(index);
  });
  if (run.length) runs.push(run);
  return runs;
}

const DEFAULT_EVENT_STROKE = () => 'var(--foreground)';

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
function projectedNote(
  point: LiveProjectionReady['points'][number],
  projection: LiveProjectionReady,
  unit: LiveUnit,
  currency: string | undefined,
  locale: ArchetypeLocale,
): string {
  const say = (value: number) => formatInUnit(value, unit, currency, locale);
  const level = Math.round(projection.level * 100);
  return locale === 'es'
    ? `Proyección ${say(point.value)} (${level}%: ${say(point.low)}–${say(point.high)})`
    : `Projection ${say(point.value)} (${level}%: ${say(point.low)}–${say(point.high)})`;
}

export function TrendPlot({
  label,
  unit,
  currency,
  granularity,
  locale,
  size,
  instants,
  lines,
  band,
  reference,
  thresholds = [],
  events,
  anomalies = [],
  domain,
  when,
  axes = true,
  eventStroke = DEFAULT_EVENT_STROKE,
  decorative = false,
  projection,
}: TrendPlotProps) {
  const ahead = projection?.status === 'ready' ? projection : null;
  const actualCount = instants.length;
  const known = new Set(instants);
  const future = ahead ? ahead.points.filter((point) => !known.has(point.t)) : [];
  const plotted = future.length ? [...instants, ...future.map((point) => point.t)] : instants;
  const projectedAt = new Map(ahead?.points.map((point) => [point.t, point]) ?? []);
  const box = useChartBox();
  const W = box.w;
  const height = fitHeight(box, FALLBACK_HEIGHT[size], 64, 320);
  const say = when ?? ((t: string) => formatTick(t, granularity, locale));
  const measured = [
    ...lines.flatMap((line) => line.values),
    ...(band ? [...band.low, ...band.high] : []),
    ...future.flatMap((point) => [point.low, point.high]),
  ].filter((value): value is number => value != null && Number.isFinite(value));
  const scale = domain
    ? { ...domain, ticks: niceDomain([domain.min, domain.max]).ticks }
    : niceDomain([
        ...measured,
        ...(reference ? [reference.value] : []),
        ...thresholds.map((threshold) => threshold.value),
      ]);
  const tickText = scale.ticks.map((tick) => formatAxisValue(tick, unit, currency, locale));
  const left = axes ? Math.max(...tickText.map((text) => textWidth(text, 10))) + 8 : 2;
  const top = 8;
  const bottom = height - (axes ? 18 : 4);
  const right = W - 6;
  const span = scale.max - scale.min || 1;
  const count = plotted.length;
  const x = (index: number) =>
    count <= 1 ? (left + right) / 2 : left + (index / (count - 1)) * (right - left);
  const y = (value: number) => bottom - ((value - scale.min) / span) * (bottom - top);
  const clampY = (value: number) => Math.min(bottom, Math.max(top, y(value)));

  const drawn: DrawnLine[] = lines.map((line, index) => ({
    key: line.key,
    color: line.color ?? partColor(index),
    runs: runsOf(line.values, (value) => value, x, y),
    ...(line.dash ? { dash: line.dash } : {}),
  }));
  const shape: SeriesShape = {
    kind: 'series',
    metric: metricOf({ label, unit, ...(currency ? { currency } : {}) }),
    granularity,
    series: lines.map((line) => ({
      key: line.key,
      label: line.label,
      // A projected day is not measured: an actual line reads "no data" there.
      points: plotted.map((t, index): VisualPoint => ({ t, value: line.values[index] ?? null })),
    })),
    events: [],
    anomalies: [...anomalies],
  };
  const firstT = plotted[0];
  const lastT = plotted[count - 1];
  const midT = count > 4 ? plotted[Math.floor((count - 1) / 2)] : undefined;
  const placed = [...(events?.entries() ?? [])]
    .map(([t, list]) => ({ t, list, index: instants.indexOf(t) }))
    .filter((entry) => entry.index >= 0 && entry.list.length > 0);

  return (
    <Chart height={height} interactive={!decorative} label={label} width={W}>
      <g
        data-plot-bottom={n1(bottom)}
        data-plot-left={n1(left)}
        data-plot-top={n1(top)}
        data-projection-skipped={projection?.status === 'skipped' ? projection.reason : undefined}
        data-testid="live-trend-plot"
      >
        {projection?.status === 'skipped' ? (
          <desc>{locale === 'es' ? projection.detail.es : projection.detail.en}</desc>
        ) : null}
        {axes ? (
          <g data-trend-axis="y">
            {scale.ticks.map((tick, index) => (
              <g key={tick}>
                <line
                  stroke={INK.line}
                  strokeDasharray={tick === scale.min ? undefined : '2 4'}
                  x1={n1(left)}
                  x2={n1(right)}
                  y1={n1(y(tick))}
                  y2={n1(y(tick))}
                />
                <Label anchor="end" size={10} x={left - 6} y={y(tick) + 3.5}>
                  {tickText[index] as string}
                </Label>
              </g>
            ))}
          </g>
        ) : null}
        {band ? (
          <g data-trend-band="">
            {bandRuns(band).map((run) => (
              <polygon
                fill={band.color}
                fillOpacity={0.14}
                key={`band:${run[0]}`}
                points={[
                  ...run.map((index) => `${n1(x(index))},${n1(y(band.high[index] as number))}`),
                  ...[...run]
                    .reverse()
                    .map((index) => `${n1(x(index))},${n1(y(band.low[index] as number))}`),
                ].join(' ')}
              />
            ))}
          </g>
        ) : null}
        {reference ? (
          <line
            data-reference={reference.value}
            stroke={INK.muted}
            strokeDasharray="4 4"
            x1={n1(left)}
            x2={n1(right)}
            y1={n1(clampY(reference.value))}
            y2={n1(clampY(reference.value))}
          >
            <title>{reference.label}</title>
          </line>
        ) : null}
        {thresholds.map((threshold) => (
          <line
            data-threshold-label={threshold.label}
            data-threshold-value={threshold.value}
            key={`threshold:${threshold.label}:${threshold.value}`}
            stroke={TONE_STROKE[threshold.tone ?? 'warning']}
            strokeDasharray="6 3"
            x1={n1(left)}
            x2={n1(right)}
            y1={n1(clampY(threshold.value))}
            y2={n1(clampY(threshold.value))}
          >
            <title>{threshold.label}</title>
          </line>
        ))}
        {placed.map(({ t, list, index }) => {
          const first = list[0] as LiveEventMark;
          const stroke = eventStroke(first);
          return (
            <g data-event-mark={first.type} key={`event:${t}`} pointerEvents="none">
              <line
                stroke={stroke}
                strokeDasharray="2 3"
                strokeOpacity={0.6}
                x1={n1(x(index))}
                x2={n1(x(index))}
                y1={n1(top)}
                y2={n1(bottom)}
              />
              <circle
                cx={n1(x(index))}
                cy={n1(top + 3)}
                fill={INK.card}
                r={3.5}
                stroke={stroke}
                strokeWidth={1.5}
              />
              <title>{list.map((event) => `${event.label} · ${event.source}`).join('\n')}</title>
            </g>
          );
        })}
        <LineLayer height={height} lines={drawn} width={W} />
        {ahead && future.length > 0 ? (
          <ProjectionLayer
            actualCount={actualCount}
            bottom={bottom}
            color={
              lines[
                Math.max(
                  0,
                  lines.findIndex((line) => line.key === ahead.series),
                )
              ]?.color ??
              partColor(
                Math.max(
                  0,
                  lines.findIndex((line) => line.key === ahead.series),
                ),
              )
            }
            future={future}
            label={axes ? projectionLabel(ahead, unit, currency, locale) : null}
            start={startOf(lines, ahead.series, actualCount)}
            top={top}
            x={x}
            y={clampY}
          />
        ) : null}
        <AnomalyMarks locale={locale} shape={shape} x={x} y={y} />
        {axes ? (
          <g data-trend-axis="x">
            {axes && firstT ? (
              <Label size={10} x={left} y={height - 4}>
                {say(firstT)}
              </Label>
            ) : null}
            {axes && midT ? (
              <Label anchor="middle" size={10} x={(left + right) / 2} y={height - 4}>
                {say(midT)}
              </Label>
            ) : null}
            {axes && lastT && count > 1 ? (
              <Label anchor="end" size={10} x={right} y={height - 4}>
                {say(lastT)}
              </Label>
            ) : null}
          </g>
        ) : null}
        <DayReader
          base={bottom}
          focusable={!decorative}
          locale={locale}
          notes={(t) => {
            const said = (events?.get(t) ?? []).map((event) => `${event.label} · ${event.source}`);
            const projected = ahead ? projectedAt.get(t) : undefined;
            return projected && !known.has(t)
              ? [
                  ...said,
                  projectedNote(projected, ahead as LiveProjectionReady, unit, currency, locale),
                ]
              : said;
          }}
          shape={shape}
          when={say}
          x={x}
          y={y}
        />
      </g>
    </Chart>
  );
}

/** Where the projection leaves the actuals: the projected line's last measured point. */
function startOf(
  lines: readonly TrendLine[],
  key: string | undefined,
  actualCount: number,
): { index: number; value: number } | null {
  const line = lines.find((candidate) => candidate.key === key) ?? lines[0];
  if (!line) return null;
  for (let index = Math.min(actualCount, line.values.length) - 1; index >= 0; index -= 1) {
    const value = line.values[index];
    if (value != null && Number.isFinite(value)) return { index, value };
  }
  return null;
}

/** The projection: a faint divider after the last actual day, a soft band and a dashed line. */
function ProjectionLayer({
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
  future: LiveProjectionReady['points'];
  start: { index: number; value: number } | null;
  color: string;
  label: string | null;
  x: (index: number) => number;
  y: (value: number) => number;
  top: number;
  bottom: number;
}) {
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
  );
}
