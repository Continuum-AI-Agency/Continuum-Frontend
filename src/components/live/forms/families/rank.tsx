// Ranking: what comes first and what comes last. Items ranked by one metric; the best one (lowest
// for a cost, highest otherwise) takes the accent, the rest stay quiet.

import { type ItemsShape, meanOf, measuredItems, rankedItems, type VisualItem } from '../shape';
import {
  Chart,
  type ChartBox,
  clipNames,
  fmt,
  INK,
  Label,
  n1,
  pctDiff,
  textWidth,
  useChartBox,
} from '../svg';

/** A fitted row list's geometry: rows share the measured height (within `base`..1.5×`base`), and
 *  the name column is as wide as the longest name needs, up to 38% of the width. */
function rowsFit(box: ChartBox, rows: number, base: number, reserve: number) {
  const rowH =
    box.h > 0 && rows > 0 ? Math.min(base * 1.5, Math.max(base, (box.h - reserve) / rows)) : base;
  return { width: box.w, rowH };
}

function nameColumn(labels: readonly string[], base: number, width: number): number {
  const longest = Math.max(0, ...labels.map((label) => textWidth(label)));
  return Math.round(Math.min(width * 0.38, Math.max(base, longest + 10)));
}

import { Grow, Slide } from '../motion';
import { listPrefers, prefer } from '../prefers';
import { type AnyFormSpec, defineForm, type FormChartProps, say } from '../types';

const TOP = 5;

/** The names a list draws, best first: what its size depends on. */
const labelsOf = (shape: ItemsShape) => rankedItems(shape).map((item) => item.label);

/** "Meta está en 0." / "Meta is at 0." — with "the rest" when more than two items. */
function zeroTake(label: string, count: number, locale: 'es' | 'en'): string {
  return count > 2
    ? say(locale, `${label} y otros están en 0.`, `${label} and others are at 0.`)
    : say(locale, `${label} está en 0.`, `${label} is at 0.`);
}

type Measured = VisualItem & { value: number };

function SortedBarsChart({ shape, locale }: FormChartProps<'items'>) {
  const items = rankedItems(shape).slice(0, TOP);
  const avg = meanOf(rankedItems(shape).map((item) => item.value));
  const { width, rowH } = rowsFit(useChartBox(), items.length, 28, 16);
  const barH = Math.round(rowH * 0.57);
  const labelW = nameColumn(
    items.map((item) => item.label),
    122,
    width,
  );
  const valueW = 74;
  const height = items.length * rowH;
  const max = Math.max(...items.map((item) => item.value), avg);
  const scale = (value: number) => (max <= 0 ? 0 : (value / max) * (width - labelW - valueW));
  const avgX = labelW + scale(avg);
  const names = clipNames(
    items.map((item) => item.label),
    labelW - 8,
  );
  return (
    <Chart height={height + 16} label={shape.metric.label} width={width}>
      <line
        stroke={INK.text}
        strokeDasharray="3 3"
        x1={n1(avgX)}
        x2={n1(avgX)}
        y1={0}
        y2={height}
      />
      <Label anchor="middle" x={avgX} y={height + 13}>
        {`${say(locale, 'promedio', 'average')} ${fmt(shape.metric, avg, locale)}`}
      </Label>
      {items.map((item, index) => {
        // Each row is drawn at its own origin and slid to its place: when the ranking changes
        // because of the person, rows glide to their new order.
        const mid = rowH / 2;
        return (
          <Slide key={item.key} y={index * rowH}>
            <g data-form-item={item.key}>
              <Label short={names[index]} tone="text" x={0} y={mid + 4}>
                {item.label}
              </Label>
              <Grow from="left" index={index}>
                <rect
                  fill={index === 0 ? INK.accent : INK.dim}
                  height={barH}
                  rx={4}
                  width={n1(Math.max(scale(item.value), 1))}
                  x={labelW}
                  y={n1(mid - barH / 2)}
                />
              </Grow>
              <Label halo tone="value" x={labelW + scale(item.value) + 6} y={mid + 4}>
                {fmt(shape.metric, item.value, locale)}
              </Label>
            </g>
          </Slide>
        );
      })}
    </Chart>
  );
}

const sortedBars = defineForm({
  id: 'sorted-bars',
  kind: 'items' as const,
  family: 'rank',
  rank: 100,
  prefers: (shape) => listPrefers(labelsOf(shape), TOP),
  fits: (shape) => rankedItems(shape).length >= 2,
  Chart: SortedBarsChart,
  read: (shape, locale) => {
    const items = rankedItems(shape);
    const best = items[0];
    const worst = items[items.length - 1];
    if (!best || !worst) return { take: shape.metric.label };
    const hero = { value: fmt(shape.metric, best.value, locale), caption: best.label };
    // A zero has no percent to compare against: say it plainly instead of "by 0%".
    const zero = shape.metric.lowIsGood ? best : worst;
    if (zero.value === 0) return { hero, take: zeroTake(zero.label, items.length, locale) };
    const gap = shape.metric.lowIsGood
      ? -pctDiff(best.value, worst.value)
      : pctDiff(best.value, worst.value);
    if (gap === 0)
      return { hero, take: say(locale, 'Todos están parejos.', 'They are all level.') };
    return {
      hero: { value: fmt(shape.metric, best.value, locale), caption: best.label },
      take: shape.metric.lowIsGood
        ? say(
            locale,
            `${best.label} sale ${gap}% más barato que el último.`,
            `${best.label} is ${gap}% cheaper than the last one.`,
          )
        : say(
            locale,
            `${best.label} supera al último por ${gap}%.`,
            `${best.label} beats the last one by ${gap}%.`,
          ),
    };
  },
});

// --- lollipop: the same ranking as a stem and a dot, for a second ranking on the canvas -------

const LOLLIPOP_TOP = 6;

function LollipopChart({ shape, locale }: FormChartProps<'items'>) {
  const items = rankedItems(shape).slice(0, LOLLIPOP_TOP);
  const { width, rowH } = rowsFit(useChartBox(), items.length, 26, 0);
  const labelW = nameColumn(
    items.map((item) => item.label),
    122,
    width,
  );
  const valueW = 74;
  const height = items.length * rowH;
  const max = Math.max(...items.map((item) => item.value));
  const scale = (value: number) =>
    max <= 0 ? 0 : (Math.max(value, 0) / max) * (width - labelW - valueW);
  const names = clipNames(
    items.map((item) => item.label),
    labelW - 8,
  );
  return (
    <Chart height={height} label={shape.metric.label} width={width}>
      {items.map((item, index) => {
        const y = rowH / 2;
        const end = labelW + scale(item.value);
        const color = index === 0 ? INK.accent : INK.dim;
        return (
          <Slide key={item.key} y={index * rowH}>
            <g data-form-item={item.key}>
              <Label short={names[index]} tone="text" x={0} y={y + 4}>
                {item.label}
              </Label>
              <Grow from="left" index={index}>
                <line stroke={color} strokeWidth={2} x1={labelW} x2={n1(end)} y1={y} y2={y} />
                <circle cx={n1(end)} cy={y} fill={color} r={5.5} />
              </Grow>
              <Label tone="value" x={end + 10} y={y + 4}>
                {fmt(shape.metric, item.value, locale)}
              </Label>
            </g>
          </Slide>
        );
      })}
    </Chart>
  );
}

const lollipop = defineForm({
  id: 'lollipop',
  kind: 'items' as const,
  family: 'rank',
  rank: 90,
  prefers: (shape) => listPrefers(labelsOf(shape), LOLLIPOP_TOP),
  fits: (shape) => rankedItems(shape).length >= 2,
  Chart: LollipopChart,
  read: (shape, locale) => {
    const items = rankedItems(shape);
    const best = items[0];
    const second = items[1];
    if (!best || !second) return { take: shape.metric.label };
    if (second.value === 0 && !shape.metric.lowIsGood)
      return {
        hero: { value: fmt(shape.metric, best.value, locale), caption: best.label },
        take: zeroTake(second.label, items.length, locale),
      };
    const gap = Math.abs(pctDiff(best.value, second.value));
    return {
      hero: { value: fmt(shape.metric, best.value, locale), caption: best.label },
      take: say(
        locale,
        `${best.label} va primero, ${gap}% por delante de ${second.label}.`,
        `${best.label} leads, ${gap}% ahead of ${second.label}.`,
      ),
    };
  },
});

// --- diverging: every item against the mean, the good side green, the other red ---------------

function isGoodVsMean(shape: ItemsShape, value: number, mean: number): boolean {
  return shape.metric.lowIsGood ? value <= mean : value >= mean;
}

function DivergingChart({ shape, locale }: FormChartProps<'items'>) {
  const all = measuredItems(shape);
  const mean = meanOf(all.map((item) => item.value));
  const items = [...all]
    .map((item) => ({ item, diff: item.value - mean }))
    .sort((a, b) => (shape.metric.lowIsGood ? a.diff - b.diff : b.diff - a.diff))
    .slice(0, 8);
  const { width, rowH } = rowsFit(useChartBox(), items.length, 24, 0);
  const barH = Math.round(rowH * 0.58);
  const labelW = nameColumn(
    items.map(({ item }) => item.label),
    108,
    width,
  );
  const valueOf = (diff: number) =>
    `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${fmt(shape.metric, Math.abs(diff), locale)}`;
  // Each side keeps room for the widest value it writes, so a value beside a long bar below the
  // mean never runs into the name column.
  const valueW = Math.min(
    72,
    Math.max(...items.map((entry) => textWidth(valueOf(entry.diff))), 24) + 6,
  );
  const zero = labelW + (width - labelW) / 2;
  const half = Math.max((width - labelW) / 2 - valueW, 16);
  const maxAbs = Math.max(...items.map((entry) => Math.abs(entry.diff))) || 1;
  const height = items.length * rowH;
  const names = clipNames(
    items.map(({ item }) => item.label),
    labelW - 8,
  );
  return (
    <Chart height={height} label={shape.metric.label} width={width}>
      <line stroke={INK.text} x1={n1(zero)} x2={n1(zero)} y1={0} y2={height} />
      {items.map(({ item, diff }, index) => {
        const mid = index * rowH + rowH / 2;
        const length = (Math.abs(diff) / maxAbs) * half;
        const good = isGoodVsMean(shape, item.value, mean);
        // Below the mean grows left of the axis, above grows right, whatever is "good".
        const left = diff < 0;
        return (
          <g data-form-item={item.key} data-form-good={good ? 'true' : 'false'} key={item.key}>
            <Label short={names[index]} tone="text" x={0} y={mid + 4}>
              {item.label}
            </Label>
            <rect
              fill={shape.metric.neutral ? INK.accent : good ? INK.good : INK.bad}
              height={barH}
              rx={3}
              width={n1(Math.max(length, 1))}
              x={n1(left ? zero - length : zero)}
              y={n1(mid - barH / 2)}
            />
            <Label
              anchor={left ? 'end' : 'start'}
              tone="value"
              x={left ? zero - length - 4 : zero + length + 4}
              y={mid + 4}
            >
              {valueOf(diff)}
            </Label>
          </g>
        );
      })}
    </Chart>
  );
}

const diverging = defineForm({
  id: 'diverging',
  kind: 'items' as const,
  family: 'rank',
  rank: 85,
  prefers: (shape) => listPrefers(labelsOf(shape), 8),
  fits: (shape) => measuredItems(shape).length >= 3,
  Chart: DivergingChart,
  read: (shape, locale) => {
    const items = measuredItems(shape);
    const mean = meanOf(items.map((item) => item.value));
    const good = items.filter((item) => isGoodVsMean(shape, item.value, mean)).length;
    return {
      hero: { value: fmt(shape.metric, mean, locale), caption: say(locale, 'promedio', 'average') },
      take: say(
        locale,
        `${good} de ${items.length} quedan del lado bueno del promedio.`,
        `${good} of ${items.length} sit on the good side of the average.`,
      ),
    };
  },
});

// --- slope: rank by a second figure on the left, by the metric on the right --------------------

/** The index of the first extra figure every measured item carries under the same label. */
function slopeExtraIndex(shape: ItemsShape): number | null {
  const items = measuredItems(shape);
  const first = items[0];
  if (!first) return null;
  for (let k = 0; k < first.extra.length; k += 1) {
    const label = first.extra[k]?.label;
    if (
      label &&
      items.every((item) => item.extra[k]?.label === label && item.extra[k]?.value != null)
    )
      return k;
  }
  return null;
}

type SlopeRow = { item: Measured; left: number; right: number };

/** At most this many rows draw (more turn the chart into fine print in a short card); ranks are
 *  taken among them, so every row lands on the chart. */
const SLOPE_ROWS = 6;

function slopeRows(shape: ItemsShape, k: number): SlopeRow[] {
  const byMetric = rankedItems(shape).slice(0, SLOPE_ROWS);
  const extraOf = (item: Measured) => item.extra[k]?.value ?? 0;
  const byExtra = [...byMetric].sort((a, b) => extraOf(b) - extraOf(a));
  return byMetric.map((item) => ({
    item,
    left: byExtra.indexOf(item),
    right: byMetric.findIndex((candidate) => candidate.key === item.key),
  }));
}

function mover(rows: SlopeRow[]): SlopeRow | undefined {
  return [...rows].sort((a, b) => Math.abs(b.left - b.right) - Math.abs(a.left - a.right))[0];
}

function SlopeChart({ shape, locale }: FormChartProps<'items'>) {
  const k = slopeExtraIndex(shape);
  if (k == null) return null;
  const rows = slopeRows(shape, k);
  const hot = mover(rows);
  const extraLabel = rows[0]?.item.extra[k]?.label ?? '';
  const rowH = 22;
  const top = 20;
  const xl = 128;
  const xr = 236;
  const yOf = (rank: number) => top + rank * rowH + 6;
  return (
    <Chart height={top + rows.length * rowH} label={shape.metric.label}>
      <Label anchor="middle" max={22} x={xl} y={10}>
        {extraLabel}
      </Label>
      <Label anchor="middle" max={22} x={xr} y={10}>
        {shape.metric.label}
      </Label>
      {rows.map((row) => {
        const on = row === hot;
        const color = on ? INK.accent : INK.dim;
        return (
          <g data-form-item={row.item.key} data-form-hot={on ? 'true' : 'false'} key={row.item.key}>
            <line
              stroke={color}
              strokeWidth={on ? 2.4 : 1.4}
              x1={xl}
              x2={xr}
              y1={yOf(row.left)}
              y2={yOf(row.right)}
            />
            <circle cx={xl} cy={yOf(row.left)} fill={color} r={3.5} />
            <circle cx={xr} cy={yOf(row.right)} fill={color} r={3.5} />
            <Label
              anchor="end"
              fit={xl - 12}
              tone={on ? 'text' : 'muted'}
              x={xl - 8}
              y={yOf(row.left) + 4}
            >
              {row.item.label}
            </Label>
            <Label tone={on ? 'value' : 'muted'} x={xr + 8} y={yOf(row.right) + 4}>
              {fmt(shape.metric, row.item.value, locale)}
            </Label>
          </g>
        );
      })}
    </Chart>
  );
}

const slope = defineForm({
  id: 'slope',
  kind: 'items' as const,
  family: 'rank',
  rank: 65,
  prefers: (shape) => ({ ...listPrefers(labelsOf(shape), SLOPE_ROWS), grows: 'none' }),
  fits: (shape) => measuredItems(shape).length >= 3 && slopeExtraIndex(shape) != null,
  Chart: SlopeChart,
  read: (shape, locale) => {
    const k = slopeExtraIndex(shape);
    const hot = k == null ? undefined : mover(slopeRows(shape, k));
    if (k == null || !hot) return { take: shape.metric.label };
    const extraLabel = hot.item.extra[k]?.label ?? '';
    return {
      take: say(
        locale,
        `${hot.item.label}: ${hot.left + 1}º en ${extraLabel.toLowerCase()}, ${hot.right + 1}º en ${shape.metric.label.toLowerCase()}.`,
        `${hot.item.label}: #${hot.left + 1} by ${extraLabel.toLowerCase()}, #${hot.right + 1} by ${shape.metric.label.toLowerCase()}.`,
      ),
    };
  },
});

// --- podium: the top three as columns, with their picture when there is one -------------------

const PODIUM_ORDER = [1, 0, 2] as const;
const PODIUM_HEIGHT = ['78%', '100%', '62%'] as const;

function PodiumChart({ shape, locale }: FormChartProps<'items'>) {
  const top = rankedItems(shape).slice(0, 3);
  return (
    <div
      aria-label={shape.metric.label}
      className="grid h-40 grid-cols-3 items-end gap-2.5"
      data-testid="live-form-chart"
      role="img"
    >
      {PODIUM_ORDER.map((rank, column) => {
        const item = top[rank];
        if (!item) return <span key={`empty-${rank}`} />;
        return (
          <div
            className="grid h-full min-w-0 grid-rows-[1fr_auto_auto] gap-1 text-center"
            data-form-item={item.key}
            data-podium-place={rank + 1}
            key={item.key}
            style={{ height: PODIUM_HEIGHT[column] }}
          >
            {item.thumbnailUrl ? (
              // biome-ignore lint/performance/noImgElement: platform thumbnails are signed, unoptimisable URLs
              <img
                alt=""
                className="h-full min-h-0 w-full rounded-lg object-cover"
                loading="lazy"
                src={item.thumbnailUrl}
              />
            ) : (
              <div
                className="flex min-h-0 min-w-0 items-end overflow-hidden rounded-lg bg-muted p-1.5 text-left text-xs"
                title={item.label}
              >
                <span className="line-clamp-3 min-w-0 [overflow-wrap:anywhere]">{item.label}</span>
              </div>
            )}
            <span className="truncate font-mono font-semibold text-[13px] tabular-nums">
              {fmt(shape.metric, item.value, locale)}
            </span>
            <span className="font-mono text-muted-foreground text-xs">
              {say(locale, `${rank + 1}º`, `#${rank + 1}`)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

const podium = defineForm({
  id: 'podium',
  kind: 'items' as const,
  family: 'rank',
  rank: 55,
  prefers: () => prefer(3, 4, 'none'),
  fits: (shape) => rankedItems(shape).length >= 3,
  Chart: PodiumChart,
  read: (shape, locale) => {
    const best = rankedItems(shape)[0];
    if (!best) return { take: shape.metric.label };
    return {
      take: say(
        locale,
        `${best.label} gana con ${fmt(shape.metric, best.value, locale)}.`,
        `${best.label} wins with ${fmt(shape.metric, best.value, locale)}.`,
      ),
    };
  },
});

// --- bullet: a rate per item over a track, the mean as a red tick ------------------------------

function BulletChart({ shape, locale }: FormChartProps<'items'>) {
  const items = rankedItems(shape).slice(0, 8);
  const mean = meanOf(measuredItems(shape).map((item) => item.value));
  const { width, rowH } = rowsFit(useChartBox(), items.length, 30, 16);
  const labelW = nameColumn(
    items.map((item) => item.label),
    96,
    width,
  );
  const valueW = 72;
  const trackW = width - labelW - valueW;
  const pad = (rowH - 30) / 2;
  const max = Math.max(...items.map((item) => item.value), mean) * 1.1 || 1;
  const scale = (value: number) => (Math.max(value, 0) / max) * trackW;
  const meanX = labelW + scale(mean);
  const height = items.length * rowH;
  const names = clipNames(
    items.map((item) => item.label),
    labelW - 8,
  );
  return (
    <Chart height={height + 16} label={shape.metric.label} width={width}>
      {items.map((item, index) => {
        const y = index * rowH + pad;
        const good = isGoodVsMean(shape, item.value, mean);
        return (
          <g data-form-item={item.key} key={item.key}>
            <Label short={names[index]} tone="text" x={0} y={y + 19}>
              {item.label}
            </Label>
            <rect fill={INK.track} height={18} rx={3} width={n1(trackW)} x={labelW} y={y + 6} />
            <rect
              fill={shape.metric.neutral ? INK.accent : good ? INK.good : INK.text}
              height={8}
              rx={2}
              width={n1(Math.max(scale(item.value), 1))}
              x={labelW}
              y={y + 11}
            />
            <line
              stroke={INK.bad}
              strokeWidth={2.5}
              x1={n1(meanX)}
              x2={n1(meanX)}
              y1={y + 4}
              y2={y + 26}
            />
            <Label tone="value" x={labelW + trackW + 6} y={y + 19}>
              {fmt(shape.metric, item.value, locale)}
            </Label>
          </g>
        );
      })}
      <Label anchor="middle" x={meanX} y={height + 12}>
        {`${say(locale, 'promedio', 'average')} ${fmt(shape.metric, mean, locale)}`}
      </Label>
    </Chart>
  );
}

const bullet = defineForm({
  id: 'bullet',
  kind: 'items' as const,
  family: 'rank',
  rank: 70,
  prefers: (shape) => listPrefers(labelsOf(shape), 8),
  fits: (shape) => {
    const count = measuredItems(shape).length;
    return count >= 2 && count <= 8 && !shape.metric.additive;
  },
  Chart: BulletChart,
  read: (shape, locale) => {
    const items = measuredItems(shape);
    const mean = meanOf(items.map((item) => item.value));
    const good = items.filter((item) => isGoodVsMean(shape, item.value, mean));
    const only = good.length === 1 ? good[0] : undefined;
    return {
      hero: { value: fmt(shape.metric, mean, locale), caption: say(locale, 'promedio', 'average') },
      take: only
        ? say(
            locale,
            `Solo ${only.label} queda del lado bueno de la línea roja.`,
            `Only ${only.label} sits on the good side of the red line.`,
          )
        : say(
            locale,
            `${good.length} de ${items.length} quedan del lado bueno de la línea roja.`,
            `${good.length} of ${items.length} sit on the good side of the red line.`,
          ),
    };
  },
});

export const RANK_FORMS: AnyFormSpec[] = [sortedBars, lollipop, diverging, slope, podium, bullet];
