// Single source of truth for the competitor "paid ads" read product: the organic
// agent, Jaina, and the Continuum MCP all answer "what paid ads are my tracked
// competitors running, with what hooks/themes, and how long have they been live"
// by reading the SAME durable competitor-ad-spy snapshot store through this core.
//
// Like `media/metadataSearch.ts`, the orchestration core (`runCompetitorAdsQuery`)
// is a pure function whose I/O is injected, so the same logic backs every surface
// without a runtime's Supabase client leaking into the contracts package. It reads
// only the pre-produced/cached snapshots (copy, analysis, tags, CDN/age metadata) —
// never the media bytes, and never a live Meta fetch.

import { z } from 'zod';
import type { TimelineEntry } from './index';
import { recommendedCompetitorSchema } from './recommended';

// --- Request shape ----------------------------------------------------------

export const COMPETITOR_ADS_QUERY_DEFAULT_LIMIT = 20;
export const COMPETITOR_ADS_QUERY_MAX_LIMIT = 50;

// The public Ad Library page for one archived ad. Unlike Graph's ad_snapshot_url it
// carries no access token, so it is safe to hand to a model or a user.
export const metaAdLibraryUrl = (sourceAdId: string): string =>
  `https://www.facebook.com/ads/library/?id=${encodeURIComponent(sourceAdId)}`;

// One tag id from the closed creative-element vocabulary the Backend tagger writes
// (organic/tagging/elementVocabulary.ts). Kept as a plain string here because the
// vocabulary is owned Backend-side; each surface lists the valid ids in its tool
// description.
const elementTagIdSchema = z.string().trim().min(1).max(64);

// The ONE tag taxonomy paid ads and organic posts share (ad_snapshots / organic_posts
// angle_id, hook_archetype, content_format, cta_class). Null per field when the tagger
// produced no class for it; the whole object is null when the item is untagged.
export const competitorCreativeTagsSchema = z.object({
  angleId: z.string().nullable(),
  hookArchetype: z.string().nullable(),
  contentFormat: z.string().nullable(),
  cta: z.string().nullable(),
});
export type CompetitorCreativeTags = z.infer<typeof competitorCreativeTagsSchema>;

export const competitorAdsQueryInputSchema = z
  .object({
    brandId: z.string().uuid(),
    // Explicit tracked-competitor id wins. When absent, `competitorRef` (a free-text
    // name/handle) is resolved against the brand's tracked competitors, PREFERRING
    // the user's pre-tagged ones; when neither is given the query spans every tracked
    // competitor for the brand.
    competitorId: z.string().uuid().optional(),
    competitorRef: z.string().trim().min(1).max(120).optional(),
    status: z.enum(['active', 'paused']).optional(),
    // Full-text query over ad copy + analysis fields (ad_search_vector).
    q: z.string().trim().min(1).max(120).optional(),
    since: z.string().optional(),
    until: z.string().optional(),
    // Tag filters over the shared taxonomy (exact id match). An untagged ad never matches.
    angleId: elementTagIdSchema.optional(),
    hookArchetype: elementTagIdSchema.optional(),
    contentFormat: elementTagIdSchema.optional(),
    cta: elementTagIdSchema.optional(),
    // Days Continuum has observed the ad live (last_seen_at - first_seen_at) — the
    // "it is still running, so it is probably working" signal.
    minDaysRunning: z.number().int().min(1).max(3650).optional(),
    // One known snapshot (e.g. an exemplar id from the moves digest).
    snapshotId: z.string().uuid().optional(),
    sort: z.enum(['first_seen_at', 'last_seen_at']).default('last_seen_at'),
    dir: z.enum(['asc', 'desc']).default('desc'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(COMPETITOR_ADS_QUERY_MAX_LIMIT)
      .default(COMPETITOR_ADS_QUERY_DEFAULT_LIMIT),
  })
  .strict();
export type CompetitorAdsQueryInput = z.infer<typeof competitorAdsQueryInputSchema>;
// Pre-default input type (sort/dir/limit optional) — what the backend binding accepts.
export type CompetitorAdsQueryArgs = z.input<typeof competitorAdsQueryInputSchema>;

// Tool-facing input schema: every surface (organic agent, Jaina, MCP) supplies
// brandId from its own auth context, so the agent-visible schema omits it.
export const competitorAdsToolInputSchema = competitorAdsQueryInputSchema.omit({ brandId: true });
export type CompetitorAdsToolInput = z.infer<typeof competitorAdsToolInputSchema>;

// --- Response shape (compact, model-friendly) -------------------------------

export const competitorAdAnalysisSummarySchema = z.object({
  sentiment: z.string().nullable(),
  hook: z.string().nullable(),
  hookArchetype: z.string().nullable(),
  primaryTheme: z.string().nullable(),
  themes: z.array(z.string()),
  angle: z.string().nullable(),
  funnelStage: z.string().nullable(),
  assetType: z.string().nullable(),
  valueProps: z.array(z.string()),
  headline: z.string().nullable(),
});
export type CompetitorAdAnalysisSummary = z.infer<typeof competitorAdAnalysisSummarySchema>;

// One ad, with its AGE surfaced first-class (observedActiveDays = days Continuum has
// seen it live; deliveryStart = Meta's own start). Carries the creative-sentiment
// analysis when the analysis pass has run for the snapshot.
export const competitorAdSummarySchema = z.object({
  snapshotId: z.string(),
  competitorId: z.string(),
  competitor: z.string(),
  status: z.enum(['active', 'paused']),
  body: z.string().nullable(),
  cta: z.string().nullable(),
  firstSeenAt: z.string(),
  lastSeenAt: z.string(),
  observedActiveDays: z.number().nullable(),
  deliveryStart: z.string().nullable(),
  deliveryStop: z.string().nullable(),
  hasCreativeMedia: z.boolean(),
  // 1h signed URL to the re-hosted creative; null until media extraction stored it.
  creativeUrl: z.string().nullable(),
  creativeMediaType: z.enum(['image', 'video']).nullable(),
  adLibraryUrl: z.string(),
  tags: competitorCreativeTagsSchema.nullable(),
  analysis: competitorAdAnalysisSummarySchema.nullable(),
});
export type CompetitorAdSummary = z.infer<typeof competitorAdSummarySchema>;

export const competitorAdsQueryResultSchema = z.object({
  count: z.number().int().nonnegative(),
  ads: z.array(competitorAdSummarySchema),
  // Distinguishes "zero TRACKED competitors" (the real data/workflow gap — no
  // brand_id rows in competitor_ad_spy.competitors at all) from "zero synced
  // ads" (competitors are tracked, but no snapshot has synced yet). A caller
  // seeing count===0 needs this to answer accurately instead of reporting a
  // flat "no competitors" for a brand that has tracked competitors with no
  // ads yet.
  trackedCompetitorCount: z.number().int().nonnegative(),
  // Onboarding-discovered competitor candidates (brand_profiles.brand_competitors),
  // surfaced ONLY when trackedCompetitorCount is 0 — i.e. the brand has never
  // promoted a recommendation into the tracked store. Present so a caller can
  // answer "here are competitors we found, not yet tracked/synced" instead of a
  // bare empty array. Never populated by the pure query core itself; set by the
  // MCP tool layer (see intel.competitor_ads.ts) after reading the recommended
  // store.
  recommendedCompetitors: z.array(recommendedCompetitorSchema).optional(),
  // The brand's ads a scan has fetched but not yet analyzed. The scan writes each ad as it
  // finishes, so a read mid-scan is a true partial: > 0 means "more are coming, re-read shortly".
  // Set by the backend read (query.ts), never by the pure core.
  stillProcessing: z.number().int().nonnegative().optional(),
});
export type CompetitorAdsQueryResult = z.infer<typeof competitorAdsQueryResultSchema>;

// --- Dependency-injected orchestration core ---------------------------------

// Mirrors the backend `TimelineQuery` (App/competitor-ad-spy/schemas.ts) so the
// runtime can pass its `queryTimeline` straight in as the dependency.
export interface CompetitorTimelineQuery {
  brandId: string;
  competitorId?: string;
  status?: 'active' | 'paused';
  q?: string;
  since?: string;
  until?: string;
  angleId?: string;
  hookArchetype?: string;
  contentFormat?: string;
  cta?: string;
  minDaysRunning?: number;
  snapshotId?: string;
  sort: 'first_seen_at' | 'last_seen_at';
  dir: 'asc' | 'desc';
  limit: number;
}

// A timeline entry plus what only the agent read needs: the tag columns and the
// signed creative. Optional so a plain timeline reader still satisfies the dep.
export type CompetitorAdReadRow = TimelineEntry & {
  tags?: CompetitorCreativeTags | null;
  creativeUrl?: string | null;
  creativeMediaType?: 'image' | 'video' | null;
};

export interface CompetitorAdsQueryDeps {
  // Reads the durable ad-snapshot timeline (the cached store). Injected by the runtime.
  queryTimeline: (query: CompetitorTimelineQuery) => Promise<CompetitorAdReadRow[]>;
  // Resolves which tracked competitor to scope to, PREFERRING the user's pre-tagged
  // competitors. Returns null to span every tracked competitor for the brand. When
  // omitted, the core honors `input.competitorId` and ignores `competitorRef`.
  resolveCompetitorId?: (
    brandId: string,
    ref: { competitorId?: string; competitorRef?: string },
  ) => Promise<string | null>;
  // Counts the brand's tracked competitors (competitor_ad_spy.competitors),
  // regardless of ad-snapshot activity — the "zero TRACKED competitors" signal.
  countTrackedCompetitors: (brandId: string) => Promise<number>;
}

function toAnalysisSummary(
  analysis: TimelineEntry['analysis'],
): CompetitorAdAnalysisSummary | null {
  if (!analysis) return null;
  return {
    sentiment: analysis.sentiment ?? null,
    hook: analysis.hook ?? null,
    hookArchetype: analysis.hookArchetype ?? null,
    primaryTheme: analysis.primaryTheme ?? null,
    themes: analysis.themes ?? [],
    angle: analysis.angle ?? null,
    funnelStage: analysis.funnelStage ?? null,
    assetType: analysis.assetType ?? null,
    valueProps: analysis.valueProps ?? [],
    headline: analysis.headline ?? null,
  };
}

function toAdSummary(entry: CompetitorAdReadRow): CompetitorAdSummary {
  return {
    snapshotId: entry.snapshotId,
    competitorId: entry.competitorId,
    competitor: entry.competitorName,
    status: entry.status,
    body: entry.body,
    cta: entry.cta,
    firstSeenAt: entry.firstSeenAt,
    lastSeenAt: entry.lastSeenAt,
    observedActiveDays: entry.publicMetadata?.observedActiveDays ?? null,
    deliveryStart: entry.publicMetadata?.deliveryStart ?? entry.deliveryStart ?? null,
    deliveryStop: entry.publicMetadata?.deliveryStop ?? entry.deliveryStop ?? null,
    hasCreativeMedia: entry.hasCreativeMedia ?? false,
    creativeUrl: entry.creativeUrl ?? null,
    creativeMediaType: entry.creativeUrl ? (entry.creativeMediaType ?? null) : null,
    adLibraryUrl: metaAdLibraryUrl(entry.sourceAdId),
    tags: entry.tags ?? null,
    analysis: toAnalysisSummary(entry.analysis),
  };
}

// Pure orchestration: resolve competitor scope (prefer pre-tagged) → read cached
// snapshots → map to the compact, age-aware ad summary. No live Meta fetch.
export async function runCompetitorAdsQuery(
  deps: CompetitorAdsQueryDeps,
  input: CompetitorAdsQueryInput,
): Promise<CompetitorAdsQueryResult> {
  const competitorId = deps.resolveCompetitorId
    ? await deps.resolveCompetitorId(input.brandId, {
        competitorId: input.competitorId,
        competitorRef: input.competitorRef,
      })
    : (input.competitorId ?? null);

  const [entries, trackedCompetitorCount] = await Promise.all([
    deps.queryTimeline({
      brandId: input.brandId,
      competitorId: competitorId ?? undefined,
      status: input.status,
      q: input.q,
      since: input.since,
      until: input.until,
      angleId: input.angleId,
      hookArchetype: input.hookArchetype,
      contentFormat: input.contentFormat,
      cta: input.cta,
      minDaysRunning: input.minDaysRunning,
      snapshotId: input.snapshotId,
      sort: input.sort,
      dir: input.dir,
      limit: input.limit,
    }),
    deps.countTrackedCompetitors(input.brandId),
  ]);

  const ads = entries.map(toAdSummary);
  return { count: ads.length, ads, trackedCompetitorCount };
}
