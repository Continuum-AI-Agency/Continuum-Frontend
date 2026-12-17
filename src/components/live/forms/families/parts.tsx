// Parts of a whole: how a total splits. Only additive metrics (spend, results) whose measured
// values are all non-negative; a cost per result never adds up, so it never draws as parts. Parts
// past the fifth fold into one "Others" part made of their real values, never an invented rest.

import type { ArchetypeLocale } from '../../archetypes/copy';
import { Grow, Sweep } from '../motion';
import { prefer } from '../prefers';
import { type ItemsShape, measuredItems } from '../shape';
import {
  arcPath,
  Chart,
  clip,
  fitHeight,
  fmt,
  INK,
  Label,
  Legend,
  n1,
  partColor,
  pctOf,
  TINT_UNDER_TEXT,
  textWidth,
  useChartBox,
  VIEW_W,
} from '../svg';
import { type AnyFormSpec, defineForm, type FormChartProps, type FormReading, say } from '../types';

type Part = { key: string; label: string; value: number };

function canAdd(shape: ItemsShape): boolean {
  const items = measuredItems(shape);
  return shape.metric.additive && items.length >= 2 && items.every((item) => item.value >= 0);
}

/** The measured items, largest first, with everything past `keep` folded into one "Others". */
function partsOf(shape: ItemsShape, locale: ArchetypeLocale, keep = 5): Part[] {
  const items = [...measuredItems(shape)].sort((a, b) => b.value - a.value);
  const head = items
    .slice(0, keep)
    .map((item) => ({ key: item.key, label: item.label, value: item.value }));
  const rest = items.slice(keep);
  if (rest.length === 0) return head;
  return [
    ...head,
    {
      key: '__others',
      label: say(locale, 'Otros', 'Others'),
      value: rest.reduce((sum, item) => sum + item.value, 0),
    },
  ];
}

const totalOf = (parts: readonly Part[]) => parts.reduce((sum, part) => sum + part.value, 0);

/** Whole-number shares that add up to `total` (largest remainder). */
function largestRemainder(values: readonly number[], total: number): number[] {
  const whole = values.reduce((sum, value) => sum + value, 0);
  if (whole <= 0) return values.map(() => 0);
  const raw = values.map((value) => (value / whole) * total);
  const base = raw.map(Math.floor);
  let left = total - base.reduce((sum, value) => sum + value, 0);
  raw
    .map((value, index) => [value - Math.floor(value), index] as const)
    .sort((a, b) => b[0] - a[0])
    .forEach(([, index]) => {
      if (left > 0) {
        base[index] = (base[index] ?? 0) + 1;
        left -= 1;
      }
    });
  return base;
}

function partsLegend(parts: readonly Part[], total: number) {
  return (
    <Legend
      entries={parts.map((part, index) => ({
        label: `${clip(part.label, 22)} ${pctOf(part.value, total)}%`,
        color: partColor(index),
      }))}
    />
  );
}

/** "X takes 34% of the total." — from the largest part. */
function leaderRead(shape: ItemsShape, locale: ArchetypeLocale, withHero: boolean): FormReading {
  const parts = partsOf(shape, locale);
  const total = totalOf(parts);
  const top = parts[0];
  if (!top) return { take: shape.metric.label };
  const share = pctOf(top.value, total);
  return {
    ...(withHero
      ? {
          hero: {
            value: fmt(shape.metric, total, locale),
            caption: say(locale, 'en total', 'in total'),
          },
        }
      : {}),
    take: say(
      locale,
      `${clip(top.label, 28)} se lleva ${share}% del total.`,
      `${clip(top.label, 28)} takes ${share}% of the total.`,
    ),
  };
}

// --- donut ---------------------------------------------------------------------------------

/** Wider than this (width over height), the legend sits beside the ring instead of under it. */
const DONUT_SIDE_LEGEND = 1.6;

function DonutChart({ shape, locale }: FormChartProps<'items'>) {
  const parts = partsOf(shape, locale);
  const total = totalOf(parts);
  const box = useChartBox();
  const beside = box.h > 0 && box.w / box.h > DONUT_SIDE_LEGEND;
  // Beside: a square ring as tall as the slot. Under: the slot's width, a ring as tall as fits.
  const height = beside ? fitHeight(box, 156, 120, 300) : fitHeight(box, 156, 140, 260);
  const width = beside ? height : box.w;
  const cx = width / 2;
  const cy = height / 2;
  const outer = Math.max(40, Math.min(height / 2 - 6, width / 2 - 6, 130));
  const inner = outer * 0.66;
  let angle = -Math.PI / 2;
  const ring = (
    <Chart height={height} label={shape.metric.label} width={width}>
      <Sweep cx={cx} cy={cy} r={outer}>
        {parts.map((part, index) => {
          const sweep = total > 0 ? (part.value / total) * Math.PI * 2 : 0;
          const a0 = angle;
          angle += sweep;
          if (sweep <= 0) return null;
          // A part that is the whole circle is drawn a hair short, so the arc has two distinct ends.
          const end = a0 + Math.min(sweep, Math.PI * 2 - 0.001) - 0.012;
          return (
            <path
              d={arcPath(cx, cy, inner, outer, a0 + 0.012, Math.max(a0 + 0.012, end))}
              data-form-item={part.key}
              fill={partColor(index)}
              key={part.key}
            />
          );
        })}
      </Sweep>
      <Label anchor="middle" size={17} tone="value" x={cx} y={cy + 4}>
        {fmt(shape.metric, total, locale)}
      </Label>
      <Label anchor="middle" x={cx} y={cy + 20}>
        {say(locale, 'total', 'total')}
      </Label>
    </Chart>
  );
  if (!beside) {
    return (
      <>
        {ring}
        {partsLegend(parts, total)}
      </>
    );
  }
  return (
    // The row takes the slot's height and the ring's column that whole height, so the ring (drawn
    // as tall as the slot) is held to it: with no height of its own the column let a wide card's
    // ring grow past the card.
    <div
      className="flex min-h-0 min-w-0 flex-1 items-center gap-4"
      data-testid="live-form-donut-beside"
    >
      <div className="flex h-full min-h-0 min-w-0 shrink-0 basis-[42%] items-center">{ring}</div>
      <div className="min-w-0 flex-1">{partsLegend(parts, total)}</div>
    </div>
  );
}

const donut = defineForm({
  id: 'donut',
  kind: 'items' as const,
  family: 'parts',
  rank: 80,
  prefers: () => prefer(3, 4, 'none'),
  fits: (shape) => {
    if (!canAdd(shape)) return false;
    const count = partsOf(shape, 'en').length;
    return count >= 2 && count <= 6;
  },
  Chart: DonutChart,
  read: (shape, locale) => leaderRead(shape, locale, false),
});

// --- treemap -------------------------------------------------------------------------------

type Rect = Part & { index: number; x: number; y: number; w: number; h: number };

function splitRects(
  parts: readonly (Part & { index: number })[],
  x: number,
  y: number,
  w: number,
  h: number,
): Rect[] {
  const [only] = parts;
  if (parts.length === 1 && only) return [{ ...only, x, y, w, h }];
  const total = totalOf(parts);
  let acc = 0;
  let cut = 0;
  while (cut < parts.length - 1 && acc + (parts[cut]?.value ?? 0) <= total / 2) {
    acc += parts[cut]?.value ?? 0;
    cut += 1;
  }
  if (cut === 0) {
    acc = parts[0]?.value ?? 0;
    cut = 1;
  }
  const ratio = total > 0 ? acc / total : 0.5;
  const a = parts.slice(0, cut);
  const b = parts.slice(cut);
  return w >= h
    ? [...splitRects(a, x, y, w * ratio, h), ...splitRects(b, x + w * ratio, y, w * (1 - ratio), h)]
    : [
        ...splitRects(a, x, y, w, h * ratio),
        ...splitRects(b, x, y + h * ratio, w, h * (1 - ratio)),
      ];
}

const TREEMAP_H = 170;

function TreemapChart({ shape, locale }: FormChartProps<'items'>) {
  const parts = partsOf(shape, locale, 8).filter((part) => part.value > 0);
  const box = useChartBox();
  const height = fitHeight(box, TREEMAP_H, 120, 360);
  const rects = splitRects(
    parts.map((part, index) => ({ ...part, index })),
    0,
    0,
    box.w,
    height,
  );
  return (
    <Chart height={height} label={shape.metric.label} width={box.w}>
      {rects.map((rect) => {
        const value = fmt(shape.metric, rect.value, locale);
        // The name and its value are printed only where both fit the tile, cut by their drawn
        // width: a name in capitals cut by character count ran past its tile, over the next one.
        const room = rect.w - 14;
        const fits = rect.h > 38 && room >= Math.max(textWidth(value), 40);
        return (
          <g data-form-item={rect.key} key={rect.key}>
            <rect
              fill={partColor(rect.index)}
              fillOpacity={TINT_UNDER_TEXT}
              height={n1(Math.max(rect.h - 2, 1))}
              rx={5}
              width={n1(Math.max(rect.w - 2, 1))}
              x={n1(rect.x + 1)}
              y={n1(rect.y + 1)}
            >
              <title>{`${rect.label}: ${value}`}</title>
            </rect>
            {fits ? (
              <>
                <Label fit={room} tone="text" x={rect.x + 7} y={rect.y + 17}>
                  {rect.label}
                </Label>
                <Label tone="value" x={rect.x + 7} y={rect.y + 32}>
                  {value}
                </Label>
              </>
            ) : null}
          </g>
        );
      })}
    </Chart>
  );
}

const treemap = defineForm({
  id: 'treemap',
  kind: 'items' as const,
  family: 'parts',
  rank: 75,
  prefers: (shape) => {
    const parts = partsOf(shape, 'en', 8).length;
    return prefer(4, parts > 6 ? 8 : 6, 'both', parts > 6);
  },
  fits: (shape) =>
    canAdd(shape) && measuredItems(shape).filter((item) => item.value > 0).length >= 4,
  Chart: TreemapChart,
  read: (shape, locale) => {
    const parts = partsOf(shape, locale, 8);
    const total = totalOf(parts);
    const [first, second] = parts;
    if (!first || !second) return { take: shape.metric.label };
    const share = pctOf(first.value + second.value, total);
    return {
      hero: {
        value: fmt(shape.metric, total, locale),
        caption: say(locale, 'en total', 'in total'),
      },
      take: say(
        locale,
        `Los dos más grandes concentran ${share}% del total.`,
        `The two largest hold ${share}% of the total.`,
      ),
    };
  },
});

// --- waffle --------------------------------------------------------------------------------

function WaffleChart({ shape, locale }: FormChartProps<'items'>) {
  const parts = partsOf(shape, locale);
  const total = totalOf(parts);
  const cells = largestRemainder(
    parts.map((part) => part.value),
    100,
  );
  const size = 20;
  const gap = 4;
  const ox = (VIEW_W - (10 * size + 9 * gap)) / 2;
  // Each part's squares are one mark: pointing at any square points at the part.
  const groups: { key: string; squares: { key: string; color: string; x: number; y: number }[] }[] =
    [];
  let k = 0;
  parts.forEach((part, index) => {
    const squares = [];
    for (let j = 0; j < (cells[index] ?? 0); j += 1, k += 1) {
      squares.push({
        key: `${part.key}-${j}`,
        color: partColor(index),
        x: ox + (k % 10) * (size + gap),
        y: Math.floor(k / 10) * (size + gap),
      });
    }
    groups.push({ key: part.key, squares });
  });
  return (
    <>
      <Chart height={10 * (size + gap) - gap} label={shape.metric.label}>
        {groups.map((group) => (
          <g data-form-item={group.key} key={group.key}>
            {group.squares.map((square) => (
              <rect
                fill={square.color}
                height={size}
                key={square.key}
                rx={4}
                width={size}
                x={n1(square.x)}
                y={n1(square.y)}
              />
            ))}
          </g>
        ))}
      </Chart>
      {partsLegend(parts, total)}
    </>
  );
}

const waffle = defineForm({
  id: 'waffle',
  kind: 'items' as const,
  family: 'parts',
  rank: 45,
  prefers: () => prefer(3, 4, 'none'),
  fits: (shape) => {
    if (!canAdd(shape)) return false;
    const count = partsOf(shape, 'en').length;
    return count >= 2 && count <= 6;
  },
  Chart: WaffleChart,
  read: (shape, locale) => {
    const parts = partsOf(shape, locale);
    const cells = largestRemainder(
      parts.map((part) => part.value),
      100,
    );
    const top = parts[0];
    if (!top) return { take: shape.metric.label };
    return {
      take: say(
        locale,
        `De cada 100, ${cells[0] ?? 0} van a ${clip(top.label, 28)}.`,
        `Out of every 100, ${cells[0] ?? 0} go to ${clip(top.label, 28)}.`,
      ),
    };
  },
});

// --- stacked 100% bar ----------------------------------------------------------------------

function StackedChart({ shape, locale }: FormChartProps<'items'>) {
  const parts = partsOf(shape, locale);
  const total = totalOf(parts);
  let x = 0;
  return (
    <>
      <Chart height={42} label={shape.metric.label}>
        {parts.map((part, index) => {
          const w = total > 0 ? (part.value / total) * VIEW_W : 0;
          const x0 = x;
          x += w;
          return (
            <g data-form-item={part.key} key={part.key}>
              <Grow from="left" index={index}>
                <rect
                  fill={partColor(index)}
                  fillOpacity={TINT_UNDER_TEXT}
                  height={40}
                  rx={5}
                  width={n1(Math.max(w - 2, 1))}
                  x={n1(x0)}
                  y={0}
                />
              </Grow>
              {w > 40 ? (
                <Label tone="value" x={x0 + 8} y={25}>
                  {`${pctOf(part.value, total)}%`}
                </Label>
              ) : null}
            </g>
          );
        })}
      </Chart>
      {partsLegend(parts, total)}
    </>
  );
}

const stacked100 = defineForm({
  id: 'stacked-100',
  kind: 'items' as const,
  family: 'parts',
  rank: 40,
  prefers: () => prefer(4, 6, 'x'),
  fits: (shape) => {
    if (!canAdd(shape)) return false;
    const count = partsOf(shape, 'en').length;
    return count >= 2 && count <= 6;
  },
  Chart: StackedChart,
  read: (shape, locale) => leaderRead(shape, locale, true),
});

// --- waterfall -----------------------------------------------------------------------------

const FALL_H = 150;

function WaterfallChart({ shape, locale }: FormChartProps<'items'>) {
  const parts = partsOf(shape, locale, 6);
  const total = totalOf(parts);
  const base = FALL_H - 22;
  const cols = parts.length + 1;
  const slot = VIEW_W / cols;
  const bw = slot - 10;
  const y = (value: number) => (total > 0 ? base - (value / total) * (base - 16) : base);
  // A step's value sits over its column only when it fits the column: wider, it would run over
  // the next step, which climbs exactly where the text is. The total always says its value; the
  // last step gives way to it when the total's value is wider than its own column.
  const fits = (text: string) => textWidth(text, 10) <= slot - 2;
  const totalText = fmt(shape.metric, total, locale);
  const totalFits = fits(totalText);
  let acc = 0;
  return (
    <Chart height={FALL_H} label={shape.metric.label}>
      <line stroke={INK.line} x1={0} x2={VIEW_W} y1={base} y2={base} />
      {parts.map((part, index) => {
        const x = index * slot + 5;
        const from = acc;
        acc += part.value;
        const text = `+${fmt(shape.metric, part.value, locale)}`;
        const last = index === parts.length - 1;
        const showValue = fits(text) && (!last || totalFits);
        return (
          <g data-form-item={part.key} key={part.key}>
            <rect
              fill={partColor(index)}
              height={n1(Math.max(y(from) - y(acc), 1))}
              rx={3}
              width={n1(bw)}
              x={n1(x)}
              y={n1(y(acc))}
            />
            {showValue ? (
              <Label anchor="middle" size={10} tone="value" x={x + bw / 2} y={y(acc) - 4}>
                {text}
              </Label>
            ) : null}
            <Label
              anchor="middle"
              max={Math.max(4, Math.floor(slot / 6.5))}
              x={x + bw / 2}
              y={FALL_H - 6}
            >
              {part.label}
            </Label>
          </g>
        );
      })}
      <rect
        fill={INK.text}
        height={n1(Math.max(base - y(total), 1))}
        rx={3}
        width={n1(bw)}
        x={n1(parts.length * slot + 5)}
        y={n1(y(total))}
      />
      <Label
        anchor={totalFits ? 'middle' : 'end'}
        size={10}
        tone="value"
        x={totalFits ? parts.length * slot + 5 + bw / 2 : VIEW_W}
        y={y(total) - 4}
      >
        {totalText}
      </Label>
      <Label anchor="middle" x={parts.length * slot + 5 + bw / 2} y={FALL_H - 6}>
        {say(locale, 'Total', 'Total')}
      </Label>
    </Chart>
  );
}

const waterfall = defineForm({
  id: 'waterfall',
  kind: 'items' as const,
  family: 'parts',
  rank: 35,
  prefers: (shape) => prefer(4, partsOf(shape, 'en', 6).length > 5 ? 8 : 6, 'x'),
  fits: (shape) => {
    if (!canAdd(shape)) return false;
    const count = partsOf(shape, 'en', 6).length;
    return count >= 3 && count <= 7;
  },
  Chart: WaterfallChart,
  read: (shape, locale) => {
    const parts = partsOf(shape, locale, 6);
    const total = totalOf(parts);
    return {
      hero: {
        value: fmt(shape.metric, total, locale),
        caption: say(locale, 'en total', 'in total'),
      },
      take: say(
        locale,
        `Así se suman las ${parts.length} partes al total.`,
        `How the ${parts.length} parts add up to the total.`,
      ),
    };
  },
});

export const PARTS_FORMS: AnyFormSpec[] = [donut, treemap, waffle, stacked100, waterfall];
