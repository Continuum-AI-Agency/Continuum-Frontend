// One figure, or a handful: the number that answers. A figure with a trend draws its line; with a
// target, a gauge or a ring; with a change, before and after; a whole count, a pictogram. A few
// figures read as a trio or a grid of tiles, each with its change.

import type { LiveDelta, LiveFigure } from '@continuum/contracts';
import type { ArchetypeLocale } from '../../archetypes/copy';
import { formatDelta, formatFigureValue } from '../../archetypes/format';
import { Sweep } from '../motion';
import { figuresPrefers, prefer } from '../prefers';
import { type FigureShape, type FiguresShape, measuredPoints, metricOf } from '../shape';
import { arcPath, Chart, fmt, INK, Label, n1, pctDiff, useChartBox, VIEW_W } from '../svg';
import { type AnyFormSpec, defineForm, type FormChartProps, type FormReading, say } from '../types';

// --- shared -------------------------------------------------------------------------------------

function deltaInk(delta: LiveDelta | undefined, as: 'fill' | 'text' = 'fill'): string {
  if (!delta) return INK.muted;
  if (delta.good === true) return as === 'text' ? INK.goodText : INK.good;
  if (delta.good === false) return as === 'text' ? INK.badText : INK.bad;
  return INK.muted;
}

const valueOf = (figure: LiveFigure): number | null =>
  figure.value != null && Number.isFinite(figure.value) ? figure.value : null;

/** "subió 12% vs semana anterior" / "rose 12% vs last week". */
function changeWords(delta: LiveDelta, figure: LiveFigure, locale: ArchetypeLocale): string {
  // The verb carries the direction, so the magnitude drops any sign formatDelta adds (+, − or -).
  const magnitude = formatDelta({ ...delta, value: Math.abs(delta.value) }, figure, locale).replace(
    /^[+\u2212-]/,
    '',
  );
  const verb =
    delta.direction === 'up'
      ? say(locale, 'subió', 'rose')
      : delta.direction === 'down'
        ? say(locale, 'bajó', 'fell')
        : say(locale, 'se mantuvo', 'held');
  const versus = delta.versus ? ` ${delta.versus}` : '';
  return delta.direction === 'flat' ? `${verb}${versus}` : `${verb} ${magnitude}${versus}`;
}

function heroOf(figure: LiveFigure, locale: ArchetypeLocale): FormReading['hero'] {
  const value = valueOf(figure);
  return value == null ? undefined : { value: fmt(figure, value, locale), caption: figure.label };
}

// --- figure-line ---------------------------------------------------------------------------------

function FigureLineChart({ shape, locale }: FormChartProps<'figure'>) {
  const W = useChartBox().w;
  const points = measuredPoints(shape.spark);
  const total = Math.max(shape.spark.length - 1, 1);
  const height = 72;
  const values = points.map((point) => point.value);
  const target = shape.target ? valueOf(shape.target) : null;
  const min = Math.min(...values, ...(target != null ? [target] : []));
  const max = Math.max(...values, ...(target != null ? [target] : []));
  const span = max - min || 1;
  const x = (index: number) => (index / total) * W;
  const y = (value: number) => height - 6 - ((value - min) / span) * (height - 14);
  const line = points.map((point) => `${n1(x(point.index))},${n1(y(point.value))}`).join(' ');
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <Chart width={W} height={height} label={shape.figure.label}>
      <g data-form-item={shape.figure.label}>
        {first && last ? (
          <polygon
            fill={INK.accent}
            fillOpacity={0.14}
            points={`${n1(x(first.index))},${height} ${line} ${n1(x(last.index))},${height}`}
          />
        ) : null}
        {target != null ? (
          <g>
            <line
              stroke={INK.good}
              strokeDasharray="4 3"
              x1={0}
              x2={W}
              y1={n1(y(target))}
              y2={n1(y(target))}
            />
            <Label x={2} y={y(target) - 4}>
              {`${say(locale, 'meta', 'target')} ${fmt(shape.figure, target, locale)}`}
            </Label>
          </g>
        ) : null}
        <polyline
          fill="none"
          points={line}
          stroke={INK.accent}
          strokeLinejoin="round"
          strokeWidth={2}
        />
        {last ? (
          <circle cx={n1(x(last.index))} cy={n1(y(last.value))} fill={INK.accent} r={4} />
        ) : null}
      </g>
    </Chart>
  );
}

const figureLine = defineForm({
  id: 'figure-line',
  kind: 'figure' as const,
  family: 'one',
  rank: 100,
  prefers: (shape) => prefer(3, measuredPoints(shape.spark).length > 20 ? 6 : 4, 'x'),
  fits: (shape) => valueOf(shape.figure) != null && measuredPoints(shape.spark).length >= 3,
  Chart: FigureLineChart,
  read: (shape, locale) => {
    const points = measuredPoints(shape.spark);
    const first = points[0];
    const last = points[points.length - 1];
    const hero = heroOf(shape.figure, locale);
    if (!first || !last || first.value === 0) return { hero, take: shape.figure.label };
    const change = pctDiff(last.value, first.value);
    const take =
      change === 0
        ? say(locale, 'Se mantuvo estable en el periodo.', 'It held steady over the period.')
        : change > 0
          ? say(
              locale,
              `Subió ${change}% de punta a punta del periodo.`,
              `Up ${change}% from start to end of the period.`,
            )
          : say(
              locale,
              `Bajó ${-change}% de punta a punta del periodo.`,
              `Down ${-change}% from start to end of the period.`,
            );
    return { hero, take };
  },
});

// --- gauge ---------------------------------------------------------------------------------------

function gaugeRange(value: number, target: number): { lo: number; hi: number } {
  const hi = Math.max(value, target) * 1.35;
  return { lo: 0, hi: hi > 0 ? hi : 1 };
}

function GaugeChart({ shape, locale }: FormChartProps<'figure'>) {
  const value = valueOf(shape.figure) ?? 0;
  const target = shape.target ? (valueOf(shape.target) ?? 0) : 0;
  const { lo, hi } = gaugeRange(value, target);
  const lowIsGood = metricOf(shape.figure).lowIsGood;
  const cx = VIEW_W / 2;
  const cy = 112;
  const r0 = 64;
  const r1 = 84;
  const clamp = (v: number) => Math.min(Math.max(v, lo), hi);
  const angle = (v: number) => Math.PI + ((clamp(v) - lo) / (hi - lo)) * Math.PI;
  const below = lowIsGood ? INK.good : INK.bad;
  const above = lowIsGood ? INK.bad : INK.good;
  const needle = angle(value);
  const targetAngle = angle(target);
  return (
    <Chart height={136} label={shape.figure.label}>
      <g data-form-item={shape.figure.label}>
        <path d={arcPath(cx, cy, r0, r1, angle(lo), targetAngle)} fill={below} fillOpacity={0.3} />
        <path d={arcPath(cx, cy, r0, r1, targetAngle, angle(hi))} fill={above} fillOpacity={0.25} />
        <line
          stroke={INK.text}
          strokeWidth={2}
          x1={n1(cx + (r0 - 4) * Math.cos(targetAngle))}
          x2={n1(cx + (r1 + 4) * Math.cos(targetAngle))}
          y1={n1(cy + (r0 - 4) * Math.sin(targetAngle))}
          y2={n1(cy + (r1 + 4) * Math.sin(targetAngle))}
        />
        <line
          stroke={INK.text}
          strokeLinecap="round"
          strokeWidth={3}
          x1={cx}
          x2={n1(cx + 92 * Math.cos(needle))}
          y1={cy}
          y2={n1(cy + 92 * Math.sin(needle))}
        />
        <circle cx={cx} cy={cy} fill={INK.text} r={6} />
        <Label anchor="middle" x={cx - r1} y={cy + 18}>
          {fmt(shape.figure, lo, locale)}
        </Label>
        <Label anchor="middle" x={cx + r1} y={cy + 18}>
          {fmt(shape.figure, hi, locale)}
        </Label>
        <Label anchor="middle" x={cx} y={cy + 22}>
          {`${say(locale, 'meta', 'target')} ${fmt(shape.figure, target, locale)}`}
        </Label>
      </g>
    </Chart>
  );
}

function versusTarget(shape: FigureShape, locale: ArchetypeLocale): string {
  const value = valueOf(shape.figure);
  const target = shape.target ? valueOf(shape.target) : null;
  if (value == null || target == null || target === 0) return shape.figure.label;
  const gap = pctDiff(value, target);
  const targetText = fmt(shape.figure, target, locale);
  if (gap === 0)
    return say(locale, `Justo en la meta de ${targetText}.`, `Right on the ${targetText} target.`);
  return gap > 0
    ? say(
        locale,
        `${gap}% por encima de la meta de ${targetText}.`,
        `${gap}% above the ${targetText} target.`,
      )
    : say(
        locale,
        `${-gap}% por debajo de la meta de ${targetText}.`,
        `${-gap}% below the ${targetText} target.`,
      );
}

const gauge = defineForm({
  id: 'gauge',
  kind: 'figure' as const,
  family: 'one',
  rank: 90,
  prefers: () => prefer(3, 4, 'none'),
  fits: (shape) => {
    const value = valueOf(shape.figure);
    const target = shape.target ? valueOf(shape.target) : null;
    return value != null && target != null && value >= 0 && target > 0;
  },
  Chart: GaugeChart,
  read: (shape, locale) => ({
    hero: heroOf(shape.figure, locale),
    take: versusTarget(shape, locale),
  }),
});

// --- ring ----------------------------------------------------------------------------------------

/** The share of the ring to fill, 0..1, and whether it reads against a target. */
function ringShare(shape: FigureShape): { share: number; ofTarget: boolean } | null {
  const value = valueOf(shape.figure);
  if (value == null || value < 0) return null;
  const target = shape.target ? valueOf(shape.target) : null;
  if (target != null && target > 0) return { share: value / target, ofTarget: true };
  if (shape.figure.unit === 'percent' && value <= 100)
    return { share: value / 100, ofTarget: false };
  if (shape.figure.unit === 'ratio' && value <= 1) return { share: value, ofTarget: false };
  return null;
}

function RingChart({ shape, locale }: FormChartProps<'figure'>) {
  const ring = ringShare(shape);
  const share = ring ? Math.min(ring.share, 1) : 0;
  const cx = VIEW_W / 2;
  const cy = 64;
  const r = 50;
  const circumference = 2 * Math.PI * r;
  const center = ring?.ofTarget
    ? `${Math.round((ring?.share ?? 0) * 100)}%`
    : fmt(shape.figure, valueOf(shape.figure) ?? 0, locale);
  return (
    <Chart height={128} label={shape.figure.label}>
      <g data-form-item={shape.figure.label}>
        <circle cx={cx} cy={cy} fill="none" r={r} stroke={INK.track} strokeWidth={16} />
        <Sweep cx={cx} cy={cy} r={r + 10}>
          <circle
            cx={cx}
            cy={cy}
            fill="none"
            r={r}
            stroke={ring && ring.ofTarget && ring.share >= 1 ? INK.good : INK.accent}
            strokeDasharray={`${n1(circumference * share)} ${n1(circumference)}`}
            strokeLinecap="round"
            strokeWidth={16}
            transform={`rotate(-90 ${cx} ${cy})`}
          />
        </Sweep>
        <Label anchor="middle" size={22} tone="value" x={cx} y={cy + 8}>
          {center}
        </Label>
      </g>
    </Chart>
  );
}

const ring = defineForm({
  id: 'ring',
  kind: 'figure' as const,
  family: 'one',
  rank: 85,
  prefers: () => prefer(3, 4, 'none'),
  fits: (shape) => ringShare(shape) != null,
  Chart: RingChart,
  read: (shape, locale) => {
    const share = ringShare(shape);
    if (share?.ofTarget) {
      const target = shape.target ? valueOf(shape.target) : null;
      const targetText = target != null ? fmt(shape.figure, target, locale) : '';
      return {
        take: say(
          locale,
          `Va en ${Math.round(share.share * 100)}% de la meta de ${targetText}.`,
          `${Math.round(share.share * 100)}% of the way to the ${targetText} target.`,
        ),
      };
    }
    const delta = shape.figure.delta;
    return {
      take: delta
        ? `${shape.figure.label}: ${changeWords(delta, shape.figure, locale)}.`
        : `${shape.figure.label}.`,
    };
  },
});

// --- before-after --------------------------------------------------------------------------------

function beforeAfter(
  shape: FigureShape,
): { before: number; after: number; delta: LiveDelta } | null {
  const value = valueOf(shape.figure);
  const delta = shape.figure.delta;
  if (value == null || !delta || delta.kind !== 'percent' || delta.direction === 'flat')
    return null;
  if (delta.value === 0 || delta.value <= -100) return null;
  return { before: value / (1 + delta.value / 100), after: value, delta };
}

function BeforeAfterChart({ shape, locale }: FormChartProps<'figure'>) {
  const pair = beforeAfter(shape);
  if (!pair) return null;
  // Text inks: the verdict fills (INK.good/bad) and the series blue fall under 4.5:1 as words.
  const ink =
    pair.delta.good === true ? INK.goodText : pair.delta.good === false ? INK.badText : INK.text;
  return (
    <Chart height={70} label={shape.figure.label}>
      <g data-form-item={shape.figure.label}>
        <Label anchor="middle" max={22} x={70} y={16}>
          {pair.delta.versus ?? say(locale, 'antes', 'before')}
        </Label>
        <Label anchor="middle" x={250} y={16}>
          {say(locale, 'ahora', 'now')}
        </Label>
        <text
          fill={INK.muted}
          fontFamily="var(--font-mono, ui-monospace, monospace)"
          fontSize={24}
          fontWeight={600}
          textAnchor="middle"
          x={70}
          y={50}
        >
          {fmt(shape.figure, pair.before, locale)}
        </text>
        <text fill={INK.muted} fontSize={22} textAnchor="middle" x={160} y={48}>
          →
        </text>
        <text
          fill={ink}
          fontFamily="var(--font-mono, ui-monospace, monospace)"
          fontSize={26}
          fontWeight={600}
          textAnchor="middle"
          x={250}
          y={50}
        >
          {fmt(shape.figure, pair.after, locale)}
        </text>
        <Label anchor="middle" tone="value" x={160} y={66}>
          {formatDelta(pair.delta, shape.figure, locale)}
        </Label>
      </g>
    </Chart>
  );
}

const beforeAfterForm = defineForm({
  id: 'before-after',
  kind: 'figure' as const,
  family: 'one',
  rank: 80,
  prefers: () => prefer(3, 4, 'none'),
  fits: (shape) => beforeAfter(shape) != null,
  Chart: BeforeAfterChart,
  read: (shape, locale) => {
    const pair = beforeAfter(shape);
    if (!pair) return { take: shape.figure.label };
    return { take: `${shape.figure.label} ${changeWords(pair.delta, shape.figure, locale)}.` };
  },
});

// --- pictogram -----------------------------------------------------------------------------------

const ICON_STEPS = [1, 2, 5, 10, 20, 25, 50, 100] as const;
const MAX_ICONS = 40;
const PER_ROW = 10;

function iconUnit(value: number): number {
  return ICON_STEPS.find((step) => Math.round(value / step) <= MAX_ICONS) ?? 100;
}

function PictogramChart({ shape }: FormChartProps<'figure'>) {
  const value = valueOf(shape.figure) ?? 0;
  const unit = iconUnit(value);
  const count = Math.max(1, Math.round(value / unit));
  const rows = Math.ceil(count / PER_ROW);
  const stepX = 30;
  const offset = (VIEW_W - (Math.min(count, PER_ROW) - 1) * stepX) / 2;
  return (
    <Chart height={rows * 34 + 4} label={shape.figure.label}>
      <g data-form-item={shape.figure.label}>
        {Array.from({ length: count }, (_, index) => {
          const x = offset + (index % PER_ROW) * stepX;
          const y = 4 + Math.floor(index / PER_ROW) * 34;
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: icons are identical and never reorder
            <g key={index}>
              <circle cx={n1(x)} cy={y + 5} fill={INK.accent} r={5} />
              <path
                d={`M${n1(x - 8)},${y + 26} Q${n1(x - 8)},${y + 12} ${n1(x)},${y + 12} Q${n1(x + 8)},${y + 12} ${n1(x + 8)},${y + 26} Z`}
                fill={INK.accent}
              />
            </g>
          );
        })}
      </g>
    </Chart>
  );
}

const pictogram = defineForm({
  id: 'pictogram',
  kind: 'figure' as const,
  family: 'one',
  rank: 40,
  prefers: () => prefer(4, 4, 'none'),
  fits: (shape) => {
    const value = valueOf(shape.figure);
    return (
      shape.figure.unit === 'count' &&
      value != null &&
      Number.isInteger(value) &&
      value >= 5 &&
      value <= 2000
    );
  },
  Chart: PictogramChart,
  read: (shape, locale) => {
    const value = valueOf(shape.figure) ?? 0;
    const unit = iconUnit(value);
    return {
      hero: heroOf(shape.figure, locale),
      take:
        unit === 1
          ? say(
              locale,
              `Cada figura es 1 de ${shape.figure.label}.`,
              `Each figure is 1 of ${shape.figure.label}.`,
            )
          : say(locale, `Cada figura vale ${unit}.`, `Each figure stands for ${unit}.`),
    };
  },
});

// --- trio and figure-grid ------------------------------------------------------------------------

const measuredFigures = (shape: FiguresShape) =>
  shape.figures.filter((figure) => valueOf(figure) != null);

/** The figure that moved most, as one line; the window or the first figure when none moved. */
function figuresTake(shape: FiguresShape, locale: ArchetypeLocale): string {
  const moved = measuredFigures(shape)
    .filter(
      (figure) =>
        figure.delta && figure.delta.kind === 'percent' && figure.delta.direction !== 'flat',
    )
    .sort((a, b) => Math.abs(b.delta?.value ?? 0) - Math.abs(a.delta?.value ?? 0))[0];
  if (moved?.delta) return `${moved.label} ${changeWords(moved.delta, moved, locale)}.`;
  const first = measuredFigures(shape)[0];
  if (shape.window) return `${shape.window}.`;
  return first ? `${first.label}: ${fmt(first, valueOf(first) ?? 0, locale)}.` : '';
}

/** Every figure the strip read, measured or not: a strip never hides a figure; an unmeasured one
 *  reads as the em dash beside its label. Labels wrap instead of being cut. */
function FigureTiles({ shape, locale, tiles }: FormChartProps<'figures'> & { tiles: boolean }) {
  const figures = shape.figures.slice(0, 8);
  const maxDelta = Math.max(...figures.map((figure) => Math.abs(figure.delta?.value ?? 0)), 1);
  return (
    <ul
      className={
        tiles
          ? 'grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-1.5'
          : 'grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-x-4 gap-y-3'
      }
      data-testid="live-form-chart"
    >
      {figures.map((figure) => (
        <li
          className={
            tiles
              ? 'flex min-w-0 flex-col gap-1 rounded-lg bg-muted px-2.5 py-2'
              : 'flex min-w-0 flex-col gap-0.5'
          }
          data-form-item={figure.label}
          key={figure.label}
        >
          <span className="line-clamp-2 text-muted-foreground text-xs leading-snug">
            {figure.label}
          </span>
          <span
            className={
              tiles
                ? 'break-words font-mono font-semibold text-base tabular-nums leading-tight'
                : 'break-words font-mono font-semibold text-xl tabular-nums leading-tight'
            }
          >
            {formatFigureValue(figure, locale, { compact: true })}
          </span>
          {figure.delta ? (
            tiles ? (
              <span
                className="block h-1 rounded-full"
                style={{
                  width: `${Math.max(4, (Math.abs(figure.delta.value) / maxDelta) * 100)}%`,
                  background: deltaInk(figure.delta),
                }}
                title={formatDelta(figure.delta, figure, locale)}
              />
            ) : (
              <span
                className="font-semibold text-xs"
                style={{ color: deltaInk(figure.delta, 'text') }}
              >
                {formatDelta(figure.delta, figure, locale)}
              </span>
            )
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function TrioChart(props: FormChartProps<'figures'>) {
  return <FigureTiles {...props} tiles={false} />;
}

const trio = defineForm({
  id: 'trio',
  kind: 'figures' as const,
  family: 'one',
  rank: 100,
  prefers: (shape) => figuresPrefers(shape.figures.length),
  fits: (shape) => {
    const count = measuredFigures(shape).length;
    return count >= 1 && shape.figures.length >= 2 && shape.figures.length <= 4;
  },
  Chart: TrioChart,
  read: (shape, locale) => ({ take: figuresTake(shape, locale) }),
});

function FigureGridChart(props: FormChartProps<'figures'>) {
  return <FigureTiles {...props} tiles />;
}

const figureGrid = defineForm({
  id: 'figure-grid',
  kind: 'figures' as const,
  family: 'one',
  rank: 90,
  prefers: (shape) => figuresPrefers(shape.figures.length),
  fits: (shape) => {
    const count = measuredFigures(shape).length;
    return count >= 1 && shape.figures.length >= 2 && shape.figures.length <= 8;
  },
  Chart: FigureGridChart,
  read: (shape, locale) => ({ take: figuresTake(shape, locale) }),
});

export const ONE_FORMS: AnyFormSpec[] = [
  figureLine,
  gauge,
  ring,
  beforeAfterForm,
  pictogram,
  trio,
  figureGrid,
];
