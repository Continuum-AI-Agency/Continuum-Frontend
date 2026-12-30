// Continuum Live — reading the two-beat answer's progress part (`jaina-progress.ts`).
//
// Types only from the schema module: the canvas reads waiting parts on every page that draws
// modules, the share page included, and a value import of the schema module would bring the
// whole Jaina turn graph (`jaina-turn.ts` and what it imports) into those bundles.
// Byte-identical in both contracts copies.

import type { JainaProgressItem, JainaProgressPart } from './jaina-progress';

/** The first beat: by then the chat shows a conclusion from what is ready (owner: ≤ 6 s). */
export const JAINA_FIRST_BEAT_MS = 6_000;

/** The parts still on their way. */
export const jainaProgressWaiting = (part: JainaProgressPart): JainaProgressItem[] =>
  part.items.filter((item) => item.status === 'working');

/** How far along the answer is, 0..1 (a part that failed or was skipped counts as settled). */
export function jainaProgressShare(part: JainaProgressPart): number {
  if (part.items.length === 0) return part.doneMs !== undefined ? 1 : 0;
  const settled = part.items.filter((item) => item.status !== 'working').length;
  return settled / part.items.length;
}

/**
 * How long until the last waiting part should land, in ms, from `nowMs` (ms from the turn's
 * start; defaults to the snapshot's own time). Null when no waiting part has an estimate; never
 * below zero — a part past its estimate is "a moment", not a negative time.
 */
export function jainaProgressLeftMs(part: JainaProgressPart, nowMs = part.atMs): number | null {
  let latest: number | null = null;
  for (const item of jainaProgressWaiting(part)) {
    if (item.etaMs === undefined) continue;
    latest = latest === null ? item.etaMs : Math.max(latest, item.etaMs);
  }
  return latest === null ? null : Math.max(0, latest - nowMs);
}

/** A wait as people say it: to the nearest 5 s from 10 s up ("~40 s"), at least 5 s. */
export function jainaProgressRoundSeconds(ms: number): number {
  const seconds = ms / 1000;
  if (seconds < 10) return Math.max(5, Math.ceil(seconds));
  return Math.round(seconds / 5) * 5;
}
