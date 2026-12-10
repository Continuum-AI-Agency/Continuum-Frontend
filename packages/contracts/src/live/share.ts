// Continuum Live — sharing (V2: F39 presentation + snapshot, F40 agency/client view, F11 the
// explanation level).
//
// A snapshot freezes one canvas — its modules and their envelopes, as they read at `frozenAt` — so
// a client can open it read-only through an unguessable `token`, without an account. Rows live in
// `public.live_snapshots` (20261204000200_live_v2_snapshots.sql): brand members read them, only the
// Backend writes them, and the public read goes through the Backend by token (never PostgREST).
// A `client` snapshot carries only modules whose visibility is `client`; an `agency` one carries
// every module. The visibility and explain enums live in visibility.ts (a leaf, so module.ts and
// canvas.ts can use them too).

import { z } from 'zod';
import { liveCanvasSchema } from './canvas';
import { liveModuleSchema } from './module';
import { type LiveVisibility, liveExplainLevelSchema, liveVisibilitySchema } from './visibility';

/** URL-safe, at least 32 characters (the database default is 64 hex characters of two uuids). */
export const liveSnapshotTokenSchema = z
  .string()
  .min(32)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

export const liveSnapshotSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  canvasId: z.string().uuid(),
  /** The canvas name when it was frozen. */
  title: z.string().min(1).max(200),
  frozenAt: z.string(),
  visibility: liveVisibilitySchema,
  explain: liveExplainLevelSchema,
  token: liveSnapshotTokenSchema,
  /** After this instant the public link answers 410; absent = until revoked. */
  expiresAt: z.string().optional(),
  revoked: z.boolean(),
  createdBy: z.string().uuid().nullable(),
});
export type LiveSnapshot = z.infer<typeof liveSnapshotSchema>;

/** What a snapshot froze: the canvas and its modules exactly as they read. */
export const liveSnapshotPayloadSchema = z.object({
  canvas: liveCanvasSchema,
  modules: z.array(liveModuleSchema),
});
export type LiveSnapshotPayload = z.infer<typeof liveSnapshotPayloadSchema>;

// --- rows ------------------------------------------------------------------------------------

export const liveSnapshotRowSchema = z.object({
  id: z.string(),
  brand_id: z.string(),
  canvas_id: z.string(),
  title: z.string(),
  frozen_at: z.string(),
  visibility: z.string(),
  explain: z.string(),
  token: z.string(),
  expires_at: z.string().nullable(),
  revoked: z.boolean(),
  created_by: z.string().nullable(),
  payload: z.unknown(),
});
export type LiveSnapshotRow = z.infer<typeof liveSnapshotRowSchema>;

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export function liveSnapshotFromRow(
  raw: unknown,
): Parsed<{ snapshot: LiveSnapshot; payload: LiveSnapshotPayload }> {
  const row = liveSnapshotRowSchema.safeParse(raw);
  if (!row.success) return { ok: false, error: row.error.message };
  const r = row.data;
  const snapshot = liveSnapshotSchema.safeParse({
    id: r.id,
    brandId: r.brand_id,
    canvasId: r.canvas_id,
    title: r.title,
    frozenAt: r.frozen_at,
    visibility: r.visibility,
    explain: r.explain,
    token: r.token,
    ...(r.expires_at ? { expiresAt: r.expires_at } : {}),
    revoked: r.revoked,
    createdBy: r.created_by,
  });
  if (!snapshot.success) return { ok: false, error: snapshot.error.message };
  const payload = liveSnapshotPayloadSchema.safeParse(r.payload);
  if (!payload.success) return { ok: false, error: payload.error.message };
  return { ok: true, value: { snapshot: snapshot.data, payload: payload.data } };
}

/** The modules a snapshot of this visibility may carry (V1 modules without one count as agency). */
export function snapshotModulesFor<T extends { visibility?: LiveVisibility }>(
  modules: readonly T[],
  visibility: LiveVisibility,
): T[] {
  return visibility === 'agency'
    ? [...modules]
    : modules.filter((module) => (module.visibility ?? 'agency') === 'client');
}

// --- HTTP ------------------------------------------------------------------------------------

const brandIdSchema = z.string().uuid();

/** POST LIVE_HTTP_PATHS.snapshots — freeze a canvas. Flat (agent-safe). */
export const liveSnapshotCreateRequestSchema = z.object({
  brandId: brandIdSchema,
  canvasId: z.string().uuid(),
  visibility: liveVisibilitySchema,
  explain: liveExplainLevelSchema,
  /** 1–90 days; omit for a link that lasts until revoked. */
  expiresInDays: z.number().int().min(1).max(90).optional(),
});
export type LiveSnapshotCreateRequest = z.infer<typeof liveSnapshotCreateRequestSchema>;

export const liveSnapshotResponseSchema = z.object({
  snapshot: liveSnapshotSchema,
  /** The Frontend path that opens it read-only: `/live-share/<token>`. */
  sharePath: z.string().min(1),
});
export type LiveSnapshotResponse = z.infer<typeof liveSnapshotResponseSchema>;

/** GET LIVE_HTTP_PATHS.snapshots ?brandId= */
export const liveSnapshotsResponseSchema = z.object({ snapshots: z.array(liveSnapshotSchema) });
export type LiveSnapshotsResponse = z.infer<typeof liveSnapshotsResponseSchema>;

/** GET LIVE_HTTP_PATHS.snapshotPublic (`:id` = the token), no auth. The token never comes back. */
export const liveSnapshotPublicResponseSchema = z.object({
  snapshot: liveSnapshotSchema.omit({ token: true, createdBy: true, revoked: true }),
  brandName: z.string().min(1),
  payload: liveSnapshotPayloadSchema,
});
export type LiveSnapshotPublicResponse = z.infer<typeof liveSnapshotPublicResponseSchema>;

/** PATCH a module or canvas's visibility (F40). */
export const liveVisibilityUpdateRequestSchema = z.object({
  brandId: brandIdSchema,
  visibility: liveVisibilitySchema,
});
export type LiveVisibilityUpdateRequest = z.infer<typeof liveVisibilityUpdateRequestSchema>;

/** The public share route on the Frontend (outside the authenticated app). */
export function liveSharePath(token: string): string {
  return `/live-share/${encodeURIComponent(token)}`;
}
