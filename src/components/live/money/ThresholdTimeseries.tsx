'use client';

// A timeseries whose Watchman thresholds can be dragged (F19). The chart is the timeseries
// archetype's own view, which draws each threshold of the eventMarks overlay as a dashed line;
// this wrapper puts a handle on every line that comes from a Watchman rule (`ruleId`). Dragging
// the handle previews the new level; dropping it confirms: the move goes through the inbox
// (PATCH …/rules/:id/threshold files and approves a rule_update Action), the chat gets the
// Backend's line, and the module re-reads so the line is redrawn where the rule now is. When the
// person may not approve, the Action stays proposed in the inbox and the line keeps its value. The keyboard does the same (arrows move, Enter confirms,
// Escape cancels).
//
// Geometry is read from the drawn chart, never re-derived: each threshold line carries its value
// (`y`) and its pixel row (`y1`), and the plot's clip rectangle gives its bottom, which is 0 on a
// chart whose values are all ≥ 0 (recharts' number axis starts at 0). Value and pixel are then
// proportional, so a pixel row converts to a value with the line's own pair. A chart with negative
// values has no such zero and offers no handle.

import type { LiveLocalized, LiveThresholdMark, TimeseriesData } from '@continuum/contracts';
import { GripHorizontal } from 'lucide-react';
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRefreshLiveModule } from '@/lib/live/api';
import { cn } from '@/lib/utils';
import { useArchetypeLocale } from '../archetypes/copy';
import { formatInUnit } from '../archetypes/format';
import { TONE_STROKE } from '../archetypes/primitives';
import { thresholdsInUnit } from '../archetypes/renderers/EventMarks';
import { TimeseriesView } from '../archetypes/renderers/Timeseries';
import type { ArchetypeViewProps } from '../archetypes/types';
import { LIVE_RECIPE_CHAT_EVENT, type RecipeChatNote } from '../recipe/RecipeBar';
import { useDragThreshold } from './api';
import { useMoneyCopy } from './copy';

/** A threshold line as drawn: its value and the pixel row (SVG units) it sits on. */
export type DrawnLine = { value: number; y: number };

/** What the drawn chart says about where values sit, in the wrapper's own pixels. */
export type ChartGeometry = {
  /** The SVG's top edge, relative to the wrapper. */
  offsetTop: number;
  /** Screen pixels per SVG unit (1 when the chart is drawn at its own size). */
  scale: number;
  /** The plot area, in SVG units. */
  plotTop: number;
  plotBottom: number;
  lines: DrawnLine[];
};

const THRESHOLD_DASH = '6 3';

/** The value at an SVG row, from one drawn line and the plot's zero at the bottom. */
export function valueAtRow(row: number, line: DrawnLine, plotBottom: number): number {
  const span = plotBottom - line.y;
  return span > 0 ? (line.value * (plotBottom - row)) / span : line.value;
}

/** The SVG row of a value, the inverse of valueAtRow. */
export function rowOfValue(value: number, line: DrawnLine, plotBottom: number): number {
  return line.value > 0 ? plotBottom - ((plotBottom - line.y) * value) / line.value : line.y;
}

/** A step that lands a dragged line on round numbers near its value (1 for 30, 0.1 for 4.5). */
export function thresholdStep(reference: number): number {
  if (!(reference > 0)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(reference));
  return reference / magnitude >= 5 ? magnitude / 2 : magnitude / 10;
}

export function snapThreshold(value: number, step: number): number {
  const snapped = Math.round(value / step) * step;
  return Math.max(step, Number(snapped.toFixed(6)));
}

/** Reads the drawn chart under `root`: null until recharts has laid it out. */
export function readChartGeometry(root: HTMLElement): ChartGeometry | null {
  const svg = root.querySelector<SVGSVGElement>('svg.recharts-surface');
  const clip = svg?.querySelector('clipPath rect');
  if (!svg || !clip) return null;
  const plotTop = Number(clip.getAttribute('y'));
  const plotBottom = plotTop + Number(clip.getAttribute('height'));
  if (!Number.isFinite(plotTop) || !(plotBottom > plotTop)) return null;
  const lines: DrawnLine[] = [];
  for (const line of svg.querySelectorAll('line.recharts-reference-line-line')) {
    if (line.getAttribute('stroke-dasharray') !== THRESHOLD_DASH) continue;
    const value = Number(line.getAttribute('y'));
    const y = Number(line.getAttribute('y1'));
    if (Number.isFinite(value) && Number.isFinite(y)) lines.push({ value, y });
  }
  const svgBox = svg.getBoundingClientRect();
  const rootBox = root.getBoundingClientRect();
  const height = Number(svg.getAttribute('height')) || svgBox.height;
  const scale = svgBox.height > 0 && height > 0 ? svgBox.height / height : 1;
  return { offsetTop: svgBox.top - rootBox.top, scale, plotTop, plotBottom, lines };
}

const sameGeometry = (a: ChartGeometry | null, b: ChartGeometry | null) =>
  JSON.stringify(a) === JSON.stringify(b);

/** The thresholds a person can drag on this chart: Watchman's, in the chart's unit, above zero. */
export function draggableThresholds(data: TimeseriesData): LiveThresholdMark[] {
  const negative = data.series.some((series) =>
    series.points.some((point) => point.value != null && point.value < 0),
  );
  if (negative) return [];
  return thresholdsInUnit(data.eventMarks, data.unit, data.currency).filter(
    (threshold) => Boolean(threshold.ruleId) && threshold.value > 0,
  );
}

type Drag = { ruleId: string; value: number; line: DrawnLine };

function announce(detail: RecipeChatNote) {
  window.dispatchEvent(new CustomEvent(LIVE_RECIPE_CHAT_EVENT, { detail }));
}

export function ThresholdTimeseries({ module, data, size }: ArchetypeViewProps<'timeseries'>) {
  const copy = useMoneyCopy();
  const locale = useArchetypeLocale();
  const root = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<ChartGeometry | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const save = useDragThreshold(module.brandId);
  const refresh = useRefreshLiveModule(module.brandId);
  const thresholds = useMemo(() => draggableThresholds(data), [data]);

  const measure = useCallback(() => {
    if (!root.current) return;
    const next = readChartGeometry(root.current);
    setGeometry((held) => (sameGeometry(held, next) ? held : next));
  }, []);

  useLayoutEffect(() => {
    measure();
  });
  useEffect(() => {
    const node = root.current;
    if (!node || typeof MutationObserver === 'undefined') return;
    // recharts lays the chart out after its container is measured: re-read when it does.
    const observer = new MutationObserver(() => measure());
    observer.observe(node, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['y1', 'height', 'width'],
    });
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const fmt = (value: number) => formatInUnit(value, data.unit, data.currency, locale, false);

  const confirm = (held: Drag, from: number) => {
    setDrag(null);
    if (held.value === from) return;
    setStatus({ ok: true, text: copy.saving });
    save.mutate(
      { ruleId: held.ruleId, threshold: held.value },
      {
        onSuccess: (answer) => {
          const note: LiveLocalized = answer.chatNote;
          announce({ moduleId: module.id, brandId: module.brandId, kind: 'changed', note });
          if (answer.action.status === 'proposed') {
            setStatus({ ok: true, text: copy.waiting(fmt(held.value)) });
            return;
          }
          setStatus({ ok: true, text: copy.moved(fmt(answer.rule.threshold)) });
          refresh.mutate(module.id);
        },
        onError: () => setStatus({ ok: false, text: copy.dragFailed }),
      },
    );
  };

  if (thresholds.length === 0 || size === 'S') {
    return <TimeseriesView data={data} module={module} size={size} />;
  }

  return (
    <div className="relative min-w-0" data-testid="live-threshold-chart" ref={root}>
      <TimeseriesView data={data} module={module} size={size} />
      {geometry
        ? thresholds.map((threshold) => {
            const line = geometry.lines.find((drawn) => drawn.value === threshold.value);
            const ruleId = threshold.ruleId as string;
            if (!line) return null;
            const held = drag?.ruleId === ruleId ? drag : null;
            const value = held?.value ?? threshold.value;
            const row = held ? rowOfValue(value, line, geometry.plotBottom) : line.y;
            const step = thresholdStep(threshold.value);
            const maxValue = valueAtRow(geometry.plotTop, line, geometry.plotBottom);
            const toRow = (clientY: number, box: DOMRect) => {
              const svgTop = box.top + geometry.offsetTop;
              const y = (clientY - svgTop) / geometry.scale;
              return Math.min(geometry.plotBottom - 1, Math.max(geometry.plotTop, y));
            };
            const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture?.(event.pointerId);
              setStatus(null);
              setDrag({ ruleId, value: threshold.value, line });
            };
            const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
              if (!held || !root.current) return;
              const box = root.current.getBoundingClientRect();
              const next = snapThreshold(
                valueAtRow(toRow(event.clientY, box), line, geometry.plotBottom),
                step,
              );
              if (next !== held.value) setDrag({ ...held, value: next });
            };
            const onPointerUp = () => {
              if (held) confirm(held, threshold.value);
            };
            const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
              const current = held ?? { ruleId, value: threshold.value, line };
              if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault();
                const delta = event.key === 'ArrowUp' ? step : -step;
                setStatus(null);
                setDrag({ ...current, value: snapThreshold(current.value + delta, step) });
              } else if (event.key === 'Enter' && held) {
                event.preventDefault();
                confirm(held, threshold.value);
              } else if (event.key === 'Escape' && held) {
                event.preventDefault();
                setDrag(null);
              }
            };
            const top = geometry.offsetTop + row * geometry.scale;
            const stroke = TONE_STROKE[threshold.tone ?? 'warning'];
            return (
              <div
                className="pointer-events-none absolute right-0 left-0"
                data-threshold-handle={ruleId}
                key={ruleId}
                style={{ top }}
              >
                {held ? (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 left-14 border-t-2 border-dashed"
                    data-threshold-preview={value}
                    style={{ borderColor: stroke }}
                  />
                ) : null}
                <button
                  aria-label={copy.dragHandle(threshold.label)}
                  aria-valuemax={maxValue}
                  aria-valuemin={0}
                  aria-valuenow={value}
                  aria-valuetext={fmt(value)}
                  className={cn(
                    'pointer-events-auto absolute right-1 inline-flex -translate-y-1/2 cursor-ns-resize touch-none items-center gap-1 rounded-full border bg-background px-1.5 py-0.5 text-[11px] tabular-nums shadow-sm',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    held && 'ring-2 ring-ring',
                  )}
                  disabled={save.isPending}
                  onBlur={() => setDrag((current) => (current?.ruleId === ruleId ? null : current))}
                  onKeyDown={onKeyDown}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  role="slider"
                  style={{ borderColor: stroke }}
                  title={copy.dragHint}
                  type="button"
                >
                  <GripHorizontal aria-hidden="true" className="size-3" />
                  {fmt(value)}
                </button>
              </div>
            );
          })
        : null}
      {status ? (
        <p
          className={cn('mt-1 text-xs', status.ok ? 'text-muted-foreground' : 'text-destructive')}
          data-testid="live-threshold-status"
          role={status.ok ? 'status' : 'alert'}
        >
          {status.text}
        </p>
      ) : null}
    </div>
  );
}
