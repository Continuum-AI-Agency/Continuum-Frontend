// Continuum Live V3 — lane remake: F28 Rehacer con un gesto. HTTP shapes and payloads for this lane (owned by the lane).
//
// "Arrastrar un post o reel de referencia a Live y recibir la versión de la marca, con la misma
// estructura y palabras propias. Usa créditos: mostrar el costo antes (billing_status). La pieza
// nueva llega como borrador, nunca se publica sin pasar por la bandeja."
//
// The gesture is three steps, each a route on the Backend (paths below):
//   1. inspect      POST a public Instagram post or reel link (or a Library item) → an inspection id.
//                   Reading it takes a while (the post is fetched and described), so the answer is
//                   `running` and the Frontend polls.
//   2. inspection   GET the inspection: `running`, or `ready` with the reference's STRUCTURE (the
//                   beats and the facts, as Live modules the existing archetype renderers draw), the
//                   engine that remakes it for the brand, and the COST — the credits the remake
//                   bills (the figure content_reference's own preview returns) next to the brand's
//                   balance from billing_status — or `failed` with the reason.
//   3. confirm      POST the inspection id and the credits the person saw. The Backend refuses when
//                   the figure moved, re-reads billing_status, and only then runs the draft call.
//                   The piece arrives as an unpublished draft (a headless run, a Library still or an
//                   organic draft); publishing it is a separate proposed Action in the inbox.
//
// The plan the engine produced never travels to the browser and back: the Backend holds it under the
// inspection id, so a confirm can only run the plan that was shown. Nothing here is a model output
// the Frontend has to trust: every figure is a LiveFigure and every sentence is already in the
// reader's language.

import { z } from 'zod';
import { ArchetypeDataSchemas, liveArchetypeSchema } from './archetypes';
import { liveLocaleSchema } from './catalog';
import { liveEnvelopeSchema, liveReasonCodeSchema } from './envelope';

// ── HTTP paths ──────────────────────────────────────────────────────────────────────────────────

export const LIVE_REMAKE_HTTP_PATHS = {
  /** POST RemakeInspectRequest → RemakeInspectionResponse (status `running`, or `ready` when held). */
  inspect: '/api/live/remake/inspect',
  /** GET ?brandId=&inspectionId=&locale= → RemakeInspectionResponse. */
  inspection: '/api/live/remake/inspection',
  /** POST RemakeConfirmRequest → RemakeConfirmResponse (spends credits; only after the cost dialog). */
  confirm: '/api/live/remake/confirm',
} as const;
export type LiveRemakeHttpPathName = keyof typeof LIVE_REMAKE_HTTP_PATHS;

/** How long a read reference is held: the engine's confirm token lives 30 minutes, the hold ends before it. */
export const LIVE_REMAKE_HOLD_MS = 25 * 60_000;
export const LIVE_REMAKE_URL_MAX = 500;

// ── Requests ────────────────────────────────────────────────────────────────────────────────────

/** Exactly one source: a dropped link, or an item already in the brand's Library. */
export const remakeInspectRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    /** A public Instagram post or reel link (https://www.instagram.com/p|reel|reels/<code>/). */
    url: z.string().trim().min(1).max(LIVE_REMAKE_URL_MAX).optional(),
    /** A saved reference post in the brand's Library (media.assets id). */
    libraryAssetId: z.string().uuid().optional(),
    locale: liveLocaleSchema.optional(),
  })
  .refine((value) => (value.url === undefined) !== (value.libraryAssetId === undefined), {
    message: 'send either url or libraryAssetId, not both and not neither',
  });
export type RemakeInspectRequest = z.infer<typeof remakeInspectRequestSchema>;

export const remakeInspectionQuerySchema = z.object({
  brandId: z.string().uuid(),
  inspectionId: z.string().uuid(),
  locale: liveLocaleSchema.optional(),
});
export type RemakeInspectionQuery = z.infer<typeof remakeInspectionQuerySchema>;

export const remakeConfirmRequestSchema = z.object({
  brandId: z.string().uuid(),
  inspectionId: z.string().uuid(),
  /** The credits the cost dialog showed. The Backend refuses (409 cost_changed) when it moved. */
  acknowledgedCredits: z.number().int().nonnegative(),
  locale: liveLocaleSchema.optional(),
});
export type RemakeConfirmRequest = z.infer<typeof remakeConfirmRequestSchema>;

// ── The structure ───────────────────────────────────────────────────────────────────────────────

/** Which engine remakes the reference (content_reference's plan). */
export const remakeEngineSchema = z.enum([
  'footage_edit',
  'headless_guided',
  'typeset_stills',
  'organic_draft',
]);
export type RemakeEngine = z.infer<typeof remakeEngineSchema>;

/** What the new piece is when it arrives (never published). */
export const remakeDraftKindSchema = z.enum([
  'headless_run',
  'library_still',
  'organic_draft',
  'editor_project',
]);
export type RemakeDraftKind = z.infer<typeof remakeDraftKindSchema>;

/** A module drawn by the existing archetype renderers; display only, never stored on a canvas. */
export const remakeModuleSchema = z
  .object({
    /** `remake-beats` (the beat-by-beat structure) or `remake-facts` (hook, format, pacing, CTA). */
    type: z.enum(['remake-beats', 'remake-facts']),
    archetype: liveArchetypeSchema,
    title: z.string().min(1),
    envelope: liveEnvelopeSchema,
  })
  .superRefine((module, ctx) => {
    if (module.envelope.status !== 'ready') return;
    const parsed = ArchetypeDataSchemas[module.archetype].safeParse(module.envelope.data);
    if (!parsed.success)
      ctx.addIssue({
        code: 'custom',
        path: ['envelope', 'data'],
        message: `data does not match the ${module.archetype} archetype`,
      });
  });
export type RemakeModule = z.infer<typeof remakeModuleSchema>;

export const remakeReferenceSchema = z.object({
  /** The normalized public link. */
  url: z.string().url(),
  /** The account that published it, as the reference read named it. */
  account: z.string().min(1),
  kind: z.enum(['post', 'reel', 'carousel']),
  /** True when the post was already in the brand's Library or tracked posts (nothing new saved). */
  reused: z.boolean(),
});
export type RemakeReference = z.infer<typeof remakeReferenceSchema>;

// ── The cost ────────────────────────────────────────────────────────────────────────────────────

/**
 * What the remake bills, shown before anything runs. `credits` is the figure content_reference's
 * own preview returned (estimated_billed_usd × 100); `balance` is billing_status.credits_available
 * read at the same moment. `credits` null means the cost could not be read, and `reason` says why
 * (the plan lacks the product, the brand is not subscribed): the confirm is then not offered.
 */
export const remakeCostSchema = z.object({
  credits: z.number().int().nonnegative().nullable(),
  /** credits ÷ 100 (1 credit = $0.01). */
  usd: z.number().nonnegative().nullable(),
  /** False for an engine that bills nothing (a text-only still, a planner draft). */
  spends: z.boolean(),
  /** billing_status.credits_available; null when the brand has no metered balance. */
  balance: z.number().int().nullable(),
  /** billing_status.unmetered: contract and internal brands are never metered or blocked. */
  unmetered: z.boolean(),
  billingLive: z.boolean(),
  planCode: z.string(),
  /** Whether the balance holds the cost; null when either is unknown. */
  affordable: z.boolean().nullable(),
  reason: z.string().optional(),
});
export type RemakeCost = z.infer<typeof remakeCostSchema>;

/** The exact call a confirm runs, shown in the dialog and asserted by the bench. */
export const remakeDraftCallSchema = z.object({
  tool: z.literal('content_reference'),
  action: z.literal('recreate'),
  mode: z.literal('confirm'),
  engine: remakeEngineSchema,
  /** The billed dollars passed as `max_usd`; null for an engine that cannot spend. */
  maxUsd: z.number().positive().nullable(),
  /** What arrives: always an unpublished draft. */
  delivers: remakeDraftKindSchema,
});
export type RemakeDraftCall = z.infer<typeof remakeDraftCallSchema>;

// ── The inspection answer ───────────────────────────────────────────────────────────────────────

const inspectionBase = { inspectionId: z.string().uuid() };

export const remakeInspectionResponseSchema = z.discriminatedUnion('status', [
  z.object({
    ...inspectionBase,
    status: z.literal('running'),
    startedAt: z.string(),
  }),
  z.object({
    ...inspectionBase,
    status: z.literal('ready'),
    readyAt: z.string(),
    /** When the hold (and the confirm token bound to it) lapses; read the reference again after. */
    expiresAt: z.string(),
    reference: remakeReferenceSchema,
    modules: z.array(remakeModuleSchema).min(1),
    /** One sentence: why this engine remakes it. */
    why: z.string().min(1),
    engine: remakeEngineSchema,
    cost: remakeCostSchema,
    draft: remakeDraftCallSchema,
    /** Whether the confirm button works; `blocked` says why not (cost unread, balance short…). */
    canConfirm: z.boolean(),
    blocked: z.string().optional(),
  }),
  z.object({
    ...inspectionBase,
    status: z.literal('failed'),
    reasonCode: liveReasonCodeSchema,
    /** The refusal's own code (reference_url_invalid, reference_post_not_found, needs_product…). */
    code: z.string().min(1),
    reason: z.string().min(1),
  }),
]);
export type RemakeInspectionResponse = z.infer<typeof remakeInspectionResponseSchema>;

// ── The confirm answer ──────────────────────────────────────────────────────────────────────────

export const remakeConfirmResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('started'),
    inspectionId: z.string().uuid(),
    engine: remakeEngineSchema,
    /** Always false: the piece is a draft; publishing is a proposed Action in the inbox. */
    published: z.literal(false),
    draft: z.object({
      kind: remakeDraftKindSchema,
      /** The ids the engine returned (run ids, project id, draft id, asset id). */
      ids: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
      /** The job that carries the run, to follow with jobs_status. */
      jobId: z.string().optional(),
    }),
    /** What the person was billed at most, in credits (the figure they confirmed). */
    credits: z.number().int().nonnegative(),
    /** The inbox Action that carried the spend (its receipt names who approved it and the job). */
    actionId: z.string().uuid().optional(),
    /** One sentence for the reader: where the draft will appear. */
    message: z.string().min(1),
  }),
  z.object({
    status: z.literal('refused'),
    inspectionId: z.string().uuid(),
    code: z.string().min(1),
    reason: z.string().min(1),
  }),
]);
export type RemakeConfirmResponse = z.infer<typeof remakeConfirmResponseSchema>;
