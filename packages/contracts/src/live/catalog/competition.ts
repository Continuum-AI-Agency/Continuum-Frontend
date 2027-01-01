// Continuum Live catalog — lane K (V2): the competition. F26 the angle map, F27 the competitor wall.
// Mappers: Continuum-Backend/App/live/competition/mappers.ts — every entry here has one.
//
// What the modules stand on (all of it read from stored tags, no model runs at read time):
//   - the competitors' paid ads in competitor_ad_spy.ad_snapshots (the store behind
//     intel_competitor_ads / intel_competitor_moves), by the closed tags the creative tagger
//     writes (angle_id, hook_archetype, the analysed asset type) and Meta's own delivery start;
//   - the brand's own paid ads by the same three tags, through the ad-set creative win-rate read
//     (paid_media_get_adset_creative_winrates), the read creative_strategy winrates answers from.
// Each entry names the stored HTTP read of the same family as its source (gap-report for the map,
// timeline for the wall), so a completed agent tool call never auto-places these modules.
//
// This file also carries what the Frontend wall and the Backend routes share: the thresholds the
// wall and the map both apply, the two HTTP paths and the shape of their answers.

import { z } from 'zod';
import { liveFigureSchema } from '../archetypes';
import type { LiveCatalogEntry, LiveLocalized } from '../catalog';

const t = (es: string, en: string): LiveLocalized => ({ es, en });

const GAP_REPORT = { surface: 'http', endpoint: '/api/competitor-ad-spy/gap-report' } as const;
const TIMELINE = { surface: 'http', endpoint: '/api/competitor-ad-spy/timeline' } as const;

export const LIVE_COMPETITION_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: 'competitor-angle-map',
    product: 'creative',
    archetype: 'bubble_map',
    title: t('Mapa de ángulos', 'Angle map'),
    question: t(
      '¿Qué ángulos, ganchos y formatos usamos nosotros y cuáles usa la competencia?',
      'Which angles, hooks and formats do we use, and which does the competition use?',
    ),
    size: 'XL',
    kind: 'read',
    source: GAP_REPORT,
    params: ['competitorId'],
  },
  {
    type: 'competitor-opportunities',
    product: 'creative',
    archetype: 'ranked_list',
    title: t('Zonas de oportunidad', 'Opportunity zones'),
    question: t(
      '¿Dónde está la competencia y nosotros no, o al revés?',
      'Where is the competition and we are not, or the other way around?',
    ),
    size: 'M',
    kind: 'read',
    source: GAP_REPORT,
    params: ['competitorId'],
  },
  {
    type: 'competitor-wall',
    product: 'creative',
    archetype: 'media_grid',
    title: t('Pared de la competencia', 'Competitor wall'),
    question: t(
      '¿Qué anuncios de la competencia llevan más tiempo activos, junto a los nuestros?',
      'Which competitor ads have been running longest, next to ours?',
    ),
    size: 'XL',
    kind: 'read',
    source: TIMELINE,
    params: ['competitorId', 'format', 'angle'],
  },
  {
    type: 'competitor-new-ads-alert',
    product: 'creative',
    archetype: 'alert',
    title: t('Lanzamientos de la competencia', 'Competitor launches'),
    question: t(
      '¿Algún competidor lanzó anuncios nuevos esta semana?',
      'Did a competitor launch new ads this week?',
    ),
    size: 'S',
    kind: 'alert',
    source: TIMELINE,
    params: ['competitorId'],
  },
];

// --- thresholds --------------------------------------------------------------------------------

/** The creative tag families the angle map is drawn over; each maps to one stored tag column. */
export const competitionDimensionSchema = z.enum(['angle', 'hook', 'format']);
export type CompetitionDimension = z.infer<typeof competitionDimensionSchema>;
export const COMPETITION_DIMENSIONS = competitionDimensionSchema.options;

/**
 * An ad that has run this many days is one its advertiser keeps paying for: the wall marks it a
 * probable winner and the map counts it as proof. The Ad Library shows no spend, so longevity is
 * the only performance signal a competitor's ad has; Meta's own delivery start is the clock.
 */
export const COMPETITION_PROOF_DAYS = 30;

/** An ad whose delivery started inside this window is a launch: the alert fires on it. */
export const COMPETITION_NEW_AD_DAYS = 7;

/** A value needs this many ads on a side before its performance is compared with the side's own. */
export const COMPETITION_MIN_ADS_FOR_PROOF = 3;

/** A zone is open when the side that holds it has this many ads and this share of its mix. */
export const COMPETITION_ZONE_MIN_ADS = 5;
export const COMPETITION_ZONE_MIN_SHARE = 0.05;
/** The other side counts as absent from a zone below this share of its mix. */
export const COMPETITION_ZONE_ABSENT_SHARE = 0.01;

/** Ads in one wall answer, per side. */
export const COMPETITION_WALL_LIMIT = 48;
export const COMPETITION_OWN_LIMIT = 12;

// --- HTTP ---------------------------------------------------------------------------------------

export const LIVE_COMPETITION_HTTP_PATHS = {
  /** GET ?brandId=&competitorId=&format=&angle=&locale= → CompetitionWallResponse. */
  wall: '/api/live/competition/wall',
  /** POST {brandId} → CompetitionAlertsResponse. Records each competitor's launches as live_events. */
  alerts: '/api/live/competition/alerts',
} as const;

const idLabelSchema = z.object({ id: z.string().min(1), label: z.string().min(1) });
export type CompetitionTag = z.infer<typeof idLabelSchema>;

export const competitionWallQuerySchema = z.object({
  brandId: z.string().uuid(),
  competitorId: z.string().min(1).optional(),
  /** The analysed asset type (static_image, video, carousel). */
  format: z.string().min(1).optional(),
  /** A closed angle id (offer_discount, local_proximity, …). */
  angle: z.string().min(1).optional(),
  locale: z.enum(['es', 'en']).optional(),
});
export type CompetitionWallQuery = z.infer<typeof competitionWallQuerySchema>;

export const competitionWallAdSchema = z.object({
  id: z.string().min(1),
  competitorId: z.string().min(1),
  competitor: z.string().min(1),
  /** Days the ad has been live: Meta's delivery start to today (or to its stop). */
  daysActive: z.number().int().nonnegative(),
  /** `delivery_start` is Meta's own clock; `observed` is days Continuum has seen it, used only
   *  when the Ad Library gave no start. */
  daysBasis: z.enum(['delivery_start', 'observed']),
  deliveryStart: z.string().nullable(),
  /** Active and running COMPETITION_PROOF_DAYS or more. */
  probableWinner: z.boolean(),
  /** Delivery started inside COMPETITION_NEW_AD_DAYS. */
  isNew: z.boolean(),
  body: z.string().nullable(),
  cta: z.string().nullable(),
  /** The line the ad opens with, as the analysis read it. */
  hook: z.string().nullable(),
  format: idLabelSchema.nullable(),
  angle: idLabelSchema.nullable(),
  creativeUrl: z.string().nullable(),
  mediaType: z.enum(['image', 'video']).nullable(),
  /** A video's poster frame, the still Meta shows before it plays (kept at ingest since
   *  2026-12-31; older videos have none). */
  posterUrl: z.string().nullable().optional(),
  adLibraryUrl: z.string().min(1),
});
export type CompetitionWallAd = z.infer<typeof competitionWallAdSchema>;

export const competitionWallOwnAdSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  thumbnailUrl: z.string().nullable(),
  permalinkUrl: z.string().nullable(),
  /** Spend in the last 30 days: the own side has no delivery start in the store, so it is ordered
   *  by what it spends, not by age. */
  spend: liveFigureSchema,
  verdict: z.string().nullable(),
  format: idLabelSchema.nullable(),
  angle: idLabelSchema.nullable(),
});
export type CompetitionWallOwnAd = z.infer<typeof competitionWallOwnAdSchema>;

const filterOptionSchema = idLabelSchema.extend({ ads: z.number().int().nonnegative() });

export const competitionWallResponseSchema = z.object({
  brandId: z.string().uuid(),
  generatedAt: z.string(),
  /** Competitors the brand tracks; 0 = nothing to show yet and the wall offers to track one. */
  trackedCompetitors: z.number().int().nonnegative(),
  /** Competitor ads in the store before any filter. */
  totalAds: z.number().int().nonnegative(),
  /** Competitor ads that pass the filters. */
  matching: z.number().int().nonnegative(),
  winnerMinDays: z.number().int().positive(),
  /** Longest-running first. At most COMPETITION_WALL_LIMIT. */
  ads: z.array(competitionWallAdSchema),
  /** The brand's own active ads, highest spend first. */
  own: z.array(competitionWallOwnAdSchema),
  /** What each filter can be set to, counted over every competitor ad. */
  filters: z.object({
    competitors: z.array(filterOptionSchema),
    formats: z.array(filterOptionSchema),
    angles: z.array(filterOptionSchema),
  }),
  /** Launches inside COMPETITION_NEW_AD_DAYS, over every competitor ad. */
  fresh: z.object({
    windowDays: z.number().int().positive(),
    count: z.number().int().nonnegative(),
    byCompetitor: z.array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        ads: z.number().int().positive(),
        latestStart: z.string(),
      }),
    ),
  }),
  /** Ads a scan has fetched but not analysed yet: the wall is partial while this is above 0. */
  stillProcessing: z.number().int().nonnegative(),
});
export type CompetitionWallResponse = z.infer<typeof competitionWallResponseSchema>;

export const competitionAlertsRequestSchema = z.object({ brandId: z.string().uuid() });
export type CompetitionAlertsRequest = z.infer<typeof competitionAlertsRequestSchema>;

export const competitionAlertsResponseSchema = z.object({
  windowDays: z.number().int().positive(),
  /** One launch per competitor and day: how many ads it put live. */
  launches: z.array(
    z.object({
      competitorId: z.string().min(1),
      competitor: z.string().min(1),
      day: z.string().min(1),
      ads: z.number().int().positive(),
    }),
  ),
  /** live_events rows written or refreshed by this call. */
  recorded: z.number().int().nonnegative(),
});
export type CompetitionAlertsResponse = z.infer<typeof competitionAlertsResponseSchema>;
