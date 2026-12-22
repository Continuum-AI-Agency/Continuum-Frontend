// Continuum Live — database rows ↔ contract objects.
//
// The Backend store reads these rows through PostgREST and the Frontend receives them on the
// `live:<brandId>` broadcast, both as snake_case. One mapping, used by both sides, so a column
// rename cannot drift between them. Rows are untrusted JSON: parse, never cast.
//
// Board privacy (20261213230000_live_board_privacy.sql): `live_canvases.board_visibility` is who
// sees a board (`boardVisibility`, `private` / `account`); the older `visibility` column keeps
// the retired agency / client mark and maps to `visibility` as before. `live_modules.owner_user_id`
// is whose personal layer a module is on (null = the base). A row read without the new columns
// reads as `account` / base.

import { z } from 'zod';
import { type LiveCanvas, liveCanvasSchema } from './canvas';
import { type LearnedFact, learnedFactSchema } from './facts';
import { type LiveModule, liveModuleSchema } from './module';

export const liveModuleRowSchema = z.object({
  id: z.string(),
  brand_id: z.string(),
  canvas_id: z.string().nullable(),
  type: z.string(),
  archetype: z.string(),
  title: z.string(),
  reason: z.string(),
  origin: z.string(),
  session_agent: z.string().nullable(),
  session_id: z.string().nullable(),
  params: z.unknown(),
  spec: z.unknown(),
  envelope: z.unknown(),
  zone: z.string(),
  size: z.string(),
  pinned: z.boolean(),
  locked: z.boolean(),
  state: z.string(),
  turn: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
  seq: z.union([z.number(), z.string()]),
  /** V2 column (20261204000500); absent on rows read before it exists. Deprecated (2026-12-13). */
  visibility: z.string().nullable().optional(),
  /** Whose personal layer the module is on; null = the base. Absent before 20261213230000. */
  owner_user_id: z.string().nullable().optional(),
});
export type LiveModuleRow = z.infer<typeof liveModuleRowSchema>;

export const liveCanvasRowSchema = z.object({
  id: z.string(),
  brand_id: z.string(),
  name: z.string(),
  kind: z.string(),
  locked: z.boolean(),
  module_ids: z.array(z.string()).nullable(),
  turn: z.number(),
  created_by: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  /** V2 column (20261204000500): the retired agency / client mark. Deprecated (2026-12-13). */
  visibility: z.string().nullable().optional(),
  /** Who sees the board (`private` / `account`). Absent before 20261213230000: `account`. */
  board_visibility: z.string().nullable().optional(),
  /** When the board went to the Archivo. Absent before 20261214190000: never archived. */
  archived_at: z.string().nullable().optional(),
});
export type LiveCanvasRow = z.infer<typeof liveCanvasRowSchema>;

export const liveFactRowSchema = z.object({
  id: z.string(),
  brand_id: z.string(),
  text: z.string(),
  category: z.string(),
  source: z.string(),
  question_key: z.string().nullable(),
  archived: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type LiveFactRow = z.infer<typeof liveFactRowSchema>;

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: z.ZodError): { ok: false; error: string } => ({
  ok: false,
  error: error.message,
});

export function liveModuleFromRow(raw: unknown): Parsed<LiveModule> {
  const row = liveModuleRowSchema.safeParse(raw);
  if (!row.success) return fail(row.error);
  const r = row.data;
  const parsed = liveModuleSchema.safeParse({
    id: r.id,
    brandId: r.brand_id,
    canvasId: r.canvas_id,
    type: r.type,
    archetype: r.archetype,
    title: r.title,
    reason: r.reason,
    origin: r.origin,
    sessionRef:
      r.session_agent && r.session_id ? { agent: r.session_agent, sessionId: r.session_id } : null,
    params: r.params ?? {},
    spec: r.spec,
    envelope: r.envelope,
    zone: r.zone,
    size: r.size,
    pinned: r.pinned,
    locked: r.locked,
    state: r.state,
    turn: r.turn,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    seq: Number(r.seq),
    ...(r.visibility ? { visibility: r.visibility } : {}),
    layer: r.owner_user_id ? 'personal' : 'base',
    ownerUserId: r.owner_user_id ?? null,
  });
  return parsed.success ? { ok: true, value: parsed.data } : fail(parsed.error);
}

/** The columns a store writes for a module (seq, created_at, updated_at are the database's). */
export function liveModuleToRow(
  module: Omit<LiveModule, 'seq' | 'createdAt' | 'updatedAt' | 'layer'>,
) {
  return {
    id: module.id,
    brand_id: module.brandId,
    canvas_id: module.canvasId,
    type: module.type,
    archetype: module.archetype,
    title: module.title,
    reason: module.reason,
    origin: module.origin,
    session_agent: module.sessionRef?.agent ?? null,
    session_id: module.sessionRef?.sessionId ?? null,
    params: module.params,
    spec: module.spec,
    envelope: module.envelope,
    zone: module.zone,
    size: module.size,
    pinned: module.pinned,
    locked: module.locked,
    state: module.state,
    turn: module.turn,
    // Written only when set, so a store that predates the V2 column keeps writing the same row.
    ...(module.visibility ? { visibility: module.visibility } : {}),
    // Only a personal module names its owner: a base row is written as it always was, so a table
    // without the column (before 20261213230000) still takes every base write.
    ...(module.ownerUserId ? { owner_user_id: module.ownerUserId } : {}),
  };
}

/**
 * A canvas row as a reader sees it. `readerId` stamps `mine` (the reader made it); without one
 * (a broadcast parsed before the reader is known) `mine` is false.
 */
export function liveCanvasFromRow(raw: unknown, readerId?: string): Parsed<LiveCanvas> {
  const row = liveCanvasRowSchema.safeParse(raw);
  if (!row.success) return fail(row.error);
  const r = row.data;
  const parsed = liveCanvasSchema.safeParse({
    id: r.id,
    brandId: r.brand_id,
    name: r.name,
    kind: r.kind,
    locked: r.locked,
    moduleIds: r.module_ids ?? [],
    turn: r.turn,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    ...(r.visibility ? { visibility: r.visibility } : {}),
    boardVisibility: r.board_visibility ?? 'account',
    mine: readerId !== undefined && r.created_by === readerId,
    archivedAt: r.archived_at ?? null,
  });
  return parsed.success ? { ok: true, value: parsed.data } : fail(parsed.error);
}

/**
 * Whether a reader may see a module row that reached them (a `live:<brand>` broadcast carries
 * every row of the brand): the base always, a personal module only its owner.
 */
export function liveModuleRowVisibleTo(raw: unknown, readerId: string): boolean {
  const owner = (raw as { owner_user_id?: unknown } | null)?.owner_user_id;
  return owner === null || owner === undefined || owner === readerId;
}

export function learnedFactFromRow(raw: unknown): Parsed<LearnedFact> {
  const row = liveFactRowSchema.safeParse(raw);
  if (!row.success) return fail(row.error);
  const r = row.data;
  const parsed = learnedFactSchema.safeParse({
    id: r.id,
    brandId: r.brand_id,
    text: r.text,
    category: r.category,
    source: r.source,
    questionKey: r.question_key,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    archived: r.archived,
  });
  return parsed.success ? { ok: true, value: parsed.data } : fail(parsed.error);
}
