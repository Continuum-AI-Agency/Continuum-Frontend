'use client';

// The composer's side of F05: hears every question asked about a pointed-at part and hands it on.

import { useEffect, useRef } from 'react';
import { LIVE_ASK_EVENT, type LiveAskEventDetail } from './selection';

/** Calls `onAsk` for every LIVE_ASK_EVENT while mounted; the latest callback always runs. */
export function useLiveAskListener(onAsk: (detail: LiveAskEventDetail) => void): void {
  const latest = useRef(onAsk);
  latest.current = onAsk;
  useEffect(() => {
    const listener = (event: Event) =>
      latest.current((event as CustomEvent<LiveAskEventDetail>).detail);
    window.addEventListener(LIVE_ASK_EVENT, listener);
    return () => window.removeEventListener(LIVE_ASK_EVENT, listener);
  }, []);
}
