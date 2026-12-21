'use client';

// Reading a moment on a trend. Over the drawing sits one invisible slot per point: the mouse, a
// finger or the arrow keys pick one, and the chart marks it with a hairline, a dot on each line and
// the values there, all from the module's own points. Each slot is tagged `data-form-item` with its
// instant, so pointing.ts makes it askable like any bar: a click asks Jaina about that day.
//
// The readout also names what the instant carries: an out-of-normal point's reason (anomalies) and
// any dated note the chart passes (`notes`, the event marks). With several lines, the line nearest
// the pointer is lit and the others dim (useHotSeries).
//
// A very long series (past DENSE_SLOTS instants) gets one slot for the whole drawing instead of one
// per point: the pointer's x picks the instant, the arrows walk it, and the slot's tag follows.
//
// One day across the canvas: the day read on one trend is marked, quietly, on every other trend
// that covers it (a dashed line and the values' dots, no label), so two charts read side by side.

import type { LiveAnomaly } from '@continuum/contracts';
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ArchetypeLocale } from '../archetypes/copy';
import { useHotSeries } from './motion';
import type { SeriesShape } from './shape';
import { clip, fmt, INK, n1, partColor, textWidth, useChartBox } from './svg';
import { say } from './types';

const LINE = 14;

/** Past this many instants a trend is read through one slot, not one per point. */
export const DENSE_SLOTS = 600;

/** The day being read anywhere on the page, and which reader reads it. */
export type SharedDay = { day: string; reader: symbol } | null;
let sharedDay: SharedDay = null;
const listeners = new Set<() => void>();
export const dayOfInstant = (t: string) => t.slice(0, 10);

function shareDay(next: SharedDay): void {
  sharedDay = next;
  for (const listener of listeners) listener();
}

/** Any other reader of a trend's days (a calendar, a scatter, read by pointing.ts) shares the day
 *  it reads the same way: `t` an instant, or null to let go of what that reader shared. */
export function shareReadDay(t: string | null, reader: symbol): void {
  if (t && /^\d{4}-\d{2}-\d{2}/.test(t)) shareDay({ day: dayOfInstant(t), reader });
  else if (sharedDay?.reader === reader) shareDay(null);
}

/** Hears every change of the day being read; returns its removal. */
export function onSharedDay(listener: (day: SharedDay) => void): () => void {
  const heard = () => listener(sharedDay);
  listeners.add(heard);
  return () => listeners.delete(heard);
}

function useSharedDay(): SharedDay {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => sharedDay,
    () => null,
  );
}
const MAX_LINES = 5;

/** The colour an anomaly wears: good, bad, or the warning ink when neither (spend). */
export function anomalyInk(anomaly: Pick<LiveAnomaly, 'good'>): string {
  return anomaly.good === true ? INK.good : anomaly.good === false ? INK.bad : INK.warn;
}

/** The anomalies of one instant, with the line each belongs to. */
function anomaliesAt(shape: SeriesShape, t: string | undefined): LiveAnomaly[] {
  if (!t || !shape.anomalies?.length) return [];
  return shape.anomalies.filter((anomaly) => anomaly.t === t);
}

/** The instant nearest an x (instants sit at increasing x). */
function nearestIndex(x: (index: number) => number, count: number, at: number): number {
  let lo = 0;
  let hi = count - 1;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (x(mid) < at) lo = mid;
    else hi = mid;
  }
  return Math.abs(x(lo) - at) <= Math.abs(x(hi) - at) ? lo : hi;
}

/** The pointer's position in the drawing's own units. */
function pointerInDrawing(event: PointerEvent<SVGElement>): { x: number; y: number } | null {
  const svg = event.currentTarget.ownerSVGElement;
  const matrix = svg?.getScreenCTM?.();
  if (!svg || !matrix || typeof DOMPoint === 'undefined') return null;
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  return { x: point.x, y: point.y };
}

type ReadLine = { key: string; text: string; color: string; mono: boolean };

export function DayReader({
  shape,
  locale,
  x,
  y,
  base,
  when,
  notes,
  focusable = true,
}: {
  shape: SeriesShape;
  locale: ArchetypeLocale;
  /** Where the i-th point sits across the drawing. */
  x: (index: number) => number;
  y: (value: number) => number;
  /** The drawing's floor, where the hairline ends. */
  base: number;
  /** The words for an instant ("9 dic"). */
  when: (t: string) => string;
  /** Extra lines an instant carries (the events marked on it). */
  notes?: (t: string) => string[];
  /** False on a decorative drawing (a data view whose table is the accessible read): the pointer
   *  still reads it, but the slots are not controls and take no tab stop. */
  focusable?: boolean;
}) {
  const [at, setAt] = useState<number | null>(null);
  // The drawing's width: the fitted box when its form draws to the card, 320 units otherwise.
  const VIEW_W = useChartBox().w;
  const { setHot } = useHotSeries();
  const instants = (shape.series[0]?.points ?? []).map((point) => point.t);
  const reader = useRef(Symbol('day-reader')).current;
  const shared = useSharedDay();
  const readDay = at === null ? null : (instants[at] ?? null);
  useEffect(() => {
    if (readDay) shareDay({ day: dayOfInstant(readDay), reader });
    else if (sharedDay?.reader === reader) shareDay(null);
  }, [readDay, reader]);
  useEffect(
    () => () => {
      if (sharedDay?.reader === reader) shareDay(null);
    },
    [reader],
  );
  // A finger's reading stays after it lifts (a touch leave is ignored): a tap anywhere outside the
  // chart lets it go.
  const days = useRef<SVGGElement>(null);
  useEffect(() => {
    if (at === null) return;
    const elsewhere = (event: globalThis.PointerEvent) => {
      const drawing = days.current?.ownerSVGElement ?? days.current;
      if (!(event.target instanceof Node) || !drawing?.contains(event.target)) {
        setAt(null);
        setHot(null);
      }
    };
    document.addEventListener('pointerdown', elsewhere);
    return () => document.removeEventListener('pointerdown', elsewhere);
  }, [at, setHot]);
  if (instants.length < 2) return null;
  const dense = instants.length > DENSE_SLOTS;
  const echo =
    at === null && shared && shared.reader !== reader
      ? instants.findIndex((instant) => dayOfInstant(instant) === shared.day)
      : -1;
  const edge = (index: number) =>
    index <= 0 ? 0 : index >= instants.length ? VIEW_W : (x(index - 1) + x(index)) / 2;
  const many = shape.series.length > 1;

  const step = (key: string): number => {
    if (key === 'ArrowRight' || key === 'ArrowDown') return 1;
    if (key === 'ArrowLeft' || key === 'ArrowUp') return -1;
    if (key === 'PageDown') return Math.ceil(instants.length / 10);
    if (key === 'PageUp') return -Math.ceil(instants.length / 10);
    if (key === 'Home') return -instants.length;
    if (key === 'End') return instants.length;
    return 0;
  };
  const move = (event: KeyboardEvent<SVGGElement>) => {
    const by = step(event.key);
    if (!by) return;
    const next = Math.min(instants.length - 1, Math.max(0, (at ?? 0) + by));
    event.preventDefault();
    if (dense) {
      setAt(next);
      return;
    }
    event.currentTarget.querySelector<SVGElement>(`[data-form-slot="${next}"]`)?.focus();
  };

  // The line nearest the pointer lights; the others dim.
  const light = (index: number, event: PointerEvent<SVGElement>) => {
    if (!many) return;
    const pointer = pointerInDrawing(event);
    if (!pointer) return;
    let nearest: string | null = null;
    let gap = Number.POSITIVE_INFINITY;
    for (const line of shape.series) {
      const value = line.points[index]?.value;
      if (value == null) continue;
      const distance = Math.abs(y(value) - pointer.y);
      if (distance < gap) {
        gap = distance;
        nearest = line.key;
      }
    }
    setHot(nearest);
  };
  const leave = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    setAt(null);
    setHot(null);
  };

  const t = at === null ? undefined : instants[at];
  const read =
    at === null
      ? []
      : shape.series.slice(0, MAX_LINES).map((line, index) => ({
          key: line.key,
          color: partColor(index),
          label: line.label,
          value: line.points[at]?.value ?? null,
        }));
  const lines: ReadLine[] = read.map((line) => {
    const value =
      line.value === null
        ? say(locale, 'sin dato', 'no data')
        : fmt(shape.metric, line.value, locale);
    return {
      key: line.key,
      text: many ? `${clip(line.label, 18)} ${value}` : value,
      color: many ? line.color : INK.text,
      mono: true,
    };
  });
  for (const anomaly of anomaliesAt(shape, t)) {
    lines.push({
      key: `anomaly:${anomaly.series ?? ''}`,
      text: clip(locale === 'es' ? anomaly.reason.es : anomaly.reason.en, 46),
      color: anomalyInk(anomaly),
      mono: false,
    });
  }
  for (const [index, note] of (t && notes ? notes(t) : []).entries()) {
    lines.push({ key: `note:${index}`, text: clip(note, 46), color: INK.muted, mono: false });
  }
  const title = t ? when(t) : '';
  const width =
    Math.max(
      ...[title, ...lines.map((line) => line.text)].map((text) => textWidth(text, 10.5)),
      40,
    ) + 14;
  const px = at === null ? 0 : x(at);
  const left = px + 8 + width > VIEW_W ? Math.max(px - 8 - width, 0) : px + 8;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the slots inside are the controls; the group only moves focus between them
    <g data-testid="live-form-days" onKeyDown={move} onPointerLeave={leave} ref={days}>
      {echo >= 0 ? (
        <g data-testid="live-form-day-echo" opacity={0.6} pointerEvents="none">
          <line
            stroke={INK.muted}
            strokeDasharray="2 3"
            x1={n1(x(echo))}
            x2={n1(x(echo))}
            y1={4}
            y2={base}
          />
          {shape.series.slice(0, MAX_LINES).map((line, index) => {
            const value = line.points[echo]?.value;
            return value == null ? null : (
              <circle
                cx={n1(x(echo))}
                cy={n1(y(value))}
                fill={partColor(index)}
                key={line.key}
                r={2.5}
              />
            );
          })}
        </g>
      ) : null}
      {at !== null ? (
        <g pointerEvents="none">
          <line stroke={INK.muted} strokeDasharray="2 3" x1={n1(px)} x2={n1(px)} y1={4} y2={base} />
          {read.map((line) =>
            line.value === null ? null : (
              <circle
                cx={n1(px)}
                cy={n1(y(line.value))}
                fill={INK.card}
                key={line.key}
                r={3.5}
                stroke={line.color}
                strokeWidth={2}
              />
            ),
          )}
        </g>
      ) : null}
      {dense ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: a slot of an SVG drawing (a button unless the drawing is decorative); HTML buttons cannot sit in it
        <rect
          aria-label={t ? when(t) : shape.metric.label}
          className="outline-none data-[live-selected]:fill-primary/15 focus-visible:fill-primary/5"
          data-form-item={focusable ? instants[at ?? 0] : undefined}
          data-form-slot={0}
          fill="transparent"
          height={base}
          onBlur={() => setAt(null)}
          onFocus={() => setAt((held) => held ?? 0)}
          onPointerDown={(event) => {
            const pointer = pointerInDrawing(event);
            if (pointer) setAt(nearestIndex(x, instants.length, pointer.x));
          }}
          onPointerMove={(event) => {
            const pointer = pointerInDrawing(event);
            if (!pointer) return;
            const index = nearestIndex(x, instants.length, pointer.x);
            setAt(index);
            light(index, event);
          }}
          pointerEvents="all"
          role={focusable ? 'button' : undefined}
          tabIndex={focusable ? 0 : undefined}
          width={VIEW_W}
          x={0}
          y={0}
        />
      ) : (
        instants.map((instant, index) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: a slot of an SVG drawing (a button unless the drawing is decorative); HTML buttons cannot sit in it
          <rect
            aria-label={when(instant)}
            className="outline-none data-[live-selected]:fill-primary/15 focus-visible:fill-primary/10"
            data-form-item={focusable ? instant : undefined}
            data-form-slot={index}
            fill="transparent"
            height={base}
            key={instant}
            onBlur={() => setAt(null)}
            onFocus={() => setAt(index)}
            onPointerDown={() => setAt(index)}
            onPointerEnter={() => setAt(index)}
            onPointerMove={(event) => light(index, event)}
            pointerEvents="all"
            role={focusable ? 'button' : undefined}
            tabIndex={focusable ? (index === 0 ? 0 : -1) : undefined}
            width={n1(edge(index + 1) - edge(index))}
            x={n1(edge(index))}
            y={0}
          />
        ))
      )}
      {at !== null ? (
        <g data-testid="live-form-day" pointerEvents="none">
          <rect
            fill={INK.card}
            height={LINE * (lines.length + 1) + 6}
            rx={5}
            stroke={INK.line}
            width={n1(width)}
            x={n1(left)}
            y={2}
          />
          <text fill={INK.muted} fontSize={10.5} x={n1(left + 7)} y={15}>
            {title}
          </text>
          {lines.map((line, index) => (
            <text
              data-form-read={line.key.startsWith('anomaly:') ? 'anomaly' : undefined}
              fill={line.color}
              fontFamily={line.mono ? 'var(--font-mono, ui-monospace, monospace)' : undefined}
              fontSize={10.5}
              fontWeight={line.mono ? 600 : 400}
              key={line.key}
              x={n1(left + 7)}
              y={15 + LINE * (index + 1)}
            >
              {line.text}
            </text>
          ))}
        </g>
      ) : null}
    </g>
  );
}

/**
 * The out-of-normal points of a trend: a small ring at the point, in the colour of the move (good,
 * bad, or neither), larger for a severe one. The reason is in the readout of that instant.
 */
export function AnomalyMarks({
  shape,
  locale,
  x,
  y,
}: {
  shape: SeriesShape;
  locale: ArchetypeLocale;
  x: (index: number) => number;
  y: (value: number) => number;
}) {
  if (!shape.anomalies?.length) return null;
  const marks = shape.anomalies.flatMap((anomaly) => {
    const seriesIndex = anomaly.series
      ? shape.series.findIndex((line) => line.key === anomaly.series)
      : 0;
    const line = shape.series[seriesIndex];
    if (!line) return [];
    const index = line.points.findIndex((point) => point.t === anomaly.t);
    if (index < 0) return [];
    const value = line.points[index]?.value ?? anomaly.value;
    return [{ anomaly, cx: x(index), cy: y(value), key: `${line.key}:${anomaly.t}` }];
  });
  return (
    <g data-testid="live-form-anomalies" pointerEvents="none">
      {marks.map(({ anomaly, cx, cy, key }) => (
        <circle
          cx={n1(cx)}
          cy={n1(cy)}
          data-form-anomaly={anomaly.t}
          data-anomaly-good={anomaly.good == null ? 'neutral' : String(anomaly.good)}
          fill={INK.card}
          fillOpacity={0.6}
          key={key}
          r={anomaly.severity === 'high' ? 6 : anomaly.severity === 'medium' ? 5 : 4.2}
          stroke={anomalyInk(anomaly)}
          strokeWidth={1.8}
        >
          <title>{locale === 'es' ? anomaly.reason.es : anomaly.reason.en}</title>
        </circle>
      ))}
    </g>
  );
}
