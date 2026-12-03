// Continuum Live — database rows ↔ contract objects.
//
// The Backend store reads these rows through PostgREST and the Frontend receives them on the
// `live:<brandId>` broadcast, both as snake_case. One mapping, used by both sides, so a column
// rename cannot drift between them. Rows are untrusted JSON: parse, never cast.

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
  /** V2 column (20261204000500); absent on rows read before it exists. */
  visibility: z.string().nullable().optional(),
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
  /** V2 column (20261204000500); absent on rows read before it exists. */
  visibility: z.string().nullable().optional(),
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
  });
  return parsed.success ? { ok: true, value: parsed.data } : fail(parsed.error);
}

/** The columns a store writes for a module (seq, created_at, updated_at are the database's). */
export function liveModuleToRow(module: Omit<LiveModule, 'seq' | 'createdAt' | 'updatedAt'>) {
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
  };
}

export function liveCanvasFromRow(raw: unknown): Parsed<LiveCanvas> {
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
  });
  return parsed.success ? { ok: true, value: parsed.data } : fail(parsed.error);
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
