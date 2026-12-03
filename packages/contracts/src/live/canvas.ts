// Continuum Live — a canvas: the brand's live Now, or a named, saved dashboard.
//
// Every brand has exactly one `now` canvas (created on first read). Saving copies the Now modules
// into a `saved` canvas under a name. A locked canvas does not change with context: agents and
// refreshes leave its modules alone, and agents may read it as context ("the board we agreed on").

import { z } from 'zod';
import { liveVisibilitySchema } from './visibility';

export const liveCanvasKindSchema = z.enum(['now', 'saved']);
export type LiveCanvasKind = z.infer<typeof liveCanvasKindSchema>;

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
  /** V2 (F40): who the canvas is for. Absent on V1 rows, which read as `agency`. */
  visibility: liveVisibilitySchema.optional(),
});
export type LiveCanvas = z.infer<typeof liveCanvasSchema>;

export const LIVE_NOW_CANVAS_NAME = 'Now';
