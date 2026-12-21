'use client';

// Now stays current while it is open (owner decision 2026-12-16): every NOW_REFETCH_MS, while the
// page is visible, the Now panel asks for its board again. The board read is what has the Backend
// read the board's stale modules again (its freshness rules and bounds live there: a module is read
// again only once its read is older than what it reads naturally changes); their new figures reach
// the page over the realtime tail and this answer. A page in a hidden tab asks nothing, and asks
// once when it is shown again if a turn went by meanwhile. Nothing new is drawn: the modules on
// screen only get newer figures.

import { useEffect, useRef } from 'react';

/** How often an open Now asks for its board again (the Backend's LIVE_NOW_REFETCH_MS). */
export const NOW_REFETCH_MS = 5 * 60_000;

/** Calls `refetch` every `everyMs` while the page is visible, and when it is shown after a gap. */
export function useNowStaysCurrent(
  refetch: () => unknown,
  enabled: boolean,
  everyMs: number = NOW_REFETCH_MS,
): void {
  const latest = useRef(refetch);
  latest.current = refetch;
  useEffect(() => {
    if (!enabled) return;
    let last = Date.now();
    const ask = () => {
      last = Date.now();
      void latest.current();
    };
    const tick = () => {
      if (document.visibilityState === 'visible') ask();
    };
    const shown = () => {
      if (document.visibilityState === 'visible' && Date.now() - last >= everyMs) ask();
    };
    const timer = window.setInterval(tick, everyMs);
    document.addEventListener('visibilitychange', shown);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', shown);
    };
  }, [enabled, everyMs]);
}
