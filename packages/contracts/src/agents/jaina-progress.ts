// Continuum Live — the two-beat answer while a turn waits (owner pick 5A, 2026-12-28; the two
// beats accepted 2026-12-22).
//
// By about 6 s the chat shows a first conclusion from what is ready (the facade's lead) and the
// canvas shows what is ready. Under it, "Sigo con N partes" lists what is still missing, what each
// part is doing and how long it should take; each missing part holds its place on the canvas with
// its name. As a part lands its row is checked and the bar advances; when everything is in, the
// block folds into one line ("Listo en 41 s"). When the conclusion changed once everything was in,
// it is rewritten and marked as updated.
//
// One part, `data-jaina-progress` (id `progress`), replaced in place: the Backend facade writes it
// (App/Agents/jaina/turnProgress.ts) and the Frontend chat and canvas read it. Times are ms from
// the turn's start, so both sides read them the same way whatever their clocks say.
// Byte-identical in both contracts copies.

import { z } from 'zod';
import { jainaLegSchema } from './jaina-turn';

/** The part id: one per turn, replaced in place. */
export const JAINA_PROGRESS_PART_ID = 'progress';

/** The first beat: by then the chat shows a conclusion from what is ready (owner: ≤ 6 s). */
export const JAINA_FIRST_BEAT_MS = 6_000;

export const jainaProgressStatusSchema = z.enum(['working', 'ready', 'failed', 'skipped']);
export type JainaProgressStatus = z.infer<typeof jainaProgressStatusSchema>;

/** One part of the answer: a module the canvas is waiting for, or a leg's analysis. */
export const jainaProgressItemSchema = z.object({
  /** `module:<type>` or `analysis:<leg>`; stable for the turn. */
  id: z.string().min(1).max(160),
  kind: z.enum(['module', 'analysis']),
  leg: jainaLegSchema.optional(),
  /** The catalog type, for a module. */
  type: z.string().min(1).optional(),
  /** Its name, in the answer's language ("Costo por clase de cada creativo"). */
  label: z.string().min(1).max(160),
  status: jainaProgressStatusSchema,
  /** The tool it is running now; the chat says it in words ("Leyendo Instagram"). */
  tool: z.string().min(1).max(120).optional(),
  /** When the turn asked for it. */
  startedMs: z.number().nonnegative(),
  /** When it should land: the median of the same part's recent turns in this process. */
  etaMs: z.number().nonnegative().optional(),
  readyMs: z.number().nonnegative().optional(),
  /** The canvas module it fills, once it is stored. */
  canvasModuleId: z.string().min(1).optional(),
});
export type JainaProgressItem = z.infer<typeof jainaProgressItemSchema>;

export const jainaProgressPartSchema = z.object({
  /** When this snapshot was written. */
  atMs: z.number().nonnegative(),
  items: z.array(jainaProgressItemSchema).max(16),
  /** When the first conclusion (the lead) was shown; absent while none was written. */
  firstBeatMs: z.number().nonnegative().optional(),
  /**
   * The conclusion rewritten once everything was in, only when it changed: the chat shows `text`
   * in place of `replaces` (the lead it wrote first) and marks it as updated.
   */
  conclusion: z
    .object({
      text: z.string().min(1).max(400),
      replaces: z.string().min(1).max(400),
      atMs: z.number().nonnegative(),
    })
    .optional(),
  /** Every part is in: the block folds into "Listo en N s". */
  doneMs: z.number().nonnegative().optional(),
});
export type JainaProgressPart = z.infer<typeof jainaProgressPartSchema>;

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
