// Continuum Live — a canvas: the brand's live Now, or a named, saved dashboard.
//
// Every brand has exactly one `now` canvas (created on first read). Saving copies the Now modules
// into a `saved` canvas under a name. A locked canvas does not change with context: agents and
// refreshes leave its modules alone, and agents may read it as context ("the board we agreed on").
//
// Who sees a canvas (owner decision 2026-12-13):
//   saved boards  `private` — only the person who made it sees and changes it (new boards start
//                 here); `account` — everyone on the brand sees it (a client cleaned, as ever).
//                 The maker, or an admin / the owner, switches it (`set_board_visibility`).
//                 Carried as `boardVisibility`: `visibility` keeps its old agency / client
//                 meaning so a Frontend on the older contracts parses every answer.
//   Now           always the account's: a shared BASE (the first LIVE_NOW_BASE_SIZE modules,
//                 built from context, the same for everyone) and, below it, each reader's
//                 PERSONAL layer (their own questions' answers), which only they see. A module
//                 says which with `layer` (module.ts).

import { z } from 'zod';
import { liveVisibilitySchema } from './visibility';

export const liveCanvasKindSchema = z.enum(['now', 'saved']);
export type LiveCanvasKind = z.infer<typeof liveCanvasKindSchema>;

export const liveBoardVisibilitySchema = z.enum(['private', 'account']);
export type LiveBoardVisibility = z.infer<typeof liveBoardVisibilitySchema>;

/** What a new saved board starts as. */
export const LIVE_DEFAULT_BOARD_VISIBILITY: LiveBoardVisibility = 'private';

/** Modules the shared base of Now holds on its first screen, the same for everyone on the brand. */
export const LIVE_NOW_BASE_SIZE = 5;

export const liveCanvasSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  name: z.string().min(1).max(120),
  kind: liveCanvasKindSchema,
  locked: z.boolean(),
  /** Ordered module ids on the canvas. */
  moduleIds: z.array(z.string().uuid()),
  /** Monotonic counter of agent turns that changed the canvas; modules age against it. */
  turn: z.number().int().nonnegative(),
  createdBy: z.string().uuid().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /**
   * @deprecated 2026-12-13 — the retired agency / client mark (V2 F40), still carried with its old
   * meaning so a Frontend on the older contracts keeps parsing; nothing reads it. Who sees the
   * board is `boardVisibility`.
   */
  visibility: liveVisibilitySchema.optional(),
  /** Who sees it: `private` (its maker only) or `account` (the whole brand). Now is `account`.
   *  The Backend always sends it; absent (an older payload) reads as `account`. */
  boardVisibility: liveBoardVisibilitySchema.optional(),
  /** The reader made it. Per reader: the Backend stamps it on every answer; absent is false. */
  mine: z.boolean().optional(),
  /**
   * When the board went to the Archivo (null or absent = it is in the rail). Archiving hides a
   * saved board from the rail and from agents; nothing is deleted and it can be restored. Now is
   * never archived. Column `archived_at` (20261214190000_live_canvas_archive.sql); a table without
   * it reads as never archived.
   */
  archivedAt: z.string().nullable().optional(),
});
export type LiveCanvas = z.infer<typeof liveCanvasSchema>;

/** Who sees a canvas, absent (a row or payload from before boards had a privacy) read as
 *  `account`, so nothing anyone could see before goes dark. */
export const liveBoardVisibilityOf = (
  canvas: Pick<LiveCanvas, 'boardVisibility'>,
): LiveBoardVisibility => canvas.boardVisibility ?? 'account';

export const LIVE_NOW_CANVAS_NAME = 'Now';

/** Whether a canvas is in the Archivo (absent `archivedAt`, an older payload, reads as not). */
export const liveCanvasIsArchived = (canvas: Pick<LiveCanvas, 'archivedAt'>): boolean =>
  typeof canvas.archivedAt === 'string' && canvas.archivedAt.length > 0;
