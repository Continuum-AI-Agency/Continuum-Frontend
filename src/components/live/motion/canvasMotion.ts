'use client';

// The canvas's motion decisions, as one small hook: which modules enter (and with what delay), which
// one enters glowing, and which do not move at all. A module present when the canvas first drew
// enters staggered in reading order; one that arrives later enters on its own, glowing violet when
// it is the latest answer; a module that only got new data keeps its node and never re-enters.
//
// Speed budget (scripts/live-perf.ts, a 50-module canvas): the stagger is capped, and a module past
// the cap is drawn at rest, so 50 entries never animate at once; a module whose cell is off screen
// when it mounts skips to rest too (nobody would see it enter). The entrance itself is a Web
// Animation of `opacity` and `translate` (useCellEntrance), which the compositor runs off the main
// thread, so the frames of a canvas still drawing its bodies do not stall it; `translate` composes
// with the `transform` motion writes when a module glides to a new place.

import { useReducedMotion } from 'motion/react';
import { type RefObject, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { enterDelay, LIVE_DURATION, LIVE_EASE, LIVE_ENTER_RISE, LIVE_STAGGER } from './tokens';

export type LiveEntrance = {
  /** The module plays its entrance when its cell mounts on screen. */
  enter: boolean;
  delay: number;
  /** This module arrived after the canvas drew and is the latest answer: it enters glowing. */
  glow: boolean;
};

const STILL: LiveEntrance = { enter: false, delay: 0, glow: false };

/** Whether a module at this reading position enters on first paint (past the cap it is at rest). */
export function entersOnFirstPaint(readingIndex: number): boolean {
  return readingIndex <= LIVE_STAGGER.maxSteps;
}

/** The decision for one module, given whether it was on the canvas when it first drew. */
export function entranceFor(
  options: { reduce: boolean; onFirstPaint: boolean },
  readingIndex: number,
  latest: boolean,
): LiveEntrance {
  if (options.reduce) return STILL;
  if (options.onFirstPaint) {
    return entersOnFirstPaint(readingIndex)
      ? { enter: true, delay: enterDelay(readingIndex), glow: false }
      : STILL;
  }
  return { enter: true, delay: 0, glow: latest };
}

export function useCanvasMotion() {
  const reduce = useReducedMotion() ?? false;
  const firstPaint = useRef<Set<string> | null>(null);

  /** Call once per render with the drawn ids in reading order, before entranceOf. */
  const settle = (ids: readonly string[]) => {
    if (firstPaint.current === null) firstPaint.current = new Set(ids);
  };

  const entranceOf = (id: string, readingIndex: number, latest: boolean): LiveEntrance =>
    entranceFor(
      { reduce, onFirstPaint: firstPaint.current?.has(id) ?? false },
      readingIndex,
      latest,
    );

  return {
    reduce,
    settle,
    entranceOf,
    glideTransition: reduce
      ? { duration: 0 }
      : { duration: LIVE_DURATION.glide, ease: LIVE_EASE.glide },
  };
}

const ENTER_EASE = `cubic-bezier(${LIVE_EASE.enter.join(', ')})`;

const noSubscription = () => () => undefined;

/** True while React hydrates server HTML: what it draws is already on screen. */
function useHydrating(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => false,
    () => true,
  );
}

/**
 * Plays a cell's entrance once, when it mounts (before its first paint, so it never flashes in
 * place first). A cell that re-renders with new data keeps its node and never plays it again. A
 * cell that turns out to be off screen (the first intersection report, after layout: reading its
 * box here would force a layout of the whole canvas mid-commit) skips straight to rest. A cell the
 * server already drew (the canvas paints from the HTML) is on screen before any script runs, so it
 * does not enter again when it hydrates.
 */
export function useCellEntrance(cell: RefObject<HTMLElement | null>, entrance: LiveEntrance): void {
  const hydrating = useHydrating();
  const decided = useRef(hydrating ? { ...entrance, enter: false } : entrance);
  useLayoutEffect(() => {
    const element = cell.current;
    const { enter, delay } = decided.current;
    if (!enter || !element || typeof element.animate !== 'function') return;
    const animation = element.animate(
      [
        { opacity: 0, translate: `0 ${LIVE_ENTER_RISE}px` },
        { opacity: 1, translate: '0 0' },
      ],
      {
        duration: LIVE_DURATION.enter * 1000,
        easing: ENTER_EASE,
        delay: delay * 1000,
        fill: 'backwards',
      },
    );
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([first]) => {
      observer.disconnect();
      if (first && !first.isIntersecting) animation.finish();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [cell]);
}
