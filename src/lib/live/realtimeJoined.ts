'use client';

// Live — whether a brand's realtime tail (realtime.ts) is joined right now. A read that polls only
// because something could change without the page hearing it (Watchman's overlay) polls only while
// the tail is not joined: the rows it would poll for arrive on the topic and re-read it
// (applyLiveRow). Polling stays as the fallback for a tail that never joined or dropped.

import { useSyncExternalStore } from 'react';

const joinedBrands = new Set<string>();
const joinedListeners = new Set<() => void>();

/** The tail joined (true) or dropped / left (false): realtime.ts calls it. */
export function setLiveRealtimeJoined(brandId: string, joined: boolean): void {
  if (joinedBrands.has(brandId) === joined) return;
  if (joined) joinedBrands.add(brandId);
  else joinedBrands.delete(brandId);
  for (const listener of joinedListeners) listener();
}

export function liveRealtimeJoined(brandId: string): boolean {
  return joinedBrands.has(brandId);
}

const subscribeJoined = (listener: () => void) => {
  joinedListeners.add(listener);
  return () => joinedListeners.delete(listener);
};

/** True while the brand's realtime tail is joined; false before it joins, after a drop, offline. */
export function useLiveRealtimeJoined(brandId: string): boolean {
  return useSyncExternalStore(
    subscribeJoined,
    () => joinedBrands.has(brandId),
    () => false,
  );
}
