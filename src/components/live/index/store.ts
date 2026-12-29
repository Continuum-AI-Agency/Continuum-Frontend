// Where a tab's index reads its parts from, and how a part glows once the reader lands on it.
//
// The canvas and Ejecutar publish what they drew, under their brand and tab, when they draw it,
// and take it back when they leave the screen; the index (in the header) reads it only while it is
// open. Publishing is a reference swap and wakes only an open index, so a realtime fold that
// redraws the canvas costs the canvas nothing more, and the index never asks the Backend for
// anything. One store per page: Live mounts one canvas at a time.
//
// The arrival is the target a reader just chose: its ArrivalMark draws the canvas's arrival glow
// once (LiveGrid's glow for a new answer), then the arrival clears.

import { useSyncExternalStore } from 'react';
import { LIVE_GLOW } from '../motion/tokens';
import type { CanvasLayerIndex, ExecuteIndexInput } from './model';

/** What one tab has published: the canvas's two layers, or Ejecutar's sections. */
export type TabIndexEntry = {
  base?: CanvasLayerIndex;
  personal?: CanvasLayerIndex;
  execute?: ExecuteIndexInput;
};

type Part = keyof TabIndexEntry;

/** The tab an index is for: Ahora (`now`), a saved panel's id, or Ejecutar (`execute`). */
export const tabIndexKey = (brandId: string, tab: string): string => `${brandId}|${tab}`;

const entries = new Map<string, TabIndexEntry>();
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Publishes one part of a tab; the returned function takes back exactly this value. */
export function publishTabIndex<P extends Part>(
  key: string,
  part: P,
  value: NonNullable<TabIndexEntry[P]>,
): () => void {
  entries.set(key, { ...entries.get(key), [part]: value });
  emit();
  return () => {
    const entry = entries.get(key);
    if (!entry || entry[part] !== value) return;
    const { [part]: _gone, ...rest } = entry;
    if (Object.keys(rest).length === 0) entries.delete(key);
    else entries.set(key, rest);
    emit();
  };
}

/** What a tab has published, kept current; undefined until it draws. */
export function useTabIndexEntry(key: string | null): TabIndexEntry | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (key ? entries.get(key) : undefined),
    () => undefined,
  );
}

/** Reads a tab's entry outside React (tests, the harness). */
export function readTabIndexEntry(key: string): TabIndexEntry | undefined {
  return entries.get(key);
}

let arrival: { target: string; nonce: number } | null = null;
let arrivalTimer: ReturnType<typeof setTimeout> | null = null;
const arrivalListeners = new Set<() => void>();
const emitArrival = () => {
  for (const listener of arrivalListeners) listener();
};
const subscribeArrival = (listener: () => void) => {
  arrivalListeners.add(listener);
  return () => {
    arrivalListeners.delete(listener);
  };
};

/** How long an arrival lasts: the glow's own run, then it clears. */
export const ARRIVAL_MS = Math.round((LIVE_GLOW.hold * 2 + LIVE_GLOW.fade) * 1000) + 100;

/** Marks the target the reader just chose; its ArrivalMark glows once. */
export function markArrival(target: string): void {
  arrival = { target, nonce: (arrival?.nonce ?? 0) + 1 };
  emitArrival();
  if (arrivalTimer) clearTimeout(arrivalTimer);
  arrivalTimer = setTimeout(() => {
    arrival = null;
    arrivalTimer = null;
    emitArrival();
  }, ARRIVAL_MS);
}

/** The arrival's nonce while this target is the one just chosen; null otherwise. */
export function useArrival(target: string): number | null {
  return useSyncExternalStore(
    subscribeArrival,
    () => (arrival?.target === target ? arrival.nonce : null),
    () => null,
  );
}

/** Empties the store (tests). */
export function resetTabIndexStore(): void {
  entries.clear();
  arrival = null;
  if (arrivalTimer) clearTimeout(arrivalTimer);
  arrivalTimer = null;
  emit();
  emitArrival();
}
