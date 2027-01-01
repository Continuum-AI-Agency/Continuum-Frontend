// Optimizer-SERVICE IO contracts — the DTOs that cross FE/agents <-> the
// standalone optimizer microservice and its RPC layer. The engine IO types
// (AdSetSnapshot, CycleResult, ...) live in ./index; these are the orchestration
// envelopes around them (enrollment, run requests, the FE read-model report).
//
// Discipline: REQUEST schemas are strict (validated at the boundary). The
// DB-derived read models (CycleRunReport, OptimizerStatus) are kept LOOSE — the
// Backend builds them from unknown DB jsonb and the Frontend narrows on read
// (see the "contracts wire DTOs stay loose" rule).

import { z } from 'zod';
import { competitorAdHookArchetypeSchema } from '../competitor-spy/analysis';
import { globalAngleIdSchema } from '../creative-strategy/angles';
import { creativeSpecV1Schema } from '../creative-system/creative-spec';
import { creativeReferenceSchema } from '../creative-system/references';
import { creativeOutputManifestSchema } from '../headless-content/optimizer';
import { PlatformIdSchema } from '../paid/platform';
import { conversionDescriptorSchema } from './custom-conversion';
import {
  AdSetSnapshotSchema,
  FreezeReasonSchema,
  OptimizationObjectiveSchema,
} from './engine-contracts';
import { portfolioBriefRowSchema } from './portfolio-brief';

/** Why an ad set was HELD (budget left unchanged on purpose) this cycle — mirrors
 *  the engine FreezeReason. Surfaced so the FE renders a labeled "Held" state
 *  instead of a misleading $0.00 change. */
export type FreezeReason = z.infer<typeof FreezeReasonSchema>;

/** Per-portfolio autonomy dial (bottom → top):
 *  - `observe`   — ingest + score + dashboard approvals only; **no Meta writes ever**
 *                  (hard refuse on cycle apply, human apply, and approved-item apply).
 *  - `recommend` — proposes budgets; human apply may write after explicit approval.
 *  - `autopilot` — auto-applies budget within guardrails; large moves held for approval.
 *  Pause/fatigue recommendations always need dashboard approval in every mode and never
 *  auto-write to Meta. */
export const ApplyModeSchema = z.enum(['observe', 'recommend', 'autopilot']);
export type ApplyMode = z.infer<typeof ApplyModeSchema>;

/** What autopilot may APPROVE on its own. Budget moves apply within the guardrails;
 *  every other scope approves the recommendation and what it creates is born PAUSED,
 *  in the queue, for a person to activate. Everything is still recommended regardless. */
export const AutopilotScopeSchema = z.enum([
  'budget',
  'creative_swap',
  'audience_change',
  'new_audience',
  'new_creatives',
  'budget_move',
]);
export type AutopilotScope = z.infer<typeof AutopilotScopeSchema>;
export const AutopilotScopesSchema = z.object({
  budget: z.boolean(),
  creative_swap: z.boolean(),
  audience_change: z.boolean(),
  new_audience: z.boolean(),
  new_creatives: z.boolean(),
  /** Budget moved BETWEEN platforms (G27, decision 18). Absent reads as false — every row
   *  written before 20261005120000 has five keys — so a move waits for a person until
   *  someone turns this on for an autopilot portfolio. */
  budget_move: z.boolean().optional(),
});
export type AutopilotScopes = z.infer<typeof AutopilotScopesSchema>;
/** What a portfolio approves on its own before anyone ticks anything. Budget only: the
 *  creative path is repaired but not yet proven on a real brand, so nothing that reaches the
 *  canvas runs unattended. Matches the column default in 20260920140000. */
export const DEFAULT_AUTOPILOT_SCOPES: AutopilotScopes = {
  budget: true,
  creative_swap: false,
  audience_change: false,
  new_audience: false,
  new_creatives: false,
};
export const AUTOPILOT_SCOPE_COPY: Record<AutopilotScope, { label: string; body: string }> = {
  budget: {
    label: 'Budget moves',
    body: 'Applied automatically within the guardrails.',
  },
  creative_swap: {
    label: 'Creative rotation',
    body: 'Approves the recommendation and publishes the new ad paused beside the winner.',
  },
  audience_change: {
    label: 'Replace an audience',
    body: 'Approves the proposal; the new ad set is created paused, the current one keeps running until you switch over.',
  },
  new_audience: {
    label: 'Add an audience',
    body: 'Approves the proposal; the new ad set is created paused beside the current one.',
  },
  new_creatives: {
    label: 'Flash creatives',
    body: 'Generates variants into the Library; nothing is published.',
  },
  budget_move: {
    label: 'Move budget between platforms',
    body: 'Off by default, and we recommend a person approves these. When on, autopilot moves budget from the platform that pays more per result to the one that pays less, within each platform’s caps.',
  },
};

export const OptimizationModeSchema = z.enum(['efficiency', 'balanced', 'scale']);
export type OptimizationModeDto = z.infer<typeof OptimizationModeSchema>;

/** What a portfolio reallocates: ad-set daily budgets (`adset`), or CAMPAIGN budgets
 *  (`campaign` — CBO, daily or lifetime) across a bucket of campaigns. One level per
 *  portfolio; the engine + membership RPCs are entity-agnostic. */
export const PortfolioLevelSchema = z.enum(['adset', 'campaign']);
export type PortfolioLevel = z.infer<typeof PortfolioLevelSchema>;

/** The objective-specific efficiency language used everywhere an optimizer
 * portfolio is rendered. `denominatorMultiplier` keeps awareness honest: Meta
 * provides impressions, while operators reason about CPM (cost per thousand),
 * not cost per one impression. */
export const OptimizationMetricDefinitionSchema = z.object({
  objective: OptimizationObjectiveSchema,
  kpiField: z.enum([
    'purchases',
    'appInstalls',
    'signups',
    'leads',
    'landingPageViews',
    'impressions',
    'conversations',
    'linkClicks',
    'thruplays',
    'postEngagement',
    'clicks',
  ]),
  resultLabel: z.string(),
  costLabel: z.string(),
  targetLabel: z.string(),
  denominatorMultiplier: z.number().positive(),
});
export type OptimizationMetricDefinition = z.infer<typeof OptimizationMetricDefinitionSchema>;

const OPTIMIZATION_METRIC_DEFINITIONS: Record<
  z.infer<typeof OptimizationObjectiveSchema>,
  OptimizationMetricDefinition
> = {
  purchase: {
    objective: 'purchase',
    kpiField: 'purchases',
    resultLabel: 'Purchases',
    costLabel: 'CPA',
    targetLabel: 'Target CPA',
    denominatorMultiplier: 1,
  },
  app_install: {
    objective: 'app_install',
    kpiField: 'appInstalls',
    resultLabel: 'Installs',
    costLabel: 'CPI',
    targetLabel: 'Target CPI',
    denominatorMultiplier: 1,
  },
  signup: {
    objective: 'signup',
    kpiField: 'signups',
    resultLabel: 'Sign-ups',
    costLabel: 'Cost per sign-up',
    targetLabel: 'Target cost per sign-up',
    denominatorMultiplier: 1,
  },
  lead: {
    objective: 'lead',
    kpiField: 'leads',
    resultLabel: 'Leads',
    costLabel: 'CPL',
    targetLabel: 'Target CPL',
    denominatorMultiplier: 1,
  },
  traffic: {
    objective: 'traffic',
    kpiField: 'landingPageViews',
    resultLabel: 'Landing page views',
    costLabel: 'Cost per LPV',
    targetLabel: 'Target cost per LPV',
    denominatorMultiplier: 1,
  },
  awareness: {
    objective: 'awareness',
    kpiField: 'impressions',
    resultLabel: 'Impressions',
    costLabel: 'CPM',
    targetLabel: 'Target CPM',
    denominatorMultiplier: 1_000,
  },
  // The currencies real Meta ad sets declare but the original six objectives could not
  // express. Naming them precisely is the point: a "cost per conversation" rendered as
  // "CPA" is how a $39.48 messaging thread gets read as a $255.98 failed lead. The labels
  // mirror KPI_COST_LABEL in ../paid/kpi.ts — one vocabulary, not two.
  conversations: {
    objective: 'conversations',
    kpiField: 'conversations',
    resultLabel: 'Conversations',
    costLabel: 'Cost per conversation',
    targetLabel: 'Target cost per conversation',
    denominatorMultiplier: 1,
  },
  link_clicks: {
    objective: 'link_clicks',
    kpiField: 'linkClicks',
    resultLabel: 'Link clicks',
    costLabel: 'Cost per link click',
    targetLabel: 'Target cost per link click',
    denominatorMultiplier: 1,
  },
  thruplays: {
    objective: 'thruplays',
    kpiField: 'thruplays',
    resultLabel: 'ThruPlays',
    costLabel: 'Cost per ThruPlay',
    targetLabel: 'Target cost per ThruPlay',
    denominatorMultiplier: 1,
  },
  post_engagement: {
    objective: 'post_engagement',
    kpiField: 'postEngagement',
    resultLabel: 'Engagements',
    costLabel: 'Cost per engagement',
    targetLabel: 'Target cost per engagement',
    denominatorMultiplier: 1,
  },
  custom: {
    objective: 'custom',
    // `leads`, matching OBJECTIVE_PROFILES.custom in the engine — not because a custom
    // conversion IS a lead, but because an unresolved one has to borrow SOME calibration and
    // lead's is the cautious borrow. This said `purchases` while the engine said `leads`,
    // which measured the same portfolio two ways depending on which map was asked; the
    // comment claiming the field was "the analog's" was false, since it is written by hand.
    // A descriptor still decides the real analog upstream of both maps.
    kpiField: 'leads',
    // The LABELS are fallbacks a descriptor replaces. A card that renders "Conversions" for
    // an event the business calls "Demos booked" is the mislabelling this objective exists
    // to end, so the descriptor always wins.
    resultLabel: 'Conversions',
    costLabel: 'Cost per conversion',
    targetLabel: 'Target cost per conversion',
    denominatorMultiplier: 1,
  },
  clicks: {
    objective: 'clicks',
    kpiField: 'clicks',
    resultLabel: 'Clicks',
    // NOT "CPA". This counts every click including likes and comments — the weakest proxy
    // there is, and the one an ad that never converted anything looks good on.
    costLabel: 'Cost per click',
    targetLabel: 'Target cost per click',
    denominatorMultiplier: 1,
  },
};

/** Returns a safe purchase default for legacy or malformed portfolio records. */
export function getOptimizationMetricDefinition(
  objective: string | null | undefined,
): OptimizationMetricDefinition {
  const parsed = OptimizationObjectiveSchema.safeParse(objective);
  return OPTIMIZATION_METRIC_DEFINITIONS[parsed.success ? parsed.data : 'purchase'];
}

/** `expired` is terminal-by-staleness: pending recommendations are re-derived every
 *  cycle, so an untouched one ages out rather than lingering as a stale suggestion.
 *  Recs a human already turned into open work are never expired. */
export const RecommendationStatusSchema = z.enum([
  'pending',
  'approved',
  'rejected',
  'applied',
  'expired',
]);
export type RecommendationStatus = z.infer<typeof RecommendationStatusSchema>;

/** Whether the cycle's daily total is derived from live ad-set budgets or pinned by a human.
 *  See PortfolioConfigSchema.budget_source for why this exists. */
export const BudgetSourceSchema = z.enum(['observed', 'fixed']);
export type BudgetSource = z.infer<typeof BudgetSourceSchema>;

/** The trailing window read/analysis surfaces report on. */
export const LookbackWindowSchema = z.enum(['d7', 'd14', 'd30']);
export type LookbackWindow = z.infer<typeof LookbackWindowSchema>;

/** Opt-in to creative/ad-level analysis on one portfolio.
 *
 *  'on' folds the per-ad attribution series (paid_media.ad_breakdown_daily, already pulled
 *  every cycle) onto each snapshot, which is what lets the engine distinguish a creative
 *  that is DECAYING from one that is merely worse than the creative beside it. Off is
 *  today's behaviour exactly.
 *
 *  Deliberately not a `level` value: `level` picks the ingest scope and the applier's write
 *  field and is fixed at enrollment, whereas this is reversible on a live portfolio. */
export const CreativeAnalysisSchema = z.enum(['off', 'on']);
export type CreativeAnalysis = z.infer<typeof CreativeAnalysisSchema>;

/** The metric a portfolio's target is priced in, when it is not the objective's own.
 *
 *  Every objective already IS a metric definition (OPTIMIZATION_METRIC_DEFINITIONS), so
 *  the vocabulary is the objective enum itself: a `traffic` portfolio whose operator buys
 *  clicks sets `target_metric: 'link_clicks'` and the engine scores on CPC instead of cost
 *  per landing-page view. Null / absent ⇒ the objective's own metric — today's behaviour. */
export const TargetMetricSchema = OptimizationObjectiveSchema;
export type TargetMetric = z.infer<typeof TargetMetricSchema>;

/** How the operator typed the portfolio's budget. Presentation only: `period_budget` and
 *  `daily_total` remain the pacing inputs; this records which one the human authored so
 *  the form re-opens the way it was filled in and the other is shown as derived. */
export const BudgetGranularitySchema = z.enum(['daily', 'monthly', 'total']);
export type BudgetGranularity = z.infer<typeof BudgetGranularitySchema>;

/** Scale-mode growth plan: grow the daily total by `scale_growth_pct` (fraction) every
 *  `scale_cadence_days` while the portfolio meets its target, never above
 *  `scale_max_daily` when set. The engine already accepted a growth step and a ceiling;
 *  these are the stored inputs the scheduler passes it. */
export const ScaleGrowthPctSchema = z.number().gt(0).max(1);
export const ScaleCadenceDaysSchema = z.number().int().min(1).max(90);

/** One ABO campaign's observable daily pool: the sum of its ACTIVE ad sets that own a
 * daily_budget. Read-only metadata; it is deliberately not part of AdSetSnapshotSchema so
 * the optimization engine cannot accidentally treat it as an allocation input. */
export const AboCampaignBudgetSummarySchema = z.object({
  campaignId: z.string().min(1),
  campaignName: z.string().nullable(),
  activeDailyBudgetTotal: z.number().nonnegative(),
  activeAdsetCount: z.number().int().nonnegative(),
});
export type AboCampaignBudgetSummary = z.infer<typeof AboCampaignBudgetSummarySchema>;

/** Account-level observational rollup returned beside the ad-set snapshot fleet. All money
 * is in MAJOR units of `currency`, matching AdSetSnapshot.currentBudget. */
export const AboBudgetSummarySchema = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  activeDailyTotal: z.number().nonnegative(),
  campaigns: z.array(AboCampaignBudgetSummarySchema),
});
export type AboBudgetSummary = z.infer<typeof AboBudgetSummarySchema>;

/** One ad set's live Meta targeting spec, carried BESIDE the snapshot fleet rather than on
 *  each snapshot.
 *
 *  Two reasons it does not ride on AdSetSnapshot: the spec is large (it was 53% of every
 *  row on the ad-set listing path), and exactly one consumer wants it — the
 *  paid_media.adset_targeting_snapshots writer. Putting it on the snapshot would persist
 *  it into every cycle row for the benefit of nothing.
 *
 *  Defaulted to [] on the envelope so an edge deployed before it existed still parses:
 *  the service and the edge can be deployed in either order. */
export const AdsetTargetingSchema = z.object({
  adsetId: z.string().min(1),
  spec: z.record(z.string(), z.unknown()),
});
export type AdsetTargeting = z.infer<typeof AdsetTargetingSchema>;

/** What a recommendation asks a human to do. Closed, and shared, because the FRONTEND
 *  switches on it — an action feed groups by kind and renders a label and a control per
 *  kind, so a kind the engine emits and the FE has never heard of renders as nothing.
 *  `trigger` stays an open string by contrast: the rules layer mints `rule:<id>` values,
 *  and the FE only ever displays it.
 *
 *  Deliberately NOT used to parse stored rows. A row schema that rejects an unrecognized
 *  kind would drop real recommendations from a queue the moment the service ran ahead of
 *  the reader — the failure mode is silent and the data is already written. Parse rows
 *  permissively; switch on this. */
export const RecommendationKindSchema = z.enum([
  'pause',
  'creative_refresh',
  'audience_expand',
  'pause_ad',
  'variate_creative',
  'seed_experiment',
  /** Nothing is being served: un-pause it, un-enrol it, widen the audience, clear Meta's
   *  blocker. The one kind whose answer is never a creative. */
  'restore_delivery',
  /** Change a portfolio setting (the S-family): the engine's own guardrails got in the way of
   *  what it scored. Portfolio-level — its `adSetId` is the engine's PORTFOLIO_SCOPE sentinel. */
  'settings',
  /** A Google or TikTok platform-signal finding (`trigger` is `signal:<rule>`). Recommend-only. */
  'platform_signal',
  /** G27: budget moved from one platform to another in a mixed portfolio. */
  'budget_move',
]);
export type RecommendationKind = z.infer<typeof RecommendationKindSchema>;

/** An ad set not ACTIVE on Meta now that spent inside d14 (a member paused this week): its
 *  scoring windows only, carried beside the snapshot fleet so a portfolio's 7-day figure keeps
 *  the spend it made before it stopped. Never engine input — it has no budget and no status. */
export const InactiveAdsetWindowsSchema = z.object({
  id: z.string().min(1),
  windows: AdSetSnapshotSchema.shape.windows,
});
export type InactiveAdsetWindows = z.infer<typeof InactiveAdsetWindowsSchema>;

/** The paid-media-metrics snapshot envelope. `snapshots` stays unknown here so each consumer
 * can preserve its existing per-row malformed-data policy. Nullable defaults keep cache rows
 * written before budget summaries/freshness metadata backward compatible; `inactiveWindows`
 * is [] from an edge or cache row older than it. */
export const OptimizerSnapshotsEnvelopeSchema = z
  .object({
    snapshots: z.array(z.unknown()).catch([]).default([]),
    inactiveWindows: z.array(InactiveAdsetWindowsSchema).catch([]).default([]),
    /** The ad account's IANA timezone, which dated every window; null from an older edge. */
    timezone: z.string().min(1).nullable().catch(null).default(null),
    fetchedAt: z.string().datetime().nullable().catch(null).default(null),
    budgetSummary: AboBudgetSummarySchema.nullable().catch(null).default(null),
    targeting: z.array(AdsetTargetingSchema).catch([]).default([]),
  })
  .loose();
export type OptimizerSnapshotsEnvelope = z.infer<typeof OptimizerSnapshotsEnvelopeSchema>;

/** Meta delivery lifecycle for account inventory. This is deliberately separate from
 * AdSetStatusSchema: these values describe provider visibility, not engine scoring state. */
export const OptimizerAdsetInventoryLifecycleSchema = z.enum([
  'active',
  'recoverable',
  'archived',
  'deleted',
  'unknown',
]);
export type OptimizerAdsetInventoryLifecycle = z.infer<
  typeof OptimizerAdsetInventoryLifecycleSchema
>;

/** One account-wide Meta ad set available to portfolio membership controls. Money is in
 * account-currency MAJOR units. None of these rows are valid runCycle inputs. */
export const OptimizerAdsetInventoryItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().nullable(),
  campaignId: z.string().nullable(),
  campaignName: z.string().nullable(),
  configuredStatus: z.string().nullable(),
  effectiveStatus: z.string().nullable(),
  lifecycle: OptimizerAdsetInventoryLifecycleSchema,
  currentBudget: z.number().nonnegative().nullable(),
  optimizationGoal: z.string().nullable(),
  adCount: z.number().int().nonnegative(),
});
export type OptimizerAdsetInventoryItem = z.infer<typeof OptimizerAdsetInventoryItemSchema>;

/** Account inventory response. `partial` means a terminal-status supplement failed;
 * `truncated` means Meta still exposed another page after the bounded pagination limit. */
export const OptimizerAdsetInventoryEnvelopeSchema = z.object({
  adsets: OptimizerAdsetInventoryItemSchema.array().catch([]).default([]),
  fetchedAt: z.string().datetime().nullable().catch(null).default(null),
  partial: z.boolean().catch(false).default(false),
  truncated: z.boolean().catch(false).default(false),
});
export type OptimizerAdsetInventoryEnvelope = z.infer<typeof OptimizerAdsetInventoryEnvelopeSchema>;

/** Input to create a portfolio (maps to optimizer_create_portfolio's p_config). */
export const PortfolioConfigSchema = z
  .object({
    name: z.string().min(1),
    objective: OptimizationObjectiveSchema,
    /** adset (default) or campaign-level (CBO) reallocation. */
    level: PortfolioLevelSchema.default('adset'),
    mode: OptimizationModeSchema.default('balanced'),
    apply_mode: ApplyModeSchema.default('recommend'),
    daily_total: z.number().nonnegative(),
    period_budget: z.number().nonnegative().optional(),
    /** Where the cycle's daily total comes from. 'observed' (default) reallocates within the
     *  live sum of enrolled ad-set budgets, so gainers and losers net to zero. 'fixed' means
     *  a human set daily_total as a deliberate target and the total is allowed to move. */
    budget_source: BudgetSourceSchema.default('observed'),
    /** Trailing window every read/analysis surface reports on. Does not re-key the engine's
     *  d3/d7/d14 scoring blend — use `config.weights` for that. */
    lookback_window: LookbackWindowSchema.default('d14'),
    /** Flight window (YYYY-MM-DD). With period_budget set, these turn on real pacing. */
    period_start: z.string().date().optional(),
    period_end: z.string().date().optional(),
    cpa_target: z.number().positive().optional(),
    /** Which metric `cpa_target` is priced in. Absent ⇒ the objective's own. */
    target_metric: TargetMetricSchema.optional(),
    budget_granularity: BudgetGranularitySchema.default('daily'),
    /** Scale-mode growth plan (see ScaleGrowthPctSchema). Meaningful only with mode 'scale'. */
    scale_growth_pct: ScaleGrowthPctSchema.optional(),
    scale_cadence_days: ScaleCadenceDaysSchema.optional(),
    scale_max_daily: z.number().positive().optional(),
    velocity_cap_pct: z.number().min(0).max(5).optional(),
    /** Autopilot guardrails. max_daily_apply_minor: refuse autopilot if the daily pool
     *  exceeds this ceiling (MINOR units). max_change_pct_per_cycle: an autopilot change
     *  above this fraction is HELD for per-item human approval instead of auto-written. */
    max_daily_apply_minor: z.number().int().nonnegative().optional(),
    max_change_pct_per_cycle: z.number().min(0).optional(),
    /** DeepPartial<EngineConfig> overrides — kept loose; the engine validates. */
    config: z.record(z.string(), z.unknown()).optional(),
    /**
     * For objective = 'custom': what the advertiser calls the event this portfolio buys.
     * Captured at creation because a portfolio created against an unnamed event is already
     * reporting "conversions" by the time anyone opens it.
     */
    conversion_descriptor: conversionDescriptorSchema.optional(),
  })
  // The DB refuses an unguarded autopilot (optimizer_portfolios_autopilot_guardrails_chk);
  // say so at the contract so the wizard can enable autopilot at creation with defaults
  // instead of discovering the constraint as a 23514 after submit.
  .superRefine((config, ctx) => {
    if (
      config.apply_mode === 'autopilot' &&
      (!config.max_daily_apply_minor || !config.max_change_pct_per_cycle)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['apply_mode'],
        message: 'autopilot requires max_daily_apply_minor and max_change_pct_per_cycle, both > 0',
      });
    }
    if (
      config.mode === 'scale' &&
      (config.scale_growth_pct == null) !== (config.scale_cadence_days == null)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['scale_growth_pct'],
        message: 'scale_growth_pct and scale_cadence_days must be set together',
      });
    }
  });
export type PortfolioConfig = z.infer<typeof PortfolioConfigSchema>;

export const PortfolioStatusSchema = z.enum(['active', 'paused', 'archived']);
export type PortfolioStatus = z.infer<typeof PortfolioStatusSchema>;

/** POST /portfolios body — the service boundary around optimizer_create_portfolio. */
export const CreatePortfolioRequestSchema = z.object({
  brand_id: z.string().uuid(),
  ad_account_id: z.string().min(1),
  config: PortfolioConfigSchema,
});
export type CreatePortfolioRequest = z.infer<typeof CreatePortfolioRequestSchema>;

/** POST /portfolios response — the id of the newly created portfolio. */
export const CreatePortfolioResponseSchema = z.object({
  portfolio_id: z.string().uuid(),
});
export type CreatePortfolioResponse = z.infer<typeof CreatePortfolioResponseSchema>;

/** The DCO autogen block on a portfolio. One definition, shared by the Backend swap worker
 *  (which used to hand-copy it) and the Frontend patch. */
export const PortfolioAutogenSchema = z.object({
  enabled: z.boolean(),
  /**
   * The angles a human has already agreed this portfolio may sell on. The DCO picks
   * WITHIN this list and may never step outside it.
   *
   * This is the "not fake autonomous" line. The alternative — let the machine choose
   * an angle per creative and put an accept button under the finished design — asks a
   * person to judge a strategy from a picture, after the money to make it was already
   * spent. Approving the angle list once, up front, is the same consent taken at the
   * point where it is cheap and where it is actually about strategy.
   *
   * Drawn from the CLOSED global vocabulary, so an off-list value is a hard reject
   * rather than a coerce — a coerce would launder a hallucinated strategy into the
   * store as a legitimate-looking row. An empty or absent list means no angle has been
   * agreed, which is not the same as "any angle is fine".
   */
  allowedAngles: z.array(globalAngleIdSchema).max(29).optional(),
  /**
   * The saved Canvas workflow (a Technique — declared input and output ports) the DCO
   * runs to make the creative. Absent keeps the one-shot prompt path.
   */
  pipelineId: z.string().uuid().optional(),
  /**
   * The minimum number of days between AUTO-GENERATED swaps on the same ad. Default 7
   * when absent; 0 disables the cooldown.
   *
   * A minimum interval, not a scheduled swap date — a date needs something to run it,
   * an interval needs one predicate at enqueue. The floor exists because
   * `decision_outcomes` grades a swap on a 7-day delivery horizon: replacing a creative
   * inside that window destroys the measurement the swap was made to produce, and the
   * open-target unique index cannot express it (it releases the moment a job reaches
   * `published`).
   *
   * Applies to the generate lane only. A human attaching a creative to a renewal task
   * is a person deciding, and this was never a limit on people.
   */
  minSwapIntervalDays: z.number().min(0).max(365).optional(),
  /**
   * What makes the creative. Absent keeps today's arms (pipeline or one-shot image);
   * 'headless' routes the swap to the headless reels/stills director. Stamped onto the seed at
   * enqueue, like pipelineId, so the approved instruction is what the worker runs.
   */
  producer: z.enum(['image', 'headless']).optional(),
  /** Headless formats to make. Absent follows the winner's assetType (video → reel, image → stills). */
  headlessFormats: z
    .array(z.enum(['reel', 'stills']))
    .min(1)
    .max(2)
    .optional(),
  /** The language the headless creative is written in. Absent follows the winner's own copy. */
  language: z.string().min(2).max(12).optional(),
});
export type PortfolioAutogen = z.infer<typeof PortfolioAutogenSchema>;

/** Whitelisted patch for optimizer_update_portfolio (FE settings modal).
 *  Nullable fields (cpa_target, period_budget) can be cleared with null. */
export const UpdatePortfolioPatchSchema = z
  .object({
    name: z.string().min(1).optional(),
    /** Changing the objective changes the portfolio's KPI currency: enrolled ad sets
     *  buying the old event freeze as kpi_mismatch until moved. The Manage UI must
     *  surface that consequence before submitting this field. */
    objective: OptimizationObjectiveSchema.optional(),
    mode: OptimizationModeSchema.optional(),
    apply_mode: ApplyModeSchema.optional(),
    daily_total: z.number().nonnegative().optional(),
    period_budget: z.number().nonnegative().nullable().optional(),
    budget_source: BudgetSourceSchema.optional(),
    lookback_window: LookbackWindowSchema.optional(),
    creative_analysis: CreativeAnalysisSchema.optional(),
    /** Route approved creative recommendations to the MACHINE instead of a human task.
     *
     *  Read the consequence before exposing this: with `enabled: true`,
     *  optimizer_set_recommendation_status stops writing a renewal_tasks row and enqueues
     *  an optimizer.creative_swap_jobs row instead, which the swap worker produces an
     *  asset for and publishes as a NEW PAUSED ad beside the reference ad. Paused, never
     *  live — activation stays a human verdict — but an object IS created on the ad
     *  account. Default off, and it had no writer at all before this: every one of 153
     *  portfolios read `{}`, which is why 5 real human approvals produced 0 swap jobs. */
    autogen: PortfolioAutogenSchema.optional(),
    /** Partial: the panel sends the keys it changed; the RPC merges into the stored object. */
    autopilot_scopes: AutopilotScopesSchema.partial().optional(),
    // Flight window — null clears the date, returning the portfolio to unpaced.
    period_start: z.string().date().nullable().optional(),
    period_end: z.string().date().nullable().optional(),
    cpa_target: z.number().positive().nullable().optional(),
    // null returns the target to the objective's own metric.
    target_metric: TargetMetricSchema.nullable().optional(),
    budget_granularity: BudgetGranularitySchema.optional(),
    // Scale-mode growth plan — null clears (scale mode then grows nothing, as before).
    scale_growth_pct: ScaleGrowthPctSchema.nullable().optional(),
    scale_cadence_days: ScaleCadenceDaysSchema.nullable().optional(),
    scale_max_daily: z.number().positive().nullable().optional(),
    velocity_cap_pct: z.number().min(0).max(5).optional(),
    // Autopilot guardrails — null clears the cap (uncapped).
    max_daily_apply_minor: z.number().int().nonnegative().nullable().optional(),
    max_change_pct_per_cycle: z.number().min(0).nullable().optional(),
    status: PortfolioStatusSchema.optional(),
    /**
     * What the advertiser calls the conversion this portfolio buys, when the objective is
     * 'custom'. Sent WHOLE (the RPC replaces the object, it does not merge): a descriptor
     * half of which is the previous event is a descriptor nobody can read. null clears it,
     * which is what leaving 'custom' means.
     */
    conversion_descriptor: conversionDescriptorSchema.nullable().optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: 'Patch must set at least one field',
  });
export type UpdatePortfolioPatch = z.infer<typeof UpdatePortfolioPatchSchema>;

/** PATCH /portfolios/:id response — echoes the updated (loose) portfolio row so
 *  the FE settings modal can reconcile without a follow-up read. */
export const UpdatePortfolioResponseSchema = z.object({
  portfolio_id: z.string().uuid(),
  portfolio: z.record(z.string(), z.unknown()).nullable().optional(),
});
export type UpdatePortfolioResponse = z.infer<typeof UpdatePortfolioResponseSchema>;

/** Enroll ad sets into a portfolio. Exactly one of adset_ids | campaign_id
 *  (campaign_id is expanded to its ad sets service-side). `adset_names` is an
 *  optional id→name map the client supplies so the plain-text ad-set name is
 *  persisted at enroll time (the dashboard otherwise renders raw Meta ids). */
export const EnrollRequestSchema = z
  .object({
    portfolio_id: z.string().uuid(),
    adset_ids: z.array(z.string()).min(1).optional(),
    campaign_id: z.string().optional(),
    adset_names: z.record(z.string(), z.string()).optional(),
  })
  .refine((d) => Boolean(d.adset_ids) !== Boolean(d.campaign_id), {
    message: 'Provide exactly one of adset_ids or campaign_id',
  });
export type EnrollRequest = z.infer<typeof EnrollRequestSchema>;

/** How a `campaign_id` enrollment resolved. Present ONLY on the campaign path, and only
 *  when the ad-set snapshot read SUCCEEDED — a failed read is a 502 with
 *  `reason: 'snapshot_read_failed'`, never a 200 with `enrolled: 0`. Without this the two
 *  are the same empty answer, and a dead Meta token reads as "the campaign has no ad sets". */
export const EnrollExpansionSchema = z.object({
  campaign_id: z.string(),
  snapshots_read: z.number().int().nonnegative(),
  matched: z.number().int().nonnegative(),
  outcome: z.enum(['expanded', 'no_adsets_matched']),
});
export type EnrollExpansion = z.infer<typeof EnrollExpansionSchema>;

/** An ad set taken from another portfolio to satisfy this enrollment. The global partial
 *  unique index (one ACTIVE enrollment per ad set) means enrolling a claimed ad set is
 *  always a move, never a copy — so the caller must be able to say which portfolio lost it
 *  rather than surfacing a constraint violation. */
export const EnrollMovedAdsetSchema = z.object({
  adset_id: z.string(),
  from_portfolio_id: z.string().uuid(),
  from_portfolio_name: z.string().nullable().optional(),
  /** The ad set came from a DIFFERENT brand's portfolio. Permitted only when the caller is
   *  edit-qualified there, and always disclosed — a silent cross-brand steal would be worse
   *  than the refusal it replaced. */
  cross_brand: z.boolean().optional(),
});
export type EnrollMovedAdset = z.infer<typeof EnrollMovedAdsetSchema>;

export const EnrollResultSchema = z.object({
  /** Ad sets that were not already actively enrolled in this portfolio. */
  enrolled: z.number().int().nonnegative(),
  first_cycle: z.literal('queued'),
  /** Absent on older responses; treat as empty. */
  moved: z.array(EnrollMovedAdsetSchema).default([]),
  expansion: EnrollExpansionSchema.optional(),
});
export type EnrollResult = z.infer<typeof EnrollResultSchema>;

/** POST /enroll response — canonical `*Response` name for the route/MCP phases
 *  (same shape as EnrollResultSchema, kept for back-compat). */
export const EnrollResponseSchema = EnrollResultSchema;
export type EnrollResponse = z.infer<typeof EnrollResponseSchema>;

/** Trigger a cycle: either an enrolled portfolio, or an ad-hoc set. */
export const RunCycleRequestSchema = z.union([
  // Enrolled portfolio. brandId + accountId are optional context: the optimizer-run
  // edge verifies them against the caller's brand access (mirrors optimizer-suggest);
  // cron / the standalone service call with only portfolio_id.
  z.object({
    portfolio_id: z.string().uuid(),
    brandId: z.string().uuid().optional(),
    accountId: z.string().optional(),
  }),
  z.object({
    brand_id: z.string().uuid(),
    ad_account_id: z.string(),
    adset_ids: z.array(z.string()).min(1),
    objective: OptimizationObjectiveSchema,
    mode: OptimizationModeSchema.optional(),
    total: z.number().nonnegative().optional(),
  }),
]);
export type RunCycleRequest = z.infer<typeof RunCycleRequestSchema>;

/** Why a cycle produced no run. Both are HTTP 200 with `runId: null` — a skip is a
 *  SUCCESSFUL, ACTIONABLE outcome, not an outage:
 *    - `no_adsets`    — nothing is enrolled in the portfolio yet.
 *    - `no_snapshots` — ingest returned nothing for the enrolled entities (an expired
 *                       Meta token, or no active/spending ad sets).
 *  Mirrors CycleOutcome['skipped'] (Continuum-Optimizer/src/types.ts). */
export const CycleSkipReasonSchema = z.enum(['no_adsets', 'no_snapshots']);
export type CycleSkipReason = z.infer<typeof CycleSkipReasonSchema>;

/** POST /cycle response — mirrors the optimizer service's CycleOutcome EXACTLY
 *  (Continuum-Optimizer/src/types.ts; produced by runPortfolioCycle, scheduler.ts,
 *  on both its ran path and its skip path).
 *
 *  Every outcome field is a COUNT, not a row array. The rows themselves are read back
 *  through optimizer_get_portfolio_performance (CycleRunReportSchema below) — this
 *  envelope only tallies what the cycle did.
 *
 *  DELIBERATELY NARROW, and that is not a violation of the "wire DTOs stay loose" rule:
 *  that rule is for read models the DB hands us as opaque jsonb. This is a struct we
 *  author on BOTH sides, and a loose schema here is precisely what let the Frontend
 *  mis-read a real, persisted run as an outage — `recommendations`/`applied`/`failed`
 *  were declared as arrays while the service has always sent counts, so safeParse could
 *  never succeed and every "Run now" click reported "Optimizer service not live yet".
 *  `.loose()` is applied ONLY so a NEW service-side field cannot break a deployed FE;
 *  do NOT give the counters defaults, which would resurrect that same class of bug. */
export const RunCycleResponseSchema = z
  .object({
    portfolioId: z.string().uuid(),
    /** null IFF the cycle was SKIPPED — no optimizer.cycle_runs row was persisted. */
    runId: z.string().uuid().nullable(),
    snapshotCount: z.number().int().nonnegative(),
    /** How many recommendations the engine raised this cycle. */
    recommendations: z.number().int().nonnegative(),
    applied: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
    /** Writes skipped because the ledger showed the same target already applied/in-flight. */
    deduped: z.number().int().nonnegative(),
    /** Changed budgets NOT written because the applier is a dry-run/soak stub. */
    stubbed: z.number().int().nonnegative(),
    /** Autopilot changes parked over the %-cap for per-item human approval. */
    held: z.number().int().nonnegative(),
    /** Present ONLY on a skipped cycle. */
    skipped: CycleSkipReasonSchema.optional(),
  })
  .loose();
export type RunCycleResponse = z.infer<typeof RunCycleResponseSchema>;

/** FE performance-tab read model — the shape optimizer_get_portfolio_performance
 *  returns. LOOSE on purpose (DB jsonb in; FE narrows the fields it reads). */
export const CycleRunReportSchema = z.object({
  portfolio: z.record(z.string(), z.unknown()).nullable(),
  latest_run: z.record(z.string(), z.unknown()).nullable(),
  latest_items: z.array(z.record(z.string(), z.unknown())),
  recommendations: z.array(z.record(z.string(), z.unknown())),
  history: z.array(z.record(z.string(), z.unknown())),
  /** The latest ready daily brief (optimizer.portfolio_daily_briefs), when one exists. */
  hero_brief: z.record(z.string(), z.unknown()).nullable().optional(),
});
export type CycleRunReport = z.infer<typeof CycleRunReportSchema>;

// ── Narrow row schemas over the loose report ─────────────────────────────────
// The report envelope stays loose (rule above), but the FE parses each row ONCE
// at its API boundary with these instead of probing fields ad hoc. All are
// `.loose()`: to_jsonb(row) carries every table column and may grow — unknown
// keys pass through, known keys are validated.

/** engine ItemDiagnostics fields the FE renders (ci bars + realloc narrative). */
export const CycleItemDiagnosticsSchema = z
  .object({
    score3d: z.number().optional(),
    score7d: z.number().optional(),
    // Declared so the per-move "why" can quote all three windows and say whether they
    // agree. Already present in the engine's ItemDiagnostics; this only types them.
    score14d: z.number().optional(),
    compositeScore: z.number().optional(),
    portfolioShare: z.number().optional(),
    /** The engine's per-item budgets, in the order it derives them:
     *  rawBudget = portfolioShare x pool (pre-constraint), then velocityCapped = that raw
     *  figure clamped to the ad set's per-cycle velocity band. They are BUDGETS, not flags
     *  — see ItemDiagnostics in packages/optimization-engine/src/types.ts, where both are
     *  `number`. velocityCapped was declared here as z.boolean(), which every real row
     *  failed; because the row schemas narrow the whole report at once, ONE bad field
     *  emptied latest_items AND nulled latest_run for every portfolio. That is what hid
     *  every budget move from the Actions queue and pinned freshly-read portfolios on
     *  "Scoring your first cycle…". Loose containers do not save a wrongly-typed field:
     *  unknown keys pass, declared ones are enforced. */
    rawBudget: z.number().optional(),
    velocityCapped: z.number().optional(),
    // When present, the ad set was HELD (budget unchanged on purpose) — the FE
    // renders a labeled "Held" state instead of a $0.00 change.
    freezeReason: FreezeReasonSchema.optional(),
    // True when the item was held this cycle for ANY reason — with no freezeReason it was an
    // operator or rule hold, or an entity not being served (its `delivery` read says so).
    freeze: z.boolean().optional(),
    ci: z
      .object({
        cpa: z.number().optional(),
        lo: z.number().optional(),
        /** null when the window has ZERO events: spend ÷ 0 has no upper bound. The engine's
         *  costInterval returns exactly that (CpaInterval.hi: number | null) and every reader
         *  has to say so — see upperBoundMissingBecause. Declared as a plain number, one
         *  zero-conversion ad set failed the whole report and blanked the portfolio. cpa/lo
         *  come back as 0 on that row: a sentinel, not a measured cost. */
        hi: z.number().nullable().optional(),
        events: z.number().optional(),
      })
      .loose()
      .nullable()
      .optional(),
    /** Was this ad set being SERVED this cycle, and what did Meta say about it. The engine
     *  attaches its DeliveryRead to each reallocation item, and cycle_items stores the item
     *  verbatim, so this arrives with no schema change on the SQL side.
     *
     *  Every field is optional AND nullable, deliberately. `state` is not an enum here for
     *  the reason written above `rawBudget`: these row schemas narrow the whole report at
     *  once, so one field that rejects a real value empties `latest_items` and nulls
     *  `latest_run` for every portfolio. A new delivery state added on the service side
     *  must degrade to "no chip", never to an empty dashboard. */
    delivery: z
      .object({
        state: z.string().optional(),
        darkDays: z.number().nullable().optional(),
        impressionsWow: z.number().nullable().optional(),
        reachExpansion: z.number().nullable().optional(),
        blockers: z.array(z.string()).optional(),
        learningStage: z.string().nullable().optional(),
      })
      .loose()
      .nullable()
      .optional(),
  })
  .loose();
export type CycleItemDiagnostics = z.infer<typeof CycleItemDiagnosticsSchema>;

/** One optimizer.cycle_items row inside CycleRunReport.latest_items. */
/** Per-item apply state. 'held' is an AUTOPILOT change parked over the portfolio's
 *  max_change_pct_per_cycle — scored, too large to auto-write, waiting on a human.
 *  'approved_pending' is one a human approved (optimizer_request_apply_item) and the
 *  service's /apply/approved will execute. Mirrors optimizer_cycle_items_apply_status_chk. */
export const CycleItemApplyStatusSchema = z.enum([
  'applied',
  'failed',
  'skipped',
  'held',
  'approved_pending',
]);
export type CycleItemApplyStatus = z.infer<typeof CycleItemApplyStatusSchema>;

export const CycleItemRowSchema = z
  .object({
    adset_id: z.string(),
    /** Enroll-time name merged in by optimizer_get_portfolio_performance; null when the
     *  ad set was never enrolled in this portfolio (stale/unenrolled rows). */
    adset_name: z.string().nullable().optional(),
    current_budget: z.number().nullable(),
    final_budget: z.number().nullable(),
    change_abs: z.number().nullable(),
    change_pct: z.number().nullable(),
    composite_score: z.number().nullable().optional(),
    diagnostics: CycleItemDiagnosticsSchema.nullable().optional(),
    // optimizer_get_portfolio_performance returns the whole cycle_items row (to_jsonb),
    // so these arrive already — declaring them is what makes a held item renderable.
    apply_status: CycleItemApplyStatusSchema.nullable().optional(),
    /** Why a 'skipped' item was not applied; 'voided: <reason>' when the database withdrew it
     *  (an enrollment move, an unenroll, an archive). */
    apply_error: z.string().nullable().optional(),
    apply_requested_by: z.string().nullable().optional(),
    apply_requested_at: z.string().nullable().optional(),
    /** The move's "why" in a sentence, written at cycle time (optimizer.cycle_items.reason).
     *  `diagnostics` carries the SCORES behind the move; this carries the reason a reader can
     *  act on, and it is what the apply copies into apply_audits.justification. Optional: rows
     *  scored before the column existed have none. */
    reason: z.string().nullable().optional(),
  })
  .loose();
export type CycleItemRow = z.infer<typeof CycleItemRowSchema>;

/** One optimizer.recommendations row inside CycleRunReport.recommendations. */
/** The structured figure behind a recommendation's prose `reason` — what the engine measured,
 *  against what, over which window, and the daily money at stake. Lets the queue sort by
 *  impact and render one evidence line per row instead of re-parsing sentences. Optional:
 *  rows written before the engine carried it have none. */
export const RecommendationEvidenceSchema = z
  .object({
    metric: z.string(),
    value: z.number(),
    comparator: z.string(),
    threshold: z.number().nullable(),
    window: z.enum(['d3', 'd7', 'd14']),
    estImpactPerDay: z.number().nullable(),
    source: z.string(),
    /** S1 only: of `moves` movable items, `atCap` sat AT the velocity cap (the share S1 fires
     *  on) and `breached` went PAST it, so the cap did not bind them. Absent on rows written
     *  before the engine told the two apart; a malformed value reads as absent. */
    capBinding: z
      .object({
        atCap: z.number().int().nonnegative(),
        breached: z.number().int().nonnegative(),
        moves: z.number().int().nonnegative(),
      })
      .optional()
      .catch(undefined),
    /** D1 only: the calendar day (YYYY-MM-DD) the ad set went missing, in the ad account's
     *  timezone (UTC when the cycle held none). Count days from it at read time; `value` is
     *  frozen at cycle time. Absent on older rows; a malformed value reads as absent. */
    missingSinceDay: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .catch(undefined),
  })
  .loose();
export type RecommendationEvidence = z.infer<typeof RecommendationEvidenceSchema>;

/** The winning ad behind a "make variations of the winner" recommendation (engine rule C2),
 *  carried as `evidence.winner`. The ad's OWN cost per result over the standing's window —
 *  not the ad set's, which is what the cycle's interval bounds — so a card can place the ad
 *  on its ad set's range without reading the prose `reason`.
 *
 *  Priced or absent, never zero: a winner that bought nothing has no cost per result, and
 *  the engine omits the field rather than write a 0 a card would draw as a real figure. */
export const RecommendationWinnerSchema = z.object({
  ad_id: z.string().min(1),
  ad_name: z.string().nullable(),
  cost_per_result: z.number().finite().positive(),
  results: z.number().finite().positive(),
  spend: z.number().finite().positive(),
});
export type RecommendationWinner = z.infer<typeof RecommendationWinnerSchema>;

/**
 * The winner an evidence object carries, or null.
 *
 * Parsed at the read, not in `RecommendationEvidenceSchema`: evidence is `.loose()` so a new
 * key reaches the queue with no migration, and a malformed winner must read as "no winner",
 * never fail the whole report's parse.
 */
export function recommendationWinnerOf(evidence: unknown): RecommendationWinner | null {
  if (!evidence || typeof evidence !== 'object') return null;
  const raw = (evidence as { winner?: unknown }).winner;
  if (raw == null) return null;
  const parsed = RecommendationWinnerSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export const RecommendationRowSchema = z
  .object({
    id: z.string().uuid(),
    adset_id: z.string(),
    /** Enroll-time name merged in by optimizer_get_portfolio_performance; null when the
     *  ad set was never enrolled in this portfolio. */
    adset_name: z.string().nullable().optional(),
    /** The specific AD this is about. Non-null on the creative-level kinds (pause_ad,
     *  variate_creative); null on the ad-set-level ones. Without it, "your creative is worn
     *  out" across five creatives gives you five suspects and no defendant. */
    ad_id: z.string().nullable().optional(),
    // pause | creative_refresh | audience_expand | pause_ad | variate_creative | seed_experiment
    kind: z.string(),
    trigger: z.string(),
    severity: z.string().nullable(),
    reason: z.string().nullable(),
    status: z.string(),
    /** The generation seed on a variate_creative / seed_experiment: the winning creative's
     *  labels, its Library asset, and the deterministic citations the brief is grounded on. */
    seed: z.record(z.string(), z.unknown()).nullable().optional(),
    /** Structured evidence (see RecommendationEvidenceSchema); null on rows written before
     *  the engine carried it. */
    evidence: RecommendationEvidenceSchema.nullable().optional(),
    /** The cycle that last (re)asserted this recommendation. A row a later cycle no longer
     *  raises is superseded, so a pending row always belongs to the latest run. */
    run_id: z.string().nullable().optional(),
    /** Set when a data-driven rule produced this row — the join key to its evaluation. */
    rule_id: z.string().nullable().optional(),
    /** Which channel decided it: a human verdict, or a human-granted standing rule. */
    decided_via: z.string().nullable().optional(),
    created_at: z.string().optional(),
  })
  .loose();
export type RecommendationRow = z.infer<typeof RecommendationRowSchema>;

/** Request to the optimizer-insight edge fn: generate/fetch a plain-language
 *  rephrasing of a recommendation's deterministic reason. `insightKey` is the DB
 *  recommendation id for enrolled recs, or a content hash (wi_<fnv1a>) for
 *  client-side what-if recs. `reason` is the grounding source — the model rephrases
 *  it and never introduces a figure not present in it. */
export const OptimizerInsightRequestSchema = z.object({
  brandId: z.string(),
  insightKey: z.string().min(1),
  adsetId: z.string(),
  reason: z.string().min(1),
  kind: z.string(),
  trigger: z.string(),
  severity: z.string().nullable().optional(),
});
export type OptimizerInsightRequest = z.infer<typeof OptimizerInsightRequestSchema>;

/** Response from optimizer-insight. `source` distinguishes a durable cache hit,
 *  fresh Gemini output, and the deterministic-reason fallback (Gemini unavailable). */
export const OptimizerInsightResponseSchema = z.object({
  insight: z.string(),
  source: z.enum(['cache', 'gemini', 'reason']),
});
export type OptimizerInsightResponse = z.infer<typeof OptimizerInsightResponseSchema>;

/** Cycle-level Confidence (optimizer.cycle_runs.confidence jsonb). Aligned with
 *  the optimizer wire `Confidence` shape (see ConfidenceSchema)
 *  but kept `.loose()` and all-optional for DB reads — the row is opaque jsonb and
 *  older rows may predate a field. `band` stays a loose string on read. */
/** One thing the account could do to raise its data confidence (engine
 *  ConfidenceActionable). Absent on runs recorded before the engine carried it. */
export const ConfidenceActionableSchema = z
  .object({
    code: z.string(),
    adsetIds: z.array(z.string()).default([]),
    spendShare: z.number().nullable().optional(),
    projectedScore: z.number().nullable().optional(),
    message: z.string(),
  })
  .loose();
export type ConfidenceActionable = z.infer<typeof ConfidenceActionableSchema>;

export const RunConfidenceSchema = z
  .object({
    /** DATA confidence on runs recorded after Sept 18 2026 (sample × consistency, geometric
     *  mean); the older three-term product on runs before. `predictiveness` is a disclosure
     *  on the new runs and a factor on the old ones — the FE reads it as a note either way. */
    score: z.number().optional(),
    predictiveness: z.number().optional(),
    sampleSize: z.number().optional(),
    consistency: z.number().optional(),
    events: z.number().optional(),
    band: z.string().optional(),
    underFloor: z
      .object({ adsetIds: z.array(z.string()).default([]), floorEvents: z.number() })
      .nullable()
      .optional(),
    actionables: z.array(ConfidenceActionableSchema).optional(),
  })
  .loose();
export type RunConfidence = z.infer<typeof RunConfidenceSchema>;

/** The engine's pacing verdict as persisted on optimizer.cycle_runs.pacing.
 *
 *  `dailyTotal`/`pacingRatio`/`status`/`note` have always been stored. The flight STATE
 *  (`periodBudget`, `periodDays`, `dayIndex`, `actualSpendToDate`) was computed and dropped,
 *  which is why the dashboard's pacing gauge could never draw "spent vs plan": it needs the
 *  budget and the spend on the same row. `source` says whether the number came from a real
 *  flight window ('pacing') or is the flat fallback ('observed' / 'fixed'), because the
 *  fallback also reports `status: 'on_track'` and must not render as a green gauge. Rows
 *  from before the fields existed carry none of them. Loose: the engine may grow it.
 *
 *  `periodStart` / `periodEnd` / `planVersion` (the scheduler's stamp, on 'pacing' only) name
 *  the FLIGHT the verdict was computed against. The portfolio row keeps moving after the run
 *  (a rebase, a new budget) and the verdict does not: `pacingPlanFreshness` (pacing-plan.ts)
 *  compares the stamp with the row the block is read beside, so a verdict about a plan the
 *  flight no longer has is labelled stale instead of badged as current. */
export const CycleRunPacingSchema = z
  .object({
    dailyTotal: z.number(),
    idealCumulative: z.number(),
    pacingRatio: z.number(),
    status: z.string(),
    note: z.string(),
    source: z.enum(['pacing', 'observed', 'fixed']).optional(),
    periodBudget: z.number().optional(),
    periodDays: z.number().optional(),
    dayIndex: z.number().optional(),
    actualSpendToDate: z.number().optional(),
    periodStart: z.string().optional(),
    periodEnd: z.string().optional(),
    planVersion: z.string().optional(),
  })
  .loose();
export type CycleRunPacing = z.infer<typeof CycleRunPacingSchema>;

/** What scale mode did this cycle, when the portfolio is in scale mode. */
export const CycleRunScaleSchema = z
  .object({
    stepped: z.boolean(),
    from: z.number(),
    to: z.number(),
    ceiling: z.number().nullable(),
    reason: z.string(),
  })
  .loose();
export type CycleRunScale = z.infer<typeof CycleRunScaleSchema>;

/** One optimizer.cycle_runs row (latest_run + history entries). */
export const CycleRunRowSchema = z
  .object({
    id: z.string().uuid(),
    cycle_ts: z.string(),
    mode: z.string(),
    allocated_total: z.number().nullable().optional(),
    conserved: z.boolean().nullable().optional(),
    confidence: RunConfidenceSchema.nullable().optional(),
    // Declared so the parse keeps it: an undeclared key on a z.object is stripped, which is
    // exactly how the pacing gauge read `undefined` off a row that stored the field.
    pacing: CycleRunPacingSchema.nullable().optional(),
  })
  .loose();
export type CycleRunRow = z.infer<typeof CycleRunRowSchema>;

/** The optimizer.portfolios row inside CycleRunReport.portfolio. */
export const PortfolioRowSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    mode: z.string(),
    apply_mode: z.string(),
    autopilot_scopes: AutopilotScopesSchema.catch(DEFAULT_AUTOPILOT_SCOPES).optional(),
    status: z.string(),
    level: z.string().optional(),
    daily_total: z.number().nullable().optional(),
    period_budget: z.number().nullable().optional(),
    budget_source: z.string().nullable().optional(),
    lookback_window: z.string().nullable().optional(),
    period_start: z.string().nullable().optional(),
    period_end: z.string().nullable().optional(),
    cpa_target: z.number().nullable().optional(),
    target_metric: z.string().nullable().optional(),
    budget_granularity: z.string().nullable().optional(),
    scale_growth_pct: z.number().nullable().optional(),
    scale_cadence_days: z.number().nullable().optional(),
    scale_max_daily: z.number().nullable().optional(),
    last_scaled_at: z.string().nullable().optional(),
    velocity_cap_pct: z.number().nullable().optional(),
  })
  .loose();
export type PortfolioRow = z.infer<typeof PortfolioRowSchema>;

/** CycleRunReport with every row narrowed — what the FE's parseReport returns. */
export const ParsedCycleRunReportSchema = z.object({
  portfolio: PortfolioRowSchema.nullable(),
  latest_run: CycleRunRowSchema.nullable(),
  latest_items: z.array(CycleItemRowSchema),
  recommendations: z.array(RecommendationRowSchema),
  history: z.array(CycleRunRowSchema),
  hero_brief: portfolioBriefRowSchema.nullable().optional(),
});
export type ParsedCycleRunReport = z.infer<typeof ParsedCycleRunReportSchema>;

/** Where a portfolio's enrolled ad sets stand on Meta, from the missing_since stamps
 *  optimizer_mark_roster_presence writes before the scheduler's no_snapshots return. */
export const PortfolioRosterStateSchema = z.enum(['empty', 'present', 'partial', 'absent']);
export type PortfolioRosterState = z.infer<typeof PortfolioRosterStateSchema>;

/** Why a portfolio's latest cycle no longer stands, in optimizer_list_portfolios' precedence:
 *  nothing enrolled, the whole roster gone from the platform, or a missed cycle. */
export const PortfolioWithdrawnReasonSchema = z.enum([
  'no_members',
  'roster_absent',
  'missed_cycles',
]);
export type PortfolioWithdrawnReason = z.infer<typeof PortfolioWithdrawnReasonSchema>;

/** One row of optimizer_list_portfolios — the Overview/Portfolios list model.
 *  DB-derived, so objective/mode/apply_mode stay loose strings (FE narrows). */
export const PortfolioListItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  ad_account_id: z.string().nullable(),
  objective: z.string(),
  level: z.string().default('adset'),
  mode: z.string(),
  apply_mode: z.string(),
  daily_total: z.number().nullable(),
  period_budget: z.number().nullable(),
  // Same declare-or-be-stripped rule as the autopilot fields below: optimizer_list_portfolios
  // returns these, and an undeclared budget_source reads as undefined, which the FE would
  // render as a fixed target the user never set.
  budget_source: z.string().nullable().optional(),
  lookback_window: z.string().nullable().optional(),
  // Declared for the same reason as budget_source above: optimizer_list_portfolios returns
  // it, and an UNDECLARED field is stripped by this parse — after which the Manage panel
  // would render the opt-in as 'off' on a portfolio that is actually 'on'.
  creative_analysis: z.string().nullable().optional(),
  period_start: z.string().nullable().optional(),
  period_end: z.string().nullable().optional(),
  cpa_target: z.number().nullable().optional(),
  // Plan / target / scale fields. Same declare-or-be-stripped rule as everything above.
  target_metric: z.string().nullable().optional(),
  budget_granularity: z.string().nullable().optional(),
  scale_growth_pct: z.number().nullable().optional(),
  scale_cadence_days: z.number().nullable().optional(),
  scale_max_daily: z.number().nullable().optional(),
  last_scaled_at: z.string().nullable().optional(),
  velocity_cap_pct: z.number().nullable().optional(),
  status: z.string(),
  next_realloc_at: z.string().nullable(),
  adset_count: z.number().int().nonnegative(),
  pending_recommendations: z.number().int().nonnegative(),
  /** Actionable budget moves on the LATEST cycle run: held, approved_pending, or a scored
   *  change not yet written. Budget moves are optimizer.cycle_items, NOT recommendations —
   *  a portfolio can have real work to approve with pending_recommendations at 0. Undeclared
   *  here, z.object strips the key optimizer_list_portfolios returns and the Actions queue
   *  filters that portfolio out entirely. Defaulted so a caller on an older RPC still parses. */
  pending_budget_moves: z.number().int().nonnegative().default(0),
  // Autopilot state. optimizer_list_portfolios returns all three; they must be DECLARED
  // here or z.object strips them and the FE reads undefined (which is how the paused
  // banner and the guardrail gate silently read as "not paused" / "no caps").
  autopilot_paused: z.boolean().nullable().optional(),
  autopilot_scopes: AutopilotScopesSchema.catch(DEFAULT_AUTOPILOT_SCOPES).optional(),
  /** Who autonomous approvals are attributed to; both null = nobody, so nothing runs alone. */
  apply_mode_changed_by: z.string().uuid().nullable().optional(),
  autopilot_scopes_changed_by: z.string().uuid().nullable().optional(),
  max_daily_apply_minor: z.number().nullable().optional(),
  max_change_pct_per_cycle: z.number().nullable().optional(),
  /**
   * For objective = 'custom': what the advertiser calls the event they buy.
   *
   * Declare-or-be-stripped again, and `.catch(null)` on top: a stored blob written before
   * the shape settled must cost that portfolio its descriptor, never its row — a row that
   * fails to parse disappears from the list entirely.
   */
  conversion_descriptor: conversionDescriptorSchema.nullable().catch(null).optional(),
  /**
   * Staleness, from migration 20260923202000 (optimizer_list_portfolios re-authored).
   *
   * A portfolio dead on Meta for two months read `status: active · next cycle tomorrow`,
   * because the claim reschedules next_realloc_at unconditionally. These five say what the
   * schedule cannot: when a cycle last actually LANDED (max(cycle_runs.cycle_ts) — derived,
   * so the claim cannot bump it), how many whole days the portfolio has gone past a missed
   * cycle, and what the missing_since stamps say about its roster on Meta.
   *
   * Nullable AND optional, declare-or-be-stripped again: until the migration is applied the
   * RPC returns none of them, and an undeclared key is stripped by this parse — which is why
   * the screen could not have shown them even if the read had. Every consumer renders
   * exactly as before when they are absent.
   */
  last_actual_cycle_at: z.string().nullable().optional(),
  /** The daily budget the last cycle conserved (its run's total_budget; null before any). On
   *  budget_source 'observed' this is the plan — daily_total is a creation-time sum that kept
   *  paused and ended members (PP-DT-B-portfolio-plan-counts-paused-campaigns). */
  conserved_daily_total: z.number().nullable().optional(),
  /** Whole days since the last actual cycle (or creation) once the gap reaches two
   *  cycle_intervals; null while fresh. Mirrors Continuum-Optimizer/src/staleness.ts. */
  stale_for_days: z.number().int().nonnegative().nullable().optional(),
  /** 'empty' nothing enrolled · 'present' all on Meta · 'partial' some gone · 'absent' all
   *  gone. `.catch(null)`: an unknown state costs the portfolio its roster read, never its
   *  row — a row that fails to parse disappears from the list entirely. */
  roster_state: PortfolioRosterStateSchema.nullable().catch(null).optional(),
  /** max(missing_since) over the active roster when ALL of it is absent — since the LAST
   *  member went missing (20261014225136); null otherwise. */
  roster_absent_since: z.string().nullable().optional(),
  /** Active enrollments currently absent from Meta. */
  roster_missing_count: z.number().int().nonnegative().nullable().optional(),
  /**
   * Whether the latest cycle's moves can still be acted on, from migration 20261014225136.
   * False when there is no run, a cycle was missed, or the roster is empty or gone; its moves
   * are then withdrawn (show them read-only) and pending_budget_moves reads 0. Defaulted so a
   * payload from the RPC before the migration parses, and null means "not said", never false.
   */
  last_cycle_current: z.boolean().nullable().default(null),
  /** Why the latest cycle is not current; null while current, and for a portfolio with
   *  members that has not cycled yet. `.catch(null)`: an unknown reason costs the row its
   *  reason, never the row. */
  withdrawn_reason: PortfolioWithdrawnReasonSchema.nullable().default(null).catch(null),
  /** The platforms the portfolio's accounts are on (its own platform and every
   *  portfolio_platforms row), Meta first. A platform tab lists a portfolio by these, never by
   *  the one ad account the page has selected. Empty from a server before 20261015160023: the
   *  reader then falls back to the portfolio's account. An unknown platform is dropped. */
  platforms: z
    .array(z.unknown())
    .default([])
    .catch([])
    .transform((rows) =>
      rows.flatMap((row) => {
        const parsed = PlatformIdSchema.safeParse(row);
        return parsed.success ? [parsed.data] : [];
      }),
    ),
  /** The currency the row's figures are in, stamped on the portfolio at creation (20261015160023).
   *  A Google account's asset row carries none, so the account list cannot supply it. */
  currency: z.string().nullable().optional(),
  /** Whether the Optimizer may write each platform's budgets in this portfolio
   *  (portfolio_platforms.apply_enabled, false when any of that platform's accounts is off;
   *  20261017090000). A platform with no row is absent: Meta then applies as it always has, and
   *  any other platform has no write path. `{}` from an older server. */
  platform_writes: z.record(z.string(), z.boolean()).default({}).catch({}),
  /**
   * The "use this goal as the cost cap on the ad platforms" checkbox (migration
   * 20261031120000). On: the portfolio's one CPA goal is the cost cap wanted on the
   * platforms, and the Optimizer proposes setting each Google campaign's target CPA (bid
   * setting) and each COST_CAP Meta ad set's cost cap (bid setting, 20261031130000) to it. Off
   * (the default): the goal is only measured, and no bid target is proposed. Written by
   * optimizer_set_portfolio_goal_as_platform_cost_cap.
   *
   * `.catch(false)`: a row from the RPC before the migration, or an unreadable value, reads as
   * off — the default, and the side that never proposes a platform bid change.
   */
  goal_as_platform_cost_cap: z.boolean().catch(false),
});
export type PortfolioListItem = z.infer<typeof PortfolioListItemSchema>;

/** Where the "use this goal as the cost cap" checkbox acts: the platforms whose bid target the
 *  Optimizer can set (set_bid_target) — the Google Ads target CPA (rule G07) and, since
 *  20261031130000, the Meta cost cap (bid setting) of an ad set already bidding COST_CAP (rule
 *  meta_cost_cap). TikTok cost caps are not written yet, so the checkbox's help text names
 *  these two. Mirrors optimizer._goal_as_cost_cap_platforms(). */
export const GOAL_AS_COST_CAP_PLATFORMS = [
  'google_ads',
  'meta',
] as const satisfies readonly z.infer<typeof PlatformIdSchema>[];

/** optimizer_set_portfolio_goal_as_platform_cost_cap(portfolio, enabled): the flag as stored,
 *  and allowed_actions of every platform of the portfolio after the write. On adds
 *  set_bid_target on the GOAL_AS_COST_CAP_PLATFORMS; off removes it from every platform. A
 *  platform whose accounts were written apart and disagree reads null: no one list to show. */
export const PortfolioGoalAsCostCapResultSchema = z.object({
  goal_as_platform_cost_cap: z.boolean(),
  allowed_actions: z.record(z.string(), z.array(z.string()).nullable()),
});
export type PortfolioGoalAsCostCapResult = z.infer<typeof PortfolioGoalAsCostCapResultSchema>;

/** A renewal work item, opened when a fatigue recommendation is approved. */
export const RenewalTaskStatusSchema = z.enum(['open', 'done', 'dismissed']);
export type RenewalTaskStatus = z.infer<typeof RenewalTaskStatusSchema>;

export const RenewalTaskSchema = z.object({
  id: z.string().uuid(),
  /** The approval that opened this task. `optimizer_list_renewal_tasks` has always
   *  returned it; it was undeclared here, so z.object STRIPPED it and no caller could
   *  link a task back to the recommendation — which is exactly what an approval
   *  receipt has to report (plan 054 Optimizer item 3). */
  recommendation_id: z.string().uuid().nullable().optional(),
  portfolio_id: z.string().uuid(),
  portfolio_name: z.string(),
  adset_id: z.string(),
  /** The specific AD this request is about, on the creative kinds. Null on the
   *  ad-set-level ones (creative_refresh / audience_expand). */
  ad_id: z.string().nullable().optional(),
  kind: z.string(), // creative_refresh | audience_expand | variate_creative | seed_experiment
  reason: z.string().nullable(),
  /** Last cycle that still raised the signal behind this task; null on tasks opened before
   *  the engine stamped it. Lets the card say "opened Sep 11 · still firing as of Sep 18". */
  last_asserted_at: z.string().nullable().optional(),
  /** 'superseded' when a cycle stopped raising the signal and closed the task itself. */
  closed_reason: z.string().nullable().optional(),
  /** The generation seed the brief renders from — the winning creative, its Library
   *  asset, the labels to keep, and the grounded citations. Present on creative kinds. */
  seed: z.record(z.string(), z.unknown()).nullable().optional(),
  status: z.string(),
  /** Set once the request has been emailed to the brand team. */
  notified_at: z.string().nullable().optional(),
  /** The media.assets id a human attached to satisfy the request. */
  fulfilled_asset_id: z.string().nullable().optional(),
  created_at: z.string(),
});
export type RenewalTask = z.infer<typeof RenewalTaskSchema>;

/** A connected ad account (row of plugin_mcp.list_brand_ad_accounts). */
export const AdAccountSchema = z.object({
  platform: z.string(),
  account_id: z.string(),
  name: z.string().nullable(),
  status: z.string().nullable(),
  currency: z.string().nullable(),
});
export type AdAccount = z.infer<typeof AdAccountSchema>;

/** A suggested portfolio during onboarding (account ad sets grouped by objective).
 *  Today produced client-side; the canonical home is a future server RPC
 *  optimizer_suggest_portfolios — this schema is the shared contract for both. */
/** One entity a cross-platform suggestion proposes, on whichever platform it lives. Meta
 *  members are the suggestion's `adset_ids` again; the others exist only here. */
export const SuggestionMemberSchema = z.object({
  platform: PlatformIdSchema,
  account_id: z.string(),
  entity_id: z.string(),
  level: z.enum(['adset', 'campaign']),
  name: z.string().optional(),
  /** The member's account currency and its daily budget in that currency's MAJOR units —
   *  what the wizard sums and holds to one currency. Absent from an older suggest edge. */
  currency: z.string().optional(),
  daily_budget: z.number().nonnegative().optional(),
  /** The campaign's type on its platform (Google advertising_channel_type, verbatim:
   *  SEARCH, PERFORMANCE_MAX…). Absent on Meta members and from an older suggest edge. */
  channel_type: z.string().optional(),
});
export type SuggestionMember = z.infer<typeof SuggestionMemberSchema>;

/** One campaign another platform's account could put in a portfolio: the wizard's
 *  "from scratch" list. Already filtered to what a portfolio may hold (enabled, a daily
 *  budget, never Google Smart / Display / Video). `objectives` empty = its goals map to no
 *  optimizer objective; it is still pickable. */
export const PlatformCandidateSchema = z.object({
  entity_id: z.string(),
  name: z.string().nullable(),
  objectives: z.array(OptimizationObjectiveSchema),
  daily_budget: z.number().nonnegative(),
  spend14: z.number(),
  channel_type: z.string().nullable(),
});
export type PlatformCandidate = z.infer<typeof PlatformCandidateSchema>;

export const PlatformCandidateAccountSchema = z.object({
  platform: PlatformIdSchema,
  account_id: z.string(),
  currency: z.string().nullable(),
  candidates: z.array(PlatformCandidateSchema),
});
export type PlatformCandidateAccount = z.infer<typeof PlatformCandidateAccountSchema>;

/** A cross-platform suggestion's figures for one account: what the card's chips count. */
export const SuggestionPlatformSummarySchema = z.object({
  platform: PlatformIdSchema,
  account_id: z.string(),
  members: z.number().int().nonnegative(),
  daily_total: z.number(),
  spend14: z.number(),
  conv14: z.number(),
});
export type SuggestionPlatformSummary = z.infer<typeof SuggestionPlatformSummarySchema>;

export const PortfolioSuggestionSchema = z.object({
  objective: OptimizationObjectiveSchema,
  name: z.string(),
  /** adset (default) or campaign-level suggestion. Campaign suggestions carry
   *  campaign_ids in `adset_ids` (the enroll field is the entity id at either level). */
  level: PortfolioLevelSchema.default('adset'),
  mode: OptimizationModeSchema,
  daily_total: z.number().nonnegative(),
  /** Wire DTO stays loose: the deployed suggest edge rounds a sub-1 CPA baseline to 0
   *  (guard-before-round), so 0 arrives on low-CPA accounts and means "no usable
   *  baseline". Consumers treat 0 as absent (suggestionToPortfolioConfig drops falsy). */
  cpa_target: z.number().nonnegative().optional(),
  adset_ids: z.array(z.string()),
  /** id→name for the suggestion's entities, resolved from the same snapshot read that
   *  produced the grouping. A suggestion used to carry ids only, so accepting one enrolled
   *  nameless rows and the dashboard rendered raw Meta ids until a backfill healed them.
   *  Optional because an older deployed suggest edge does not send it. */
  adset_names: z.record(z.string(), z.string()).optional(),
  /** Cross-platform suggestions only ("Leads // All platforms", optimizer-suggest): every
   *  member on every platform, the per-account figures, and the one currency they all bill
   *  in. Absent on a Meta-only suggestion, whose shape is unchanged. `summary.adsets` then
   *  counts every member. */
  members: z.array(SuggestionMemberSchema).optional(),
  by_platform: z.array(SuggestionPlatformSummarySchema).optional(),
  currency: z.string().optional(),
  summary: z.object({
    adsets: z.number().int().nonnegative(),
    spend14: z.number(),
    conv14: z.number(),
  }),
  reason: z.string(),
});
export type PortfolioSuggestion = z.infer<typeof PortfolioSuggestionSchema>;

/** One ad set's target daily budget when converting its parent campaign off CBO
 *  (Advantage Campaign Budget) to ad-set (ABO) budgets. `daily_budget` is MINOR units
 *  (what Meta's adset_budgets write takes); `daily_major` is the same in major units for
 *  display. */
export const AdsetBudgetSchema = z.object({
  adset_id: z.string(),
  adset_name: z.string().nullable().optional(),
  daily_budget: z.number().int().nonnegative(),
  daily_major: z.number().nonnegative(),
});
export type AdsetBudget = z.infer<typeof AdsetBudgetSchema>;

/** Request to convert a CBO campaign to ad-set budgets (optimizer-convert-cbo edge).
 *  `dryRun` (default true) returns the computed per-ad-set budgets WITHOUT writing to
 *  Meta — the FE previews them before the real convert (which is one POST /{campaign_id}
 *  with `adset_budgets`, removing the campaign budget).
 *
 *  `expectedAdsetBudgets` binds a real convert (dryRun:false) to the preview the person
 *  approved: the edge recomputes the split and, unless it is exactly these budgets (same ad
 *  sets, same daily budgets in MINOR units), answers `reason: 'preview_changed'` with the
 *  fresh ones and writes nothing. Without it a real convert writes what it computes; the MCP
 *  apply binds through its own confirm token instead. */
export const ConvertCboRequestSchema = z.object({
  brandId: z.string().uuid(),
  accountId: z.string().min(1),
  campaignId: z.string().min(1),
  dryRun: z.boolean().optional(),
  expectedAdsetBudgets: z
    .array(AdsetBudgetSchema.pick({ adset_id: true, daily_budget: true }))
    .optional(),
});
export type ConvertCboRequest = z.infer<typeof ConvertCboRequestSchema>;

/** What a real convert left on Meta, read back after the write: the campaign holds no budget
 *  and every ad set holds the daily budget written (MINOR units). Meta's {success:true} only
 *  says the request was accepted; this is the verdict. Mirrored by the edge's readback.ts. */
export const ConvertReadBackSchema = z.object({
  verdict: z.enum(['verified', 'mismatch', 'unreadable']),
  campaign: z
    .object({
      daily_budget: z.number().nullable(),
      lifetime_budget: z.number().nullable(),
    })
    .nullable(),
  adsets: z.array(
    z.object({
      adset_id: z.string(),
      expected: z.number(),
      observed: z.number().nullable(),
    }),
  ),
  problems: z.array(z.string()),
});
export type ConvertReadBack = z.infer<typeof ConvertReadBackSchema>;

/** optimizer-convert-cbo response — the per-ad-set budgets that would be (dryRun) or were
 *  set. `reason` is present on a soft failure (not_permitted / no_adsets / no_token /
 *  preview_changed); on preview_changed nothing was written and `adset_budgets` carries the
 *  split computed now, for a fresh approval. */
export const ConvertCboResponseSchema = z.object({
  ok: z.boolean(),
  dryRun: z.boolean().optional(),
  campaignId: z.string().optional(),
  currency: z.string().optional(),
  adset_budgets: z.array(AdsetBudgetSchema).default([]),
  converted: z.number().int().nonnegative().optional(),
  /** A real convert (dryRun:false) skipped because this campaign was already converted
   *  today — the per-(campaign, utc_day) convert_ledger deduped the second write. */
  deduped: z.boolean().optional(),
  /** A real convert only: true when the read-back found exactly what was written. */
  verified: z.boolean().optional(),
  read_back: ConvertReadBackSchema.optional(),
  reason: z.string().optional(),
  error: z.string().optional(),
});
export type ConvertCboResponse = z.infer<typeof ConvertCboResponseSchema>;

// ── As-if-converted full preview (POST /cycle/preview) ───────────────────────
// The read-only "what would the optimizer DO after this CBO→ABO convert" preview.
// The FE synthesizes the post-convert ad-set snapshots (the held CBO ad sets given
// their dryRun ABO budgets, freeze cleared, status active) and asks the service to
// run the ACTUAL engine (runCycle) over them — with NO persist, NO applier, NO run
// row. The service maps the engine reallocation into the same row shape the
// performance report narrows, so the FE renders the identical ReallocationFlow it
// shows for a real scored cycle. Nothing here touches Meta or the DB.

/** POST /cycle/preview request — a stateless engine run over caller-supplied
 *  snapshots. `total` is the post-convert daily pool (sum of the ABO budgets);
 *  `mode` defaults to 'balanced'. Strict at the boundary: the snapshots are
 *  validated with the engine's own AdSetSnapshotSchema before the engine sees them. */
export const CyclePreviewRequestSchema = z.object({
  snapshots: z.array(AdSetSnapshotSchema).min(1),
  objective: OptimizationObjectiveSchema,
  mode: OptimizationModeSchema.default('balanced'),
  total: z.number().nonnegative(),
});
export type CyclePreviewRequest = z.infer<typeof CyclePreviewRequestSchema>;

/** One reallocation row of a cycle preview — the SAME field shape the FE's
 *  CycleItemRow narrows (adset_id + current/final/change + diagnostics), so
 *  ReallocationFlow renders it with no adapter. `diagnostics.freezeReason` is what
 *  keeps a HELD ad set out of the flow instead of drawn as a $0 move. */
export const CyclePreviewItemSchema = z
  .object({
    adset_id: z.string(),
    current_budget: z.number(),
    final_budget: z.number(),
    change_abs: z.number(),
    change_pct: z.number(),
    composite_score: z.number().optional(),
    diagnostics: CycleItemDiagnosticsSchema.nullable().optional(),
  })
  .loose();
export type CyclePreviewItem = z.infer<typeof CyclePreviewItemSchema>;

/** Cycle pacing carried on the preview — the same shape a persisted run stores. */
export const CyclePreviewPacingSchema = CycleRunPacingSchema;
export type CyclePreviewPacing = z.infer<typeof CyclePreviewPacingSchema>;

/** One row of optimizer_get_spend_by_objective: what a brand's ENROLLED ad sets spent on
 *  one day, summed per portfolio objective. Read off the latest cycle's snapshot daily
 *  series (no Meta call), so it covers at most the ~30 days the ingest carries. */
export const SpendByObjectiveRowSchema = z.object({
  date: z.string(),
  objective: z.string(),
  spend: z.number(),
  /** When the snapshot behind this row was taken — the panel's "as of". Absent from rows
   *  served by the RPC before it carried the column. */
  snapshot_ts: z.string().nullable().optional(),
  /** The portfolios' currency (optimizer.portfolios.currency): the RPC sums each currency apart,
   *  so two currencies are never one amount. Null when a portfolio has none yet; absent from rows
   *  served by the RPC before 20261231220000_optimizer_spend_by_objective_currency. */
  currency: z.string().nullable().optional(),
});
export type SpendByObjectiveRow = z.infer<typeof SpendByObjectiveRowSchema>;

/** POST /cycle/preview response — the engine's reallocation mapped to FE rows, plus
 *  the recommendations it raised (FE renders a count), the cycle confidence, and the
 *  pacing. `recommendations` stays loose: an engine-authored struct the FE only tallies. */
export const CyclePreviewResponseSchema = z.object({
  items: z.array(CyclePreviewItemSchema),
  recommendations: z.array(z.record(z.string(), z.unknown())),
  confidence: RunConfidenceSchema.nullable(),
  pacing: CyclePreviewPacingSchema.nullable(),
});
export type CyclePreviewResponse = z.infer<typeof CyclePreviewResponseSchema>;

/** Request to apply a scored run's proposed ad-set budgets on Meta (optimizer-apply-run
 *  edge → service /apply). The manual "Apply proposed budgets" action for a portfolio in
 *  recommend mode — the human approval is the autonomy gate (no apply_mode flip needed).
 *  Observe-mode portfolios hard-refuse real applies (`reason: 'observe_mode'`) even with
 *  dryRun:false. `run_id` (optional) pins the apply to the run the user is looking at; if
 *  it no longer matches the latest run the apply is refused (stale). `dryRun` (default true)
 *  returns the would-write set with ZERO writes; `dryRun:false` is the real Meta apply for
 *  recommend-mode human approval (FE Apply budgets + Apply N approved). */
export const ApplyRunRequestSchema = z.object({
  portfolio_id: z.string().uuid(),
  brandId: z.string().uuid().optional(),
  accountId: z.string().optional(),
  run_id: z.string().uuid().optional(),
  dryRun: z.boolean().optional(),
  /** The human who approved this apply — recorded as the actor on the immutable
   *  apply_audits row (authorized_kind='human'). The per-item approval path
   *  (/apply/approved) reads the approver per item from cycle_items instead. */
  authorized_by: z.string().uuid().optional(),
});
export type ApplyRunRequest = z.infer<typeof ApplyRunRequestSchema>;

/** Set/clear a portfolio's autopilot kill-switch (optimizer_set_autopilot_paused).
 *  Halts autonomous writes instantly without losing the apply_mode config. */
export const SetAutopilotPausedRequestSchema = z.object({
  portfolio_id: z.string().uuid(),
  paused: z.boolean(),
  reason: z.string().max(500).optional(),
});
export type SetAutopilotPausedRequest = z.infer<typeof SetAutopilotPausedRequestSchema>;

/** Approve one proposed budget change for the per-item apply path
 *  (optimizer_request_apply_item → marks the cycle item approved_pending). */
export const RequestApplyItemRequestSchema = z.object({
  run_id: z.string().uuid(),
  adset_id: z.string().min(1),
});
export type RequestApplyItemRequest = z.infer<typeof RequestApplyItemRequestSchema>;

/** Approve MANY proposed budget changes in one round-trip
 *  (optimizer_request_apply_items — the Action Log's multi-select "Approve selected"). */
export const RequestApplyItemsRequestSchema = z.object({
  run_id: z.string().uuid(),
  adset_ids: z.array(z.string().min(1)).min(1),
});
export type RequestApplyItemsRequest = z.infer<typeof RequestApplyItemsRequestSchema>;

/** Drain approved ad-set pause recommendations into real Meta status writes
 *  (optimizer-apply-adset-status edge → service /apply/adset-status). Pause is a
 *  HUMAN-ONLY write in every tier: the scheduler never calls this path, observe
 *  hard-refuses, and `dryRun` (default true) returns the would-pause set with ZERO
 *  writes. Each executed pause is ledgered (optimizer.adset_status_ledger), audited
 *  (apply_audits scope 'adset_status', prior→target status), and revertible. */
export const ApplyAdsetStatusRequestSchema = z.object({
  portfolio_id: z.string().uuid(),
  brandId: z.string().uuid().optional(),
  accountId: z.string().optional(),
  dryRun: z.boolean().optional(),
  /** The human who approved the pauses — stamped by the edge from the caller's JWT. */
  authorized_by: z.string().uuid().optional(),
});
export type ApplyAdsetStatusRequest = z.infer<typeof ApplyAdsetStatusRequestSchema>;

/** One would-pause / pause outcome in the adset-status drain envelope. */
export const AdsetStatusWouldWriteSchema = z.object({
  adset_id: z.string(),
  target_status: z.string(),
});
export type AdsetStatusWouldWrite = z.infer<typeof AdsetStatusWouldWriteSchema>;

/** optimizer-apply-adset-status response — same envelope family as ApplyRunResponse.
 *  Dry-run returns `would` (the pauses that WOULD be written, 0 writes); a real drain
 *  returns ledger-guarded counters + per-item `results`. */
export const ApplyAdsetStatusResponseSchema = z.object({
  ok: z.boolean(),
  dryRun: z.boolean().optional(),
  runId: z.string().optional(),
  would: z.array(AdsetStatusWouldWriteSchema).default([]),
  applied: z.number().int().nonnegative().optional(),
  failed: z.number().int().nonnegative().optional(),
  deduped: z.number().int().nonnegative().optional(),
  skipped: z.number().int().nonnegative().optional(),
  results: z
    .array(z.object({ adsetId: z.string(), ok: z.boolean(), error: z.string().optional() }))
    .default([]),
  reason: z.string().optional(),
  error: z.string().optional(),
});
export type ApplyAdsetStatusResponse = z.infer<typeof ApplyAdsetStatusResponseSchema>;

/** ── Targeted entity pause (POST /apply/entity-status, edge optimizer-pause-entity) ──
 *
 *  A DIFFERENT shape from the drain above, and deliberately a separate route. The drain
 *  (/apply/adset-status) takes no ids: it reads every human-approved pause recommendation on
 *  the portfolio and writes them all. This one takes the ids a human NAMED — the entry point
 *  Jaina's pause_meta_entity arms when someone says "pause the retargeting ad set".
 *
 *  It is not a widening of ApplyAdsetStatusRequestSchema because that schema is non-strict
 *  and its edge forwards only portfolio_id/dryRun/authorized_by: a caller deployed ahead of
 *  the service that sent explicit ids to the OLD route would have them silently stripped and
 *  would drain EVERY approved pause on the portfolio. A new route + a new edge name fails
 *  closed instead — an old deployment answers optimizer-pause-entity with a 404.
 *
 *  Strict on purpose, for the same reason: an unknown key is a 400, never a silent strip. */
export const EntityStatusTargetSchema = z
  .object({
    level: z.enum(['adset', 'ad']),
    /** The Meta ad-set / ad id. Refused by name (`not_enrolled`) when it is not an active
     *  member of the portfolio — for an ad, when its ad set is not. */
    id: z.string().min(1),
    /** What the caller believes this entity's status is RIGHT NOW, from the read it showed
     *  the human. Compared at the write against what the applier reads from Meta; a mismatch
     *  is a named refusal (`status_drifted`) and ZERO writes — someone has changed it since
     *  the human was shown it, so the approval no longer describes reality. */
    expected_status: z.enum(['ACTIVE', 'PAUSED']),
    /** PAUSE is the only representable target. Typed as the literal so `'ACTIVE'` is a 400
     *  from the schema, not a runtime branch: this route can never re-activate spend a human
     *  deliberately stopped. Unpausing stays with /apply/revert, which restores a status this
     *  system itself recorded. */
    target_status: z.literal('PAUSED').default('PAUSED'),
  })
  .strict();
export type EntityStatusTarget = z.infer<typeof EntityStatusTargetSchema>;

export const ApplyEntityStatusRequestSchema = z
  .object({
    portfolio_id: z.string().uuid(),
    targets: z.array(EntityStatusTargetSchema).min(1).max(50),
    /** Default TRUE, as on every apply route: a real write is never an accident of an
     *  omitted field. A dry run returns `would` with ZERO Meta writes and ZERO ledger touches. */
    dryRun: z.boolean().optional(),
    /** The human who authorized the pause — stamped by the edge from the caller's JWT,
     *  NEVER read from the body. Named in each apply_audits row. */
    authorized_by: z.string().uuid().optional(),
    /** The human's own reason, carried to apply_audits.justification so the row can answer
     *  'why was this paused'. */
    justification: z.string().max(2000).optional(),
  })
  .strict();
export type ApplyEntityStatusRequest = z.infer<typeof ApplyEntityStatusRequestSchema>;

/** One entity a dry run WOULD pause. */
export const EntityStatusWouldWriteSchema = z.object({
  level: z.enum(['adset', 'ad']),
  id: z.string(),
  target_status: z.literal('PAUSED'),
});
export type EntityStatusWouldWrite = z.infer<typeof EntityStatusWouldWriteSchema>;

/** Why ONE target was refused before any write was attempted. Every value is a refusal the
 *  caller can render as a sentence — this route never fails a target anonymously.
 *  - `not_enrolled`   — the id is not an active member of this portfolio (for an ad, its
 *                       ad set is not). The optimizer only writes to what it manages.
 *  - `unknown_ad`     — no ad row for this id under the portfolio's brand, so its ad set
 *                       cannot be resolved to check membership.
 *  - `status_drifted` — Meta says the entity is not in `expected_status` any more. */
export const EntityStatusRefusalSchema = z.enum(['not_enrolled', 'unknown_ad', 'status_drifted']);
export type EntityStatusRefusal = z.infer<typeof EntityStatusRefusalSchema>;

/** One target's outcome. `refused` carries `reason`; the rest are the applier's OWN per-item
 *  statuses passed through verbatim — `applied`, `failed`, `skipped` (already PAUSED),
 *  `deduped` (this pause is already on the ledger for this cycle), and `held`, which the ad
 *  applier reserves for an unpause autopilot declined. `held` cannot occur on this route (the
 *  only representable target is PAUSED and the only authorization is human); it is in the
 *  union because the applier's type says it can be, and narrowing it here by re-labelling it
 *  would make the envelope lie about which write actually happened. `indeterminate` is a
 *  write Meta never answered whose read-back failed too: it may or may not have landed, so
 *  it is neither applied nor failed, and its ledger reservation is left in flight. */
export const EntityStatusResultSchema = z.object({
  level: z.enum(['adset', 'ad']),
  id: z.string(),
  ok: z.boolean(),
  status: z
    .enum(['applied', 'failed', 'skipped', 'deduped', 'held', 'refused', 'indeterminate'])
    .optional(),
  reason: EntityStatusRefusalSchema.optional(),
  /** What Meta said the status was when the write was attempted. */
  prior_status: z.enum(['ACTIVE', 'PAUSED']).nullable().optional(),
  error: z.string().optional(),
});
export type EntityStatusResult = z.infer<typeof EntityStatusResultSchema>;

/** POST /apply/entity-status response. Same envelope family as the drain above.
 *
 *  The route is ALL-OR-NOTHING on refusals: if ANY named target is refused, `ok` is false
 *  with `reason: 'targets_refused'`, `results` names EVERY refused target (and only those),
 *  and ZERO writes were attempted. A human naming three ad sets gets three pauses or none —
 *  never a partial set they have to reconcile by hand.
 *
 *  Top-level `reason` values: `no_cycle` (the portfolio has no run to key the ledger on),
 *  `observe_mode` (observe portfolios have hard no-write rights), `targets_refused`. */
export const ApplyEntityStatusResponseSchema = z.object({
  ok: z.boolean(),
  dryRun: z.boolean().optional(),
  runId: z.string().optional(),
  would: z.array(EntityStatusWouldWriteSchema).default([]),
  applied: z.number().int().nonnegative().optional(),
  failed: z.number().int().nonnegative().optional(),
  deduped: z.number().int().nonnegative().optional(),
  skipped: z.number().int().nonnegative().optional(),
  refused: z.number().int().nonnegative().optional(),
  results: z.array(EntityStatusResultSchema).default([]),
  reason: z.string().optional(),
  error: z.string().optional(),
});
export type ApplyEntityStatusResponse = z.infer<typeof ApplyEntityStatusResponseSchema>;

/** ── A human's budget on an ENROLLED ad set (POST /apply/entity-budget, edge
 *  optimizer-apply-entity-budget) ──
 *
 *  The money twin of the targeted pause above. Every other budget route applies the latest
 *  cycle RUN's amounts (/apply, /apply/approved); none takes a number a person chose. Writing
 *  that number to Meta directly is not enough for an ad set an autopilot portfolio manages:
 *  a fixed-total portfolio conserves its stored daily_total, so the next cycle would claw the
 *  change back across the roster. This route writes through the optimizer's own ledger and
 *  audit, and moves the portfolio's baseline with it.
 *
 *  Strict, like the pause route: an unknown key is a 400, never a silent strip. Amounts are
 *  MINOR units of the ad account's currency (cents; whole yen on a zero-decimal account),
 *  because that is what the caller showed the human and what apply_audits records. */
export const EntityBudgetTargetSchema = z
  .object({
    /** The Meta ad-set id. Refused by name (`not_enrolled`) when the next cycle would not
     *  plan it — the optimizer only writes to what it manages. */
    ad_set_id: z.string().min(1),
    /** The daily budget the caller showed the human, from its own read. Compared against
     *  Meta's live daily_budget before ANY write; a mismatch refuses the whole request
     *  (`budget_drifted`). null means the caller saw no ad-set daily budget (one under a
     *  CBO campaign), which this route cannot set, so it is refused (`no_own_budget`). */
    expected_daily_budget_minor_units: z.number().int().nonnegative().nullable(),
    /** The number the human chose. No %-cap on this path (Ramiro, 2026-10-29): the approval
     *  card states before -> after and the difference, and the human confirms it. */
    new_daily_budget_minor_units: z.number().int().positive(),
  })
  .strict();
export type EntityBudgetTarget = z.infer<typeof EntityBudgetTargetSchema>;

export const ApplyEntityBudgetRequestSchema = z
  .object({
    /** The service takes the brand from the portfolio row. The edge checks the caller's
     *  brand against that row itself and forwards none (tenant rule 11). Accepted, and still
     *  refused as `brand_mismatch` when it names another brand, so an edge deployed before
     *  this rule keeps working; absent is the normal case. */
    brand_id: z.string().uuid().optional(),
    portfolio_id: z.string().uuid(),
    targets: z
      .array(EntityBudgetTargetSchema)
      .min(1)
      .max(50)
      .refine((targets) => new Set(targets.map((t) => t.ad_set_id)).size === targets.length, {
        message: 'each ad_set_id may appear once',
      }),
    /** One approval = one key. A repeat of the same key answers the FIRST outcome and never
     *  writes again; the service derives each write's apply_audits id from it. */
    idempotency_key: z.string().trim().min(8).max(200),
    /** The human's reason, carried to apply_audits.justification. */
    reason: z.string().trim().min(1).max(2000),
    /** The approval card the human clicked (Jaina's gate), named on the audit row. */
    approval_id: z.string().trim().min(1).max(200),
    /** The human who approved — stamped by the edge from the caller's JWT, NEVER read from
     *  the browser's body. */
    requested_by: z.string().uuid().optional(),
    /** Default TRUE, as on every apply route. A dry run runs every check, including the live
     *  Meta read, and answers `would` with ZERO writes and ZERO ledger touches. */
    dryRun: z.boolean().optional(),
  })
  .strict();
export type ApplyEntityBudgetRequest = z.infer<typeof ApplyEntityBudgetRequestSchema>;

/** Why ONE target was refused before any write, or held back at its reservation. Each is a
 *  sentence the caller can render:
 *  - `not_enrolled`      — not an active member of this portfolio's roster.
 *  - `not_meta`          — a Google/TikTok member; this route writes Meta ad-set budgets only.
 *  - `no_change`         — the new number is the expected one; nothing to write.
 *  - `budget_drifted`    — Meta holds a different daily budget than the human was shown.
 *  - `no_own_budget`     — Meta holds no ad-set daily budget (the campaign owns it, CBO).
 *  - `budget_unreadable` — the live budget could not be read, so nothing is written over it.
 *  - `in_flight`         — the same write is already reserved and not yet confirmed. */
export const EntityBudgetRefusalSchema = z.enum([
  'not_enrolled',
  'not_meta',
  'no_change',
  'budget_drifted',
  'no_own_budget',
  'budget_unreadable',
  'in_flight',
]);
export type EntityBudgetRefusal = z.infer<typeof EntityBudgetRefusalSchema>;

/** One target a dry run WOULD write. `change_pct` is logged and shown, never capped. */
export const EntityBudgetWouldWriteSchema = z.object({
  ad_set_id: z.string(),
  before_minor: z.number().int().nullable(),
  after_minor: z.number().int(),
  change_pct: z.number().nullable(),
});
export type EntityBudgetWouldWrite = z.infer<typeof EntityBudgetWouldWriteSchema>;

/** One target's outcome. `applied` carries the apply_audits id (the dashboard's Revert handle);
 *  `indeterminate` is a write Meta never answered whose read-back failed too — it may have
 *  landed, so it is neither applied nor failed and its reservation stays in flight. */
export const EntityBudgetResultSchema = z.object({
  ad_set_id: z.string(),
  ok: z.boolean(),
  status: z.enum(['applied', 'failed', 'refused', 'indeterminate']),
  reason: EntityBudgetRefusalSchema.optional(),
  before_minor: z.number().int().nullable(),
  after_minor: z.number().int(),
  /** What Meta held when the route read it, on a drift refusal. */
  live_minor: z.number().int().nullable().optional(),
  change_pct: z.number().nullable(),
  audit_id: z.string().optional(),
  error: z.string().optional(),
});
export type EntityBudgetResult = z.infer<typeof EntityBudgetResultSchema>;

/** What the NEXT cycle starts from after this change — the reason the route exists.
 *  - `observed`: the cycle conserves the live sum of the roster's budgets, which now holds the
 *    human's number; nothing else to move.
 *  - `fixed`: the cycle conserves the stored daily_total, so it is shifted by the applied
 *    change (`shifted`); without that the cycle would pull the change back across the roster.
 *  - `pacing`: a running flight plan sets the total; the human's number is the new starting
 *    point and pacing scales every ad set from it (Ramiro's 2026-10-08 rule). A fixed
 *    daily_total is still shifted, for the day the flight ends. */
export const EntityBudgetBaselineSchema = z.object({
  source: z.enum(['observed', 'fixed', 'pacing']),
  /** MAJOR units, the scale optimizer.portfolios.daily_total is stored in. */
  daily_total_before: z.number(),
  daily_total_after: z.number(),
  shifted: z.boolean(),
  note: z.string(),
  error: z.string().optional(),
});
export type EntityBudgetBaseline = z.infer<typeof EntityBudgetBaselineSchema>;

/** POST /apply/entity-budget response. Same envelope family as the pause route.
 *
 *  ALL-OR-NOTHING before the first write: any refused target answers `ok:false`,
 *  `reason:'targets_refused'`, names every refused target in `results`, and writes nothing.
 *  Once writing starts a Meta error can still fail one target after another landed; that is
 *  `reason:'partial_failure'` with every target's status, never a silent half.
 *
 *  Top-level `reason` values: `brand_mismatch`, `observe_mode`, `meta_apply_disabled`,
 *  `campaign_unsupported`, `applier_dry_run`, `daily_cap_exceeded`, `targets_refused`,
 *  `idempotency_key_reused` (the key already wrote a different change), `partial_failure`,
 *  `write_failed` (nothing landed), `baseline_not_recorded` (the budgets moved, the fixed
 *  daily_total did not — the next cycle may pull them back).
 *  `replayed: true` marks an answer read back from the first use of the key. */
export const ApplyEntityBudgetResponseSchema = z.object({
  ok: z.boolean(),
  dryRun: z.boolean().optional(),
  runId: z.string().optional(),
  replayed: z.boolean().optional(),
  would: z.array(EntityBudgetWouldWriteSchema).default([]),
  applied: z.number().int().nonnegative().optional(),
  failed: z.number().int().nonnegative().optional(),
  refused: z.number().int().nonnegative().optional(),
  results: z.array(EntityBudgetResultSchema).default([]),
  baseline: EntityBudgetBaselineSchema.optional(),
  reason: z.string().optional(),
  error: z.string().optional(),
});
export type ApplyEntityBudgetResponse = z.infer<typeof ApplyEntityBudgetResponseSchema>;

/** The Meta write receipt captured on a successful budget write and stored in
 *  optimizer.apply_audits.meta_receipt. Kept loose — it is read back from jsonb. */
export const ApplyReceiptSchema = z
  .object({
    success: z.boolean().optional(),
    entityId: z.string().optional(),
    fbtraceId: z.string().optional(),
  })
  .loose();
export type ApplyReceipt = z.infer<typeof ApplyReceiptSchema>;

/** One immutable money-write audit row (optimizer.apply_audits) surfaced to the FE.
 *  DB-derived read model → LOOSE (built from jsonb, narrowed on read). */
export const ApplyAuditSchema = z
  .object({
    id: z.string().optional(),
    scope: z.enum(['adset_budget', 'campaign_convert', 'ad_status', 'adset_status']).optional(),
    portfolio_id: z.string().nullable().optional(),
    campaign_id: z.string().nullable().optional(),
    adset_id: z.string().nullable().optional(),
    /** The specific ad on a scope='ad_status' row; null on ad-set-scoped writes. */
    ad_id: z.string().nullable().optional(),
    prior_minor: z.number().nullable().optional(),
    target_minor: z.number().nullable().optional(),
    /** Status-write scopes (ad_status / adset_status) record the transition here;
     *  budget scopes leave them null. prior_status null = unknown, not revertible. */
    prior_status: z.string().nullable().optional(),
    target_status: z.string().nullable().optional(),
    authorized_kind: z.enum(['autopilot', 'human']).optional(),
    authorized_by: z.string().nullable().optional(),
    mode: z.string().nullable().optional(),
    meta_receipt: z.record(z.string(), z.unknown()).optional(),
    created_at: z.string().optional(),
    /** Why this write happened, in the words of whatever authorized it — rendered next to the
     *  before→after instead of a bare number. Copied from cycle_items.reason on a budget apply. */
    justification: z.string().nullable().optional(),
    /** The optimizer.recommendations row this write executed, when it executed one. Closes the
     *  loop between "we recommended X" and "X was written". Null for a plain cycle move. */
    recommendation_id: z.string().nullable().optional(),
    /** The apply_audits row this write undoes. A revert is not a special row type — it is an
     *  ordinary money write pointing back at its target, which is what lets the read model
     *  answer both "did this undo something" and "was this undone". */
    reverts_audit_id: z.string().nullable().optional(),
  })
  .loose();
export type ApplyAudit = z.infer<typeof ApplyAuditSchema>;

/** One proposed budget move in an apply preview: the current daily budget and the
 *  proposed one (both MAJOR units, account currency). */
export const ApplyWouldWriteSchema = z.object({
  adset_id: z.string(),
  current: z.number().nonnegative(),
  proposed: z.number().nonnegative(),
});
export type ApplyWouldWrite = z.infer<typeof ApplyWouldWriteSchema>;

/** One applied-write outcome (real apply). */
export const ApplyResultItemSchema = z.object({
  adsetId: z.string(),
  ok: z.boolean(),
  error: z.string().optional(),
});
export type ApplyResultItem = z.infer<typeof ApplyResultItemSchema>;

/** optimizer-apply-run response. Dry-run returns `would` (the moves that WOULD be
 *  written, 0 writes); a real apply returns the ledger-guarded outcome counters +
 *  per-item `results`. `reason` is a soft failure (no_cycle / stale_run / not_permitted). */
export const ApplyRunResponseSchema = z.object({
  ok: z.boolean(),
  dryRun: z.boolean().optional(),
  runId: z.string().optional(),
  would: z.array(ApplyWouldWriteSchema).default([]),
  applied: z.number().int().nonnegative().optional(),
  failed: z.number().int().nonnegative().optional(),
  deduped: z.number().int().nonnegative().optional(),
  results: z.array(ApplyResultItemSchema).default([]),
  reason: z.string().optional(),
  error: z.string().optional(),
});
export type ApplyRunResponse = z.infer<typeof ApplyRunResponseSchema>;

/** Request to revert ONE prior ad-set budget write back to its pre-write value
 *  (optimizer-apply-revert edge → service /apply/revert). The "Revert" action on an
 *  apply_executed money row. The service reloads the immutable apply_audits row named by
 *  `audit_id`, refuses anything but scope 'adset_budget', and pushes a single-item apply
 *  back to the audit's `prior_minor` through the SAME ledger-guarded, audited write seam —
 *  so the revert's own audit row records target←prior naturally. `portfolio_id` is
 *  cross-checked against the audit's portfolio (the edge proves the caller can access it),
 *  so a caller can never revert a write under a portfolio they cannot reach. Observe-mode
 *  portfolios hard-refuse (`reason: 'observe_mode'`). `dryRun` (default true) returns the
 *  single would-write with ZERO writes. */
export const ApplyRevertRequestSchema = z.object({
  audit_id: z.string().uuid(),
  portfolio_id: z.string().uuid(),
  brandId: z.string().uuid().optional(),
  accountId: z.string().optional(),
  dryRun: z.boolean().optional(),
  /** The human who authorized this revert — recorded as the actor on the new immutable
   *  apply_audits row (authorized_kind='human'). Stamped by the edge from the caller's JWT. */
  authorized_by: z.string().uuid().optional(),
});
export type ApplyRevertRequest = z.infer<typeof ApplyRevertRequestSchema>;

/** optimizer-apply-revert response — the same envelope family as ApplyRunResponse. A
 *  dry-run returns `would` (0 writes); a real revert returns the ledger-guarded outcome
 *  counters + per-item `results`. `auditId` echoes the reverted audit id. `reason` is a soft
 *  failure: audit_not_found / unsupported_scope / scope_mismatch / no_prior / no_prior_status
 *  / observe_mode / campaign_unsupported / account_unreadable.
 *
 *  `would` is scope-shaped: a BUDGET revert previews the single current←prior move
 *  (ApplyWouldWrite); an ad-set STATUS revert (unpausing a pause) previews the target status
 *  it would restore (AdsetStatusWouldWrite {adset_id, target_status}). The union lets one
 *  envelope carry both without a status revert failing to parse as a budget move. */
export const ApplyRevertResponseSchema = z.object({
  ok: z.boolean(),
  dryRun: z.boolean().optional(),
  auditId: z.string().optional(),
  /** The NEW apply_audits row this revert wrote, whose `reverts_audit_id` points back at
   *  `auditId`. Absent on a dry run (no row was written) and on a soft failure. It is what lets
   *  the caller render the reverting row immediately instead of re-reading the whole feed. */
  reverts_audit_id: z.string().nullable().optional(),
  would: z.array(z.union([ApplyWouldWriteSchema, AdsetStatusWouldWriteSchema])).default([]),
  applied: z.number().int().nonnegative().optional(),
  failed: z.number().int().nonnegative().optional(),
  deduped: z.number().int().nonnegative().optional(),
  skipped: z.number().int().nonnegative().optional(),
  results: z.array(ApplyResultItemSchema).default([]),
  reason: z.string().optional(),
  error: z.string().optional(),
});
export type ApplyRevertResponse = z.infer<typeof ApplyRevertResponseSchema>;

/** Ingest data-quality signal from paid-media-metrics (tracking gaps / empty account). */
export const IngestDiagnosticsSchema = z.object({
  adsets: z.number().int().nonnegative(),
  spending: z.number().int().nonnegative(),
  trackingGaps: z.number().int().nonnegative(),
  gapSamples: z.array(z.string()),
});
export type IngestDiagnostics = z.infer<typeof IngestDiagnosticsSchema>;

/** Why the suggestion list is the way it is — lets the onboarding UI explain an
 *  empty result precisely instead of a bare "no suggestions yet":
 *  - `ok`            — suggestions were produced.
 *  - `no_active`     — the account returned no active ad sets at all.
 *  - `all_cbo`       — active ad sets exist, but every one is CBO/lifetime (no
 *                      ad-set daily budget the optimizer can move).
 *  - `tracking_gaps` — eligible ad sets exist and are spending, but none has a
 *                      tracked conversion, so we can't responsibly group them.
 *  - `not_permitted` — the ad account isn't visible to this brand/caller (the
 *                      brand-access gate rejected it), so nothing was fetched. */
export const SuggestReasonSchema = z.enum([
  'ok',
  'no_active',
  'all_cbo',
  'tracking_gaps',
  'not_permitted',
]);
export type SuggestReason = z.infer<typeof SuggestReasonSchema>;

/** Onboarding suggestions plus ingest data-quality flags (partial data / tracking gaps). */
export const SuggestResultSchema = z.object({
  suggestions: z.array(PortfolioSuggestionSchema),
  /** Present when the suggestion list is empty (or partial) — the FE renders it. */
  reason: SuggestReasonSchema.optional(),
  truncated: z.boolean().optional(),
  diagnostics: IngestDiagnosticsSchema.nullable().optional(),
  /** Each of the brand's other ad accounts and whether it joined a cross-platform suggestion
   *  — and if not, why (a different currency, no shared objective, a failed read). Absent for
   *  a brand with Meta only. */
  platform_accounts: z
    .array(
      z.object({
        platform: PlatformIdSchema,
        account_id: z.string(),
        currency: z.string().nullable(),
        status: z.enum([
          'joined',
          'no_shared_objective',
          'currency_mismatch',
          'currency_unknown',
          'read_failed',
        ]),
      }),
    )
    .optional(),
  /** Every eligible campaign on the brand's other ad accounts, suggested or not — what the
   *  wizard lists when a person builds a portfolio from scratch. Absent for a Meta-only brand
   *  and from an older suggest edge. */
  platform_candidates: z.array(PlatformCandidateAccountSchema).optional(),
});
export type SuggestResult = z.infer<typeof SuggestResultSchema>;

/** One active ad set enrolled in a portfolio (row of optimizer_list_portfolio_adsets).
 *  Read to pre-select the picker and diff enroll/unenroll on save. */
export const PortfolioAdsetSchema = z.object({
  adset_id: z.string(),
  adset_name: z.string().nullable(),
  active: z.boolean(),
  /** Last cycle at which this ad set appeared in the account's live ACTIVE fleet. */
  last_seen_at: z.string().nullable().optional(),
  /** Set once the ad set STOPPED appearing there — paused, deleted, or flipped to CBO in Ads
   *  Manager. It stays enrolled (releasing a claim is a human decision) but the optimizer can
   *  no longer score it, so the roster must say so rather than presenting it as live.
   *  Optional: older deployments of the read do not return it. */
  missing_since: z.string().nullable().optional(),
});
export type PortfolioAdset = z.infer<typeof PortfolioAdsetSchema>;

/** One row of optimizer_list_account_enrollments — which portfolio already claims an ad set,
 *  across the whole account. An ad set may hold exactly one ACTIVE enrollment, so the picker
 *  needs this to say "already in Prospecting Q3" BEFORE the user saves, and the confirm step
 *  needs it to say what will move. */
export const AccountEnrollmentSchema = z.object({
  adset_id: z.string(),
  /** Null when the claim belongs to a brand this caller cannot see — the claim is still
   *  reported (a refusal you cannot observe is unactionable) but its holder is not named. */
  portfolio_id: z.string().uuid().nullable(),
  portfolio_name: z.string().nullable(),
  /** Whether the holding portfolio belongs to the brand being asked about. */
  same_brand: z.boolean().default(true),
  /** Whether THIS caller may take the ad set — true when they are edit-qualified
   *  (owner/admin/operator) on the holding brand. False means enroll will refuse with 42501,
   *  so the picker can block the selection instead of letting the save fail. */
  can_release: z.boolean().default(true),
});
export type AccountEnrollment = z.infer<typeof AccountEnrollmentSchema>;

/** What kind of thing happened to a portfolio at a point in time. */
export const TimelineEventKindSchema = z.enum(['cycle', 'applied', 'status', 'config']);
export type TimelineEventKind = z.infer<typeof TimelineEventKindSchema>;

/** One row of optimizer_get_timeline_events — an observed event plotted as a flag on the
 *  cost timeline. Money and status writes arrive pre-aggregated per day (one reallocation
 *  touching 20 ad sets is one event to a reader); config changes arrive individually. */
export const TimelineEventSchema = z.object({
  ts: z.string(),
  kind: TimelineEventKindSchema,
  label: z.string(),
  detail: z.string().nullable().optional(),
  adset_id: z.string().nullable().optional(),
  count: z.number().int().nonnegative().default(1),
});
export type TimelineEvent = z.infer<typeof TimelineEventSchema>;

/** What an ad's creative actually IS, at a resolution you can read.
 *
 *  `thumbnailUrl` on the ad is Meta's default 64x64 (`stp=...p64x64_q75...`) — about
 *  4,000 pixels, and the signed URL cannot be resized by hand (stripping `stp=`
 *  returns 403). Every consumer that showed a creative larger than a favicon was
 *  upscaling that smear. These fields carry the readable renditions instead:
 *  `imageUrl` for an image creative, `posterUrl` for the 480x848-class video poster
 *  from `GET /{video_id}/thumbnails`, `videoUrl` for the playable source when Meta
 *  grants it.
 *
 *  Every field is optional: an edge deployment that predates this shape must keep
 *  parsing, and the Frontend falls back to `thumbnailUrl` when they are absent. */
export const AdCreativeSlideSchema = z.object({
  /** Position in the carousel, 0-based. */
  index: z.number(),
  imageUrl: z.string().nullable().optional(),
  /** Playable source when this slide is a video AND Meta granted access to it. */
  videoUrl: z.string().nullable().optional(),
  posterUrl: z.string().nullable().optional(),
  caption: z.string().nullable().optional(),
});
export type AdCreativeSlide = z.infer<typeof AdCreativeSlideSchema>;

export const AdCreativeMediaSchema = z.object({
  /** Derived the same way as paid_media.ad_creatives.format. */
  format: z.enum(['image', 'video', 'carousel', 'unknown']).optional(),
  imageUrl: z.string().nullable().optional(),
  posterUrl: z.string().nullable().optional(),
  videoUrl: z.string().nullable().optional(),
  permalinkUrl: z.string().nullable().optional(),
  /** Populated only for carousels; a single-media ad leaves this empty. */
  slides: z.array(AdCreativeSlideSchema).optional(),
});
export type AdCreativeMedia = z.infer<typeof AdCreativeMediaSchema>;

/** One ad inside an ad set — provenance only (display-only; ads are not enrollable).
 *  Lazy-loaded per ad set via paid-media-metrics scope=adset_ads. */
export const AdsetAdSchema = z.object({
  id: z.string(),
  name: z.string().nullable().optional(),
  status: z.string().nullable().optional(), // Meta effective_status
  /** Meta's 64x64. Kept as the last-resort fallback, never the preferred render. */
  thumbnailUrl: z.string().nullable().optional(),
  creative: AdCreativeMediaSchema.nullable().optional(),
});
export type AdsetAd = z.infer<typeof AdsetAdSchema>;

/** paid-media-metrics scope=adset_ads response — the ads under one ad set. */
export const AdsetAdsResponseSchema = z.object({
  ads: z.array(AdsetAdSchema),
});
export type AdsetAdsResponse = z.infer<typeof AdsetAdsResponseSchema>;

/** One calendar day of an individual ad's paid performance — the grain behind the
 *  creative hovercard sparkline and the per-creative line chart. Derived from Meta
 *  ad-level daily insights (time_increment=1). cpa is null on a zero-purchase day
 *  and roas is null on a zero-spend day (undefined ratios stay undefined, not 0). */
export const AdDailyTrendPointSchema = z.object({
  date: z.string(),
  spend: z.number(),
  impressions: z.number(),
  clicks: z.number(),
  link_clicks: z.number().optional(),
  ctr: z.number(),
  cpc: z.number(),
  cpa: z.number().nullable(),
  roas: z.number().nullable(),
  purchases: z.number(),
  purchase_value: z.number(),
  hook_rate: z.number().nullable().optional(),
  hold_rate: z.number().nullable().optional(),
  as_of: z.string().nullable().optional(),
  attribution_setting: z.string().nullable().optional(),
});
export type AdDailyTrendPoint = z.infer<typeof AdDailyTrendPointSchema>;

export const PaidAdViralitySummarySchema = z.object({
  predicted_overall: z.number(),
  grade: z.string(),
  confidence: z.number().nullable(),
  observed_hook_rate: z.number().nullable(),
  observed_retention: z.number().nullable(),
  observed_captured_at: z.string().nullable(),
  prediction_only: z.boolean(),
});
export type PaidAdViralitySummary = z.infer<typeof PaidAdViralitySummarySchema>;

export const OptimizerDecisionOutcomeSummarySchema = z.object({
  decision_kind: z.string(),
  status: z.enum(['pending', 'matured']),
  actioned_at: z.string(),
  matured_at: z.string().nullable(),
  delivery_days: z.number().int().nonnegative(),
  score: z.number().nullable(),
  result: z.enum(['positive', 'negative', 'inconclusive']).nullable(),
});
export type OptimizerDecisionOutcomeSummary = z.infer<typeof OptimizerDecisionOutcomeSummarySchema>;

/** One ad's date-ascending daily series (paid-media-metrics scope=ad_daily_trends). */
export const AdDailyTrendSchema = z.object({
  ad_id: z.string(),
  ad_name: z.string().nullable(),
  series: z.array(AdDailyTrendPointSchema),
  virality: PaidAdViralitySummarySchema.nullable().optional(),
  outcome: OptimizerDecisionOutcomeSummarySchema.nullable().optional(),
});
export type AdDailyTrend = z.infer<typeof AdDailyTrendSchema>;

/** paid-media-metrics scope=ad_daily_trends response — per-ad daily trend series
 *  for a set of ads (filtered by adset or explicit adIds). */
export const AdDailyTrendsResponseSchema = z.object({
  ads: z.array(AdDailyTrendSchema),
});
export type AdDailyTrendsResponse = z.infer<typeof AdDailyTrendsResponseSchema>;

/** The Meta breakdown dimensions `paid_media.ad_breakdown_daily` is keyed on. Callers
 *  REQUEST from this list; the row's `breakdown_kind` is deliberately a plain string,
 *  not an enum built from it.
 *
 *  That asymmetry is load-bearing. `breakdown_kind` is part of the table's primary key
 *  and the column carries no CHECK, so the store accepts a dimension this build has
 *  never heard of. An enum here would be STRICTER than the store, and a single row of a
 *  newly-added kind would fail the envelope parse and discard the whole page — the exact
 *  shape of the bug that already cost this repo a silently-dropped win-rate read and a
 *  rejected action feed. Request from the closed list; parse whatever comes back. */
export const AD_BREAKDOWN_KINDS = [
  'none',
  'age',
  'gender',
  'publisher_platform',
  'platform_position',
  'device_platform',
  'impression_device',
  'country',
  'region',
] as const;
export type AdBreakdownKind = (typeof AD_BREAKDOWN_KINDS)[number];

/** Service-only paid-media-metrics scope used by the Optimizer cycle writer. */
export const AdAttributionDailyRowSchema = z.object({
  brand_id: z.string().uuid(),
  ad_account_id: z.string(),
  ad_id: z.string(),
  ad_name: z.string().nullable(),
  adset_id: z.string(),
  date: z.string(),
  // Defaulted, not required: an edge deployed BEFORE the service that parses this
  // omits both keys entirely, and a required field would turn that ordinary deploy
  // ordering into a total parse failure of every row.
  breakdown_kind: z.string().default('none'),
  breakdown_value: z.string().default(''),
  impressions: z.number().int().nonnegative(),
  clicks: z.number().int().nonnegative(),
  link_clicks: z.number().int().nonnegative(),
  spend: z.number().nonnegative(),
  actions: z.record(z.string(), z.number()),
  action_values: z.record(z.string(), z.number()),
  video_3s: z.number().int().nonnegative().nullable(),
  video_p25: z.number().int().nonnegative().nullable(),
  video_p50: z.number().int().nonnegative().nullable(),
  video_p75: z.number().int().nonnegative().nullable(),
  video_thruplays: z.number().int().nonnegative().nullable(),
  observed_at: z.string(),
  as_of: z.string(),
  attribution_setting: z.string().nullable(),
});
export type AdAttributionDailyRow = z.infer<typeof AdAttributionDailyRowSchema>;

export const AdAttributionDailyEnvelopeSchema = z.object({
  rows: z.array(AdAttributionDailyRowSchema),
  observed_at: z.string(),
  as_of: z.string(),
});
export type AdAttributionDailyEnvelope = z.infer<typeof AdAttributionDailyEnvelopeSchema>;

/** One point of optimizer_get_cpa_series — portfolio spend/objective-results per
 * cycle, aggregated across ad sets for each trailing window. The established
 * `conv_d*` wire keys remain for compatibility; their semantic is determined by
 * the portfolio objective through {@link getOptimizationMetricDefinition}. */
export const EfficiencySeriesPointSchema = z.object({
  cycle_ts: z.string(),
  spend_d3: z.number(),
  conv_d3: z.number(),
  spend_d7: z.number(),
  conv_d7: z.number(),
  spend_d14: z.number(),
  conv_d14: z.number(),
  adsets: z.number().int().nonnegative(),
});
export type EfficiencySeriesPoint = z.infer<typeof EfficiencySeriesPointSchema>;

/** @deprecated Prefer EfficiencySeriesPoint. Kept for existing RPC consumers. */
export const CpaSeriesPointSchema = EfficiencySeriesPointSchema;
/** @deprecated Prefer EfficiencySeriesPoint. Kept for existing RPC consumers. */
export type CpaSeriesPoint = EfficiencySeriesPoint;

/** One cell of optimizer_get_angle_matrix — spend/conversions for an
 *  (audience_type × communication angle) combination in a portfolio. FE pivots
 *  these into a heat map and derives CPA = spend / conversions per cell. */
export const AngleMatrixCellSchema = z.object({
  audience_type: z.string(), // prospecting | retargeting | remarketing | unknown
  angle: z.string(), // a CommunicationAngle archetype, or "untagged" until analyzed
  spend: z.number(),
  conversions: z.number(),
  adsets: z.number().int().nonnegative(),
});
export type AngleMatrixCell = z.infer<typeof AngleMatrixCellSchema>;

/** Canonical communication-angle vocabulary — REUSES the competitor-spy hook
 *  archetypes so the brand's own paid ads and competitors' ads are tagged on the
 *  same scale (no parallel enum to drift). */
export const CommunicationAngleSchema = competitorAdHookArchetypeSchema;
export type CommunicationAngle = z.infer<typeof CommunicationAngleSchema>;

/** Jaina's creative-angle analysis for ONE of the brand's own paid ads. Produced by
 *  a Jaina creative-analysis worker (multimodal Gemini over the ad creative + copy);
 *  its `angle` is written to optimizer.adset_snapshots.angle and powers the audience ×
 *  angle heat map (optimizer_get_angle_matrix). Loose object (an LLM may add keys). */
export const PaidAdAngleSchema = z.object({
  ad_id: z.string(),
  adset_id: z.string(),
  angle: CommunicationAngleSchema, // the communication-angle archetype
  hook: z.string().nullable().optional(), // the headline/hook that defines the angle
  rationale: z.string().nullable().optional(), // short, human "why this angle"
  confidence: z.number().min(0).max(1).nullable().optional(),
  themes: z.array(z.string()).default([]),
  analyzed_from_image: z.boolean().default(false), // saw the creative vs copy-only
  analyzed_at: z.string().nullable().optional(), // ISO timestamp
});
export type PaidAdAngle = z.infer<typeof PaidAdAngleSchema>;

/** Request to Jaina's creative-angle worker: tag the ads in a portfolio (or a
 *  specific ad-set subset) and write angles back to the snapshots. */
export const AnalyzePaidAdAnglesRequestSchema = z.object({
  portfolio_id: z.string().uuid(),
  adset_ids: z.array(z.string()).optional(), // omit = all ad sets in the portfolio
});
export type AnalyzePaidAdAnglesRequest = z.infer<typeof AnalyzePaidAdAnglesRequestSchema>;

/** Compact status for agents (paid.optimizer_status). */
export const OptimizerStatusSchema = z.object({
  portfolio_id: z.string().uuid(),
  last_cycle_ts: z.string().nullable(),
  conserved: z.boolean().nullable(),
  pending_recommendations: z.number().int().nonnegative(),
  adset_count: z.number().int().nonnegative(),
});
export type OptimizerStatus = z.infer<typeof OptimizerStatusSchema>;

/** One row of the optimizer activity log for the in-app log page
 *  (optimizer_list_logs). DB-derived read model: `id` may arrive as bigint number
 *  or string, and `fields` is arbitrary per-event context — kept loose; the FE
 *  narrows on read (see "contracts wire DTOs stay loose"). */
export const OptimizerLogRowSchema = z.object({
  id: z.coerce.number().int(),
  portfolio_id: z.string().uuid().nullable(),
  portfolio_name: z.string().nullable(),
  ts: z.string(), // ISO timestamptz
  level: z.enum(['info', 'warn', 'error']),
  event: z.string(),
  fields: z.record(z.string(), z.unknown()).default({}),
});
export type OptimizerLogRow = z.infer<typeof OptimizerLogRowSchema>;

/** The optimizer log-page response envelope (edge optimizer-status ?view=logs). */
export const OptimizerLogsResponseSchema = z.object({
  logs: z.array(OptimizerLogRowSchema),
});
export type OptimizerLogsResponse = z.infer<typeof OptimizerLogsResponseSchema>;

/** Hot-window lengths the Activity feeds offer. 7 is the default; 14/30 still
 *  read Postgres. Older than 30 days is a separate archive request. */
export const OPTIMIZER_FEED_WINDOW_DAYS = [7, 14, 30] as const;
export type OptimizerFeedWindowDays = (typeof OPTIMIZER_FEED_WINDOW_DAYS)[number];

export function isOptimizerFeedWindowDays(value: unknown): value is OptimizerFeedWindowDays {
  return value === 7 || value === 14 || value === 30;
}

export function optimizerFeedSinceIso(
  windowDays: OptimizerFeedWindowDays,
  now: Date = new Date(),
): string {
  return new Date(now.getTime() - windowDays * 86_400_000).toISOString();
}

/** Which audit table an action row came from, and therefore what it means.
 *  'money'    — a write that touched the ad account (optimizer.apply_audits)
 *  'settings' — a portfolio config change (optimizer.portfolio_audits)
 *  'decision' — a recommendation approved or rejected (optimizer.recommendation_audits) */
export const OptimizerActionFamilySchema = z.enum(['money', 'settings', 'decision']);
export type OptimizerActionFamily = z.infer<typeof OptimizerActionFamilySchema>;

/** The specific operation inside a family. Enumerated rather than left open because
 *  optimizer_list_actions emits these as hardcoded SQL literals — they cannot drift without
 *  a migration, unlike the table columns behind them. */
export const OptimizerActionOpSchema = z.enum([
  'budget',
  'status',
  'setting',
  'decision',
  // A platform write's own kinds (Google, 20261016172613): a bid target, negative keywords, a
  // keyword. Their before/after are the audit's prior/target ({field, value}; {absent} →
  // {negatives}; {absent} → {keyword}).
  'bid',
  'negatives',
  'keyword',
]);
export type OptimizerActionOp = z.infer<typeof OptimizerActionOpSchema>;

/** One row of the unified optimizer action feed (public.optimizer_list_actions) — every
 *  state change that has a BEFORE and an AFTER, across all three audit tables.
 *
 *  This is the counterpart to OptimizerLogRow, which is now lifecycle-only ("the machine
 *  ran"). An action row is "something changed", and it carries what a lifecycle row never
 *  could: the prior value, the new value, who authorized it, why, and whether it can be undone.
 *
 *  `before`/`after` are jsonb so ONE row shape carries three unit systems:
 *    budget    {"minor": 5000}         minor units, account currency
 *    status    {"status": "ACTIVE"}    Meta effective_status
 *    setting   {"value": "autopilot"}  the field named by `entity_id`
 *    decision  {"status": "pending"}   recommendation status
 *
 *  DB-derived read model → LOOSE, per the rule at the top of the row-schema block. */
export const OptimizerActionRowSchema = z
  .object({
    id: z.string(),
    ts: z.string(), // ISO timestamptz — also the keyset cursor (pass it back as p_before)
    family: OptimizerActionFamilySchema,
    op: OptimizerActionOpSchema,
    portfolio_id: z.string().nullable().optional(),
    portfolio_name: z.string().nullable().optional(),
    /** The ad, ad set or campaign this touched; on a settings row, the FIELD that changed.
     *  Lets the feed be filtered by entity across all three families. */
    entity_id: z.string().nullable().optional(),
    before: z.record(z.string(), z.unknown()).nullable().optional(),
    after: z.record(z.string(), z.unknown()).nullable().optional(),
    justification: z.string().nullable().optional(),
    /** 'autopilot' (the scheduler wrote it), 'human' (a person authorized it), or 'system'
     *  (a change with no recorded actor). */
    actor_kind: z.enum(['autopilot', 'human', 'system']).nullable().optional(),
    actor_id: z.string().nullable().optional(),
    run_id: z.string().nullable().optional(),
    /** TRUE only for an ad-account write that recorded an actual prior value to restore.
     *  Settings and decisions are shown with their before→after but are NEVER reversible —
     *  undoing a config change is not one write against Meta, and a button that pretends
     *  otherwise is how one click becomes an outage. */
    reversible: z.boolean().nullable().optional(),
    /** Set when THIS row is itself a revert: the action it undid. */
    revert_of: z.string().nullable().optional(),
    /** Set when this row HAS BEEN undone: the revert that undid it. Render "reverted" rather
     *  than offering the button a second time. */
    reverted_by: z.string().nullable().optional(),
    /** The Meta write receipt (fbtrace_id / entity id) on a money row; null elsewhere. */
    receipt: z.record(z.string(), z.unknown()).nullable().optional(),
    /** A leg of a cross-platform budget move (optimizer.apply_audits): the move it belongs to
     *  and its place in it, decreases first. Activity folds rows sharing a move_id into one
     *  decision. Null on a single write and on settings/decision rows. */
    move_id: z.string().nullable().optional(),
    leg: z.number().int().nullable().optional(),
    /** The platform the money row wrote to ('meta', 'google_ads', 'tiktok_ads'); null on
     *  settings/decision rows. */
    platform: z.string().nullable().optional(),
  })
  .loose();
export type OptimizerActionRow = z.infer<typeof OptimizerActionRowSchema>;

/** The paginated action-feed envelope. Keyset, not offset: `next_before` is the `ts` of the
 *  last row returned — hand it straight back as `p_before` for the next page. Null when the
 *  feed is exhausted, so "is there more" needs no extra count query. */
export const OptimizerActionListResponseSchema = z.object({
  actions: z.array(OptimizerActionRowSchema),
  next_before: z.string().nullable().optional(),
});
export type OptimizerActionListResponse = z.infer<typeof OptimizerActionListResponseSchema>;

// ---------------------------------------------------------------------------
// Rules engine (optimizer.rules) — rules-as-data, and rules-as-permissions
// ---------------------------------------------------------------------------

/** One rule version. `conditions`/`action`/`params` are the engine's JSONB wire
 *  format (see packages/optimization-engine/src/rules) and stay opaque here — the
 *  engine owns their shape, contracts only carries the row.
 *
 *  `execution_mode` is the permission: 'suggest' means findings only ever become
 *  pending recommendations; 'granted' means the user has given the optimizer a
 *  standing instruction to act on them. Only reversible action kinds can ever be
 *  granted (enforced by a DB CHECK, the set-rule RPC, and GRANTABLE_ACTION_KINDS
 *  in the engine) — scale, spend increases, and ad activation always need a fresh
 *  human verdict. */
export const RuleRowSchema = z
  .object({
    id: z.string(),
    portfolio_id: z.string(),
    template_id: z.string().nullable().optional(),
    version: z.number().int(),
    name: z.string(),
    enabled: z.boolean(),
    priority: z.number().int(),
    conditions: z.unknown(),
    action: z.unknown(),
    params: z.unknown().optional(),
    origin: z.string(),
    execution_mode: z.string(),
    /** Binds a grant to a still-native trigger (e.g. 'C1_creative_drag') before that
     *  trigger has a DSL expression. Such rows carry empty conditions and never evaluate. */
    trigger_binding: z.string().nullable().optional(),
    max_executions_per_day: z.number().int().nullable().optional(),
    granted_by: z.string().nullable().optional(),
    granted_at: z.string().nullable().optional(),
    created_at: z.string().optional(),
    updated_at: z.string().optional(),
  })
  .loose();
export type RuleRow = z.infer<typeof RuleRowSchema>;

/** One rule × ad-set evaluation from a cycle. `facts` is the threshold/metric
 *  snapshot the match was made on — populated on matched rows only (storage bound),
 *  and the reason a fired rule can be audited months later. */
export const RuleEvaluationRowSchema = z
  .object({
    id: z.coerce.number().int(),
    rule_id: z.string(),
    run_id: z.string(),
    portfolio_id: z.string(),
    adset_id: z.string(),
    matched: z.boolean(),
    /** True when the rule matched but a built-in trigger (or a higher-priority rule)
     *  already owned this (ad set, kind). */
    deduped: z.boolean(),
    facts: z.record(z.string(), z.unknown()).nullable().optional(),
    error: z.string().nullable().optional(),
    created_at: z.string().optional(),
  })
  .loose();
export type RuleEvaluationRow = z.infer<typeof RuleEvaluationRowSchema>;

/** A standing-rule proposal mined from the user's OWN approval history — "you
 *  approved this 9 times out of 9 in this portfolio; make it a rule?". Computed at
 *  read time from human decisions only (grant-executed approvals are excluded, or a
 *  single grant would keep re-justifying itself). */
export const RuleSuggestionRowSchema = z
  .object({
    portfolio_id: z.string(),
    kind: z.string(),
    trigger: z.string(),
    n_approved: z.number().int().nonnegative(),
    n_rejected: z.number().int().nonnegative(),
    last_decided_at: z.string().nullable().optional(),
  })
  .loose();
export type RuleSuggestionRow = z.infer<typeof RuleSuggestionRowSchema>;

/** Per-rule outcome record. `win_rate` is empirical-Bayes shrunk on read, so a
 *  2-for-2 rule does not outrank a 40-for-50 one. Directional evidence about
 *  whether a rule's decisions helped — never causal proof. */
export const RuleStatsRowSchema = z
  .object({
    rule_id: z.string(),
    n: z.number().int().nonnegative(),
    win_rate: z.number().nullable().optional(),
  })
  .loose();
export type RuleStatsRow = z.infer<typeof RuleStatsRowSchema>;

/** Patch accepted by optimizer_set_rule. `executionMode: 'granted'` is the
 *  permission ceremony — it stamps the grantor and writes an audit row. */
export const UpdateRulePatchSchema = z.object({
  enabled: z.boolean().optional(),
  priority: z.number().int().optional(),
  params: z.record(z.string(), z.unknown()).optional(),
  maxExecutionsPerDay: z.number().int().positive().optional(),
  executionMode: z.enum(['suggest', 'granted']).optional(),
});
export type UpdateRulePatch = z.infer<typeof UpdateRulePatchSchema>;

// ---------------------------------------------------------------------------
// Creative swap — the optimizer asking for the next creative
// ---------------------------------------------------------------------------

/** How the replacement creative gets made.
 *  generate       — headless model generation from the seed + brand grounding.
 *  render_template — the external After Effects render API (adapter seam).
 *  use_asset      — a creative a human (or the canvas) already produced. */
export const CreativeSwapModeSchema = z.enum(['generate', 'render_template', 'use_asset']);
export type CreativeSwapMode = z.infer<typeof CreativeSwapModeSchema>;

export const CreativeSwapSourceSchema = z.enum(['optimizer', 'jaina', 'human']);
export type CreativeSwapSource = z.infer<typeof CreativeSwapSourceSchema>;

/** The swap request: a prompt plus the destination it is going up into. The
 *  campaign/ad-set/ad ids are what make this a *swap* rather than a generation —
 *  the endpoint knows where the result lands, so the whole loop closes without a
 *  human copying an asset id between two screens. */
const creativeSwapDirectionShape = {
  creativeSpec: creativeSpecV1Schema.optional(),
  durableReferences: z.array(creativeReferenceSchema).max(12).optional(),
};

export const CreativeSwapRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    campaignId: z.string().min(1).optional(),
    adsetId: z.string().min(1),
    /** The ad being iterated on / replaced. */
    adId: z.string().min(1).optional(),
    mode: CreativeSwapModeSchema.default('generate'),
    prompt: z.string().min(1).max(4000).optional(),
    /** Recommendation fields pass through; structured direction is validated before enqueue. */
    seed: z.object(creativeSwapDirectionShape).catchall(z.unknown()).optional(),
    ...creativeSwapDirectionShape,
    /** Required for mode: 'use_asset' — the media.assets row to publish. */
    assetId: z.string().uuid().optional(),
    portfolioId: z.string().uuid().optional(),
    source: CreativeSwapSourceSchema.default('optimizer'),
    recommendationId: z.string().uuid().optional(),
  })
  .strict()
  .refine((value) => value.mode !== 'use_asset' || Boolean(value.assetId), {
    message: 'mode "use_asset" requires assetId',
    path: ['assetId'],
  })
  .refine(
    (value) =>
      value.mode === 'use_asset' ||
      Boolean(value.prompt) ||
      Boolean(value.seed) ||
      Boolean(value.creativeSpec),
    { message: 'a prompt, a seed or a creativeSpec is required', path: ['prompt'] },
  );
export type CreativeSwapRequest = z.infer<typeof CreativeSwapRequestSchema>;

/** A durable swap job. `brief` is FROZEN at enqueue: what the worker executes must
 *  not drift under it if the recommendation is later re-derived. */
export const CreativeSwapJobRowSchema = z
  .object({
    id: z.string(),
    portfolio_id: z.string().nullable().optional(),
    brand_id: z.string(),
    recommendation_id: z.string().nullable().optional(),
    /** Null for a flash job: the destination is the ad set, the campaign is not needed. */
    campaign_id: z.string().nullable().optional(),
    adset_id: z.string(),
    ad_id: z.string().nullable().optional(),
    mode: z.string(),
    seed: z.record(z.string(), z.unknown()).nullable().optional(),
    brief: z.record(z.string(), z.unknown()).nullable().optional(),
    asset_id: z.string().nullable().optional(),
    // queued | generating | generated | publishing | published | failed | cancelled
    status: z.string(),
    attempts: z.number().int().nonnegative().optional(),
    result: z.record(z.string(), z.unknown()).nullable().optional(),
    error: z.record(z.string(), z.unknown()).nullable().optional(),
    approved_manifest: creativeOutputManifestSchema.nullable().optional(),
    publish_approved_by: z.string().nullable().optional(),
    publish_approved_at: z.string().nullable().optional(),
    enqueued_via: z.string().optional(),
    created_at: z.string().optional(),
    updated_at: z.string().optional(),
  })
  .loose();
export type CreativeSwapJobRow = z.infer<typeof CreativeSwapJobRowSchema>;
