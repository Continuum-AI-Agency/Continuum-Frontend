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
// The helpers that read it live in `jaina-progress-read.ts`, which imports types only: the canvas
// (also on the share page) reads the part without pulling the turn's schemas into its bundle.
// Byte-identical in both contracts copies.

import { z } from 'zod';
import { jainaLegSchema } from './jaina-turn';

/** The part id: one per turn, replaced in place. */
export const JAINA_PROGRESS_PART_ID = 'progress';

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
