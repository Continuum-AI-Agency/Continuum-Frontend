'use client';

// The canvas's motion decisions, as one small hook: which modules enter (and with what delay), which
// one enters glowing, and which do not move at all. A module present when the canvas first drew
// enters staggered in reading order; one that arrives later enters on its own, glowing violet when
// it is the latest answer; a module that only got new data keeps its node and never re-enters.

import { useReducedMotion } from 'motion/react';
import { useRef } from 'react';
import { enterDelay, LIVE_DURATION, LIVE_EASE, LIVE_ENTER_RISE } from './tokens';

export type LiveEntrance = {
  initial: false | { opacity: number; y: number };
  delay: number;
  /** This module arrived after the canvas drew and is the latest answer: it enters glowing. */
  glow: boolean;
};

const STILL: LiveEntrance = { initial: false, delay: 0, glow: false };

export function useCanvasMotion() {
  const reduce = useReducedMotion() ?? false;
  const firstPaint = useRef<Set<string> | null>(null);

  /** Call once per render with the drawn ids in reading order, before entranceOf. */
  const settle = (ids: readonly string[]) => {
    if (firstPaint.current === null) firstPaint.current = new Set(ids);
  };

  const entranceOf = (id: string, readingIndex: number, latest: boolean): LiveEntrance => {
    if (reduce) return STILL;
    const initial = { opacity: 0, y: LIVE_ENTER_RISE };
    if (firstPaint.current?.has(id)) {
      return { initial, delay: enterDelay(readingIndex), glow: false };
    }
    return { initial, delay: 0, glow: latest };
  };

  return {
    reduce,
    settle,
    entranceOf,
    enterTransition: (delay: number) =>
      reduce ? { duration: 0 } : { duration: LIVE_DURATION.enter, ease: LIVE_EASE.enter, delay },
    glideTransition: reduce
      ? { duration: 0 }
      : { duration: LIVE_DURATION.glide, ease: LIVE_EASE.glide },
  };
}
