'use client';

// Angles on a map: each bubble placed on two named axes, its area a third figure, the brand's own
// angles in one colour and competitors' in another. Only bubbles with both coordinates measured
// are placed (an unmeasured one is never drawn at zero). The corners can carry a reading
// ("Espacio libre"), and each axis says what its low and high ends mean.

import type { LiveBubbleAxis } from '@continuum/contracts';
import { motion } from 'motion/react';
import { type KeyboardEvent, type ReactNode, useState } from 'react';
import type { ArchetypeLocale } from '../../archetypes/copy';
import { formatAxisValue, formatFigureValue } from '../../archetypes/format';
import { duration, easing, staggerOf, useEntrance } from '../motion';
import { prefer } from '../prefers';
import { moveBetweenSlots, Readout, slotProps, useSlotTouch } from '../readout';
import type { BubblesShape } from '../shape';
import {
  Chart,
  clipToWidth,
  fitHeight,
  INK,
  Label,
  n1,
  partColor,
  textWidth,
  useChartBox,
} from '../svg';
import { type AnyFormSpec, defineForm, type FormChartProps, say } from '../types';

/** The colour slot of each owner (the same as the data view's legend). */
export const OWNER_SLOT = { own: 0, competitor: 2 } as const;

const ownerColor = (owner: 'own' | 'competitor') => partColor(OWNER_SLOT[owner]);

function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * power;
}

/** About four round ticks that cover min..max, and the domain they span. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || Math.abs(max) || 1;
  const step = niceStep(span / count);
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let tick = start; tick <= end + step / 2; tick += step) {
    ticks.push(Number(tick.toFixed(10)));
    if (ticks.length > 12) break;
  }
  return ticks.length >= 2 ? ticks : [start, start + step];
}

const axisTick = (axis: LiveBubbleAxis, value: number, locale: ArchetypeLocale) =>
  formatAxisValue(value, axis.unit, axis.currency, locale);

const CORNERS = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const;

/** A bubble that pops in from its centre on load (never on a refresh, never with reduced motion). */
function PopIn({ index, children }: { index: number; children: ReactNode }) {
  const enter = useEntrance();
  if (!enter) return <>{children}</>;
  return (
    <motion.g
      animate={{ scale: 1, opacity: 1 }}
      data-form-motion="pop"
      initial={{ scale: 0, opacity: 0 }}
      style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
      transition={{ duration: duration.grow, ease: easing.out, delay: staggerOf(index) }}
    >
      {children}
    </motion.g>
  );
}

/** The bubble map drawing. `decorative`: a data view's picture above its list, no tab stop. */
export function BubbleChart({
  shape,
  locale,
  decorative = false,
}: FormChartProps<'bubbles'> & { decorative?: boolean }) {
  const box = useChartBox();
  const width = box.w;
  const height = fitHeight(box, 210, 170, 360);
  const [at, setAt] = useState<number | null>(null);
  const touch = useSlotTouch(at, setAt);
  const xs = shape.placed.map((placed) => placed.x);
  const ys = shape.placed.map((placed) => placed.y);
  const xTicks = niceTicks(Math.min(...xs), Math.max(...xs));
  const yTicks = niceTicks(Math.min(...ys), Math.max(...ys));
  const yLabels = yTicks.map((tick) => axisTick(shape.y, tick, locale));
  const gutter = Math.max(...yLabels.map((label) => textWidth(label, 10))) + 8;
  const top = 18;
  const bottom = height - 32;
  const left = gutter;
  const right = width - 4;
  const zMax = Math.max(...shape.placed.map((placed) => placed.z), 0);
  const rMax = Math.max(6, Math.min(34, Math.min(right - left, bottom - top) * 0.11));
  const radius = (z: number) => (zMax > 0 ? Math.max(3, Math.sqrt(z / zMax) * rMax) : 4);
  // Bubbles keep inside the plot: the domain is inset by the largest radius.
  const x0 = xTicks[0] as number;
  const x1 = xTicks[xTicks.length - 1] as number;
  const y0 = yTicks[0] as number;
  const y1 = yTicks[yTicks.length - 1] as number;
  const px = (value: number) =>
    left + rMax + ((value - x0) / (x1 - x0 || 1)) * (right - left - 2 * rMax);
  const py = (value: number) =>
    bottom - rMax - ((value - y0) / (y1 - y0 || 1)) * (bottom - top - 2 * rMax);
  const pointed = at === null ? undefined : shape.placed[at];
  const figure = (value: Parameters<typeof formatFigureValue>[0]) =>
    formatFigureValue(value, locale, { compact: true });
  const yWords =
    shape.y.lowLabel || shape.y.highLabel
      ? `${shape.y.label} (${shape.y.lowLabel ?? ''} → ${shape.y.highLabel ?? ''})`
      : shape.y.label;
  const cornerAt = {
    topLeft: { x: left + 6, y: top + 12, anchor: 'start' },
    topRight: { x: right - 4, y: top + 12, anchor: 'end' },
    bottomLeft: { x: left + 6, y: bottom - 6, anchor: 'start' },
    bottomRight: { x: right - 4, y: bottom - 6, anchor: 'end' },
  } as const;
  return (
    <Chart interactive={!decorative} label={yWords} width={width} height={height}>
      {yTicks.map((tick, index) => (
        <g key={`y:${tick}`}>
          <line
            stroke={INK.line}
            strokeDasharray="2 4"
            x1={left}
            x2={right}
            y1={n1(py(tick))}
            y2={n1(py(tick))}
          />
          <Label anchor="end" size={10} x={left - 4} y={py(tick) + 3}>
            {yLabels[index] as string}
          </Label>
        </g>
      ))}
      {xTicks.map((tick) => (
        <g key={`x:${tick}`}>
          <line
            stroke={INK.line}
            strokeDasharray="2 4"
            x1={n1(px(tick))}
            x2={n1(px(tick))}
            y1={top}
            y2={bottom}
          />
          <Label anchor="middle" size={10} x={px(tick)} y={bottom + 12}>
            {axisTick(shape.x, tick, locale)}
          </Label>
        </g>
      ))}
      <Label fit={width - 8} size={10.5} x={0} y={10}>
        {yWords}
      </Label>
      {shape.x.lowLabel ? (
        <Label size={10.5} x={left} y={height - 3}>
          {shape.x.lowLabel}
        </Label>
      ) : null}
      <Label
        anchor="middle"
        fit={(right - left) * 0.5}
        size={10.5}
        tone="text"
        x={(left + right) / 2}
        y={height - 3}
      >
        {shape.x.label}
      </Label>
      {shape.x.highLabel ? (
        <Label anchor="end" size={10.5} x={right} y={height - 3}>
          {shape.x.highLabel}
        </Label>
      ) : null}
      {shape.quadrants
        ? CORNERS.map((corner) => {
            const words = shape.quadrants?.[corner];
            if (!words) return null;
            const spot = cornerAt[corner];
            return (
              <text
                data-quadrant={corner}
                fill={INK.muted}
                fontSize={10.5}
                key={corner}
                textAnchor={spot.anchor}
                x={n1(spot.x)}
                y={n1(spot.y)}
              >
                {clipToWidth(words, (right - left) * 0.45, 10.5)}
              </text>
            );
          })
        : null}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the bubbles inside are the controls; the group only moves focus between them */}
      <g
        onKeyDown={(event: KeyboardEvent<SVGGElement>) =>
          moveBetweenSlots(event, shape.placed.length)
        }
        onPointerLeave={touch.onPointerLeave}
        ref={touch.ref}
      >
        {shape.placed.map((placed, index) => {
          const cx = px(placed.x);
          const cy = py(placed.y);
          const r = radius(placed.z);
          const color = ownerColor(placed.bubble.owner);
          return (
            <PopIn index={index} key={placed.bubble.key}>
              {/* biome-ignore lint/a11y/noStaticElementInteractions: an SVG mark, a button unless decorative */}
              <circle
                {...slotProps(index, placed.bubble.label, decorative)}
                className="outline-none"
                cx={n1(cx)}
                cy={n1(cy)}
                data-bubble={placed.bubble.key}
                data-form-item={placed.bubble.key}
                data-owner={placed.bubble.owner}
                fill={color}
                fillOpacity={placed.bubble.owner === 'own' ? 0.7 : 0.5}
                onBlur={() => setAt(null)}
                onFocus={() => setAt(index)}
                onPointerDown={() => setAt(index)}
                onPointerEnter={() => setAt(index)}
                r={n1(r)}
                stroke={at === index ? INK.text : color}
                strokeWidth={at === index ? 2 : 1}
              />
            </PopIn>
          );
        })}
      </g>
      {pointed ? (
        <Readout
          height={height}
          lines={[
            {
              text:
                pointed.bubble.owner === 'own'
                  ? say(locale, 'Propio', 'Own')
                  : (pointed.bubble.ownerName ?? say(locale, 'Competidor', 'Competitor')),
              color: ownerColor(pointed.bubble.owner),
            },
            ...[pointed.bubble.x, pointed.bubble.y, pointed.bubble.size].map((value) => ({
              text: `${value.label} ${figure(value)}`,
            })),
          ]}
          title={
            pointed.bubble.angle && pointed.bubble.angle !== pointed.bubble.label
              ? `${pointed.bubble.label} · ${pointed.bubble.angle}`
              : pointed.bubble.label
          }
          width={width}
          x={px(pointed.x) + radius(pointed.z)}
          y={py(pointed.y)}
        />
      ) : null}
    </Chart>
  );
}

function readBubbles(shape: BubblesShape, locale: ArchetypeLocale) {
  const own = shape.placed.filter((placed) => placed.bubble.owner === 'own');
  const biggest = [...shape.placed].sort((a, b) => b.z - a.z)[0];
  const hero = {
    value: String(own.length),
    caption: say(
      locale,
      `ángulos propios de ${shape.placed.length}`,
      `own angles of ${shape.placed.length}`,
    ),
  };
  if (!biggest) return { hero, take: shape.sizeLabel };
  const sizeWords = shape.sizeLabel.toLowerCase();
  return {
    hero,
    take:
      biggest.bubble.owner === 'own'
        ? say(
            locale,
            `${biggest.bubble.label}, tuyo, es el ángulo con más ${sizeWords}.`,
            `${biggest.bubble.label}, yours, is the angle with the most ${sizeWords}.`,
          )
        : say(
            locale,
            `${biggest.bubble.label} (${biggest.bubble.ownerName ?? 'competencia'}) tiene más ${sizeWords}.`,
            `${biggest.bubble.label} (${biggest.bubble.ownerName ?? 'a competitor'}) has the most ${sizeWords}.`,
          ),
  };
}

const bubbleMap = defineForm({
  id: 'bubble-map',
  kind: 'bubbles' as const,
  family: 'map',
  rank: 100,
  prefers: () => prefer(6, 8, 'both', true),
  fits: (shape) => shape.placed.length >= 2,
  Chart: BubbleChart,
  read: readBubbles,
});

export const MAP_FORMS: AnyFormSpec[] = [bubbleMap];
