/**
 * Organic creative generation starts in one place: an approved Organic Canvas run. Every older
 * entry that queued or ran generation behind the user's back (calendar quick create, one-shot,
 * plan approval, draft enrich/realize, reel render, job retry) is retired here, by name, with one
 * answer: HTTP 410 and the Canvas workspace route to use instead.
 *
 * Retired means "starts nothing". Reads stay: drafts, past jobs, their status and cancel are
 * untouched, and a job already queued before the retirement still runs to completion.
 */
const ORGANIC_STUDIO_URL = '/organic?focus=canvas';

import { z } from 'zod';

export const CREATIVE_GENERATION_RETIRED = 'creative_generation_retired' as const;

/** 410 Gone: the endpoint exists, will not come back, and the body names its replacement. */
export const CREATIVE_GENERATION_RETIRED_STATUS = 410;

/** Each retired entry: the call that used to start generation, and what a person called it. */
export const RETIRED_CREATIVE_ENTRIES = {
  legacy_calendar: {
    route: 'POST /api/organic/generate-*',
    what: 'Background calendar generation',
  },
  automatic_media: {
    route: 'POST /api/organic/internal/drive-draft-realization',
    what: 'Automatic media generation',
  },
  bulk_run: { route: 'POST /api/organic/internal/bulk-run', what: 'Background creative batches' },
  revision: {
    route: 'POST /api/organic/agent/review-queue/:draftId/decision',
    what: 'Background creative revisions',
  },
  quick_create: {
    route: 'POST /api/organic/agent/posts/quick-create',
    what: 'Create with AI from the calendar',
  },
  one_shot: {
    route: 'POST /api/organic/agent/posts/one-shot',
    what: 'One-shot post generation',
  },
  plan_proposal: {
    route: 'POST /api/organic/agent/plans/from-placements',
    what: 'Generating a plan from calendar slots',
  },
  plan_approval: {
    route:
      'POST /api/organic/agent/chat (planApproval) | POST /api/organic/agent/plans/:planId/approve | approve_pending_plan',
    what: 'Approving a plan card',
  },
  draft_copy: {
    route: 'POST /api/organic/agent/drafts/:draftId/generate-copy',
    what: 'Writing a draft’s copy with AI',
  },
  draft_blueprint: {
    route: 'POST /api/organic/agent/drafts/:draftId/build-blueprint',
    what: 'Building a draft’s media blueprint',
  },
  media_expand: {
    route: 'POST /api/organic/agent/media/expand',
    what: 'Enriching drafts with media blueprints',
  },
  media_realize: {
    route: 'POST /api/organic/agent/media/realize',
    what: 'Generating draft images',
  },
  reel_generate: {
    route: 'POST /api/organic/agent/reels/generate',
    what: 'Rendering reel videos',
  },
  job_retry: {
    route: 'POST /api/organic/agent/jobs/:jobId/retry',
    what: 'Retrying a generation job',
  },
  draft_recreate: {
    route: 'POST /api/organic/agent/drafts/:draftId/recreate',
    what: 'Recreating a lost draft',
  },
} as const satisfies Record<string, { route: string; what: string }>;

export type RetiredCreativeEntry = keyof typeof RETIRED_CREATIVE_ENTRIES;

const retiredEntryNames = Object.keys(RETIRED_CREATIVE_ENTRIES) as [
  RetiredCreativeEntry,
  ...RetiredCreativeEntry[],
];

/** What a client receives for a retired entry. The FE reads `migration.route` to open Canvas. */
export const creativeGenerationRetiredBodySchema = z
  .object({
    error: z.literal(CREATIVE_GENERATION_RETIRED),
    entry: z.enum(retiredEntryNames),
    message: z.string().min(1),
    migration: z
      .object({
        surface: z.literal('organic_canvas'),
        route: z.literal(ORGANIC_STUDIO_URL),
      })
      .strict(),
  })
  .strict();
export type CreativeGenerationRetiredBody = z.infer<typeof creativeGenerationRetiredBodySchema>;

export const retiredCreativeMessage = (entry: RetiredCreativeEntry): string =>
  `${RETIRED_CREATIVE_ENTRIES[entry].what} no longer starts generation. Build it in Organic Canvas: ` +
  'review the proposal and its price there, then run it. Existing drafts and past jobs are unchanged.';

export const creativeGenerationRetiredBody = (
  entry: RetiredCreativeEntry,
): CreativeGenerationRetiredBody => ({
  error: CREATIVE_GENERATION_RETIRED,
  entry,
  message: retiredCreativeMessage(entry),
  migration: { surface: 'organic_canvas', route: ORGANIC_STUDIO_URL },
});
