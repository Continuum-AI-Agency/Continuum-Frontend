// Relations: what moves with what, and where things fall through. A quadrant places each item by
// two of its figures; a scatter pairs two series day by day; a funnel follows people from the
// first stage to the last.

import { type LiveFigure, liveNumberFormat } from '@continuum/contracts';
import type { ArchetypeLocale } from '../../archetypes/copy';
import { formatFigureValue } from '../../archetypes/format';
import { prefer } from '../prefers';
import {
  type ItemsShape,
  meanOf,
  measuredItems,
  rankedItems,
  type SeriesShape,
  type StagesShape,
} from '../shape';
import {
  Chart,
  fitHeight,
  fmt,
  INK,
  Label,
  n1,
  TINT_UNDER_TEXT,
  useChartBox,
  VIEW_W,
} from '../svg';
import { type AnyFormSpec, defineForm, type FormChartProps, say } from '../types';

const isNum = (value: number | null | undefined): value is number =>
  value != null && Number.isFinite(value);

function pctText(ratio: number, locale: ArchetypeLocale): string {
  const pct = ratio * 100;
  const digits = pct > 0 && pct < 1 ? 2 : pct < 10 ? 1 : 0;
  return `${liveNumberFormat(locale, { maximumFractionDigits: digits }).format(pct)}%`;
}

// --- quadrant --------------------------------------------------------------------------------

/** The first extra-figure index every measured item carries a measured value at. */
function extraIndex(shape: ItemsShape, skip = -1): number {
  const items = measuredItems(shape);
  const longest = Math.max(0, ...items.map((item) => item.extra.length));
  for (let index = 0; index < longest; index += 1) {
    if (index === skip) continue;
    if (items.every((item) => isNum(item.extra[index]?.value))) return index;
  }
  return -1;
}

type Placed = { key: string; label: string; x: number; y: number; r: number | null };

function placed(shape: ItemsShape): { points: Placed[]; xFigure: LiveFigure | undefined } {
  const xi = extraIndex(shape);
  const ri = extraIndex(shape, xi);
  const items = measuredItems(shape);
  return {
    xFigure: items[0]?.extra[xi],
    points: items.map((item) => ({
      key: item.key,
      label: item.label,
      x: item.extra[xi]?.value as number,
      y: item.value,
      r: ri >= 0 ? (item.extra[ri]?.value ?? null) : null,
    })),
  };
}

function QuadrantChart({ shape, locale }: FormChartProps<'items'>) {
  const box = useChartBox();
  const W = box.w;
  const { points, xFigure } = placed(shape);
  // As tall as the slot allows, so its lowest points and their labels stay inside the card.
  const height = fitHeight(box, 214, 150, 300);
  const pad = 28;
  // The plot starts under a band that holds the "scale" note, so no point label can sit on it.
  const band = 24;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [xMin, xMax] = [Math.min(...xs, 0), Math.max(...xs)];
  const [yMin, yMax] = [Math.min(...ys), Math.max(...ys)];
  const ySpan = yMax - yMin || 1;
  const xSpan = xMax - xMin || 1;
  const x = (value: number) => pad + ((value - xMin) / xSpan) * (W - pad - 12);
  // The better value sits on top: low on top for a cost, high on top otherwise.
  const y = (value: number) => {
    const t = (value - yMin) / ySpan;
    return band + (shape.metric.lowIsGood ? t : 1 - t) * (height - pad - band - 10);
  };
  const ax = x(meanOf(xs));
  const ay = y(meanOf(ys));
  const rMax = Math.max(...points.map((p) => (p.r != null && p.r > 0 ? p.r : 0)), 0);
  const radius = (p: Placed) =>
    p.r != null && rMax > 0 ? 4 + Math.sqrt(Math.max(p.r, 0) / rMax) * 9 : 6;
  const ranked = rankedItems(shape);
  const best = ranked[0]?.key;
  const worst = ranked[ranked.length - 1]?.key;
  const mean = meanOf(ys);
  const better = (value: number) => (shape.metric.lowIsGood ? value <= mean : value >= mean);
  return (
    <Chart width={W} height={height} label={say(locale, 'Cuadrante', 'Quadrant')}>
      <rect
        fill={INK.good}
        fillOpacity={0.07}
        height={n1(Math.max(ay - band + 10, 0))}
        width={n1(W - pad - 12)}
        x={pad}
        y={band - 10}
      />
      <line stroke={INK.line} x1={pad} x2={W - 12} y1={n1(ay)} y2={n1(ay)} />
      <line stroke={INK.line} x1={n1(ax)} x2={n1(ax)} y1={band - 10} y2={height - pad + 4} />
      <Label anchor="end" x={W - 12} y={10}>
        {say(locale, '↑ escalar · ↓ revisar', '↑ scale · ↓ review')}
      </Label>
      {points.map((p) => {
        const color = shape.metric.neutral ? INK.accent : better(p.y) ? INK.good : INK.bad;
        return (
          <circle
            cx={n1(x(p.x))}
            cy={n1(y(p.y))}
            data-form-item={p.key}
            fill={color}
            fillOpacity={0.5}
            key={p.key}
            r={n1(radius(p))}
            stroke={color}
          />
        );
      })}
      {points
        .filter((p) => p.key === best || p.key === worst)
        .map((p) => {
          const right = x(p.x) > W / 2;
          return (
            <Label
              anchor={right ? 'end' : 'start'}
              key={`l-${p.key}`}
              max={18}
              tone="text"
              x={x(p.x) + (right ? -radius(p) - 4 : radius(p) + 4)}
              y={y(p.y) + 4}
            >
              {p.label}
            </Label>
          );
        })}
      <Label max={22} x={pad} y={height - 8}>
        {`${say(locale, 'menos', 'less')} ${xFigure?.label ?? ''}`.trim()}
      </Label>
      <Label anchor="end" x={W - 12} y={height - 8}>
        {`${say(locale, 'más', 'more')} →`}
      </Label>
    </Chart>
  );
}

const quadrant = defineForm({
  id: 'quadrant',
  kind: 'items' as const,
  family: 'relations',
  rank: 60,
  prefers: () => prefer(4, 6, 'both', true),
  fits: (shape) => measuredItems(shape).length >= 3 && extraIndex(shape) >= 0,
  Chart: QuadrantChart,
  read: (shape, locale) => {
    const { points, xFigure } = placed(shape);
    const mean = meanOf(points.map((p) => p.y));
    const better = points.filter((p) =>
      shape.metric.lowIsGood ? p.y <= mean : p.y >= mean,
    ).length;
    const bestItem = rankedItems(shape)[0];
    const best = points.find((p) => p.key === bestItem?.key);
    const hero = {
      value: `${better} ${say(locale, 'de', 'of')} ${points.length}`,
      caption: say(locale, 'mejor que el promedio', 'better than average'),
    };
    if (!best || !xFigure) return { hero, take: shape.metric.label };
    const moreX = best.x >= meanOf(points.map((p) => p.x));
    return {
      hero,
      take: moreX
        ? say(
            locale,
            `${best.label}: más ${xFigure.label} y mejor resultado.`,
            `${best.label}: more ${xFigure.label}, best result.`,
          )
        : say(
            locale,
            `${best.label} rinde mejor con menos ${xFigure.label}.`,
            `${best.label} does best with less ${xFigure.label}.`,
          ),
    };
  },
});

// --- scatter ---------------------------------------------------------------------------------

function pairs(shape: SeriesShape): { t: string; x: number; y: number }[] {
  const [a, b] = shape.series;
  if (!a || !b) return [];
  const byT = new Map(b.points.filter((p) => isNum(p.value)).map((p) => [p.t, p.value as number]));
  return a.points
    .filter((p) => isNum(p.value) && byT.has(p.t))
    .map((p) => ({ t: p.t, x: p.value as number, y: byT.get(p.t) as number }));
}

function regression(points: readonly { x: number; y: number }[]) {
  const mx = meanOf(points.map((p) => p.x));
  const my = meanOf(points.map((p) => p.y));
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (const p of points) {
    cov += (p.x - mx) * (p.y - my);
    vx += (p.x - mx) ** 2;
    vy += (p.y - my) ** 2;
  }
  const slope = vx === 0 ? 0 : cov / vx;
  const r = vx === 0 || vy === 0 ? 0 : cov / Math.sqrt(vx * vy);
  return { mx, my, slope, r };
}

function ScatterChart({ shape, locale }: FormChartProps<'series'>) {
  const points = pairs(shape);
  const { mx, my, slope } = regression(points);
  const height = 156;
  const pad = 24;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const X = (value: number) => pad + ((value - x0) / (x1 - x0 || 1)) * (VIEW_W - pad - 8);
  const Y = (value: number) => 8 + (1 - (value - y0) / (y1 - y0 || 1)) * (height - pad - 14);
  const line = (value: number) => my + slope * (value - mx);
  const [a, b] = shape.series;
  return (
    <Chart height={height} label={say(locale, 'Dispersión', 'Scatter')}>
      <line
        stroke={INK.line}
        x1={pad}
        x2={VIEW_W - 8}
        y1={height - pad + 2}
        y2={height - pad + 2}
      />
      <line stroke={INK.line} x1={pad} x2={pad} y1={4} y2={height - pad + 2} />
      {points.map((p) => (
        <circle
          cx={n1(X(p.x))}
          cy={n1(Y(p.y))}
          data-form-item={p.t}
          fill={INK.accent}
          fillOpacity={0.6}
          key={p.t}
          r={4}
        />
      ))}
      <line
        stroke={INK.text}
        strokeDasharray="4 3"
        x1={n1(X(x0))}
        x2={n1(X(x1))}
        y1={n1(Y(Math.min(Math.max(line(x0), y0), y1)))}
        y2={n1(Y(Math.min(Math.max(line(x1), y0), y1)))}
      />
      <Label x={pad} y={height - 6}>
        {fmt(shape.metric, x0, locale)}
      </Label>
      <Label anchor="end" max={28} x={VIEW_W - 8} y={height - 6}>
        {`${fmt(shape.metric, x1, locale)} · ${a?.label ?? ''}`}
      </Label>
      <Label max={24} x={pad + 4} y={14}>
        {b?.label ?? ''}
      </Label>
    </Chart>
  );
}

const scatter = defineForm({
  id: 'scatter',
  kind: 'series' as const,
  family: 'relations',
  rank: 50,
  prefers: () => prefer(4, 6, 'both', true),
  fits: (shape) => shape.series.length === 2 && pairs(shape).length >= 8,
  Chart: ScatterChart,
  read: (shape, locale) => {
    const { r } = regression(pairs(shape));
    const [a, b] = shape.series;
    const weak = Math.abs(r) < 0.3;
    const sa = a?.label ?? '';
    const sb = b?.label ?? '';
    return {
      hero: {
        value: `r = ${r.toFixed(2)}`,
        caption: weak
          ? say(locale, 'relación débil', 'weak relation')
          : say(locale, 'relación clara', 'clear relation'),
      },
      take: weak
        ? say(
            locale,
            `${sa} y ${sb} casi no se mueven juntos.`,
            `${sa} and ${sb} barely move together.`,
          )
        : r > 0
          ? say(locale, `Cuando sube ${sa}, sube ${sb}.`, `When ${sa} rises, ${sb} rises.`)
          : say(locale, `Cuando sube ${sa}, baja ${sb}.`, `When ${sa} rises, ${sb} falls.`),
    };
  },
});

// --- funnel ----------------------------------------------------------------------------------

type Stage = StagesShape['stages'][number];

/** Conversion from the previous stage: the payload's own when given, else computed. */
function conversions(stages: readonly Stage[]): (number | null)[] {
  return stages.map((stage, index) => {
    if (index === 0) return null;
    if (stage.fromPrevious != null) return stage.fromPrevious;
    const prev = stages[index - 1]?.figure.value;
    return isNum(prev) && prev > 0 && isNum(stage.figure.value) ? stage.figure.value / prev : null;
  });
}

function fitsFunnel(shape: StagesShape): boolean {
  const first = shape.stages[0]?.figure.value;
  const last = shape.stages[shape.stages.length - 1]?.figure.value;
  return shape.stages.length >= 2 && isNum(first) && first > 0 && isNum(last);
}

function overall(shape: StagesShape): number {
  const first = shape.stages[0]?.figure.value as number;
  const last = shape.stages[shape.stages.length - 1]?.figure.value as number;
  return last / first;
}

function biggestDrop(shape: StagesShape): number {
  const conv = conversions(shape.stages);
  let at = -1;
  let low = Number.POSITIVE_INFINITY;
  conv.forEach((value, index) => {
    if (value != null && value < low) {
      low = value;
      at = index;
    }
  });
  return at;
}

const sv = (stage: Stage, locale: ArchetypeLocale) =>
  formatFigureValue(stage.figure, locale, { compact: true });

function FunnelChart({ shape, locale }: FormChartProps<'stages'>) {
  const stages = shape.stages.slice(0, 6);
  const conv = conversions(stages);
  const rowH = 40;
  const last = stages.length - 1;
  const width = (index: number) => VIEW_W * (1 - (last === 0 ? 0 : (index / last) * 0.62)) - 48;
  return (
    <Chart height={stages.length * rowH} label={say(locale, 'Embudo', 'Funnel')}>
      {stages.map((stage, index) => {
        const w = width(index);
        const x = (VIEW_W - 48 - w) / 2;
        const y = index * rowH;
        const rate = conv[index];
        return (
          <g data-form-item={stage.key} key={stage.key}>
            <rect
              fill={
                index === last
                  ? INK.accent
                  : 'color-mix(in srgb, var(--live-series-1) 16%, transparent)'
              }
              // The last stage stands out by a stronger tint, and its words keep the card's ink.
              fillOpacity={index === last ? TINT_UNDER_TEXT : undefined}
              height={rowH - 8}
              rx={6}
              width={n1(w)}
              x={n1(x)}
              y={y}
            />
            <Label
              anchor="middle"
              max={Math.max(8, Math.floor(w / 6.5))}
              tone="value"
              x={(VIEW_W - 48) / 2}
              y={y + 21}
            >
              {`${stage.label} ${sv(stage, locale)}`}
            </Label>
            {rate != null ? (
              <Label anchor="end" size={10} x={VIEW_W} y={y + 4}>
                {pctText(rate, locale)}
              </Label>
            ) : null}
          </g>
        );
      })}
    </Chart>
  );
}

const funnel = defineForm({
  id: 'funnel',
  kind: 'stages' as const,
  family: 'relations',
  rank: 100,
  prefers: () => prefer(4, 6, 'x'),
  fits: fitsFunnel,
  Chart: FunnelChart,
  read: (shape, locale) => {
    const first = shape.stages[0] as Stage;
    const last = shape.stages[shape.stages.length - 1] as Stage;
    const drop = biggestDrop(shape);
    const from = shape.stages[drop - 1];
    const to = shape.stages[drop];
    return {
      hero: {
        value: pctText(overall(shape), locale),
        caption: say(
          locale,
          `de ${first.label} a ${last.label}`,
          `${first.label} to ${last.label}`,
        ),
      },
      take:
        from && to
          ? say(
              locale,
              `La mayor caída está entre ${from.label} y ${to.label}.`,
              `The biggest drop is ${from.label} → ${to.label}.`,
            )
          : say(
              locale,
              `${sv(last, locale)} ${last.label} al final.`,
              `${sv(last, locale)} ${last.label} at the end.`,
            ),
    };
  },
});

function FunnelStepsChart({ shape, locale }: FormChartProps<'stages'>) {
  const stages = shape.stages.slice(0, 6);
  const conv = conversions(stages);
  const first = stages[0]?.figure.value as number;
  const rowH = 34;
  const labelW = 96;
  const valueW = 70;
  const scale = (value: number) =>
    first > 0 ? (Math.max(value, 0) / first) * (VIEW_W - labelW - valueW) : 0;
  return (
    <Chart height={stages.length * rowH} label={say(locale, 'Embudo por pasos', 'Funnel steps')}>
      {stages.map((stage, index) => {
        const y = index * rowH;
        const value = stage.figure.value ?? 0;
        const rate = conv[index];
        return (
          <g data-form-item={stage.key} key={stage.key}>
            <Label fit={labelW - 8} tone="text" x={0} y={y + 15}>
              {stage.label}
            </Label>
            {rate != null ? (
              <Label size={10} x={0} y={y + 28}>
                {`−${pctText(1 - rate, locale)}`}
              </Label>
            ) : null}
            <rect
              fill={index === stages.length - 1 ? INK.accent : INK.dim}
              height={14}
              rx={3}
              width={n1(Math.max(scale(value), 2))}
              x={labelW}
              y={y + 4}
            />
            <Label tone="value" x={labelW + Math.max(scale(value), 2) + 6} y={y + 15}>
              {sv(stage, locale)}
            </Label>
          </g>
        );
      })}
    </Chart>
  );
}

const funnelSteps = defineForm({
  id: 'funnel-steps',
  kind: 'stages' as const,
  family: 'relations',
  rank: 90,
  prefers: (shape) => prefer(4, Math.min(shape.stages.length, 6) * 2, 'x'),
  fits: fitsFunnel,
  Chart: FunnelStepsChart,
  read: (shape, locale) => {
    const first = shape.stages[0] as Stage;
    const last = shape.stages[shape.stages.length - 1] as Stage;
    return {
      hero: { value: sv(last, locale), caption: last.label },
      take: say(
        locale,
        `${pctText(overall(shape), locale)} de ${first.label} llega a ${last.label}.`,
        `${pctText(overall(shape), locale)} of ${first.label} reach ${last.label}.`,
      ),
    };
  },
});

export const RELATIONS_FORMS: AnyFormSpec[] = [quadrant, scatter, funnel, funnelSteps];
