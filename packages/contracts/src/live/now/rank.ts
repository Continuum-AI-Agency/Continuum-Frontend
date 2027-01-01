// Continuum Live — Ahora's adaptive order (owner approval 2026-12-29, design ahora-adaptativo.md §3).
//
// The rules, in order:
//   1. The summary is always first; «Sin novedades» (the slots with nothing to say, folded to one
//      line each) comes after every module; «Tus preguntas» is always last (the canvas draws it).
//      A summary with nothing of its own (its read found nothing) folds like any other slot.
//   2. A slot's score is its strongest signal plus 5 for each other signal, at most +20.
//   3. Higher score first. A tie goes to the strongest signal, then to more signals, then to the
//      newest signal, then to the fixed order of the slot table. Never at random.
//   4. Urgent (a signal of 90 or more) goes first of all, above what a person pinned.
//   5. A person pins up to 3 slots: right under the summary, in the order they chose.
//   6. «Bajar al final» puts a slot last for 7 days, unless it turns urgent.
//   7. «Quitar de Ahora» takes it off for that person until they restore it (never the summary nor
//      «Lo que espera de ti»).
//   8. Stability: to move above the slot that was right above it the last time the person saw
//      Ahora, a slot must lead it by 10 points or more. New slots take their place by score.
//   9. A slot with hours («Anoche», 06:00–12:00) is not there at all outside them.
//  10. «Lo que espera de ti» leads whenever something waits on you (owner 2026-12-30): right under
//      the summary, above urgent, pins, «Bajar al final» and the order seen, whatever its score.
//      It folds to its line only when nothing at all waits. When its read failed («No se pudo
//      leer») it leads too: what waits is unknown, and that is still worth the first look
//      (pr-review R-PR2, the reviewer's recommendation while the owner has not answered).
// The order is built once per opening; the page holds it while open (the Frontend's pill).
//
// Pure. Byte-identical in both contracts copies.

import type { LiveAhoraSignal } from './signals';
import { type LiveAhoraWidth, liveAhoraSlot, liveAhoraSlotOrder } from './slots';

export const LIVE_AHORA_EXTRA_POINTS = 5;
export const LIVE_AHORA_EXTRA_CAP = 20;
export const LIVE_AHORA_URGENT = 90;
export const LIVE_AHORA_LEAD_TO_PASS = 10;
export const LIVE_AHORA_MAX_PINS = 3;
export const LIVE_AHORA_DEMOTE_MS = 7 * 86_400_000;

export type LiveAhoraScore = {
  score: number;
  /** The strongest signal's points (0 with none). */
  strongest: number;
  count: number;
  /** The newest signal, ms (0 with none). */
  newest: number;
};

export function liveAhoraScore(signals: readonly LiveAhoraSignal[]): LiveAhoraScore {
  if (signals.length === 0) return { score: 0, strongest: 0, count: 0, newest: 0 };
  const strongest = Math.max(...signals.map((item) => item.points));
  const extra = Math.min(LIVE_AHORA_EXTRA_CAP, (signals.length - 1) * LIVE_AHORA_EXTRA_POINTS);
  return {
    score: strongest + extra,
    strongest,
    count: signals.length,
    newest: Math.max(...signals.map((item) => item.at)),
  };
}

/** How a slot stands on this opening. */
export type LiveAhoraStanding =
  /** It has something to say: ranked by its signals. */
  | 'signals'
  /** Every member read and none has anything to say: folded under «Sin novedades». */
  | 'quiet'
  /** A member has no read yet: drawn in place, saying «Leyendo…», ranked as it stands. */
  | 'reading'
  /** A member could not be read: drawn in place with what it can say (its notice). */
  | 'shown';

export type LiveAhoraCandidate = {
  /** A slot id, or `module:<id>` for a base module no slot draws (kept, last). */
  id: string;
  standing: LiveAhoraStanding;
  signals: readonly LiveAhoraSignal[];
};

/** A person's own arrangement of Ahora (pins, «Bajar al final», «Quitar de Ahora»). */
export type LiveAhoraPrefs = {
  pins: readonly string[];
  /** Slot id → ISO time the slot stays last until. */
  demoted: Readonly<Record<string, string>>;
  hidden: readonly string[];
};

export const LIVE_AHORA_NO_PREFS: LiveAhoraPrefs = { pins: [], demoted: {}, hidden: [] };

export type LiveAhoraRankInput = {
  candidates: readonly LiveAhoraCandidate[];
  prefs?: LiveAhoraPrefs;
  /** The slots the person saw, top to bottom, the last time Ahora opened; null the first time. */
  lastSeen?: readonly string[] | null;
  nowMs: number;
};

export type LiveAhoraRanking = {
  /** Every drawn slot, top to bottom (the summary first when it is there). */
  order: string[];
  /** Folded under «Sin novedades», in table order. */
  quiet: string[];
  /** Off Ahora for this person. */
  hidden: string[];
  /** Above the pins: a signal of 90 or more. */
  urgent: string[];
  pinned: string[];
  demoted: string[];
  scores: Record<string, LiveAhoraScore>;
};

const tableOrder = (id: string): number =>
  id.startsWith('module:') ? Number.MAX_SAFE_INTEGER : liveAhoraSlotOrder(id);

/** Rule 3: score, strongest, count, newest, table order. Negative when `a` goes first. */
export function liveAhoraCompare(
  a: { id: string; score: LiveAhoraScore },
  b: { id: string; score: LiveAhoraScore },
): number {
  return (
    b.score.score - a.score.score ||
    b.score.strongest - a.score.strongest ||
    b.score.count - a.score.count ||
    b.score.newest - a.score.newest ||
    tableOrder(a.id) - tableOrder(b.id) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Rule 8. Starts from the order the person last saw (what is still there), puts each new slot
 * where its score puts it, then lets a slot pass the one right above it only when it leads it by
 * LIVE_AHORA_LEAD_TO_PASS. Every pass moves a higher score above a lower one, so it settles.
 */
function keepSeenOrder<T extends { id: string; score: LiveAhoraScore }>(
  ranked: readonly T[],
  lastSeen: readonly string[],
): T[] {
  const byId = new Map(ranked.map((item) => [item.id, item]));
  const list: T[] = lastSeen.flatMap((id) => byId.get(id) ?? []);
  const seen = new Set(list.map((item) => item.id));
  for (const item of ranked) {
    if (seen.has(item.id)) continue;
    const at = list.findIndex((other) => liveAhoraCompare(item, other) < 0);
    list.splice(at === -1 ? list.length : at, 0, item);
  }
  let moved = true;
  while (moved) {
    moved = false;
    for (let index = 0; index + 1 < list.length; index += 1) {
      const above = list[index] as T;
      const below = list[index + 1] as T;
      if (below.score.score - above.score.score >= LIVE_AHORA_LEAD_TO_PASS) {
        list[index] = below;
        list[index + 1] = above;
        moved = true;
      }
    }
  }
  return list;
}

export function rankLiveAhora(input: LiveAhoraRankInput): LiveAhoraRanking {
  const prefs = input.prefs ?? LIVE_AHORA_NO_PREFS;
  const kept = (id: string) => liveAhoraSlot(id)?.kept === true;
  const hiddenSet = new Set(prefs.hidden.filter((id) => !kept(id)));
  const scored = input.candidates.map((candidate) => ({
    ...candidate,
    score: liveAhoraScore(candidate.signals),
  }));
  const scores = Object.fromEntries(scored.map((item) => [item.id, item.score]));
  const first = scored.find((item) => liveAhoraSlot(item.id)?.first);
  // Rule 1: the summary leads when it has something to say; with nothing, it is a line too.
  const summary = first?.standing === 'quiet' ? undefined : first;
  const pins = prefs.pins.slice(0, LIVE_AHORA_MAX_PINS);
  const hidden = scored.filter((item) => item !== first && hiddenSet.has(item.id));
  const open = scored.filter((item) => item !== summary && !hiddenSet.has(item.id));
  // A pinned slot is drawn where it was pinned even with nothing new: the person asked for it.
  const quiet = open
    .filter((item) => item.standing === 'quiet' && !pins.includes(item.id))
    .sort((a, b) => tableOrder(a.id) - tableOrder(b.id));
  const drawn = open.filter((item) => !quiet.includes(item));

  // Rule 10: a slot that leads goes first whenever it has something to say, or is drawn with no
  // signal because its read did not land ('shown': «No se pudo leer»). Still reading, it waits.
  const leads = drawn.filter(
    (item) =>
      (item.standing === 'signals' || item.standing === 'shown') &&
      liveAhoraSlot(item.id)?.leads === true,
  );
  const urgent = drawn
    .filter((item) => item.score.strongest >= LIVE_AHORA_URGENT)
    .sort(liveAhoraCompare);
  const placed = (item: (typeof drawn)[number]) => leads.includes(item) || urgent.includes(item);
  const pinned = pins.flatMap((id) => {
    const item = drawn.find((other) => other.id === id);
    return item && !placed(item) ? [item] : [];
  });
  const demotedUntil = (id: string) => Date.parse(prefs.demoted[id] ?? '');
  const demoted = drawn
    .filter(
      (item) => !placed(item) && !pinned.includes(item) && demotedUntil(item.id) > input.nowMs,
    )
    .sort(liveAhoraCompare);
  const rest = drawn
    .filter((item) => !placed(item) && !pinned.includes(item) && !demoted.includes(item))
    .sort(liveAhoraCompare);
  const settled = input.lastSeen ? keepSeenOrder(rest, input.lastSeen) : rest;

  const ids = (items: readonly { id: string }[]) => items.map((item) => item.id);
  return {
    order: [
      ...(summary ? [summary.id] : []),
      ...ids(leads),
      ...ids(urgent.filter((item) => !leads.includes(item))),
      ...ids(pinned),
      ...ids(settled),
      ...ids(demoted),
    ],
    quiet: ids(quiet),
    hidden: ids(hidden),
    urgent: ids(urgent),
    pinned: ids(pinned),
    demoted: ids(demoted),
    scores,
  };
}

/** One row of Ahora's grid: the slots in it, left to right, with the columns each takes. */
export type LiveAhoraRow = { slots: { id: string; span: number }[] };

/**
 * Rule 4 of the design: the grid fills its rows in the ranked order — wide + narrow, narrow +
 * wide, narrow + narrow — and a full-width slot sits alone. A slot with no partner it can share a
 * row with takes the row. Reading order is the ranked order: left to right, top to bottom.
 */
export function packLiveAhoraRows(
  order: readonly string[],
  widthOf: (id: string) => LiveAhoraWidth,
): LiveAhoraRow[] {
  const rows: LiveAhoraRow[] = [];
  let open: { id: string; width: LiveAhoraWidth } | null = null;
  const alone = (id: string) => rows.push({ slots: [{ id, span: 12 }] });
  for (const id of order) {
    const width = widthOf(id);
    if (width === 'full') {
      if (open) alone(open.id);
      open = null;
      alone(id);
      continue;
    }
    if (!open) {
      open = { id, width };
      continue;
    }
    if (open.width === 'wide' && width === 'wide') {
      alone(open.id);
      open = { id, width };
      continue;
    }
    const spanOf = (w: LiveAhoraWidth, other: LiveAhoraWidth) =>
      w === 'wide' ? 8 : other === 'wide' ? 4 : 6;
    rows.push({
      slots: [
        { id: open.id, span: spanOf(open.width, width) },
        { id, span: spanOf(width, open.width) },
      ],
    });
    open = null;
  }
  if (open) alone(open.id);
  return rows;
}
