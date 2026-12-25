// Continuum Live — Sessions: every conversation that fed the canvas, across the three agents.

import { z } from 'zod';
import { liveAgentSchema } from './module';

export const liveSessionStatusSchema = z.enum(['running', 'idle', 'done']);
export type LiveSessionStatus = z.infer<typeof liveSessionStatusSchema>;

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
});
export type LiveSession = z.infer<typeof liveSessionSchema>;
