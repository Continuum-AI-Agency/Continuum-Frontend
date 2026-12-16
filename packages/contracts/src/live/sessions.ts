// Continuum Live — Sessions: every conversation that fed the canvas, across the three agents.

import { z } from 'zod';
import { liveAgentSchema } from './module';

export const liveSessionStatusSchema = z.enum(['running', 'idle', 'done']);
export type LiveSessionStatus = z.infer<typeof liveSessionStatusSchema>;

/** A canvas a conversation wrote to, as the sessions list names it. */
export const liveSessionCanvasSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  kind: z.enum(['now', 'saved']),
  /** The canvas is in the Archivo. */
  archived: z.boolean().optional(),
});
export type LiveSessionCanvas = z.infer<typeof liveSessionCanvasSchema>;

export const liveSessionSchema = z.object({
  /** The agent's own session/conversation id. */
  id: z.string().min(1),
  agent: liveAgentSchema,
  /** Every agent that answered in this session (a Live chat holds Jaina and the Organic agent under one id). */
  agents: z.array(liveAgentSchema).min(1).optional(),
  title: z.string(),
  startedAt: z.string(),
  lastActivityAt: z.string(),
  status: liveSessionStatusSchema,
  /** Modules on the Now canvas this session produced. */
  moduleCount: z.number().int().nonnegative(),
  /** The last user prompt or a one-line summary. */
  preview: z.string(),
  /**
   * Where the conversation's answers landed: every canvas the reader may open that holds a module
   * it placed (Now first). On Now a person's own questions sit in their layer ("Tus preguntas").
   * Absent on an older payload.
   */
  canvases: z.array(liveSessionCanvasSchema).optional(),
  /** When the reader moved it to the Archivo (null or absent = it is listed). Per person. */
  archivedAt: z.string().nullable().optional(),
});
export type LiveSession = z.infer<typeof liveSessionSchema>;
