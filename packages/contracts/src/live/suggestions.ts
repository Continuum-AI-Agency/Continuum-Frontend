// Continuum Live — stage 6 "Proactividad con aprobación" (Jaina's canvas suggestions) and stage 7
// "Enlace para el cliente" (the client share link). Byte-identical in both contracts copies.
//
// Suggestions: each morning Jaina reads the brand's Now canvas and suggests at most three changes
// (place a module that explains a move, read a module over another window, write what was found
// into a module's reason). The person accepts (the change is applied as their own op) or dismisses
// (the same reason is never suggested again). Texts arrive in the reader's language.
//
//   GET  /api/live/suggestions?brandId=&locale=        → LiveCanvasSuggestionsResponse   (member)
//   POST /api/live/suggestions/:id/accept  {brandId}   → LiveCanvasSuggestionAcceptResponse (operator)
//   POST /api/live/suggestions/:id/dismiss {brandId}   → LiveCanvasSuggestionDecisionResponse (operator)
//
// Client links: a canvas shared read-only, without an account, with an expiry (30 days unless
// asked, at most 90) and revocable. A client link is a `client` snapshot (share.ts): it carries
// only client-marked, client-safe modules — no actions, no internal costs, no team notes — and is
// opened through the public snapshot read (LIVE_HTTP_PATHS.snapshotPublic, no auth).
//
//   POST   /api/live/client-links  LiveClientLinkCreateRequest  → LiveSnapshotResponse   (operator)
//   GET    /api/live/client-links?brandId=&canvasId=            → LiveClientLinksResponse (operator)
//   DELETE /api/live/client-links/:id?brandId=  (revoke)        → LiveSnapshotResponse   (operator)

import { z } from 'zod';
import { liveSwitchableRangeSchema } from './catalog';
import { liveOpsResponseSchema } from './http';
import { liveParamsSchema } from './module';
import { liveSnapshotSchema } from './share';

export const LIVE_SUGGESTIONS_HTTP_PATHS = {
  list: '/api/live/suggestions',
  accept: '/api/live/suggestions/:id/accept',
  dismiss: '/api/live/suggestions/:id/dismiss',
} as const;

export const LIVE_CLIENT_LINK_HTTP_PATHS = {
  links: '/api/live/client-links',
  link: '/api/live/client-links/:id',
} as const;

const brandIdSchema = z.string().uuid();

// ── suggestions ──────────────────────────────────────────────────────────────────────────────

export const liveCanvasSuggestionKindSchema = z.enum(['add_module', 'change_window', 'annotate']);
export type LiveCanvasSuggestionKind = z.infer<typeof liveCanvasSuggestionKindSchema>;

export const liveCanvasSuggestionStatusSchema = z.enum(['suggested', 'accepted', 'dismissed']);
export type LiveCanvasSuggestionStatus = z.infer<typeof liveCanvasSuggestionStatusSchema>;

/** What found it: an out-of-normal point, a sustained move, a goal off track, too little history. */
export const liveCanvasSuggestionSignalSchema = z.enum([
  'anomaly',
  'level_shift',
  'goal_at_risk',
  'short_history',
]);
export type LiveCanvasSuggestionSignal = z.infer<typeof liveCanvasSuggestionSignalSchema>;

/** A figure the suggestion stands on: which module, which figure, which point. */
export const liveCanvasSuggestionEvidenceSchema = z.object({
  moduleId: z.string().min(1),
  type: z.string().min(1),
  /** The figure's label as the module draws it ("CPA", "Costo por resultado"). */
  figure: z.string(),
  /** The point's `t` on a timeseries; absent for a headline figure. */
  t: z.string().optional(),
  value: z.number(),
  /** What it is read against: the usual level, or the target. */
  against: z.number().optional(),
  /** The series key on a multi-line chart. */
  series: z.string().optional(),
});
export type LiveCanvasSuggestionEvidence = z.infer<typeof liveCanvasSuggestionEvidenceSchema>;

/** A suggestion as the web reads it: its texts already in the reader's language. */
export const liveCanvasSuggestionSchema = z.object({
  id: z.string().uuid(),
  canvasId: z.string().uuid(),
  kind: liveCanvasSuggestionKindSchema,
  status: liveCanvasSuggestionStatusSchema,
  signal: liveCanvasSuggestionSignalSchema,
  /** The module it acts on (change_window, annotate) or was found on (add_module). */
  moduleId: z.string().min(1),
  /** The catalog type to place (add_module) or the type of `moduleId`. */
  type: z.string().min(1),
  /** Why, in one sentence ("El CPA de Promo subió 40% desde el martes"). */
  reason: z.string().min(1),
  /** add_module: the params of the module to place. */
  params: liveParamsSchema.optional(),
  /** change_window: the window to switch to. */
  range: liveSwitchableRangeSchema.optional(),
  /** annotate: the sentence an accept writes into the module's reason. */
  note: z.string().optional(),
  evidence: z.array(liveCanvasSuggestionEvidenceSchema),
  createdAt: z.string(),
  decidedAt: z.string().nullable(),
});
export type LiveCanvasSuggestion = z.infer<typeof liveCanvasSuggestionSchema>;

/** GET LIVE_SUGGESTIONS_HTTP_PATHS.list — the brand's open suggestions, newest first. */
export const liveCanvasSuggestionsResponseSchema = z.object({
  suggestions: z.array(liveCanvasSuggestionSchema),
});
export type LiveCanvasSuggestionsResponse = z.infer<typeof liveCanvasSuggestionsResponseSchema>;

/** POST accept / dismiss body. */
export const liveCanvasSuggestionDecisionRequestSchema = z.object({ brandId: brandIdSchema });
export type LiveCanvasSuggestionDecisionRequest = z.infer<
  typeof liveCanvasSuggestionDecisionRequestSchema
>;

export const liveCanvasSuggestionDecisionResponseSchema = z.object({
  suggestion: liveCanvasSuggestionSchema,
});
export type LiveCanvasSuggestionDecisionResponse = z.infer<
  typeof liveCanvasSuggestionDecisionResponseSchema
>;

/** POST accept: the decided suggestion and the modules its op wrote. */
export const liveCanvasSuggestionAcceptResponseSchema =
  liveCanvasSuggestionDecisionResponseSchema.extend({
    modules: liveOpsResponseSchema.shape.modules,
  });
export type LiveCanvasSuggestionAcceptResponse = z.infer<
  typeof liveCanvasSuggestionAcceptResponseSchema
>;

/** Fills `:id` in a suggestions path. */
export function liveSuggestionPath(
  name: Exclude<keyof typeof LIVE_SUGGESTIONS_HTTP_PATHS, 'list'>,
  id: string,
): string {
  return LIVE_SUGGESTIONS_HTTP_PATHS[name].replace(':id', encodeURIComponent(id));
}

// ── client links ─────────────────────────────────────────────────────────────────────────────

/** A client link lasts this long unless asked otherwise. */
export const LIVE_CLIENT_LINK_DEFAULT_DAYS = 30;
/** And never longer than this. */
export const LIVE_CLIENT_LINK_MAX_DAYS = 90;

export const liveClientLinkCreateRequestSchema = z.object({
  brandId: brandIdSchema,
  canvasId: z.string().uuid(),
  /** 1–90 days; omitted = LIVE_CLIENT_LINK_DEFAULT_DAYS. A client link always expires. */
  expiresInDays: z.number().int().min(1).max(LIVE_CLIENT_LINK_MAX_DAYS).optional(),
});
export type LiveClientLinkCreateRequest = z.infer<typeof liveClientLinkCreateRequestSchema>;

export const liveClientLinkStatusSchema = z.enum(['active', 'expired', 'revoked']);
export type LiveClientLinkStatus = z.infer<typeof liveClientLinkStatusSchema>;

export const liveClientLinkSchema = z.object({
  snapshot: liveSnapshotSchema,
  /** The Frontend path that opens it read-only: `/live-share/<token>`. */
  sharePath: z.string().min(1),
  status: liveClientLinkStatusSchema,
});
export type LiveClientLink = z.infer<typeof liveClientLinkSchema>;

/** GET LIVE_CLIENT_LINK_HTTP_PATHS.links — the brand's client links (one canvas's with canvasId). */
export const liveClientLinksResponseSchema = z.object({ links: z.array(liveClientLinkSchema) });
export type LiveClientLinksResponse = z.infer<typeof liveClientLinksResponseSchema>;

/** Whether a client link still opens at `now`. */
export function liveClientLinkStatus(
  snapshot: Pick<z.infer<typeof liveSnapshotSchema>, 'revoked' | 'expiresAt'>,
  now: Date,
): LiveClientLinkStatus {
  if (snapshot.revoked) return 'revoked';
  if (snapshot.expiresAt && Date.parse(snapshot.expiresAt) <= now.getTime()) return 'expired';
  return 'active';
}
