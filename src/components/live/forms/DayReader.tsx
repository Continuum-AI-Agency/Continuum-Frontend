'use client';

// Reading a moment on a trend. Over the drawing sits one invisible slot per point: the mouse, a
// finger or the arrow keys pick one, and the chart marks it with a hairline, a dot on each line and
// the values there, all from the module's own points. Each slot is tagged `data-form-item` with its
// instant, so pointing.ts makes it askable like any bar: a click asks Jaina about that day.
//
// One day across the canvas: the day read on one trend is marked, quietly, on every other trend
// that covers it (a dashed line and the values' dots, no label), so two charts read side by side.

import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ArchetypeLocale } from '../archetypes/copy';
import type { SeriesShape } from './shape';
import { clip, fmt, INK, n1, partColor, textWidth, useChartBox } from './svg';
import { say } from './types';

const LINE = 14;

/** The day being read anywhere on the page, and which reader reads it. */
type SharedDay = { day: string; reader: symbol } | null;
let sharedDay: SharedDay = null;
const listeners = new Set<() => void>();
const dayOfInstant = (t: string) => t.slice(0, 10);

function shareDay(next: SharedDay): void {
  sharedDay = next;
  for (const listener of listeners) listener();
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

export function DayReader({
  shape,
  locale,
  x,
  y,
  base,
  when,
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
}) {
  const [at, setAt] = useState<number | null>(null);
  // The drawing's width: the fitted box when its form draws to the card, 320 units otherwise.
  const VIEW_W = useChartBox().w;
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
  if (instants.length < 2) return null;
  const echo =
    at === null && shared && shared.reader !== reader
      ? instants.findIndex((instant) => dayOfInstant(instant) === shared.day)
      : -1;
  const edge = (index: number) =>
    index <= 0 ? 0 : index >= instants.length ? VIEW_W : (x(index - 1) + x(index)) / 2;

  const move = (event: KeyboardEvent<SVGGElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = Math.min(instants.length - 1, Math.max(0, (at ?? 0) + step));
    event.preventDefault();
    event.currentTarget.querySelector<SVGElement>(`[data-form-slot="${next}"]`)?.focus();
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
  const many = shape.series.length > 1;
  const lines = read.map((line) => {
    const value =
      line.value === null
        ? say(locale, 'sin dato', 'no data')
        : fmt(shape.metric, line.value, locale);
    return many ? `${clip(line.label, 18)} ${value}` : value;
  });
  const title = t ? when(t) : '';
  const width = Math.max(...[title, ...lines].map((text) => textWidth(text, 10.5)), 40) + 14;
  const px = at === null ? 0 : x(at);
  const left = px + 8 + width > VIEW_W ? Math.max(px - 8 - width, 0) : px + 8;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the slots inside are the controls; the group only moves focus between them
    <g
      data-testid="live-form-days"
      onKeyDown={move}
      onPointerLeave={(event: PointerEvent) => event.pointerType === 'mouse' && setAt(null)}
    >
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
      {instants.map((instant, index) => (
        // biome-ignore lint/a11y/useSemanticElements: a slot of an SVG drawing; HTML buttons cannot sit in it
        <rect
          aria-label={when(instant)}
          className="outline-none data-[live-selected]:fill-primary/15 focus-visible:fill-primary/10"
          data-form-item={instant}
          data-form-slot={index}
          fill="transparent"
          height={base}
          key={instant}
          onBlur={() => setAt(null)}
          onFocus={() => setAt(index)}
          onPointerDown={() => setAt(index)}
          onPointerEnter={() => setAt(index)}
          pointerEvents="all"
          role="button"
          tabIndex={index === 0 ? 0 : -1}
          width={n1(edge(index + 1) - edge(index))}
          x={n1(edge(index))}
          y={0}
        />
      ))}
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
          {lines.map((text, index) => (
            <text
              fill={many ? read[index]?.color : INK.text}
              fontFamily="var(--font-mono, ui-monospace, monospace)"
              fontSize={10.5}
              fontWeight={600}
              key={read[index]?.key}
              x={n1(left + 7)}
              y={15 + LINE * (index + 1)}
            >
              {text}
            </text>
          ))}
        </g>
      ) : null}
    </g>
  );
}
