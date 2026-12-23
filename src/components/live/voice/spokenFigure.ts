'use client';

// Which figure of the brief is being spoken right now. The "Escuchar resumen" player writes it as
// its audio plays (from the brief's cues); BriefHeadline reads it to light the figure up. One Live
// page is on screen at a time, so one store serves the page with no provider to mount.

import { useSyncExternalStore } from 'react';

let current: number | null = null;
const listeners = new Set<() => void>();

export function setSpokenFigure(figureIndex: number | null): void {
  if (figureIndex === current) return;
  current = figureIndex;
  for (const listener of listeners) listener();
}

export function spokenFigure(): number | null {
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The index into `narrative.figures` being spoken, or null when nothing is. */
export function useSpokenFigure(): number | null {
  return useSyncExternalStore(subscribe, spokenFigure, () => null);
}
