'use client';

// A module drawn as a form: the figure that answers, the drawing, and one line that says what it
// means. "Ver datos" turns the card over to the archetype's own renderer (the full table, every
// figure), and back.

import type { LiveModule } from '@continuum/contracts';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { useArchetypeLocale } from '../archetypes/copy';
import { livePaletteClass } from '../archetypes/palette';
import type { ArchetypeSize } from '../archetypes/types';
import { useFormPointing } from './pointing';
import type { VisualShape } from './shape';
import { type ChartBox, ChartBoxProvider, chartBoxOf, VIEW_W } from './svg';
import { type AnyFormSpec, say } from './types';

/** A money hero is drawn without its ISO code (like the chart's own labels); the code follows it
 *  once, so the card still says which currency it is. */
function heroCurrency(value: string, shape: VisualShape): string | null {
  const currency =
    shape.kind === 'items' || shape.kind === 'series'
      ? shape.metric.currency
      : shape.kind === 'figure'
        ? shape.figure.currency
        : undefined;
  if (!currency || value.includes(currency) || /^[\s\d−-]/.test(value)) return null;
  return currency;
}

export function VisualCard({
  module,
  form,
  shape,
  size,
  dataView,
}: {
  module: LiveModule;
  form: AnyFormSpec;
  shape: VisualShape;
  size: ArchetypeSize;
  dataView: ReactNode;
}) {
  const locale = useArchetypeLocale();
  const [showData, setShowData] = useState(false);
  const reading = form.read(shape, locale);
  const Chart = form.Chart;
  const chartRef = useRef<HTMLDivElement>(null);
  useFormPointing(chartRef, module, shape, !showData);
  const box = useSlotBox(chartRef, !showData);
  return (
    <div
      className={cn('flex h-full min-h-0 min-w-0 flex-col gap-2 text-sm', livePaletteClass)}
      data-live-form={form.id}
      data-live-form-family={form.family}
      data-live-form-view={showData ? 'data' : 'chart'}
      data-module-id={module.id}
    >
      {showData ? (
        <div className="min-h-0 flex-1 overflow-auto">{dataView}</div>
      ) : (
        <>
          {reading.hero ? (
            <p className="flex min-w-0 items-baseline gap-1.5" data-testid="live-form-hero">
              <span
                className={cn(
                  'whitespace-nowrap font-mono font-semibold tabular-nums leading-none tracking-tight',
                  size === 'S' || size === 'M' ? 'text-2xl' : 'text-3xl',
                )}
              >
                {reading.hero.value}
              </span>
              {heroCurrency(reading.hero.value, shape) ? (
                <span className="font-mono text-muted-foreground text-xs">
                  {heroCurrency(reading.hero.value, shape)}
                </span>
              ) : null}
              {reading.hero.caption ? (
                <span className="truncate text-muted-foreground text-xs">
                  {reading.hero.caption}
                </span>
              ) : null}
            </p>
          ) : null}
          <div className="flex min-h-0 flex-1 flex-col justify-center gap-1.5" ref={chartRef}>
            <ChartBoxProvider value={box}>
              <Chart locale={locale} shape={shape} size={size} />
            </ChartBoxProvider>
          </div>
          <p className="line-clamp-2 text-[13px] leading-snug" data-testid="live-form-take">
            {reading.take}
          </p>
        </>
      )}
      <div className="flex items-center justify-between gap-2 border-t pt-1.5 text-muted-foreground text-xs">
        <span>
          {form.estimate ? (
            <span className="rounded-full border border-warning px-2 py-px text-warning">
              {say(locale, 'Estimado', 'Estimate')}
            </span>
          ) : null}
        </span>
        <button
          className="font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
          data-testid="live-form-flip"
          onClick={() => setShowData((value) => !value)}
          type="button"
        >
          {showData
            ? say(locale, 'Ver gráfico', 'View chart')
            : say(locale, 'Ver datos', 'View data')}
        </button>
      </div>
    </div>
  );
}

type Measure = () => void;

/**
 * One ResizeObserver for every card on the canvas: 50 cards are 50 targets of one observer, not
 * 50 observers each waking the main thread on a resize.
 */
const sharedSlots = (() => {
  let observer: ResizeObserver | null = null;
  const measures = new Map<Element, Measure>();
  return {
    observe(slot: Element, measure: Measure): () => void {
      observer ??= new ResizeObserver((entries) => {
        for (const entry of entries) measures.get(entry.target)?.();
      });
      measures.set(slot, measure);
      observer.observe(slot);
      return () => {
        measures.delete(slot);
        observer?.unobserve(slot);
      };
    },
  };
})();

/** The chart slot's box, measured while the chart shows and re-measured when the card resizes. */
function useSlotBox(ref: RefObject<HTMLDivElement | null>, active: boolean): ChartBox {
  const [box, setBox] = useState<ChartBox>({ w: VIEW_W, h: 0 });
  useEffect(() => {
    const slot = ref.current;
    if (!active || !slot || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const next = chartBoxOf({ width: slot.clientWidth, height: slot.clientHeight });
      setBox((held) => (held.w === next.w && Math.abs(held.h - next.h) < 4 ? held : next));
    };
    measure();
    return sharedSlots.observe(slot, measure);
  }, [ref, active]);
  return box;
}
