// Continuum Live catalog — V2 lane C: creatives (F23 wall, F24 life bar, F25 retention, F29 upsell).
// Mappers: Continuum-Backend/App/live/creatives/mappers.ts — every entry here has one.
// Routes: Continuum-Backend/App/live/creatives/routes.ts (paths below, LIVE_CREATIVES_HTTP_PATHS).
//
// This file is the lane's whole contract, byte-identical in both contracts copies:
//   - the catalog entries (pure data, like every catalog/<product>.ts file);
//   - the HTTP shapes the Frontend's creative wall, piece sheet, life bar, retention curve and
//     upsell card read from the Backend.
//
// Every figure is a LiveFigure from a real read: the wall reads the brand's ACTIVE Meta ads live
// from the Graph (each ad with its last-7-days insights, plus its daily series for the last 14
// days), never a stored guess. Performance is judged against the account's own average across the
// same wall; the life bar falls with frequency and with the drop of CTR (or hook rate, for a video)
// against the week before. In the red zone the suggested Action is the Optimizer's own renewal
// recommendation for that ad set (creative_refresh / audience_expand): sending it files that
// recommendation in the inbox, and approving it there opens the Optimizer's renewal task. Live never
// invents a recommendation the Optimizer did not make; when there is none the piece says so.
//
// F29: when the person asks for something the brand's plan does not include, the module shows a
// locked card with the plan's real name and price (billing.plan_definitions) and the button that
// activates it. The blurred area is a generic placeholder of the module's shape, never hidden real
// output.

import { z } from 'zod';
import { liveInboxActionSchema } from '../actions';
import {
  liveArchetypeSchema,
  liveEntitySchema,
  liveFigureSchema,
  liveToneSchema,
  retentionDataSchema,
} from '../archetypes';
import type { LiveCatalogEntry, LiveLocalized } from '../catalog';
import { liveReasonCodeSchema, liveSourceSchema } from '../envelope';

const t = (es: string, en: string): LiveLocalized => ({ es, en });

// ── HTTP paths ──────────────────────────────────────────────────────────────────────────────────

export const LIVE_CREATIVES_HTTP_PATHS = {
  /** GET ?brandId=&colorBy=&cursor=&limit= → CreativeWallResponse (one page of the wall). */
  wall: '/api/live/creatives/wall',
  canvasSource: '/api/live/creatives/canvas-source',
  /** GET ?brandId=&adId= → CreativeMediaResponse (the playable video for a hover). */
  media: '/api/live/creatives/media',
  /** GET ?brandId=&adId= → CreativeRetentionResponse (F25). */
  retention: '/api/live/creatives/retention',
  /** POST CreativeRenewalRequest → CreativeRenewalResponse (F24: the red zone's Action). */
  renewal: '/api/live/creatives/renewal',
  /** GET ?brandId=&type= → CreativeUpsellResponse (F29). */
  upsell: '/api/live/creatives/upsell',
} as const;
export type LiveCreativesHttpPathName = keyof typeof LIVE_CREATIVES_HTTP_PATHS;

/** At most this many pieces on a wall (acceptance: "hasta 100 piezas"). */
export const CREATIVE_WALL_MAX_PIECES = 100;
/** A page of the wall; the Frontend asks for the next one while the first is already drawn. */
export const CREATIVE_WALL_PAGE_SIZE = 24;

// ── Wall (F23) ──────────────────────────────────────────────────────────────────────────────────

/** What the border colour judges: cost per result, or hook rate (3-second plays / impressions). */
export const creativeColorBySchema = z.enum(['cpa', 'hook_rate']);
export type CreativeColorBy = z.infer<typeof creativeColorBySchema>;

export const creativeFormatSchema = z.enum(['image', 'video', 'carousel', 'unknown']);
export type CreativeFormat = z.infer<typeof creativeFormatSchema>;

/** The life bar's zone. `unknown` when nothing could be measured (no delivery this week). */
export const creativeLifeZoneSchema = z.enum(['green', 'yellow', 'red', 'unknown']);
export type CreativeLifeZone = z.infer<typeof creativeLifeZoneSchema>;

/** One day of an ad's delivery (Meta insights, time_increment=1). */
export const creativeDaySchema = z.object({
  date: z.string().min(1),
  impressions: z.number().nonnegative(),
  clicks: z.number().nonnegative(),
  /** 3-second video plays (Meta `video_view`); 0 for a still image. */
  threeSecondViews: z.number().nonnegative(),
  /** That day's frequency (impressions per person that day); null when Meta did not report it. */
  frequency: z.number().nonnegative().nullable(),
});
export type CreativeDay = z.infer<typeof creativeDaySchema>;

/** The Action the red zone suggests, and what backs it. */
export const creativeRenewalSuggestionSchema = z.object({
  /** What the bar reads: frequency weighs most → widen the audience; the drop → a new creative. */
  kind: z.enum(['creative_refresh', 'audience_expand']),
  /**
   * `recommendation`: the Optimizer has this renewal pending for the ad set — it can go to the
   * inbox. `open_task`: one was already approved and its renewal task is open. `none`: the
   * Optimizer proposes nothing for this ad set (`reason` says why); nothing is filed.
   */
  backing: z.enum(['recommendation', 'open_task', 'none']),
  /** The Optimizer's own kind when it backs the suggestion (it may differ from `kind`). */
  optimizerKind: z.string().optional(),
  recommendationId: z.string().optional(),
  portfolioId: z.string().optional(),
  taskId: z.string().optional(),
  /** The Optimizer's own sentence (its recommendation's or its task's reason). */
  optimizerReason: z.string().optional(),
  /** Why nothing backs it, when `backing` is `none`. */
  reason: z.string().optional(),
});
export type CreativeRenewalSuggestion = z.infer<typeof creativeRenewalSuggestionSchema>;

/** F24: the life bar. 100 = fresh; it falls with frequency and with the drop of the signal. */
export const creativeLifeSchema = z.object({
  /** 0–100, or null when the week had no delivery to read. */
  score: z.number().min(0).max(100).nullable(),
  zone: creativeLifeZoneSchema,
  /** Frequency over the last 7 days (unique people), unit `count`. */
  frequency: liveFigureSchema,
  /** CTR for a still image, hook rate for a video. */
  signal: z.enum(['ctr', 'hook_rate']),
  /** The signal over the last 7 days (unit `ratio`). */
  signalNow: liveFigureSchema,
  /** The signal over the 7 days before (unit `ratio`). */
  signalBefore: liveFigureSchema,
  /** How much the signal fell, as a share of before (unit `ratio`; negative = it rose). */
  drop: liveFigureSchema,
  /** The points the bar lost to each cause (0–50 each). */
  penalties: z.object({ frequency: z.number().min(0), drop: z.number().min(0) }),
  /** The daily series the bar was read from (up to 14 days, oldest first). */
  series: z.array(creativeDaySchema).max(31),
  /** Present only in the red zone. */
  suggestion: creativeRenewalSuggestionSchema.nullable(),
});
export type CreativeLife = z.infer<typeof creativeLifeSchema>;

/** F23: the border colour — the piece against the wall's own average. */
export const creativePerformanceSchema = z.object({
  colorBy: creativeColorBySchema,
  /** The piece's value (cost per result in the account currency, or hook rate as a ratio). */
  value: liveFigureSchema,
  /** The wall's average of the same measure (same result type for cost per result). */
  average: liveFigureSchema,
  /** value ÷ average; null when either is missing. */
  ratio: z.number().nullable(),
  tone: liveToneSchema,
});
export type CreativePerformance = z.infer<typeof creativePerformanceSchema>;

export const creativePieceSchema = z.object({
  adId: z.string().min(1),
  adAccountId: z.string().min(1),
  name: z.string().min(1),
  adsetId: z.string().nullable(),
  adsetName: z.string().nullable(),
  campaignId: z.string().nullable(),
  campaignName: z.string().nullable(),
  format: creativeFormatSchema,
  /** A URL a browser can load (refreshed when Meta's signed link is about to expire). */
  thumbnailUrl: z.string().nullable(),
  /** Set on a video: the hover asks LIVE_CREATIVES_HTTP_PATHS.media for its playable source. */
  videoId: z.string().nullable(),
  permalinkUrl: z.string().nullable(),
  /** Spend over the last 7 days — the tile's size. */
  spend: liveFigureSchema,
  /** The piece's share of the wall's spend (0–1). */
  spendShare: z.number().min(0).max(1),
  impressions: liveFigureSchema,
  /** Results of the kind its ad set buys (conversations, leads, purchases…). */
  results: liveFigureSchema,
  costPerResult: liveFigureSchema,
  ctr: liveFigureSchema,
  /** Null on a still image. */
  hookRate: liveFigureSchema,
  /** Hold: ThruPlays over 3-second plays; null on a still image. */
  holdRate: liveFigureSchema,
  performance: creativePerformanceSchema,
  life: creativeLifeSchema,
  /** The bar is in the red zone: the tile is drawn desaturated. */
  fatigued: z.boolean(),
  entity: liveEntitySchema,
});
export type CreativePiece = z.infer<typeof creativePieceSchema>;

export const creativeWallQuerySchema = z.object({
  brandId: z.string().uuid(),
  colorBy: creativeColorBySchema.optional(),
  /** Index of the first piece of the page (0 = the biggest spender). */
  cursor: z.coerce.number().int().min(0).max(CREATIVE_WALL_MAX_PIECES).optional(),
  limit: z.coerce.number().int().min(1).max(CREATIVE_WALL_MAX_PIECES).optional(),
  locale: z.enum(['es', 'en']).optional(),
});
export type CreativeWallQuery = z.infer<typeof creativeWallQuerySchema>;

const creativeWallReadySchema = z.object({
  status: z.literal('ready'),
  brandId: z.string().uuid(),
  colorBy: creativeColorBySchema,
  currency: z.string().length(3).nullable(),
  /** When the Graph was read (the wall is held for a few minutes, then read again). */
  asOf: z.string().min(1),
  /** The dates the 7-day figures cover. */
  window: z.object({ since: z.string().min(1), until: z.string().min(1) }),
  /** Every piece on the wall (≤ 100), whatever page this is. */
  total: z.number().int().nonnegative(),
  totalSpend: liveFigureSchema,
  /** The wall's averages the colours are judged against. */
  averages: z.object({
    costPerResult: z.array(liveFigureSchema),
    hookRate: liveFigureSchema,
    ctr: liveFigureSchema,
  }),
  pieces: z.array(creativePieceSchema).max(CREATIVE_WALL_MAX_PIECES),
  /** The cursor of the next page; null on the last one. */
  nextCursor: z.number().int().nonnegative().nullable(),
  /** Active ads left off the wall (past 100, or priced in another currency), in one sentence. */
  note: z.string().optional(),
  source: liveSourceSchema,
});

const creativeMissingSchema = z.object({
  status: z.enum(['missing', 'unavailable']),
  reasonCode: liveReasonCodeSchema,
  reason: z.string().min(1),
  source: liveSourceSchema,
});

export const creativeWallResponseSchema = z.discriminatedUnion('status', [
  creativeWallReadySchema,
  creativeMissingSchema,
]);
export type CreativeWallResponse = z.infer<typeof creativeWallResponseSchema>;
export type CreativeWallReady = z.infer<typeof creativeWallReadySchema>;

// ── Hover video ─────────────────────────────────────────────────────────────────────────────────

export const creativeAdQuerySchema = z.object({
  brandId: z.string().uuid(),
  adId: z.string().regex(/^\d+$/),
  locale: z.enum(['es', 'en']).optional(),
});
export type CreativeAdQuery = z.infer<typeof creativeAdQuerySchema>;

// No URLs or operation payloads cross this boundary. The Canvas client also checks
// the room's current output before offering to use it as a generation reference.
export const creativeCanvasQuerySchema = creativeAdQuerySchema.extend({
  accountId: z.string().regex(/^(act_)?[0-9]+$/),
});
export const creativeCanvasSourceSchema = z.object({
  roomId: z.string().uuid(),
  nodeId: z.string().min(1),
  assetId: z.string().uuid(),
  versionId: z.string().uuid(),
  kind: z.enum(['image', 'video']),
});
export type CreativeCanvasSource = z.infer<typeof creativeCanvasSourceSchema>;
export const creativeCanvasResponseSchema = z.object({
  adId: z.string().min(1),
  source: creativeCanvasSourceSchema.nullable(),
  target: z
    .object({
      adAccountId: z.string().min(1),
      campaignId: z.string().min(1),
      adsetId: z.string().min(1),
      targetAdId: z.string().min(1),
      targetAdName: z.string().min(1),
      expectedCreativeId: z.string().min(1),
    })
    .nullable(),
});
export type CreativeCanvasResponse = z.infer<typeof creativeCanvasResponseSchema>;

export const creativeMediaResponseSchema = z.object({
  adId: z.string().min(1),
  videoId: z.string().nullable(),
  /** Meta's signed source for the video; null when Meta gave none (the tile keeps its poster). */
  mediaUrl: z.string().nullable(),
  posterUrl: z.string().nullable(),
  /** Seconds; null when Meta did not say. */
  length: z.number().nonnegative().nullable(),
  reason: z.string().optional(),
});
export type CreativeMediaResponse = z.infer<typeof creativeMediaResponseSchema>;

// ── Retention (F25) ─────────────────────────────────────────────────────────────────────────────

export const creativeRetentionResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ready'),
    adId: z.string().min(1),
    /** The dates the quartiles cover. */
    window: z.object({ since: z.string().min(1), until: z.string().min(1) }),
    data: retentionDataSchema,
    source: liveSourceSchema,
  }),
  creativeMissingSchema,
]);
export type CreativeRetentionResponse = z.infer<typeof creativeRetentionResponseSchema>;

// ── Renewal (F24 → the inbox) ───────────────────────────────────────────────────────────────────

export const creativeRenewalRequestSchema = z.object({
  brandId: z.string().uuid(),
  adId: z.string().regex(/^\d+$/),
  locale: z.enum(['es', 'en']).optional(),
});
export type CreativeRenewalRequest = z.infer<typeof creativeRenewalRequestSchema>;

export const creativeRenewalResponseSchema = z.discriminatedUnion('status', [
  /** The Optimizer's recommendation is in the inbox (filed now, or already there). */
  z.object({
    status: z.literal('filed'),
    created: z.boolean(),
    action: liveInboxActionSchema,
    suggestion: creativeRenewalSuggestionSchema,
  }),
  /** It was already approved: its renewal task is open; nothing new is filed. */
  z.object({ status: z.literal('open_task'), suggestion: creativeRenewalSuggestionSchema }),
  /** The Optimizer proposes no renewal for this ad set; nothing is filed. */
  z.object({ status: z.literal('none'), suggestion: creativeRenewalSuggestionSchema }),
]);
export type CreativeRenewalResponse = z.infer<typeof creativeRenewalResponseSchema>;

// ── Upsell (F29) ────────────────────────────────────────────────────────────────────────────────

export const creativeUpsellQuerySchema = z.object({
  brandId: z.string().uuid(),
  /** The catalog type the person asked for. */
  type: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  locale: z.enum(['es', 'en']).optional(),
});
export type CreativeUpsellQuery = z.infer<typeof creativeUpsellQuerySchema>;

export const creativeUpsellResponseSchema = z.object({
  type: z.string().min(1),
  /** The shape the blurred placeholder takes (a generic drawing of it, never real output). */
  archetype: liveArchetypeSchema,
  title: z.string().min(1),
  /** True when the brand's plan does not include what the module needs, or credits ran out. */
  locked: z.boolean(),
  /** `upgrade_plan` → billing_manage subscribe; `buy_credits` → billing_manage top_up. */
  kind: z.enum(['upgrade_plan', 'buy_credits', 'contact_us']).nullable(),
  /** The product the module needs (billing product code), when it needs one. */
  product: z.string().nullable(),
  productName: z.string().nullable(),
  /** The self-serve plan that adds it. */
  planCode: z.string().nullable(),
  planName: z.string().nullable(),
  /** The plan's flat monthly price (USD) from billing.plan_definitions; null when not on sale. */
  monthlyPriceUsd: z.number().nonnegative().nullable(),
  /** What the brand holds now, from billing_status. */
  current: z.object({
    billingLive: z.boolean(),
    planCode: z.string(),
    products: z.array(z.string()),
    creditsAvailable: z.number().int().nullable(),
  }),
  /** Credit packs for a top-up (1,000 credits for 10 USD). */
  creditPack: z.object({ credits: z.number().int(), priceUsd: z.number() }),
  /** One sentence, the billing gate's own words. */
  message: z.string().min(1),
});
export type CreativeUpsellResponse = z.infer<typeof creativeUpsellResponseSchema>;

// ── Catalog ─────────────────────────────────────────────────────────────────────────────────────

const http = (endpoint: string): LiveCatalogEntry['source'] => ({ surface: 'http', endpoint });

export const LIVE_CREATIVES_V2_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: 'creative-wall',
    product: 'creative',
    archetype: 'media_grid',
    title: t('Muro de creativos', 'Creative wall'),
    question: t(
      '¿Qué piezas activas se llevan el gasto y cuáles rinden?',
      'Which active pieces take the spend, and which perform?',
    ),
    size: 'XL',
    kind: 'read',
    source: http(LIVE_CREATIVES_HTTP_PATHS.wall),
    params: ['colorBy'],
    requires: { integration: 'meta_ads', plan: 'performance_plus' },
  },
  {
    type: 'creative-life',
    morphsFrom: ['creative-retention'],
    product: 'creative',
    archetype: 'ranked_list',
    title: t('Vida de los anuncios', 'Ad life'),
    question: t(
      '¿Qué anuncios se están cansando y qué hago con ellos?',
      'Which ads are wearing out, and what do I do about them?',
    ),
    size: 'L',
    kind: 'alert',
    source: http(LIVE_CREATIVES_HTTP_PATHS.wall),
    params: ['limit'],
    requires: { integration: 'meta_ads', plan: 'performance_plus' },
  },
  {
    type: 'creative-retention',
    product: 'creative',
    archetype: 'retention',
    title: t('Retención del video', 'Video retention'),
    question: t(
      '¿Hasta dónde ven el video y dónde lo dejan?',
      'How far do people watch the video, and where do they drop?',
    ),
    size: 'L',
    kind: 'read',
    source: http(LIVE_CREATIVES_HTTP_PATHS.retention),
    params: ['adId'],
    requires: { integration: 'meta_ads', plan: 'performance_plus' },
  },
];
