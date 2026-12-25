// Continuum Live catalog — lane X (V2): what Continuum knows about the brand (F32), the cases V2
// adds to the one-suggestion-per-module rule (F04 complete) and the funnel through to the sale
// (F37). Owned by lane X. Mappers: Continuum-Backend/App/live/knowledge and App/live/funnel.
//
// The knowledge map is a set of cards (voice, audience, persona, PMF, margin, sales channels,
// documents, and the automatic audience reads). Every item on a card names its source and the date
// it is true as of, and carries its OWN expiry: a margin goes stale long before a brand voice does.
// A stale item asks to be confirmed ("¿el margen sigue en 35%?"). Editing an item ("no es 150, es
// 100") saves a learned fact (public.live_facts, the V1 store) and answers which modules on Now
// read that knowledge, so they are refreshed and highlighted.
//
//   GET  /api/live/knowledge?brandId=&locale=          → LiveKnowledgeMapResponse
//   POST /api/live/knowledge/edit     LiveKnowledgeEditRequest    → LiveKnowledgeEditResponse
//   POST /api/live/knowledge/confirm  LiveKnowledgeConfirmRequest → LiveKnowledgeEditResponse
//
// Offline sales (CSV upload, or a brand's synced sales sheet) use LIVE_HTTP_PATHS.offlineSales
// and offline.ts.

import { z } from 'zod';
import { liveFigureSchema } from '../archetypes';
import { type LiveCatalogEntry, liveLocalizedSchema } from '../catalog';
import { learnedFactSchema } from '../facts';
import { liveParamsSchema } from '../module';

export const LIVE_KNOWLEDGE_PATHS = {
  /**
   * GET ?brandId=&locale=[&wait=ms] → LiveKnowledgeMapResponse. With `wait`, the map answers once
   * the fast sources are in and the slow ones had `wait` ms; those still reading are in `reading`.
   */
  map: '/api/live/knowledge',
  edit: '/api/live/knowledge/edit',
  confirm: '/api/live/knowledge/confirm',
} as const;

// ── the map ──────────────────────────────────────────────────────────────────────────────────

export const liveKnowledgeCardKeySchema = z.enum([
  'voice',
  'audience',
  'persona',
  'pmf',
  'margin',
  'sales_channels',
  'documents',
  'auto_analysis',
]);
export type LiveKnowledgeCardKey = z.infer<typeof liveKnowledgeCardKeySchema>;
export const LIVE_KNOWLEDGE_CARD_KEYS: readonly LiveKnowledgeCardKey[] =
  liveKnowledgeCardKeySchema.options;

/** Where an item was read from. `ref` names the row or field (`brand_profiles.brand_voice.tone`). */
export const liveKnowledgeSourceKindSchema = z.enum([
  'brand_profile',
  'brand_intelligence',
  'audience_persona',
  'learned_fact',
  'brand_document',
  'portfolio',
  'offline_sales',
  'platform_read',
]);
export type LiveKnowledgeSourceKind = z.infer<typeof liveKnowledgeSourceKindSchema>;

export const liveKnowledgeSourceSchema = z.object({
  kind: liveKnowledgeSourceKindSchema,
  /** Table, RPC or catalog type the item was read from. */
  from: z.string().min(1),
  ref: z.string().min(1),
  label: liveLocalizedSchema,
});
export type LiveKnowledgeSource = z.infer<typeof liveKnowledgeSourceSchema>;

/**
 * fresh    — within its own expiry.
 * expiring — in the last fifth of its expiry: still used, about to ask.
 * stale    — past its expiry: used with a confirmation prompt until someone confirms or edits it.
 * missing  — Continuum has nothing for it; editing it saves the first value.
 */
export const liveKnowledgeStatusSchema = z.enum(['fresh', 'expiring', 'stale', 'missing']);
export type LiveKnowledgeStatus = z.infer<typeof liveKnowledgeStatusSchema>;

export const liveKnowledgeItemSchema = z.object({
  /** Stable key, `<card>.<field>` (`margin.sale_margin`, `voice.tone`). */
  key: z.string().regex(/^[a-z_]+\.[a-z0-9_]+$/),
  card: liveKnowledgeCardKeySchema,
  label: liveLocalizedSchema,
  /** What Continuum holds, as one sentence; null when missing. */
  value: z.string().max(4000).nullable(),
  /** A figure when the value is one (a margin, a share of the audience). */
  figure: liveFigureSchema.optional(),
  source: liveKnowledgeSourceSchema.nullable(),
  /** ISO datetime the value is true as of (the read, the edit or the last confirmation). */
  asOf: z.string().nullable(),
  /** This item's own expiry, in days. */
  expiresAfterDays: z.number().int().positive(),
  expiresAt: z.string().nullable(),
  status: liveKnowledgeStatusSchema,
  /** Asked when the item is stale ("¿el margen sigue en 35%?"). */
  confirmPrompt: liveLocalizedSchema.nullable(),
  /** False for automatic reads (they refresh themselves); true for what a person can correct. */
  editable: z.boolean(),
  /** The learned fact that holds the item, when it is one. */
  factId: z.string().uuid().nullable(),
});
export type LiveKnowledgeItem = z.infer<typeof liveKnowledgeItemSchema>;

export const liveKnowledgeCardSchema = z.object({
  key: liveKnowledgeCardKeySchema,
  title: liveLocalizedSchema,
  items: z.array(liveKnowledgeItemSchema),
  /** The worst status of its items (missing < stale < expiring < fresh). */
  status: liveKnowledgeStatusSchema,
  /** Catalog types whose reading changes when this card changes (the recompute set). */
  dependents: z.array(z.string().min(1)),
});
export type LiveKnowledgeCard = z.infer<typeof liveKnowledgeCardSchema>;

export const liveKnowledgeMapSchema = z.object({
  brandId: z.string().uuid(),
  readAt: z.string(),
  cards: z.array(liveKnowledgeCardSchema).length(LIVE_KNOWLEDGE_CARD_KEYS.length),
  /** Sources that could not be read: their items are absent, never "missing". */
  unread: z.array(z.string()),
  /**
   * Slow sources still reading when the map answered (asked with `wait`): their items are absent,
   * never "missing", and asking again joins the same reads, so they land one by one.
   */
  reading: z.array(z.string()).optional(),
});
export type LiveKnowledgeMap = z.infer<typeof liveKnowledgeMapSchema>;

export const liveKnowledgeMapResponseSchema = z.object({ map: liveKnowledgeMapSchema });
export type LiveKnowledgeMapResponse = z.infer<typeof liveKnowledgeMapResponseSchema>;

// ── edit and confirm ─────────────────────────────────────────────────────────────────────────

/** POST LIVE_KNOWLEDGE_PATHS.edit — "no es 150, es 100". Flat. */
export const liveKnowledgeEditRequestSchema = z.object({
  brandId: z.string().uuid(),
  key: z.string().regex(/^[a-z_]+\.[a-z0-9_]+$/),
  value: z.string().trim().min(1).max(2000),
  locale: z.enum(['es', 'en']).optional(),
});
export type LiveKnowledgeEditRequest = z.infer<typeof liveKnowledgeEditRequestSchema>;

/** POST LIVE_KNOWLEDGE_PATHS.confirm — "sí, sigue en 35%": the value stands, its date moves. */
export const liveKnowledgeConfirmRequestSchema = z.object({
  brandId: z.string().uuid(),
  key: z.string().regex(/^[a-z_]+\.[a-z0-9_]+$/),
  locale: z.enum(['es', 'en']).optional(),
});
export type LiveKnowledgeConfirmRequest = z.infer<typeof liveKnowledgeConfirmRequestSchema>;

/** A module on Now that reads the changed knowledge, and whether its re-read was started. */
export const liveKnowledgeDependentSchema = z.object({
  moduleId: z.string().min(1),
  type: z.string().min(1),
  refreshed: z.boolean(),
});
export type LiveKnowledgeDependent = z.infer<typeof liveKnowledgeDependentSchema>;

export const liveKnowledgeEditResponseSchema = z.object({
  item: liveKnowledgeItemSchema,
  fact: learnedFactSchema,
  /** The modules to recompute and highlight. Empty when nothing on Now reads this card. */
  dependents: z.array(liveKnowledgeDependentSchema),
});
export type LiveKnowledgeEditResponse = z.infer<typeof liveKnowledgeEditResponseSchema>;

/** DELETE LIVE_HTTP_PATHS.offlineSales ?brandId=&filename= — takes an upload's rows back out. */
export const liveOfflineSalesDeleteResponseSchema = z.object({
  deleted: z.number().int().nonnegative(),
});
export type LiveOfflineSalesDeleteResponse = z.infer<typeof liveOfflineSalesDeleteResponseSchema>;

/** The learned-fact question key an item is saved under (one live fact per item). */
export const knowledgeFactQuestionKey = (itemKey: string): string => `knowledge:${itemKey}`;

// ── F04 complete: the cases V2 adds ──────────────────────────────────────────────────────────

/**
 * distorted_range    the module's dates include a local date or a brand event (Buen Fin, a
 *                    holiday) or an ad set younger than LIVE_YOUNG_ENTITY_DAYS: the window is not
 *                    a normal one.
 * small_sample       the result the module reads counts fewer than LIVE_SMALL_SAMPLE_MIN events.
 * missing_connection the module reads revenue and the brand has no revenue source (no GA4
 *                    property, no sales source, no offline sales with revenue): only leads.
 */
export const liveContextSuggestionCaseSchema = z.enum([
  'distorted_range',
  'small_sample',
  'missing_connection',
]);
export type LiveContextSuggestionCase = z.infer<typeof liveContextSuggestionCaseSchema>;

/** Source kinds these cases cite, on top of V1's (`integration`, `results_by_kind`, …). */
export const liveContextSuggestionSourceKindSchema = z.enum([
  'local_date',
  'live_event',
  'entity_age',
  'results_by_kind',
  'integration',
]);
export type LiveContextSuggestionSourceKind = z.infer<typeof liveContextSuggestionSourceKindSchema>;

/** Fewer results than this in the module's window is a small sample. */
export const LIVE_SMALL_SAMPLE_MIN = 10;
/** An ad set younger than this many days distorts the window it runs in. */
export const LIVE_YOUNG_ENTITY_DAYS = 3;

export const liveContextSuggestionSchema = z.object({
  moduleId: z.string().min(1),
  case: liveContextSuggestionCaseSchema,
  reason: liveLocalizedSchema,
  apply: z.object({
    type: z.string().min(1).optional(),
    params: liveParamsSchema,
    question: liveLocalizedSchema,
  }),
  source: z.object({
    kind: liveContextSuggestionSourceKindSchema,
    from: z.string().min(1),
    ref: z.string().min(1),
    asOf: z.string().optional(),
  }),
});
export type LiveContextSuggestion = z.infer<typeof liveContextSuggestionSchema>;

// ── catalog ──────────────────────────────────────────────────────────────────────────────────

export const LIVE_KNOWLEDGE_MAP_TYPE = 'context-knowledge-map';
export const LIVE_FUNNEL_TO_SALE_TYPE = 'funnel-to-sale';

export const LIVE_KNOWLEDGE_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: LIVE_KNOWLEDGE_MAP_TYPE,
    product: 'context',
    archetype: 'board',
    title: { es: 'Lo que sabe Continuum', en: 'What Continuum knows' },
    question: {
      es: '¿Qué sabe Continuum de la marca y qué está por vencer?',
      en: 'What does Continuum know about the brand, and what is about to expire?',
    },
    size: 'XL',
    kind: 'context',
    source: { surface: 'http', endpoint: LIVE_KNOWLEDGE_PATHS.map },
    params: [],
  },
  {
    type: LIVE_FUNNEL_TO_SALE_TYPE,
    product: 'performance',
    archetype: 'funnel',
    title: { es: 'Del anuncio a la venta', en: 'From ad to sale' },
    question: {
      es: '¿Dónde se pierde la gente entre el anuncio, el lead, la cita y la venta?',
      en: 'Where do people drop between the ad, the lead, the appointment and the sale?',
    },
    size: 'L',
    kind: 'read',
    source: { surface: 'http', endpoint: '/api/live/offline-sales' },
    params: ['adAccountId', 'range'],
    requires: { integration: 'meta_ads' },
  },
];
