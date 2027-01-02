'use client';

// The bell's unread count and an "open" request, shared with a control that stands in for it.
// Navigation v2 (mockups 09/11): Live's phone bar has no bell; «…» carries «Notificaciones» with
// the count and opens the bell's panel. The bell keeps its one feed; this only relays.

import { useSyncExternalStore } from 'react';

type Listener = () => void;

let count = 0;
const countListeners = new Set<Listener>();
const openListeners = new Set<Listener>();

export function publishBellCount(next: number): void {
  if (next === count) return;
  count = next;
  for (const listener of countListeners) listener();
}

const subscribeCount = (listener: Listener) => {
  countListeners.add(listener);
  return () => {
    countListeners.delete(listener);
  };
};

export function useBellCount(): number {
  return useSyncExternalStore(
    subscribeCount,
    () => count,
    () => 0,
  );
}

export function requestBellOpen(): void {
  for (const listener of openListeners) listener();
}

export function onBellOpenRequest(listener: Listener): () => void {
  openListeners.add(listener);
  return () => {
    openListeners.delete(listener);
  };
}
