'use client';

// The measured box a fitted form draws in. A card's chart slot (VisualCard) has a height of its own
// and gives it. A data view's chart (the timeseries, sankey or bubble renderer) usually sits in a
// flowing column whose height is the drawing's own: measuring that would let the drawing and the
// slot shrink each other on every measure, so `auto` takes the slot's height only when the slot is
// taller than what it holds (a fitted piece gives the chart a height in CSS); otherwise the drawing
// keeps its own.
//
// The first measure runs before the browser paints (a layout effect): the canvas's first frame
// draws every chart at the size of its slot, instead of a default-sized drawing that a measure
// after paint redraws a frame later (a second render of every chart, and a visible jump).

import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { cn } from '@/lib/utils';
import { type ChartBox, ChartBoxProvider, chartBoxOf, VIEW_W } from './svg';

type Measure = () => void;

/** A layout effect in the browser; on the server (no layout) the plain effect, which never runs. */
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * One ResizeObserver for every chart on the canvas: 50 cards are 50 targets of one observer, not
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

/** How far below the slot's top its content ends, in px. */
function contentHeight(slot: HTMLElement): number {
  const top = slot.getBoundingClientRect().top;
  let end = 0;
  for (const child of slot.children)
    end = Math.max(end, child.getBoundingClientRect().bottom - top);
  return end;
}

/** The slot's box, measured while `active` and re-measured when it resizes. `fit: 'auto'` takes
 *  the height only from a slot taller than its content (see above). */
export function useSlotBox(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  fit: 'box' | 'auto' = 'box',
): ChartBox {
  const [box, setBox] = useState<ChartBox>({ w: VIEW_W, h: 0 });
  useIsomorphicLayoutEffect(() => {
    const slot = ref.current;
    if (!active || !slot || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const next = chartBoxOf({
        width: slot.clientWidth,
        height:
          fit === 'box' || slot.clientHeight - contentHeight(slot) > 4 ? slot.clientHeight : 0,
      });
      setBox((held) => (held.w === next.w && Math.abs(held.h - next.h) < 4 ? held : next));
    };
    measure();
    return sharedSlots.observe(slot, measure);
  }, [ref, active, fit]);
  return box;
}

/** A data view's chart slot: the drawing inside fits the slot's width, and its height when the
 *  slot has one of its own. */
export function FittedSlot({
  children,
  className,
  testId,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useSlotBox(ref, true, 'auto');
  return (
    <div className={cn('relative min-w-0', className)} data-testid={testId} ref={ref}>
      <ChartBoxProvider value={box}>{children}</ChartBoxProvider>
    </div>
  );
}
