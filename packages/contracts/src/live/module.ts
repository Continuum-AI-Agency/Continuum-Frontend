// Continuum Live — a module: one typed statement placed on a canvas.
//
// A module is the persisted row (`public.live_modules`) and the payload the Frontend renders. Its
// `spec` is the re-runnable statement (tool + action + args): refreshing a module re-runs the spec
// and replaces the envelope in place, under the same `id`, so the Frontend transforms the module
// rather than adding a new one. `reason` says why it appeared, citing the figure or the turn.
//
// Layout: `zone` is decided by the Backend's zone solver (focus 8 cols, rail 4 cols capped at two
// modules, shelf for aged modules). Modules age per turn: `active` → `aging` → `shelved`. A pinned
// or locked module never ages; a locked module's envelope is not replaced by context changes.

import { z } from 'zod';
import { liveArchetypeSchema } from './archetypes';
import { liveSizeSchema } from './catalog';
import { liveEnvelopeSchema } from './envelope';
import { liveVisibilitySchema } from './visibility';

export const liveOriginSchema = z.enum([
  'jaina',
  'organic',
  'mcp',
  'watchman',
  'context',
  'system',
  'user',
]);
export type LiveOrigin = z.infer<typeof liveOriginSchema>;

export const liveAgentSchema = z.enum(['jaina', 'organic', 'mcp']);
export type LiveAgent = z.infer<typeof liveAgentSchema>;

/** The conversation that produced a module. */
export const liveSessionRefSchema = z.object({
  agent: liveAgentSchema,
  sessionId: z.string().min(1),
});
export type LiveSessionRef = z.infer<typeof liveSessionRefSchema>;

/**
 * Which layer of its canvas a module is on. `base`: everyone on the brand sees it (Now's shared
 * first screen, every module of a saved board). `personal`: a module on Now that one person's own
 * question brought (a chat answer, point-and-ask, a suggestion they took); only they see it, below
 * the base. Saved boards are always `base`.
 */
export const liveModuleLayerSchema = z.enum(['base', 'personal']);
export type LiveModuleLayer = z.infer<typeof liveModuleLayerSchema>;

export const liveZoneSchema = z.enum(['focus', 'rail', 'shelf']);
export type LiveZone = z.infer<typeof liveZoneSchema>;

export const liveModuleStateSchema = z.enum(['active', 'aging', 'shelved', 'removed']);
export type LiveModuleState = z.infer<typeof liveModuleStateSchema>;

/** String-valued params; numbers and dates travel as strings so agent tool schemas stay flat. */
export const liveParamsSchema = z.record(z.string(), z.string());
export type LiveParams = z.infer<typeof liveParamsSchema>;

/** The re-runnable statement behind a module. */
export const liveModuleSpecSchema = z.object({
  tool: z.string().min(1),
  action: z.string().optional(),
  args: z.record(z.string(), z.unknown()),
  /** Date range the read covers, when it has one: `last_7d`, `2026-11-01..2026-11-30`. */
  range: z.string().optional(),
  /** V3.1: the title the module had before a later question transformed it in place (Meta →
   *  Meta vs TikTok). The canvas shows a "transformed" badge while the module is on that turn. */
  morphedFrom: z.string().optional(),
  /** V3.1: how many tool calls of one question this module folds together (16 ad-set reads →
   *  one ranking). Absent means one. */
  mergedCalls: z.number().int().positive().optional(),
  /** The question that brought the module, as the person asked it (its first line, at most 300
   *  characters). Absent for seeds, a person's own place and modules stored before it existed. */
  asked: z.string().max(300).optional(),
});
export type LiveModuleSpec = z.infer<typeof liveModuleSpecSchema>;

export const liveModuleSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  /** The canvas the module sits on (the brand's Now canvas included; a saved canvas holds its
   *  own copies). Null only for a module that has not been stored on a canvas yet. */
  canvasId: z.string().uuid().nullable(),
  /** Catalog type (kebab id). */
  type: z.string().min(1),
  archetype: liveArchetypeSchema,
  title: z.string().min(1),
  /** Why it appeared — cites the figure or the turn. */
  reason: z.string(),
  origin: liveOriginSchema,
  sessionRef: liveSessionRefSchema.nullable(),
  params: liveParamsSchema,
  spec: liveModuleSpecSchema,
  envelope: liveEnvelopeSchema,
  zone: liveZoneSchema,
  size: liveSizeSchema,
  pinned: z.boolean(),
  locked: z.boolean(),
  state: liveModuleStateSchema,
  /** The canvas turn the module was last placed or refreshed on; drives ageing. */
  turn: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Monotonic per database; the Frontend drops a broadcast older than what it holds. */
  seq: z.number().int(),
  /**
   * @deprecated 2026-12-13: no longer decides what a client sees (a client sees Now's base and the
   * account's boards, cleaned). Accepted and carried so the Frontend deployed before it keeps
   * parsing; nothing reads it.
   */
  visibility: liveVisibilitySchema.optional(),
  /** `base` (everyone on the brand) or `personal` (only its owner). The Backend always sends it;
   *  absent (an older payload) reads as base (liveModuleLayerOf). */
  layer: liveModuleLayerSchema.optional(),
  /** The person a `personal` module belongs to; null for the base. The Backend's to set: a
   *  reader only ever receives the base and their own personal modules. */
  ownerUserId: z.string().uuid().nullable().optional(),
});
export type LiveModule = z.infer<typeof liveModuleSchema>;

/** Which layer a module is on, absent read as the base. */
export const liveModuleLayerOf = (module: Pick<LiveModule, 'layer'>): LiveModuleLayer =>
  module.layer ?? 'base';

/**
 * Origins whose writes are an agent turn: each burst of theirs advances `LiveCanvas.turn` and
 * stamps the modules it places, folds into, transforms or re-reads with that turn. The person's
 * own ops (`user`) and the seeds (`system`) never advance it and never re-stamp a module's turn.
 */
export const LIVE_TURN_ORIGINS: readonly LiveOrigin[] = [
  'jaina',
  'organic',
  'mcp',
  'watchman',
  'context',
];

/**
 * THE contract for "touched by the latest turn" (the canvas draws these with the purple border):
 * a module the canvas's latest agent turn placed, folded into, transformed or re-read. True when
 * the module carries that turn and an agent turn wrote it last:
 *
 *   module.turn === canvas.turn && canvas.turn > 0 && LIVE_TURN_ORIGINS has module.origin
 *
 * Seeds and starter canvases are `system` (never touched); a module the person placed is `user`.
 * The person's window switch, refresh, pin and lock keep the module's turn, so they never mark it.
 */
export function liveTouchedByLatestTurn(
  module: Pick<LiveModule, 'turn' | 'origin' | 'state'>,
  canvasTurn: number,
): boolean {
  return (
    canvasTurn > 0 &&
    module.state !== 'removed' &&
    module.turn === canvasTurn &&
    LIVE_TURN_ORIGINS.includes(module.origin)
  );
}

/** Turns after which an unpinned module ages, then shelves. */
export const LIVE_AGING_TURNS = 1;
export const LIVE_SHELF_TURNS = 2;
/** V3.1: live modules the focus zone holds besides the headline. Past it, the least recently
 *  touched unpinned module goes to the shelf at once, so the canvas stays one screen. */
export const LIVE_FOCUS_MAX = 4;
/** The right rail holds at most this many modules. */
export const LIVE_RAIL_MAX = 2;
export const LIVE_GRID_COLUMNS = 12;
export const LIVE_FOCUS_COLUMNS = 8;
export const LIVE_RAIL_COLUMNS = 4;
