'use client';

// Live's secondary reads (the header's badges, the tools in its "…" menu) wait for the browser to
// go idle after the canvas painted, so the canvas's own reads and its first paint never queue
// behind them. `timeoutMs` bounds the wait on a page that never idles; a browser without
// requestIdleCallback (Safari) falls back to a timer.

import { useEffect, useState } from 'react';

export const LIVE_IDLE_TIMEOUT_MS = 2_000;
const FALLBACK_DELAY_MS = 300;

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

/** Calls `run` once the browser is idle (or `timeoutMs` passed); returns the cancel. */
export function whenIdle(run: () => void, timeoutMs = LIVE_IDLE_TIMEOUT_MS): () => void {
  const host = window as IdleWindow;
  if (typeof host.requestIdleCallback === 'function') {
    const handle = host.requestIdleCallback(run, { timeout: timeoutMs });
    return () => host.cancelIdleCallback?.(handle);
  }
  const timer = window.setTimeout(run, Math.min(FALLBACK_DELAY_MS, timeoutMs));
  return () => window.clearTimeout(timer);
}

/** False on the first paint; true once the browser went idle after it, and from then on. */
export function useAfterIdle(timeoutMs = LIVE_IDLE_TIMEOUT_MS): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (idle) return;
    return whenIdle(() => setIdle(true), timeoutMs);
  }, [idle, timeoutMs]);
  return idle;
}
