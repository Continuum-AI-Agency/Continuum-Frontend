// Continuum Live V3 — lane trends: F35 Radar de tendencias. HTTP shapes and payloads for this lane (owned by the lane).
//
// "Hashtags y temas en crecimiento en un radar, con el botón 'hazme un creativo de esto'. Datos:
// intel_trend_discovery, trends_manage." The radar reads the two stores those tools answer from:
// the discovered hashtags / sounds / formats with their week-over-week growth (organic.trend_signals,
// the DB tier of intel_trend_discovery) and the topics of the brand's weekly trends report
// (brand_trends, what trends_manage serves). The button files ONE proposed Action in the inbox whose
// approval runs content_create `draft`; the cost of the creative is read from billing_status and
// shown before the person sends it. Nothing is published from here.

import { z } from 'zod';
import { liveInboxActionSchema } from './actions';
import { liveLocaleSchema } from './catalog';

export const LIVE_TRENDS_HTTP_PATHS = {
  /** GET ?brandId=&locale= → LiveTrendsRadarResponse */
  radar: '/api/live/trends/radar',
  /** POST LiveTrendsCreativeRequest → LiveTrendsCreativeResponse (a proposed inbox Action) */
  creative: '/api/live/trends/creative',
} as const;

/** What a row of the radar is: a discovered signal, or a topic of the weekly report. */
export const liveTrendKindSchema = z.enum([
  'hashtag',
  'sound',
  'format',
  'search_keyword',
  'topic',
]);
export type LiveTrendKind = z.infer<typeof liveTrendKindSchema>;

/** The platforms a creative can be drafted for from the radar (content_create's publishable set). */
export const liveTrendsPlatformSchema = z.enum(['instagram', 'facebook', 'tiktok']);
export type LiveTrendsPlatform = z.infer<typeof liveTrendsPlatformSchema>;

/** How many rows the radar carries, and how many the catalog module lists. */
export const LIVE_TRENDS_RADAR_LIMIT = 40;
export const LIVE_TRENDS_MODULE_LIMIT = 12;
/** A weekly report older than this is shown as it is, with its age stated (never as "this week"). */
export const LIVE_TRENDS_REPORT_STALE_DAYS = 14;
/** The longest brief a person may edit the creative's prompt to. */
export const LIVE_TRENDS_PROMPT_MAX = 1200;

export const liveTrendItemSchema = z.object({
  /** `signal:<id>` for a discovered signal, `topic:<id>` for a report topic: stable across reads. */
  key: z.string().min(1),
  kind: liveTrendKindSchema,
  label: z.string().min(1),
  /** The platform the signal was measured on (a topic: its primary platform). */
  platform: z.string().nullable(),
  /** Week-over-week change of the signal in percent (25 = +25%). Null = not measured. */
  growthPercent: z.number().nullable(),
  /** Posts the signal's sample counted this week. Null for a topic. */
  postCount: z.number().int().nonnegative().nullable(),
  /** The trends model's own confidence, 0..1. Null for a discovered signal. */
  confidence: z.number().min(0).max(1).nullable(),
  /** A topic's description, in the report's words. */
  description: z.string().nullable(),
  /** Why it matters to the brand, in the report's words. */
  relevance: z.string().nullable(),
  sampleUrl: z.string().nullable(),
  /** ISO datetime the row was measured (a topic: its report's completion). */
  asOf: z.string().nullable(),
});
export type LiveTrendItem = z.infer<typeof liveTrendItemSchema>;

/** One source the radar read, and what it held. */
export const liveTrendsSourceStateSchema = z.object({
  /** How many rows it contributed. */
  count: z.number().int().nonnegative(),
  asOf: z.string().nullable(),
  /** Why it contributed nothing, when it did not. */
  reason: z.string().nullable(),
});
export type LiveTrendsSourceState = z.infer<typeof liveTrendsSourceStateSchema>;

/** What a creative costs, from billing_status, said before the button sends anything. */
export const liveTrendsCostSchema = z.object({
  /** False before the billing go-live: nothing is metered. */
  billingLive: z.boolean(),
  planCode: z.string(),
  /** Contract and internal brands are never metered. */
  unmetered: z.boolean(),
  creditsAvailable: z.number().nullable(),
  /** Credits one generated image costs at the list price billing_status quotes. Null = unpriced. */
  creditsPerImage: z.number().nullable(),
  /** Whether the brand's plan lets content_create draft at all. */
  canDraft: z.boolean(),
  /** Whether it can generate the creative's image once the draft exists. */
  canGenerateImages: z.boolean(),
  /** Why the button is closed, when it is. */
  blockedReason: z.string().nullable(),
  /** The sentence the button shows before sending, in the reader's language. */
  summary: z.string().min(1),
});
export type LiveTrendsCost = z.infer<typeof liveTrendsCostSchema>;

export const liveTrendsRadarQuerySchema = z.object({
  brandId: z.string().uuid(),
  locale: liveLocaleSchema.optional(),
});
export type LiveTrendsRadarQuery = z.infer<typeof liveTrendsRadarQuerySchema>;

export const liveTrendsRadarResponseSchema = z.object({
  brandId: z.string().uuid(),
  status: z.enum(['ready', 'empty']),
  /** The exact reason the radar is empty (both sources said nothing), in the reader's language. */
  reason: z.string().nullable(),
  /** Newest `asOf` among the rows. */
  asOf: z.string().nullable(),
  items: z.array(liveTrendItemSchema),
  /** Rows beyond the limit that were left out. */
  more: z.number().int().nonnegative(),
  sources: z.object({
    /** organic.trend_signals: the DB tier of intel_trend_discovery. */
    signals: liveTrendsSourceStateSchema,
    /** The weekly report trends_manage serves; `stale` when older than LIVE_TRENDS_REPORT_STALE_DAYS. */
    report: liveTrendsSourceStateSchema.extend({
      ageDays: z.number().int().nonnegative().nullable(),
      stale: z.boolean(),
    }),
  }),
  cost: liveTrendsCostSchema,
});
export type LiveTrendsRadarResponse = z.infer<typeof liveTrendsRadarResponseSchema>;

export const liveTrendsCreativeRequestSchema = z.object({
  brandId: z.string().uuid(),
  /** `LiveTrendItem.key`: the Backend re-reads the trend, it never trusts a label from the client. */
  trendKey: z.string().min(1).max(200),
  platform: liveTrendsPlatformSchema.optional(),
  /** The brief, when the person edited the one the Backend wrote. */
  prompt: z.string().min(1).max(LIVE_TRENDS_PROMPT_MAX).optional(),
});
export type LiveTrendsCreativeRequest = z.infer<typeof liveTrendsCreativeRequestSchema>;

export const liveTrendsCreativeResponseSchema = z.object({
  /** The proposed Action: it waits in the inbox, nothing is drafted until a person approves it. */
  action: liveInboxActionSchema,
  cost: liveTrendsCostSchema,
});
export type LiveTrendsCreativeResponse = z.infer<typeof liveTrendsCreativeResponseSchema>;
