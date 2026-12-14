// Media for the brand's drafts, made from the Organic agent chat: one priced card for a set of
// drafts, then the planner's own realize path, with progress in the conversation.
//
// The Backend quotes (`draftMediaQuoteSchema`) before the card, so the card shows what each draft
// makes and what the whole set may cost in USD and credits. On approval the tool streams
// `ui.draft_media` while it previews and generates, and its result carries the drafts' media as a
// chat-media strip (draft refs, never URLs).

import { z } from 'zod';
import { mediaCostPlanSchema } from '../headless-content/costPlan';

/** The agent tool that makes media for drafts behind one priced card. */
export const GENERATE_DRAFT_MEDIA_TOOL = 'generate_draft_media';
/** The agent tool that approves the waiting plan card from a typed approval. */
export const APPROVE_PENDING_PLAN_TOOL = 'approve_pending_plan';
/** Drafts one card may cover: the planner's realize batch bound (DEFAULT_MEDIA_REALIZE_BATCH_MAX). */
export const DRAFT_MEDIA_MAX_DRAFTS = 10;
export const DRAFT_MEDIA_LABEL_MAX_CHARS = 120;
export const DRAFT_MEDIA_ERROR_MAX_CHARS = 300;

export const draftMediaFormatSchema = z.enum(['image', 'carousel', 'video', 'video_preview']);
export type DraftMediaFormat = z.infer<typeof draftMediaFormatSchema>;

const usd = z.number().nonnegative();
const label = z.string().max(DRAFT_MEDIA_LABEL_MAX_CHARS).nullable();

/** One draft the card pays for. */
export const draftMediaQuoteItemSchema = z
  .object({
    draftId: z.string().min(1),
    platform: z.string().nullable(),
    format: draftMediaFormatSchema,
    /** The draft's topic or caption opening, for a person to recognise it. */
    label,
    scheduledAt: z.string().nullable(),
    /** Final images it makes (a carousel: one per slide). */
    images: z.number().int().nonnegative(),
    scenes: z.number().int().positive().optional(),
    /** It has no preview yet, so the preview is drawn first and is priced in. */
    needsPreview: z.boolean(),
    expectedUsd: usd,
    capUsd: usd,
    billedExpectedUsd: usd,
    billedCapUsd: usd,
    /** billedCapUsd in credits (1 credit = 1 billed cent). */
    billedCapCredits: z.number().int().nonnegative(),
  })
  .strict()
  .refine((item) => {
    if (item.format === 'video')
      return !item.needsPreview && item.images === 0 && item.scenes !== undefined;
    if (item.format === 'video_preview')
      return item.needsPreview && item.images === 0 && item.scenes === undefined;
    return item.images > 0 && item.scenes === undefined;
  });
export type DraftMediaQuoteItem = z.infer<typeof draftMediaQuoteItemSchema>;

/**
 * Why a draft asked for is not on the card. Each one is a different next step for the person:
 * a video is made separately, a draft still writing its copy is asked for again in a minute.
 */
export const draftMediaSkipReasonSchema = z.enum([
  'not_found',
  'published',
  'video',
  'too_many_scenes',
  'exact_brand',
  'already_has_media',
  'user_supplied',
  'in_progress',
  'no_copy_yet',
]);
export type DraftMediaSkipReason = z.infer<typeof draftMediaSkipReasonSchema>;

export const draftMediaSkippedItemSchema = z
  .object({ draftId: z.string().min(1), reason: draftMediaSkipReasonSchema, label })
  .strict();
export type DraftMediaSkippedItem = z.infer<typeof draftMediaSkippedItemSchema>;

/** What the card shows: every draft it pays for, the ones left out, and the whole set's price. */
export const draftMediaQuoteSchema = z
  .object({
    items: z.array(draftMediaQuoteItemSchema).max(DRAFT_MEDIA_MAX_DRAFTS),
    skipped: z.array(draftMediaSkippedItemSchema),
    /** Every generation of the set, priced; its cap is what the run is admitted against. */
    costPlan: mediaCostPlanSchema,
    totalBilledCapCredits: z.number().int().nonnegative(),
  })
  .strict();
export type DraftMediaQuote = z.infer<typeof draftMediaQuoteSchema>;

// --- Progress -------------------------------------------------------------------------------

export const draftMediaItemStateSchema = z.enum([
  'queued',
  'previewing',
  'generating',
  'submitted',
  'preview_ready',
  'ready',
  'failed',
]);
export type DraftMediaItemState = z.infer<typeof draftMediaItemStateSchema>;

export const draftMediaProgressItemSchema = z
  .object({
    draftId: z.string().min(1),
    label,
    format: draftMediaFormatSchema,
    state: draftMediaItemStateSchema,
    /** failed only: what went wrong, in plain words. */
    error: z.string().max(DRAFT_MEDIA_ERROR_MAX_CHARS).optional(),
  })
  .strict();
export type DraftMediaProgressItem = z.infer<typeof draftMediaProgressItemSchema>;

/** One card per tool call, replaced in place as its drafts move (latest frame wins). */
export const draftMediaProgressSchema = z
  .object({
    toolCallId: z.string().min(1),
    items: z.array(draftMediaProgressItemSchema).min(1).max(DRAFT_MEDIA_MAX_DRAFTS),
    done: z.boolean(),
  })
  .strict();
export type DraftMediaProgress = z.infer<typeof draftMediaProgressSchema>;

export const uiDraftMediaFrameSchema = z.object({
  type: z.literal('ui.draft_media'),
  data: draftMediaProgressSchema,
});
export type UiDraftMediaFrame = z.infer<typeof uiDraftMediaFrameSchema>;
