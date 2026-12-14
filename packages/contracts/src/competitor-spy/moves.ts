// "What are competitors doing" — the moves digest. For each tracked competitor and
// each tag dimension of the shared creative taxonomy (angle, hook, CTA, format), how
// many of their paid ads and organic posts in a window carry each value, how long
// the ads have run, and how often the posts beat their account's normal. Computed
// Backend-side, deterministically, over the tag columns the tagger already wrote
// (competitor_ad_spy.ad_snapshots / organic_posts) — no model runs at read time.
// One shape for the organic agent, Jaina and the Continuum MCP.

import { z } from 'zod';

export const COMPETITOR_MOVES_DEFAULT_WINDOW_DAYS = 90;
export const COMPETITOR_MOVES_DEFAULT_LIMIT = 40;
export const COMPETITOR_MOVES_MAX_LIMIT = 200;
// Exemplar ids per row: enough to open a few examples, small enough for a model's context.
export const COMPETITOR_MOVES_EXEMPLAR_CAP = 3;
// A post "outperformed" when it earned at least this multiple of its account's median engagement.
export const COMPETITOR_MOVES_OUTLIER_SCORE = 2;

export const competitorMovesDimensionSchema = z.enum(['angle', 'hook', 'cta', 'format']);
export type CompetitorMovesDimension = z.infer<typeof competitorMovesDimensionSchema>;

export const competitorMovesSourceSchema = z.enum(['all', 'paid', 'organic']);
export type CompetitorMovesSource = z.infer<typeof competitorMovesSourceSchema>;

export const competitorMovesQueryInputSchema = z
  .object({
    brandId: z.string().uuid(),
    // Same competitor scoping as the ads/organic reads: an explicit id wins, else a
    // name/handle resolved against the tracked set, else every tracked competitor.
    competitorId: z.string().uuid().optional(),
    competitorRef: z.string().trim().min(1).max(120).optional(),
    // ISO date/time. Defaults to COMPETITOR_MOVES_DEFAULT_WINDOW_DAYS before now.
    since: z.string().optional(),
    dimensions: z.array(competitorMovesDimensionSchema).min(1).max(4).optional(),
    source: competitorMovesSourceSchema.default('all'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(COMPETITOR_MOVES_MAX_LIMIT)
      .default(COMPETITOR_MOVES_DEFAULT_LIMIT),
  })
  .strict();
export type CompetitorMovesQueryInput = z.infer<typeof competitorMovesQueryInputSchema>;
// Pre-default input type — what the backend binding accepts.
export type CompetitorMovesQueryArgs = z.input<typeof competitorMovesQueryInputSchema>;

// Tool-facing input: every surface supplies brandId from its own auth context.
export const competitorMovesToolInputSchema = competitorMovesQueryInputSchema.omit({
  brandId: true,
});
export type CompetitorMovesToolInput = z.infer<typeof competitorMovesToolInputSchema>;

export const competitorMovesRowSchema = z.object({
  competitorId: z.string(),
  competitorName: z.string(),
  dimension: competitorMovesDimensionSchema,
  value: z.string(),
  label: z.string(),
  paid: z.object({
    ads: z.number().int().nonnegative(),
    active: z.number().int().nonnegative(),
    // Median observed days live across the row's ads; null with no ads.
    medianDaysRunning: z.number().nonnegative().nullable(),
  }),
  organic: z.object({
    posts: z.number().int().nonnegative(),
    // Share of the row's SCORED posts at or above COMPETITOR_MOVES_OUTLIER_SCORE; null when none is scored.
    outlierShare: z.number().min(0).max(1).nullable(),
  }),
  // Longest-running ads first — open with intel_competitor_ads / snapshotId.
  exemplarSnapshotIds: z.array(z.string()).max(COMPETITOR_MOVES_EXEMPLAR_CAP),
  // Best-outlier posts first — the postId the organic read returns.
  exemplarPostIds: z.array(z.string()).max(COMPETITOR_MOVES_EXEMPLAR_CAP),
});
export type CompetitorMovesRow = z.infer<typeof competitorMovesRowSchema>;

// How much of the window the tagger has reached. An empty or thin digest over a
// mostly-untagged window means "not tagged yet", not "competitors do nothing".
export const competitorMovesCoverageSchema = z.object({
  paidTagged: z.number().int().nonnegative(),
  paidUntagged: z.number().int().nonnegative(),
  organicTagged: z.number().int().nonnegative(),
  organicUntagged: z.number().int().nonnegative(),
});
export type CompetitorMovesCoverage = z.infer<typeof competitorMovesCoverageSchema>;

export const competitorMovesResultSchema = z.object({
  rows: z.array(competitorMovesRowSchema),
  coverage: competitorMovesCoverageSchema,
  window: z.object({ since: z.string(), until: z.string() }),
  trackedCompetitorCount: z.number().int().nonnegative(),
  // Ads a running scan has fetched but not yet analyzed and tagged: the digest is partial while > 0.
  stillProcessing: z.number().int().nonnegative().optional(),
});
export type CompetitorMovesResult = z.infer<typeof competitorMovesResultSchema>;
