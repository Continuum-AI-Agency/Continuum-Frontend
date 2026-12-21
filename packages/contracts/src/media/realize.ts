/**
 * Step-3 (opt-in headless media generation) for image/carousel drafts. After the
 * TEXT checkpoint + the creative-director BLUEPRINT, the user can intentionally
 * trigger this token-heavy step. The endpoint reads each draft's persisted
 * blueprint and realizes the media, deep-merging onto the draft and flipping
 * `mediaStatus` to 'ready'. (Reels keep their own FE-stitch path via
 * `reelVideoBatchFrameSchema` — this covers image + carousel only.)
 */

import { z } from 'zod';
import { organicPublishingAssetSchema } from '../streaming/organic-pipeline';
import { mediaPreviewApprovalSchema } from './preview-approval';

export const DEFAULT_MEDIA_REALIZE_BATCH_MAX = 10;

export const mediaRealizeRequestSchema = z
  .object({
    brandId: z.string().min(1),
    approvals: z.array(mediaPreviewApprovalSchema).min(1).max(50),
  })
  .strict();
export type MediaRealizeRequest = z.infer<typeof mediaRealizeRequestSchema>;

/** What a finished render went without: `brand_grounding_skipped` = the brand book was unreadable. */
export const mediaRealizeWarningSchema = z.enum(['brand_grounding_skipped']);
export type MediaRealizeWarning = z.infer<typeof mediaRealizeWarningSchema>;

export const mediaRealizeStageEnum = z.enum(['loading', 'generating', 'persisting']);
export type MediaRealizeStage = z.infer<typeof mediaRealizeStageEnum>;

export const mediaRealizeFrameSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('realize_batch_started'), total: z.number().int().min(0) }).strict(),
  z
    .object({
      type: z.literal('realize_started'),
      draftId: z.string().min(1),
      // Real organic.post_generation_jobs uuid backing this inline realize, so the
      // FE can cancel via POST /jobs/:jobId/cancel. Optional: if job-row creation
      // fails the stream still runs and the FE falls back to local cancel.
      jobId: z.string().min(1).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('realize_progress'),
      draftId: z.string().min(1),
      stage: mediaRealizeStageEnum,
      message: z.string().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('realize_ready'),
      draftId: z.string().min(1),
      kind: z.enum(['image', 'carousel']),
      // Durable, render-ready assets persisted on the draft so the FE mounts the
      // generated creative immediately (no refetch/reload). publishingAssets is the
      // shape every card resolver reads (incl. the carousel-only detail preview);
      // assetUrl mirrors the primary signed URL for the single-image fast path.
      // Optional so an emit that fails to read them back still validates.
      publishingAssets: z.array(organicPublishingAssetSchema).optional(),
      assetUrl: z.string().optional(),
      // Present when the render succeeded short of full grounding, so the caller can say so.
      warnings: z.array(mediaRealizeWarningSchema).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('realize_failed'),
      draftId: z.string().min(1),
      error: z.string().min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal('realize_batch_completed'),
      ready: z.number().int().min(0),
      failed: z.number().int().min(0),
    })
    .strict(),
]);
export type MediaRealizeFrame = z.infer<typeof mediaRealizeFrameSchema>;
