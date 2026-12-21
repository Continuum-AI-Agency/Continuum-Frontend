// In time: how something moved, point by point or across the month. Every form here draws a
// series shape; single-series forms draw the first series. Dates arrive as ISO days
// ('YYYY-MM-DD') and are read at noon UTC so a timezone never moves a point to another day.
// The single-series trends (area-peak, band) carry the series' projection after its last day,
// drawn by the same layer as the data view's TrendPlot (../projection.tsx).

import type { ArchetypeLocale } from '../../archetypes/copy';
import { AnomalyMarks, DayReader } from '../DayReader';
import { joinedRuns, LineLayer } from '../lines';
import { DrawIn, Grow, Sweep } from '../motion';
import { prefer, seriesPrefers } from '../prefers';
import {
  ProjectionLayer,
  type ProjectionPlan,
  ProjectionWhy,
  planProjection,
  projectionExtent,
  projectionLabel,
  projectionStart,
} from '../projection';
import { meanOf, measuredPoints, type SeriesShape, type VisualPoint } from '../shape';
import {
  arcPath,
  Chart,
  clipToWidth,
  fitHeight,
  fmt,
  INK,
  Label,
  Legend,
  labelWidth,
  n1,
  partColor,
  pctDiff,
  useChartBox,
  VIEW_W,
} from '../svg';
import { type AnyFormSpec, defineForm, type FormChartProps, say } from '../types';

type Measured = { t: string; value: number; index: number };

// --- dates ---------------------------------------------------------------------------------

function dayOf(t: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(t)) return null;
  const date = new Date(`${t.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

const DAY_MS = 86_400_000;

/** Width each point wants: a line packs tighter than a column. */
const LINE_POINT_PX = 18;
const COLUMN_POINT_PX = 24;

const longestSeries = (shape: SeriesShape) =>
  Math.max(0, ...shape.series.map((series) => series.points.length));

/** One formatter per locale and pattern: building an Intl.DateTimeFormat costs far more than a
 *  format, and a canvas labels hundreds of points on its first paint. */
const DATE_FORMATS = new Map<string, Intl.DateTimeFormat>();
function dateFormat(locale: ArchetypeLocale, options: Intl.DateTimeFormatOptions) {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = DATE_FORMATS.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, options);
    DATE_FORMATS.set(key, format);
  }
  return format;
}

function shortDay(t: string, locale: ArchetypeLocale): string {
  const date = dayOf(t);
  if (!date) return t;
  return dateFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date);
}

function pointLabel(
  t: string,
  granularity: SeriesShape['granularity'],
  locale: ArchetypeLocale,
): string {
  if (granularity === 'cycle') return t;
  if (granularity === 'hour') {
    const date = new Date(t);
    if (Number.isNaN(date.getTime())) return t;
    return dateFormat(locale, { hour: 'numeric', timeZone: 'UTC' }).format(date);
  }
  if (granularity === 'month') {
    const date = dayOf(t);
    if (!date) return t;
    return dateFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
  }
  return shortDay(t, locale);
}

/** Weekday name for a JS day index (0 = Sunday), in the locale. */
function weekdayName(day: number, locale: ArchetypeLocale, width: 'long' | 'short'): string {
  // 2024-01-07 is a Sunday; add `day` days to it.
  const date = new Date(Date.UTC(2024, 0, 7 + day, 12));
  return dateFormat(locale, { weekday: width, timeZone: 'UTC' }).format(date);
}

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

// --- shared reads ----------------------------------------------------------------------------

const firstPoints = (shape: SeriesShape): Measured[] =>
  measuredPoints(shape.series[0]?.points ?? []);

/** Measured points that sit on a calendar day. */
function datedPoints(shape: SeriesShape): (Measured & { date: Date })[] {
  const out: (Measured & { date: Date })[] = [];
  for (const point of firstPoints(shape)) {
    const date = dayOf(point.t);
    if (date) out.push({ ...point, date });
  }
  return out;
}

function isBetter(shape: SeriesShape, a: number, b: number): boolean {
  return shape.metric.lowIsGood ? a < b : a > b;
}

function bestOf<T extends { value: number }>(
  shape: SeriesShape,
  items: readonly T[],
): T | undefined {
  return items.reduce<T | undefined>(
    (best, item) => (!best || isBetter(shape, item.value, best.value) ? item : best),
    undefined,
  );
}

function worstOf<T extends { value: number }>(
  shape: SeriesShape,
  items: readonly T[],
): T | undefined {
  return items.reduce<T | undefined>(
    (worst, item) => (!worst || isBetter(shape, worst.value, item.value) ? item : worst),
    undefined,
  );
}

function perUnit(shape: SeriesShape, locale: ArchetypeLocale): string {
  switch (shape.granularity) {
    case 'hour':
      return say(locale, 'por hora', 'per hour');
    case 'day':
      return say(locale, 'por día', 'per day');
    case 'week':
      return say(locale, 'por semana', 'per week');
    case 'month':
      return say(locale, 'por mes', 'per month');
    default:
      return say(locale, 'promedio', 'average');
  }
}

/** The projection a single-series trend form draws after its first series' days: none when it
 *  names another series or was skipped (a skipped one only says why, with ProjectionWhy). */
function formProjection(shape: SeriesShape): {
  plan: ProjectionPlan;
  actualCount: number;
  start: { index: number; value: number } | null;
} {
  const series = shape.series[0];
  const actual = series?.points ?? [];
  const named = shape.projection?.series;
  const projection = named === undefined || named === series?.key ? shape.projection : null;
  return {
    plan: planProjection(
      projection,
      actual.map((point) => point.t),
    ),
    actualCount: actual.length,
    start: projectionStart(
      actual.map((point) => point.value),
      actual.length,
    ),
  };
}

/** The projection drawn over a single-series trend form, with its words unless the form is small. */
function FormProjection({
  shape,
  locale,
  size,
  projected,
  x,
  y,
  top,
  bottom,
}: Pick<FormChartProps<'series'>, 'shape' | 'locale' | 'size'> & {
  projected: ReturnType<typeof formProjection>;
  x: (index: number) => number;
  y: (value: number) => number;
  top: number;
  bottom: number;
}) {
  const { plan, actualCount, start } = projected;
  return (
    <>
      <ProjectionWhy locale={locale} projection={shape.projection} />
      {plan.ahead ? (
        <ProjectionLayer
          actualCount={actualCount}
          bottom={bottom}
          color={INK.accent}
          future={plan.future}
          label={
            size === 'S'
              ? null
              : projectionLabel(plan.ahead, shape.metric.unit, shape.metric.currency, locale)
          }
          start={start}
          top={top}
          x={x}
          y={y}
        />
      ) : null}
    </>
  );
}

function linePath(points: readonly { x: number; y: number }[]): string {
  return points.map((point) => `${n1(point.x)},${n1(point.y)}`).join(' ');
}

/** Text anchor that keeps a label inside 0..320 for a label centred at x. */
function anchorFor(width: number, x: number): 'start' | 'middle' | 'end' {
  return x < 70 ? 'start' : x > width - 70 ? 'end' : 'middle';
}

// --- reference line --------------------------------------------------------------------------

/** The read's horizontal reference (a target CPA, a daily budget), when it carries a value. */
function referenceOf(shape: SeriesShape): { value: number; label: string } | null {
  const value = shape.reference?.value;
  if (value == null || !Number.isFinite(value)) return null;
  return { value, label: shape.reference?.label ?? '' };
}

/** The values a trend's scale must reach so its reference line is drawn inside the chart. */
function referenceExtent(shape: SeriesShape): number[] {
  const reference = referenceOf(shape);
  return reference ? [reference.value] : [];
}

/** A dashed line across the chart at the reference, named at its start ("CPA objetivo 12 US$"). */
function ReferenceLine({
  shape,
  locale,
  y,
  width,
}: {
  shape: SeriesShape;
  locale: ArchetypeLocale;
  y: (value: number) => number;
  width: number;
}) {
  const reference = referenceOf(shape);
  if (!reference) return null;
  const at = y(reference.value);
  const words = `${reference.label || say(locale, 'meta', 'target')} ${fmt(shape.metric, reference.value, locale)}`;
  return (
    <g data-form-reference={reference.value} pointerEvents="none">
      <line
        stroke={INK.muted}
        strokeDasharray="6 4"
        strokeWidth={1.25}
        x1={0}
        x2={width}
        y1={n1(at)}
        y2={n1(at)}
      />
      <Label halo max={30} x={2} y={at < 16 ? at + 12 : at - 4}>
        {words}
      </Label>
    </g>
  );
}

// --- multi-line ------------------------------------------------------------------------------

function MultiLineChart({ shape, locale }: FormChartProps<'series'>) {
  const box = useChartBox();
  const W = box.w;
  const height = fitHeight(box, 130, 110, 280);
  const lines = shape.series.map((series) => measuredPoints(series.points));
  const all = [...lines.flat().map((point) => point.value), ...referenceExtent(shape)];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const length = Math.max(...shape.series.map((series) => series.points.length), 2);
  const x = (index: number) => 4 + (index / (length - 1)) * (W - 8);
  const y = (value: number) => height - 20 - ((value - min) / span) * (height - 32);
  const first = shape.series[0]?.points[0]?.t;
  const last = shape.series[0]?.points[shape.series[0].points.length - 1]?.t;
  return (
    <>
      <Chart interactive width={W} height={height} label={shape.metric.label}>
        <line stroke={INK.line} x1={0} x2={W} y1={height - 20} y2={height - 20} />
        <ReferenceLine locale={locale} shape={shape} width={W} y={y} />
        <LineLayer
          height={height}
          lines={lines.map((points, i) => ({
            key: shape.series[i]?.key ?? String(i),
            color: partColor(i),
            runs: joinedRuns([points.map((point) => ({ x: x(point.index), y: y(point.value) }))]),
            end: true,
          }))}
          width={W}
        />
        <AnomalyMarks locale={locale} shape={shape} x={x} y={y} />
        {first ? (
          <Label x={0} y={height - 4}>
            {pointLabel(first, shape.granularity, locale)}
          </Label>
        ) : null}
        {last ? (
          <Label anchor="end" x={W} y={height - 4}>
            {pointLabel(last, shape.granularity, locale)}
          </Label>
        ) : null}
        <DayReader
          base={height - 20}
          locale={locale}
          shape={shape}
          when={(t) => pointLabel(t, shape.granularity, locale)}
          x={x}
          y={y}
        />
      </Chart>
      <Legend
        entries={shape.series.map((series, i) => {
          const end = lines[i]?.[lines[i].length - 1];
          return {
            label: end ? `${series.label} ${fmt(shape.metric, end.value, locale)}` : series.label,
            color: partColor(i),
          };
        })}
      />
    </>
  );
}

const multiLine = defineForm({
  id: 'multi-line',
  kind: 'series' as const,
  family: 'time',
  rank: 110,
  prefers: (shape) => seriesPrefers(longestSeries(shape), shape.series.length, LINE_POINT_PX),
  fits: (shape) => shape.series.length >= 2,
  Chart: MultiLineChart,
  read: (shape, locale) => {
    const ends = shape.series
      .map((series) => {
        const points = measuredPoints(series.points);
        const end = points[points.length - 1];
        return end ? { label: series.label, value: end.value } : null;
      })
      .filter((end): end is { label: string; value: number } => end != null);
    const best = ends.reduce<{ label: string; value: number } | undefined>(
      (top, end) => (!top || isBetter(shape, end.value, top.value) ? end : top),
      undefined,
    );
    if (!best) return { take: shape.metric.label };
    return {
      hero: { value: fmt(shape.metric, best.value, locale), caption: best.label },
      take: say(
        locale,
        `${best.label} termina mejor de las ${ends.length} series.`,
        `${best.label} ends best of ${ends.length} series.`,
      ),
    };
  },
});

// --- area-peak -------------------------------------------------------------------------------

function AreaPeakChart({ shape, locale, size }: FormChartProps<'series'>) {
  const box = useChartBox();
  const W = box.w;
  const height = fitHeight(box, 120, 100, 280);
  const series = shape.series[0];
  const points = firstPoints(shape);
  const projected = formProjection(shape);
  const { plotted } = projected.plan;
  const total = Math.max(plotted.length - 1, 1);
  const values = [
    ...points.map((point) => point.value),
    ...projectionExtent(projected.plan),
    ...referenceExtent(shape),
  ];
  const max = Math.max(...values);
  const min = Math.min(0, ...values);
  const span = max - min || 1;
  const base = height - 18;
  const x = (index: number) => (index / total) * W;
  const y = (value: number) => base - ((value - min) / span) * (base - 22);
  const peak = points.reduce(
    (top, point) => (point.value > top.value ? point : top),
    points[0] as Measured,
  );
  const coords = points.map((point) => ({ x: x(point.index), y: y(point.value) }));
  const first = coords[0];
  const lastCoord = coords[coords.length - 1];
  const px = x(peak.index);
  const peakAnchor = px > W - 90 ? 'end' : px < 90 ? 'start' : 'middle';
  return (
    <Chart interactive width={W} height={height} label={shape.metric.label}>
      <line stroke={INK.line} x1={0} x2={W} y1={base} y2={base} />
      <ReferenceLine locale={locale} shape={shape} width={W} y={y} />
      {first && lastCoord ? (
        <LineLayer
          height={height}
          lines={[
            {
              key: series?.key ?? 'series',
              color: INK.accent,
              runs: [coords],
              fillTo: base,
              fillOpacity: 0.14,
            },
          ]}
          width={W}
        />
      ) : null}
      <FormProjection
        bottom={base}
        locale={locale}
        projected={projected}
        shape={shape}
        size={size}
        top={8}
        x={x}
        y={y}
      />
      <AnomalyMarks locale={locale} shape={shape} x={x} y={y} />
      {/* The peak's label steps aside while a day is read, so the two never overprint. */}
      <g
        className="transition-opacity [svg:has([data-testid=live-form-day])_&]:opacity-0"
        data-form-peak=""
      >
        <circle cx={n1(px)} cy={n1(y(peak.value))} fill={INK.accent} r={4} />
        <Label anchor={peakAnchor} tone="value" x={px} y={y(peak.value) - 8}>
          {`${fmt(shape.metric, peak.value, locale)} · ${pointLabel(peak.t, shape.granularity, locale)}`}
        </Label>
      </g>
      {series?.points[0] ? (
        <Label x={0} y={height - 4}>
          {pointLabel(series.points[0].t, shape.granularity, locale)}
        </Label>
      ) : null}
      {plotted.length > 1 ? (
        <Label anchor="end" x={W} y={height - 4}>
          {pointLabel(plotted[total] as string, shape.granularity, locale)}
        </Label>
      ) : null}
      <DayReader
        base={base}
        locale={locale}
        shape={shape}
        when={(t) => pointLabel(t, shape.granularity, locale)}
        x={x}
        y={y}
      />
    </Chart>
  );
}

const areaPeak = defineForm({
  id: 'area-peak',
  kind: 'series' as const,
  family: 'time',
  rank: 100,
  prefers: (shape) => seriesPrefers(longestSeries(shape), 1, LINE_POINT_PX),
  fits: (shape) => firstPoints(shape).length >= 3,
  Chart: AreaPeakChart,
  read: (shape, locale) => {
    const points = firstPoints(shape);
    const values = points.map((point) => point.value);
    const half = Math.floor(values.length / 2);
    const change = pctDiff(meanOf(values.slice(half)), meanOf(values.slice(0, half)));
    const direction =
      change === 0
        ? say(locale, 'igual que', 'level with')
        : change > 0
          ? say(locale, `${change}% arriba de`, `${change}% above`)
          : say(locale, `${-change}% abajo de`, `${-change}% below`);
    return {
      hero: { value: fmt(shape.metric, meanOf(values), locale), caption: perUnit(shape, locale) },
      take: say(
        locale,
        `La segunda mitad va ${direction} la primera.`,
        `The second half runs ${direction} the first.`,
      ),
    };
  },
});

// --- daily-columns ---------------------------------------------------------------------------

function DailyColumnsChart({ shape, locale }: FormChartProps<'series'>) {
  const box = useChartBox();
  const W = box.w;
  const height = fitHeight(box, 118, 100, 280);
  const base = height - 18;
  const series = shape.series[0];
  const length = series?.points.length ?? 1;
  const points = firstPoints(shape);
  const values = points.map((point) => point.value);
  const max = Math.max(...values, ...referenceExtent(shape), 0) || 1;
  const mean = meanOf(values);
  const best = bestOf(shape, points);
  const bw = W / length;
  const y = (value: number) => base - (Math.max(value, 0) / max) * (base - 14);
  return (
    <Chart interactive width={W} height={height} label={shape.metric.label}>
      {points.map((point, order) => (
        <Grow from="bottom" index={order} key={point.index}>
          <rect
            data-form-best={point === best ? '' : undefined}
            fill={point === best ? INK.accent : INK.dim}
            height={n1(base - y(point.value))}
            rx={2}
            width={n1(Math.max(bw - 3, 1))}
            x={n1(point.index * bw + 1.5)}
            y={n1(y(point.value))}
          />
        </Grow>
      ))}
      <line
        stroke={INK.text}
        strokeDasharray="3 3"
        x1={0}
        x2={W}
        y1={n1(y(mean))}
        y2={n1(y(mean))}
      />
      <Label anchor="end" x={W} y={y(mean) - 5}>
        {`${say(locale, 'promedio', 'average')} ${fmt(shape.metric, mean, locale)}`}
      </Label>
      <ReferenceLine locale={locale} shape={shape} width={W} y={y} />
      {series?.points[0] ? (
        <Label x={0} y={height - 4}>
          {pointLabel(series.points[0].t, shape.granularity, locale)}
        </Label>
      ) : null}
      {series?.points[length - 1] ? (
        <Label anchor="end" x={W} y={height - 4}>
          {pointLabel(series.points[length - 1]?.t ?? '', shape.granularity, locale)}
        </Label>
      ) : null}
      <DayReader
        base={base}
        locale={locale}
        shape={shape}
        when={(t) => pointLabel(t, shape.granularity, locale)}
        x={(index) => (index + 0.5) * bw}
        y={y}
      />
    </Chart>
  );
}

const dailyColumns = defineForm({
  id: 'daily-columns',
  kind: 'series' as const,
  family: 'time',
  rank: 90,
  prefers: (shape) => seriesPrefers(longestSeries(shape), 1, COLUMN_POINT_PX),
  fits: (shape) => {
    const length = shape.series[0]?.points.length ?? 0;
    return (
      (shape.granularity === 'day' || shape.granularity === 'hour') &&
      shape.metric.additive &&
      length >= 3 &&
      length <= 62 &&
      firstPoints(shape).length >= 3
    );
  },
  Chart: DailyColumnsChart,
  read: (shape, locale) => {
    const points = firstPoints(shape);
    const best = bestOf(shape, points);
    const hero = {
      value: fmt(shape.metric, meanOf(points.map((point) => point.value)), locale),
      caption: perUnit(shape, locale),
    };
    if (!best) return { hero, take: shape.metric.label };
    const when = pointLabel(best.t, shape.granularity, locale);
    const value = fmt(shape.metric, best.value, locale);
    return {
      hero,
      take:
        shape.granularity === 'hour'
          ? say(
              locale,
              `La mejor hora fue las ${when}, con ${value}.`,
              `The best hour was ${when}, with ${value}.`,
            )
          : say(
              locale,
              `El mejor día fue el ${when}, con ${value}.`,
              `The best day was ${when}, with ${value}.`,
            ),
    };
  },
});

// --- band ------------------------------------------------------------------------------------

function bandOf(shape: SeriesShape) {
  const points = firstPoints(shape);
  const values = points.map((point) => point.value);
  const mean = meanOf(values);
  const sd = Math.sqrt(meanOf(values.map((value) => (value - mean) ** 2)));
  const lo = mean - sd;
  const hi = mean + sd;
  const outside = points.filter((point) => point.value > hi || point.value < lo);
  return { points, mean, sd, lo, hi, outside };
}

function BandChart({ shape, locale, size }: FormChartProps<'series'>) {
  const box = useChartBox();
  const W = box.w;
  const height = fitHeight(box, 130, 110, 280);
  const base = height - 16;
  const { points, lo, hi } = bandOf(shape);
  const projected = formProjection(shape);
  const length = Math.max(projected.plan.plotted.length - 1, 1);
  const values = [
    ...points.map((point) => point.value),
    ...projectionExtent(projected.plan),
    ...referenceExtent(shape),
  ];
  const max = Math.max(...values, hi);
  const min = Math.min(...values, lo, 0);
  const span = max - min || 1;
  const x = (index: number) => 4 + (index / length) * (W - 8);
  const y = (value: number) => base - ((value - min) / span) * (base - 10);
  const worst = worstOf(shape, points);
  const goodColor = (value: number) => {
    if (shape.metric.neutral) return INK.accent;
    const high = value > hi;
    return high === shape.metric.lowIsGood ? INK.bad : INK.good;
  };
  // The normal range describes the measured days: it stops where the projection starts.
  const normalEnd = projected.plan.future.length ? x(projected.actualCount - 0.5) : W;
  return (
    <Chart interactive width={W} height={height} label={shape.metric.label}>
      <rect
        fill={INK.accent}
        fillOpacity={0.1}
        height={n1(Math.max(y(lo) - y(hi), 1))}
        width={n1(normalEnd)}
        x={0}
        y={n1(y(hi))}
      />
      <ReferenceLine locale={locale} shape={shape} width={W} y={y} />
      <LineLayer
        height={height}
        lines={[
          {
            key: shape.series[0]?.key ?? 'series',
            color: INK.accent,
            runs: [points.map((point) => ({ x: x(point.index), y: y(point.value) }))],
            width: 1.8,
          },
        ]}
        width={W}
      />
      <FormProjection
        bottom={base}
        locale={locale}
        projected={projected}
        shape={shape}
        size={size}
        top={10}
        x={x}
        y={y}
      />
      <AnomalyMarks locale={locale} shape={shape} x={x} y={y} />
      {points
        .filter((point) => point.value > hi || point.value < lo)
        .map((point) => (
          <circle
            cx={n1(x(point.index))}
            cy={n1(y(point.value))}
            data-form-outside=""
            fill={goodColor(point.value)}
            key={point.index}
            r={4}
          />
        ))}
      <Label anchor="end" x={normalEnd - 4} y={y(hi) + 13}>
        {say(locale, 'lo normal', 'normal range')}
      </Label>
      {worst ? (
        <Label
          anchor={anchorFor(W, x(worst.index))}
          tone="value"
          x={x(worst.index)}
          y={Math.max(y(worst.value) - 8, 10)}
        >
          {fmt(shape.metric, worst.value, locale)}
        </Label>
      ) : null}
      <DayReader
        base={base}
        locale={locale}
        shape={shape}
        when={(t) => pointLabel(t, shape.granularity, locale)}
        x={x}
        y={y}
      />
    </Chart>
  );
}

const band = defineForm({
  id: 'band',
  kind: 'series' as const,
  family: 'time',
  rank: 80,
  prefers: (shape) => seriesPrefers(longestSeries(shape), 1, LINE_POINT_PX),
  fits: (shape) => firstPoints(shape).length >= 10,
  Chart: BandChart,
  read: (shape, locale) => {
    const { points, outside } = bandOf(shape);
    const worst = worstOf(shape, points);
    const caption =
      shape.granularity === 'day'
        ? say(locale, 'días fuera de lo normal', 'days outside normal')
        : say(locale, 'puntos fuera de lo normal', 'points outside normal');
    if (outside.length === 0 || !worst) {
      return {
        hero: { value: '0', caption },
        take: say(
          locale,
          'Todo el periodo quedó dentro de lo normal.',
          'The whole period stayed in its normal range.',
        ),
      };
    }
    const when = pointLabel(worst.t, shape.granularity, locale);
    const value = fmt(shape.metric, worst.value, locale);
    return {
      hero: { value: String(outside.length), caption },
      take: say(locale, `El peor fue el ${when}: ${value}.`, `The worst was ${when}: ${value}.`),
    };
  },
});

// --- week-heat -------------------------------------------------------------------------------

function weekdayMeans(shape: SeriesShape): { day: number; value: number }[] {
  const sums = new Map<number, { sum: number; count: number }>();
  for (const point of datedPoints(shape)) {
    const day = point.date.getUTCDay();
    const acc = sums.get(day) ?? { sum: 0, count: 0 };
    acc.sum += point.value;
    acc.count += 1;
    sums.set(day, acc);
  }
  return MONDAY_FIRST.filter((day) => sums.has(day)).map((day) => {
    const acc = sums.get(day) as { sum: number; count: number };
    return { day, value: acc.sum / acc.count };
  });
}

/** A calendar reads up to about a year of days; past that a line says more. */
const MAX_CALENDAR_DAYS = 400;

const dailyFits = (shape: SeriesShape) =>
  shape.granularity === 'day' && datedPoints(shape).length >= 14;

const calendarFits = (shape: SeriesShape) =>
  dailyFits(shape) && datedPoints(shape).length <= MAX_CALENDAR_DAYS;

function WeekHeatChart({ shape, locale }: FormChartProps<'series'>) {
  const points = datedPoints(shape);
  const first = points[0] as Measured & { date: Date };
  const mondayOffset = (first.date.getUTCDay() + 6) % 7;
  const start = first.date.getTime() - mondayOffset * DAY_MS;
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const cellW = 36;
  const rowH = 22;
  const left = 52;
  const color = shape.metric.lowIsGood ? INK.bad : INK.accent;
  const weeks = new Map<number, number>();
  const cells = points.map((point) => {
    const index = Math.round((point.date.getTime() - start) / DAY_MS);
    const week = Math.floor(index / 7);
    weeks.set(week, start + week * 7 * DAY_MS);
    return {
      point,
      week,
      col: index % 7,
      strength: Math.round(12 + ((point.value - min) / span) * 80),
    };
  });
  const weekCount = Math.max(...weeks.keys()) + 1;
  const height = 16 + weekCount * rowH + 18;
  return (
    <Chart height={height} label={shape.metric.label}>
      {MONDAY_FIRST.map((day, col) => (
        <Label anchor="middle" key={day} x={left + col * cellW + cellW / 2} y={10}>
          {weekdayName(day, locale, 'short').slice(0, 2)}
        </Label>
      ))}
      {cells.map(({ point, week, col, strength }) => (
        <rect
          data-form-item={point.t}
          fill={`color-mix(in srgb, ${color} ${strength}%, ${INK.card})`}
          height={rowH - 2}
          key={point.index}
          rx={4}
          width={cellW - 2}
          x={left + col * cellW + 1}
          y={16 + week * rowH + 1}
        >
          <title>{`${shortDay(point.t, locale)} · ${fmt(shape.metric, point.value, locale)}`}</title>
        </rect>
      ))}
      {[...weeks.entries()].map(([week, time]) => (
        <Label key={week} x={0} y={16 + week * rowH + 15}>
          {shortDay(new Date(time).toISOString().slice(0, 10), locale)}
        </Label>
      ))}
      <Label x={left} y={height - 3}>
        {say(
          locale,
          `Más intenso, más ${shape.metric.label.toLowerCase()}`,
          `Stronger colour, more ${shape.metric.label.toLowerCase()}`,
        )}
      </Label>
    </Chart>
  );
}

const weekHeat = defineForm({
  id: 'week-heat',
  kind: 'series' as const,
  family: 'time',
  rank: 70,
  fits: calendarFits,
  Chart: WeekHeatChart,
  read: (shape, locale) => {
    const best = bestOf(shape, weekdayMeans(shape));
    if (!best) return { take: shape.metric.label };
    const day = weekdayName(best.day, locale, 'long');
    return {
      take: say(
        locale,
        `Los ${day} salen mejor, en promedio.`,
        `${day}s come out best, on average.`,
      ),
    };
  },
});

// --- weekday-rose ----------------------------------------------------------------------------

function WeekdayRoseChart({ shape, locale }: FormChartProps<'series'>) {
  const means = weekdayMeans(shape);
  const best = bestOf(shape, means);
  const max = Math.max(...means.map((mean) => mean.value)) || 1;
  const cx = VIEW_W / 2;
  const cy = 94;
  const r0 = 18;
  const rMax = 74;
  const step = (Math.PI * 2) / 7;
  return (
    <Chart height={190} label={shape.metric.label}>
      <circle cx={cx} cy={cy} fill="none" r={rMax} stroke={INK.line} />
      <Sweep cx={cx} cy={cy} r={rMax + 24}>
        {MONDAY_FIRST.map((day, k) => {
          const mean = means.find((entry) => entry.day === day);
          const a0 = -Math.PI / 2 + k * step + 0.05;
          const a1 = a0 + step - 0.1;
          const am = (a0 + a1) / 2;
          const r1 = mean ? r0 + (Math.max(mean.value, 0) / max) * (rMax - r0) : r0;
          return (
            <g key={day}>
              {mean ? (
                <path
                  d={arcPath(cx, cy, r0, Math.max(r1, r0 + 1), a0, a1)}
                  data-form-best={mean === best ? '' : undefined}
                  fill={mean === best ? INK.accent : INK.dim}
                >
                  <title>{`${weekdayName(day, locale, 'long')} · ${fmt(shape.metric, mean.value, locale)}`}</title>
                </path>
              ) : null}
              <Label
                anchor="middle"
                tone="text"
                x={cx + (rMax + 12) * Math.cos(am)}
                y={cy + (rMax + 12) * Math.sin(am) + 4}
              >
                {weekdayName(day, locale, 'short').slice(0, 3)}
              </Label>
            </g>
          );
        })}
      </Sweep>
      <g data-form-days="">
        {datedPoints(shape).map((point) => {
          const k = MONDAY_FIRST.indexOf(point.date.getUTCDay());
          // Each day sits in its weekday's sector at its own value, spread across the sector by
          // week so the days of one weekday do not stack on one spot.
          const spread = ((Math.floor(point.index / 7) % 5) + 1) / 6;
          const a = -Math.PI / 2 + k * step + 0.05 + spread * (step - 0.1);
          const r = r0 + (Math.max(point.value, 0) / max) * (rMax - r0);
          return (
            <circle
              cx={n1(cx + Math.min(r, rMax + 6) * Math.cos(a))}
              cy={n1(cy + Math.min(r, rMax + 6) * Math.sin(a))}
              data-form-item={point.t}
              fill={INK.text}
              fillOpacity={0.55}
              key={point.t}
              r={2}
            />
          );
        })}
      </g>
    </Chart>
  );
}

const weekdayRose = defineForm({
  id: 'weekday-rose',
  kind: 'series' as const,
  family: 'time',
  rank: 65,
  prefers: () => prefer(3, 4, 'none'),
  fits: dailyFits,
  Chart: WeekdayRoseChart,
  read: (shape, locale) => {
    const best = bestOf(shape, weekdayMeans(shape));
    if (!best) return { take: shape.metric.label };
    const day = weekdayName(best.day, locale, 'long');
    return {
      hero: { value: fmt(shape.metric, best.value, locale), caption: day },
      take: say(
        locale,
        `Los ${day} son el mejor día de la semana.`,
        `${day}s are the best day of the week.`,
      ),
    };
  },
});

// --- histogram -------------------------------------------------------------------------------

function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const nice =
    fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * power;
}

function bucketsOf(values: readonly number[]): { from: number; to: number; count: number }[] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = niceStep((max - min) / 8 || Math.abs(max) || 1);
  const start = Math.floor(min / step) * step;
  const out: { from: number; to: number; count: number }[] = [];
  for (let from = start; from <= max; from += step) {
    const to = from + step;
    out.push({ from, to, count: values.filter((value) => value >= from && value < to).length });
    if (out.length > 20) break;
  }
  return out;
}

function quartiles(values: readonly number[]): { q1: number; q3: number } {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] as number;
  return { q1: at(0.25), q3: at(0.75) };
}

function HistogramChart({ shape, locale }: FormChartProps<'series'>) {
  const box = useChartBox();
  const W = box.w;
  const values = firstPoints(shape).map((point) => point.value);
  const buckets = bucketsOf(values);
  const height = fitHeight(box, 116, 100, 260);
  const base = height - 18;
  const bw = W / buckets.length;
  const max = Math.max(...buckets.map((bucket) => bucket.count)) || 1;
  const mode = buckets.findIndex((bucket) => bucket.count === max);
  const y = (count: number) => base - (count / max) * (base - 14);
  const first = buckets[0];
  const last = buckets[buckets.length - 1];
  // Every day is one unit of its bar's height: pointing at a slice reads that day.
  const unit = base - y(1) || 1;
  const filled = new Map<number, number>();
  const days = firstPoints(shape).flatMap((point) => {
    const i = buckets.findIndex((bucket) => point.value >= bucket.from && point.value < bucket.to);
    if (i < 0) return [];
    const below = filled.get(i) ?? 0;
    filled.set(i, below + 1);
    return [{ point, i, below }];
  });
  return (
    <Chart width={W} height={height} label={shape.metric.label}>
      {buckets.map((bucket, i) => (
        <g key={bucket.from}>
          <Grow from="bottom" index={i}>
            <rect
              fill={i === mode ? INK.accent : INK.dim}
              height={n1(base - y(bucket.count))}
              rx={3}
              width={n1(Math.max(bw - 4, 1))}
              x={n1(i * bw + 2)}
              y={n1(y(bucket.count))}
            />
          </Grow>
          {bucket.count > 0 ? (
            <Label anchor="middle" tone="value" x={i * bw + bw / 2} y={y(bucket.count) - 4}>
              {String(bucket.count)}
            </Label>
          ) : null}
        </g>
      ))}
      <g data-form-days="">
        {days.map(({ point, i, below }) => (
          <rect
            data-form-item={point.t}
            fill="transparent"
            height={n1(unit)}
            key={point.t}
            width={n1(Math.max(bw - 4, 1))}
            x={n1(i * bw + 2)}
            y={n1(base - (below + 1) * unit)}
          />
        ))}
      </g>
      {first ? (
        <Label x={0} y={height - 4}>
          {fmt(shape.metric, first.from, locale)}
        </Label>
      ) : null}
      {last ? (
        <Label anchor="end" x={W} y={height - 4}>
          {fmt(shape.metric, last.to, locale)}
        </Label>
      ) : null}
    </Chart>
  );
}

const histogram = defineForm({
  id: 'histogram',
  kind: 'series' as const,
  family: 'time',
  rank: 55,
  prefers: () => prefer(4, 6, 'x'),
  fits: (shape) => firstPoints(shape).length >= 14,
  Chart: HistogramChart,
  read: (shape, locale) => {
    const { q1, q3 } = quartiles(firstPoints(shape).map((point) => point.value));
    const a = fmt(shape.metric, q1, locale);
    const b = fmt(shape.metric, q3, locale);
    return {
      take:
        shape.granularity === 'day'
          ? say(
              locale,
              `La mitad de los días está entre ${a} y ${b}.`,
              `Half the days sit between ${a} and ${b}.`,
            )
          : say(
              locale,
              `La mitad de los valores está entre ${a} y ${b}.`,
              `Half the values sit between ${a} and ${b}.`,
            ),
    };
  },
});

// --- events-line -----------------------------------------------------------------------------

export type TimelineEvent = {
  t: string;
  title: string;
  detail: string;
  tone: 'accent' | 'good' | 'bad';
};

function windowOf(shape: SeriesShape): { from: Date; to: Date } | null {
  const points = shape.series[0]?.points ?? [];
  const from = points[0] ? dayOf(points[0].t) : null;
  const to = points[points.length - 1] ? dayOf((points[points.length - 1] as VisualPoint).t) : null;
  return from && to && to.getTime() > from.getTime() ? { from, to } : null;
}

function eventsInWindow(shape: SeriesShape) {
  const window = windowOf(shape);
  if (!window) return [];
  return shape.events
    .map((event) => ({ event, date: dayOf(event.date) }))
    .filter((entry): entry is { event: (typeof shape.events)[number]; date: Date } => {
      if (!entry.date) return false;
      return (
        entry.date.getTime() >= window.from.getTime() && entry.date.getTime() <= window.to.getTime()
      );
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

function timelineOf(
  shape: SeriesShape,
  locale: ArchetypeLocale,
): { events: TimelineEvent[]; derived: boolean } {
  const fromPayload = eventsInWindow(shape);
  if (fromPayload.length > 0) {
    return {
      derived: false,
      events: fromPayload.map(({ event }) => ({
        t: event.date,
        title: event.label,
        detail: shortDay(event.date, locale),
        tone: 'accent',
      })),
    };
  }
  const points = firstPoints(shape);
  const high = points.reduce(
    (top, point) => (point.value > top.value ? point : top),
    points[0] as Measured,
  );
  const low = points.reduce(
    (top, point) => (point.value < top.value ? point : top),
    points[0] as Measured,
  );
  const highTone = shape.metric.neutral ? 'accent' : shape.metric.lowIsGood ? 'bad' : 'good';
  const lowTone = shape.metric.neutral ? 'accent' : shape.metric.lowIsGood ? 'good' : 'bad';
  const events: TimelineEvent[] = [
    {
      t: high.t,
      title: say(locale, 'Máximo', 'Highest'),
      detail: `${pointLabel(high.t, shape.granularity, locale)} · ${fmt(shape.metric, high.value, locale)}`,
      tone: highTone,
    },
    {
      t: low.t,
      title: say(locale, 'Mínimo', 'Lowest'),
      detail: `${pointLabel(low.t, shape.granularity, locale)} · ${fmt(shape.metric, low.value, locale)}`,
      tone: lowTone,
    },
  ];
  const index = (t: string) => points.find((point) => point.t === t)?.index ?? 0;
  return { derived: true, events: events.sort((a, b) => index(a.t) - index(b.t)) };
}

/** The events of one day, or of neighbouring days whose labels had no room apart: one mark. */
type EventGroup = { events: TimelineEvent[] };

/** A group with its label placed: the row it sits in and the box it takes. */
export type PlacedEventGroup = {
  events: TimelineEvent[];
  /** Where the group's first event falls, in viewBox units. */
  x: number;
  row: 0 | 1;
  left: number;
  width: number;
  title: string;
  detail: string;
};

const EVENT_LABEL_SIZE = 11;
/** Room kept between two labels in one row, and around a mark's leader under a label. */
const EVENT_LABEL_GAP = 8;

const groupKey = (t: string) => (dayOf(t) ? t.slice(0, 10) : t);

function groupWords(
  group: EventGroup,
  locale: ArchetypeLocale,
  maxWidth: number,
): { title: string; detail: string } {
  const first = group.events[0] as TimelineEvent;
  const last = group.events[group.events.length - 1] as TimelineEvent;
  const more = group.events.length - 1;
  const when =
    groupKey(first.t) === groupKey(last.t)
      ? first.detail
      : `${dayOf(first.t) ? shortDay(first.t, locale) : first.t} – ${dayOf(last.t) ? shortDay(last.t, locale) : last.t}`;
  return {
    title: clipToWidth(first.title, maxWidth, EVENT_LABEL_SIZE),
    detail: clipToWidth(
      more > 0 ? `${when} · +${more} ${say(locale, 'más', 'more')}` : when,
      maxWidth,
      EVENT_LABEL_SIZE,
    ),
  };
}

/**
 * Event labels in two rows over the line, none over another. Events of one day are one mark with
 * a count ("13 oct · +3 más"); a mark whose label finds no room in either row (nor beside the
 * leader of a mark in the other row) joins the mark before it, which then names the span.
 */
export function placeEventLabels(
  events: readonly TimelineEvent[],
  xOf: (t: string) => number,
  width: number,
  locale: ArchetypeLocale,
): PlacedEventGroup[] {
  let groups: EventGroup[] = [];
  for (const event of events) {
    const last = groups[groups.length - 1];
    const lastEvent = last?.events[last.events.length - 1];
    if (last && lastEvent && groupKey(lastEvent.t) === groupKey(event.t)) last.events.push(event);
    else groups.push({ events: [event] });
  }
  const maxWidth = Math.min(150, width * 0.46);
  for (let guard = 0; guard <= events.length; guard += 1) {
    const placed: PlacedEventGroup[] = [];
    let clash = -1;
    for (const [index, group] of groups.entries()) {
      const words = groupWords(group, locale, maxWidth);
      const w = Math.max(
        labelWidth(words.title, EVENT_LABEL_SIZE),
        labelWidth(words.detail, EVENT_LABEL_SIZE),
      );
      const x = xOf((group.events[0] as TimelineEvent).t);
      const left = Math.min(Math.max(x - w / 2, 2), Math.max(2, width - 2 - w));
      const free = (row: 0 | 1) =>
        placed.every((other) => {
          if (other.row === row)
            return (
              left >= other.left + other.width + EVENT_LABEL_GAP ||
              left + w + EVENT_LABEL_GAP <= other.left
            );
          // The upper row's leaders run down through the lower row: no label over one.
          const [upper, lower] = row === 0 ? [{ x }, other] : [other, { left, width: w }];
          return (
            upper.x < lower.left - EVENT_LABEL_GAP / 2 ||
            upper.x > lower.left + lower.width + EVENT_LABEL_GAP / 2
          );
        });
      const row = free(0) ? 0 : free(1) ? 1 : null;
      if (row === null) {
        clash = index;
        break;
      }
      placed.push({ events: group.events, x, row, left, width: w, ...words });
    }
    if (clash <= 0) return placed;
    const before = groups[clash - 1] as EventGroup;
    const joined = { events: [...before.events, ...(groups[clash] as EventGroup).events] };
    groups = [...groups.slice(0, clash - 1), joined, ...groups.slice(clash + 1)];
  }
  return [];
}

/** Rows of event labels: a title and its day, then the next row under it. */
const EVENT_ROW_H = 30;
const EVENT_TITLE_Y = 11;

function EventsLineChart({ shape, locale }: FormChartProps<'series'>) {
  const box = useChartBox();
  const W = box.w;
  const height = fitHeight(box, 130, 110, 240);
  const { events } = timelineOf(shape, locale);
  const window = windowOf(shape);
  const points = shape.series[0]?.points ?? [];
  const total = Math.max(points.length - 1, 1);
  const position = (t: string) => {
    const date = dayOf(t);
    if (window && date)
      return (
        (date.getTime() - window.from.getTime()) / (window.to.getTime() - window.from.getTime())
      );
    const index = points.findIndex((point) => point.t === t);
    return Math.max(index, 0) / total;
  };
  const xOf = (t: string) => 8 + position(t) * (W - 16);
  // The metric itself, under the marks: the line the events happened to.
  const measured = firstPoints(shape);
  const values = measured.map((point) => point.value);
  const min = values.length ? Math.min(...values) : 0;
  const span = values.length ? Math.max(...values) - min || 1 : 1;
  const base = height - 18;
  const top = EVENT_ROW_H * 2 + 6;
  const y = (value: number) => base - ((value - min) / span) * (base - top);
  const valueAt = new Map(measured.map((point) => [point.t, point.value]));
  const groups = placeEventLabels(events, xOf, W, locale);
  const color = { accent: INK.accent, good: INK.good, bad: INK.bad } as const;
  const first = points[0]?.t;
  const last = points[points.length - 1]?.t;
  return (
    <Chart width={W} height={height} label={shape.metric.label}>
      <line stroke={INK.line} x1={0} x2={W} y1={base} y2={base} />
      <LineLayer
        height={height}
        lines={[
          {
            key: shape.series[0]?.key ?? 'series',
            color: INK.accent,
            runs: joinedRuns([measured.map((point) => ({ x: xOf(point.t), y: y(point.value) }))]),
            fillTo: base,
            fillOpacity: 0.08,
          },
        ]}
        width={W}
      />
      {groups.map((group) => {
        const lead = group.events[0] as TimelineEvent;
        const titleY = EVENT_TITLE_Y + group.row * EVENT_ROW_H;
        const markY = (t: string) => {
          const value = valueAt.get(t);
          return value === undefined ? base : y(value);
        };
        return (
          <g
            data-form-event=""
            data-form-event-count={group.events.length}
            data-form-item={valueAt.has(lead.t) ? lead.t : undefined}
            key={`${lead.t}-${lead.title}`}
          >
            <line
              stroke={color[lead.tone]}
              strokeOpacity={0.6}
              x1={n1(group.x)}
              x2={n1(group.x)}
              y1={titleY + 18}
              y2={n1(markY(lead.t))}
            />
            {[...new Set(group.events.map((event) => event.t))].map((t) => (
              <circle
                cx={n1(xOf(t))}
                cy={n1(markY(t))}
                fill={color[lead.tone]}
                key={t}
                r={t === lead.t ? 4.5 : 3}
              />
            ))}
            <Label short={group.title} tone="text" x={group.left} y={titleY}>
              {group.events.map((event) => event.title).join(' · ')}
            </Label>
            <Label x={group.left} y={titleY + 14}>
              {group.detail}
            </Label>
          </g>
        );
      })}
      {first ? (
        <Label x={0} y={height - 4}>
          {pointLabel(first, shape.granularity, locale)}
        </Label>
      ) : null}
      {last ? (
        <Label anchor="end" x={W} y={height - 4}>
          {pointLabel(last, shape.granularity, locale)}
        </Label>
      ) : null}
    </Chart>
  );
}

const eventsLine = defineForm({
  id: 'events-line',
  kind: 'series' as const,
  family: 'time',
  rank: 75,
  prefers: (shape) => seriesPrefers(longestSeries(shape), 1, LINE_POINT_PX),
  fits: (shape) => eventsInWindow(shape).length >= 1 || firstPoints(shape).length >= 10,
  Chart: EventsLineChart,
  read: (shape, locale) => {
    const { events, derived } = timelineOf(shape, locale);
    if (!derived) {
      return {
        take:
          events.length === 1
            ? say(locale, 'Un momento marca el periodo.', 'One moment marks the period.')
            : say(
                locale,
                `${events.length} momentos marcan el periodo.`,
                `${events.length} moments mark the period.`,
              ),
      };
    }
    const points = firstPoints(shape);
    const high = points.reduce(
      (top, point) => (point.value > top.value ? point : top),
      points[0] as Measured,
    );
    const low = points.reduce(
      (top, point) => (point.value < top.value ? point : top),
      points[0] as Measured,
    );
    const highAt = pointLabel(high.t, shape.granularity, locale);
    const lowAt = pointLabel(low.t, shape.granularity, locale);
    return {
      take: say(
        locale,
        `Máximo el ${highAt} (${fmt(shape.metric, high.value, locale)}); mínimo el ${lowAt}.`,
        `High on ${highAt} (${fmt(shape.metric, high.value, locale)}); low on ${lowAt}.`,
      ),
    };
  },
});

// --- month-pace ------------------------------------------------------------------------------

function monthOf(shape: SeriesShape) {
  const points = datedPoints(shape);
  const last = points[points.length - 1];
  if (!last) return null;
  const year = last.date.getUTCFullYear();
  const month = last.date.getUTCMonth();
  const inMonth = points.filter(
    (point) => point.date.getUTCFullYear() === year && point.date.getUTCMonth() === month,
  );
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const sum = inMonth.reduce((total, point) => total + point.value, 0);
  const daily = inMonth.length ? sum / inMonth.length : 0;
  const lastDay = last.date.getUTCDate();
  const projected = sum + daily * (days - lastDay);
  return { inMonth, days, sum, daily, lastDay, projected, year, month };
}

function MonthPaceChart({ shape, locale }: FormChartProps<'series'>) {
  const box = useChartBox();
  const W = box.w;
  const month = monthOf(shape);
  if (!month) return null;
  const height = fitHeight(box, 120, 100, 280);
  const base = height - 18;
  const top = Math.max(month.projected, month.sum) * 1.05 || 1;
  const x = (day: number) => 8 + ((day - 1) / Math.max(month.days - 1, 1)) * (W - 16);
  const y = (value: number) => base - (value / top) * (base - 12);
  let running = 0;
  const coords = month.inMonth.map((point) => {
    running += point.value;
    return { t: point.t, x: x(point.date.getUTCDate()), y: y(running) };
  });
  const firstDay = month.inMonth[0]?.date.getUTCDate() ?? 1;
  const end = coords[coords.length - 1];
  const monthName = dateFormat(locale, { month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(month.year, month.month, 15)),
  );
  return (
    <Chart width={W} height={height} label={shape.metric.label}>
      <line stroke={INK.line} x1={8} x2={W - 8} y1={base} y2={base} />
      <DrawIn>
        <polyline
          fill="none"
          points={`${n1(x(firstDay))},${n1(y(0))} ${linePath(coords)}`}
          stroke={INK.accent}
          strokeLinejoin="round"
          strokeWidth={2.4}
        />
      </DrawIn>
      <g data-form-days="">
        {coords.map((coord) => (
          <circle
            cx={n1(coord.x)}
            cy={n1(coord.y)}
            data-form-item={coord.t}
            fill={INK.accent}
            key={coord.t}
            r={2.2}
          />
        ))}
      </g>
      {end ? (
        <>
          <line
            data-form-projection=""
            stroke={INK.warn}
            strokeDasharray="5 4"
            strokeWidth={2}
            x1={n1(end.x)}
            x2={n1(x(month.days))}
            y1={n1(end.y)}
            y2={n1(y(month.projected))}
          />
          <circle cx={n1(x(month.days))} cy={n1(y(month.projected))} fill={INK.warn} r={4} />
          <Label anchor="end" tone="value" x={x(month.days)} y={y(month.projected) - 8}>
            {fmt(shape.metric, month.projected, locale)}
          </Label>
        </>
      ) : null}
      <Label x={8} y={height - 4}>{`1 ${monthName}`}</Label>
      <Label anchor="end" x={W - 8} y={height - 4}>{`${month.days} ${monthName}`}</Label>
    </Chart>
  );
}

const monthPace = defineForm({
  id: 'month-pace',
  kind: 'series' as const,
  family: 'time',
  rank: 60,
  prefers: (shape) => seriesPrefers(longestSeries(shape), 1, LINE_POINT_PX),
  estimate: true,
  fits: (shape) =>
    shape.granularity === 'day' &&
    shape.metric.additive &&
    (monthOf(shape)?.inMonth.length ?? 0) >= 3,
  Chart: MonthPaceChart,
  read: (shape, locale) => {
    const month = monthOf(shape);
    if (!month) return { take: shape.metric.label };
    const daily = fmt(shape.metric, month.daily, locale);
    const projected = fmt(shape.metric, month.projected, locale);
    return {
      hero: { value: projected, caption: say(locale, 'cierre proyectado', 'projected close') },
      take: say(
        locale,
        `A ${daily} por día, el mes cierra cerca de ${projected}.`,
        `At ${daily} a day, the month closes near ${projected}.`,
      ),
    };
  },
});

export const TIME_FORMS: AnyFormSpec[] = [
  multiLine,
  areaPeak,
  dailyColumns,
  band,
  eventsLine,
  weekHeat,
  weekdayRose,
  monthPace,
  histogram,
];
