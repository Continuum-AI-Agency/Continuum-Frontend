// Continuum Live — a person's own arrangement of Ahora (design ahora-adaptativo.md §3.5).
//
// Ahora is each person's: what one pins, puts last or takes off changes only their own Ahora (the
// canvas's shared `pin` op stays as it is on saved boards and project tabs). The Backend stores the
// result of each change (live_now_prefs) and the page applies the same change at once.
//
// Pure. Byte-identical in both contracts copies.

import {
  LIVE_AHORA_DEMOTE_MS,
  LIVE_AHORA_MAX_PINS,
  LIVE_AHORA_NO_PREFS,
  type LiveAhoraPrefs,
} from './rank';
import { liveAhoraSlot } from './slots';

/** One change (http.ts liveAhoraPrefsOpSchema, without `seen`, which is no arrangement). */
export type LiveAhoraPrefsChange = {
  op: 'pin' | 'unpin' | 'demote' | 'undemote' | 'hide' | 'restore';
  slot: string;
};

/** Why a change was not made: the summary is always first; the kept slots cannot leave Ahora. */
export type LiveAhoraPrefsRefusal = 'always_first' | 'cannot_hide' | 'pins_full';

export type LiveAhoraPrefsResult = { prefs: LiveAhoraPrefs; refused: LiveAhoraPrefsRefusal | null };

const without = (list: readonly string[], slot: string) => list.filter((id) => id !== slot);

const unDemote = (demoted: Readonly<Record<string, string>>, slot: string) =>
  Object.fromEntries(Object.entries(demoted).filter(([id]) => id !== slot));

/** Drops what no longer holds: a «Bajar al final» past its 7 days. */
export function liveAhoraPrefsAt(prefs: LiveAhoraPrefs | null | undefined, nowMs: number) {
  const held = prefs ?? LIVE_AHORA_NO_PREFS;
  return {
    pins: held.pins.slice(0, LIVE_AHORA_MAX_PINS),
    demoted: Object.fromEntries(
      Object.entries(held.demoted).filter(([, until]) => Date.parse(until) > nowMs),
    ),
    hidden: [...held.hidden],
  } satisfies LiveAhoraPrefs;
}

/** Applies one change to a person's arrangement at `nowMs`. */
export function applyLiveAhoraPrefs(
  prefs: LiveAhoraPrefs | null | undefined,
  change: LiveAhoraPrefsChange,
  nowMs: number,
): LiveAhoraPrefsResult {
  const current = liveAhoraPrefsAt(prefs, nowMs);
  const slot = liveAhoraSlot(change.slot);
  const refuse = (refused: LiveAhoraPrefsRefusal) => ({ prefs: current, refused });
  if (slot?.first && change.op !== 'unpin' && change.op !== 'restore' && change.op !== 'undemote')
    return refuse('always_first');
  switch (change.op) {
    case 'pin': {
      if (current.pins.includes(change.slot)) return { prefs: current, refused: null };
      if (current.pins.length >= LIVE_AHORA_MAX_PINS) return refuse('pins_full');
      return {
        prefs: {
          pins: [...current.pins, change.slot],
          demoted: unDemote(current.demoted, change.slot),
          hidden: without(current.hidden, change.slot),
        },
        refused: null,
      };
    }
    case 'unpin':
      return { prefs: { ...current, pins: without(current.pins, change.slot) }, refused: null };
    case 'demote':
      return {
        prefs: {
          pins: without(current.pins, change.slot),
          demoted: {
            ...current.demoted,
            [change.slot]: new Date(nowMs + LIVE_AHORA_DEMOTE_MS).toISOString(),
          },
          hidden: current.hidden,
        },
        refused: null,
      };
    case 'undemote':
      return {
        prefs: { ...current, demoted: unDemote(current.demoted, change.slot) },
        refused: null,
      };
    case 'hide': {
      if (slot?.kept) return refuse('cannot_hide');
      return {
        prefs: {
          pins: without(current.pins, change.slot),
          demoted: unDemote(current.demoted, change.slot),
          hidden: current.hidden.includes(change.slot)
            ? current.hidden
            : [...current.hidden, change.slot],
        },
        refused: null,
      };
    }
    case 'restore':
      return { prefs: { ...current, hidden: without(current.hidden, change.slot) }, refused: null };
  }
}
