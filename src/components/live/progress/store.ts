'use client';

// The progress of the answer being written right now (owner pick 5A): the chat holds the turn and
// writes its latest `data-jaina-progress` here; the canvas reads it, so a part still on its way
// says on its placeholder what it is doing and how long it should take, and the personal layer
// says how many parts are left. One Live page is on screen at a time, so one store serves the
// page with no provider to mount (as voice/spokenFigure.ts).

import {
  type JainaProgressItem,
  type JainaProgressPart,
  jainaProgressWaiting,
} from '@continuum/contracts';
import { useEffect, useState, useSyncExternalStore } from 'react';

/** The snapshot and when it arrived here (performance.now()), so its times can run on. */
export type ActiveProgress = { progress: JainaProgressPart; receivedAt: number };

let current: ActiveProgress | null = null;
let stamp = '';
const listeners = new Set<() => void>();

/** Written on every chat render: only a snapshot that says something new restarts the clock. */
export function setActiveTurnProgress(progress: JainaProgressPart | null): void {
  const next = progress ? JSON.stringify(progress) : '';
  if (next === stamp) return;
  stamp = next;
  current = progress ? { progress, receivedAt: performance.now() } : null;
  for (const listener of listeners) listener();
}

export function activeTurnProgress(): ActiveProgress | null {
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useActiveTurnProgress(): ActiveProgress | null {
  return useSyncExternalStore(subscribe, activeTurnProgress, () => null);
}

/** The part of the answer a canvas module is waiting to be, while it is on its way. */
export function waitingPartFor(
  active: ActiveProgress | null,
  type: string,
): JainaProgressItem | null {
  if (!active || active.progress.doneMs !== undefined) return null;
  return (
    jainaProgressWaiting(active.progress).find(
      (item) => item.kind === 'module' && item.type === type,
    ) ?? null
  );
}

/** How far into the turn it is now, in ms from its start: the snapshot's time, run on. */
export function progressNowMs(active: ActiveProgress, at = performance.now()): number {
  return active.progress.atMs + Math.max(0, at - active.receivedAt);
}

/** The turn's clock, ticking once a second while parts are on their way. */
export function useProgressClock(active: ActiveProgress | null): number | null {
  const waiting = active ? jainaProgressWaiting(active.progress).length > 0 : false;
  const done = active?.progress.doneMs !== undefined;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!waiting || done) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [waiting, done]);
  return active ? progressNowMs(active) : null;
}
