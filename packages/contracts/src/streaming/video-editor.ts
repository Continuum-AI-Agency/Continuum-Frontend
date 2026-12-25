// The in-editor agent's turn: the request the Video Studio posts and the NDJSON frames
// the Backend streams back (`POST /api/ai-studio/video-projects/:projectId/agent`).
// Frames ride the shared envelope (`serializeFrame` / `parseFrame`).
//
// The agent never saves: its edits are staged on a draft, and the turn ends with one
// `edit_review` frame carrying the exact command batch, bound to the revision it was made on.
// The person's approval posts that review back
// (`POST /api/ai-studio/video-projects/:projectId/agent/reviews/apply`). A `project_revision`
// frame, when a door does commit, tells the open editor to refetch.

import { z } from 'zod';
import { editorCommandBatchSchema } from '../ai-studio/editor-project-v2';
import { videoEditorCommitSchema, videoEditorOpNameSchema } from '../ai-studio/video-editor';
import { streamEnvelopeSchema } from './envelope';

export const VIDEO_EDITOR_AGENT_MAX_FRAME_BASE64 = 400_000;

export const videoEditorAgentRequestSchema = z
  .object({
    prompt: z.string().min(1).max(8_000),
    /** Prior exchanges, most recent last. */
    history: z
      .array(
        z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(8_000) }).strict(),
      )
      .max(20)
      .optional(),
    /** What the person had selected — the subject of "this", "these", "here". */
    selection: z
      .object({
        clipIds: z.array(z.string()).max(100),
        rangeSec: z.tuple([z.number().nonnegative(), z.number().nonnegative()]).optional(),
      })
      .strict()
      .optional(),
    playheadSec: z.number().finite().nonnegative().optional(),
    /** Composited frames the browser grabbed from the stage, for "look at this". */
    frames: z
      .array(
        z
          .object({
            timeSec: z.number().finite().nonnegative(),
            mediaType: z.enum(['image/jpeg', 'image/webp']),
            base64: z.string().min(1).max(VIDEO_EDITOR_AGENT_MAX_FRAME_BASE64),
          })
          .strict(),
      )
      .max(3)
      .optional(),
    /** The revision the person was looking at; the turn's "undo" restores to it. */
    baseRevision: z.number().int().nonnegative(),
  })
  .strict();
export type VideoEditorAgentRequest = z.infer<typeof videoEditorAgentRequestSchema>;

const reviewClipPlacementSchema = z
  .object({ trackId: z.string(), startSec: z.number(), durationSec: z.number() })
  .strict();

/** What the sealed batch does to the timeline, in the words and numbers a person approves. */
export const videoEditorReviewPreviewSchema = z
  .object({
    durationBeforeSec: z.number().nonnegative(),
    durationAfterSec: z.number().nonnegative(),
    /** One line per edit, in the order they apply. */
    steps: z
      .array(z.object({ op: videoEditorOpNameSchema, summary: z.string().max(2_000) }).strict())
      .min(1),
    clips: z.array(
      z
        .object({
          clipId: z.string(),
          change: z.enum(['added', 'removed', 'changed']),
          label: z.string().optional(),
          before: reviewClipPlacementSchema.optional(),
          after: reviewClipPlacementSchema.optional(),
        })
        .strict(),
    ),
    /** Project fields outside the clips that change too, e.g. `canvas`, `markers`, `tracks`. */
    changedFields: z.array(z.string()),
    /** What would still stop an export of the result. */
    blockers: z.array(z.string()),
  })
  .strict();
export type VideoEditorReviewPreview = z.infer<typeof videoEditorReviewPreviewSchema>;

/**
 * One proposed edit, sealed by the Backend: the exact batch, the revision it was reviewed on and
 * the result it must produce. `signature` covers every other field, so a client hands the whole
 * review back unchanged to approve it.
 */
export const videoEditorReviewSchema = z
  .object({
    version: z.literal(1),
    reviewId: z.string().uuid(),
    brandId: z.string().uuid(),
    projectId: z.string().uuid(),
    /** The person the review was made for, and the only one who can approve it. */
    userId: z.string().min(1),
    baseRevision: z.number().int().nonnegative(),
    baseFingerprint: z.string().min(1),
    resultFingerprint: z.string().min(1),
    batch: editorCommandBatchSchema,
    preview: videoEditorReviewPreviewSchema,
    issuedAt: z.string().datetime(),
    expiresAt: z.string().datetime(),
    signature: z.string().min(1).max(200),
  })
  .strict()
  .superRefine((review, context) => {
    const { batch } = review;
    if (
      batch.projectId !== review.projectId ||
      batch.expectedRevision !== review.baseRevision ||
      batch.expectedFingerprint !== review.baseFingerprint
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['batch'],
        message: 'the batch must target the reviewed project revision',
      });
    }
    // A user actor would let an agent's batch carry the approvals only a person may give.
    if ([batch, ...batch.commands].some((entry) => entry.actor.actorType !== 'agent')) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['batch', 'actor'],
        message: 'a reviewed batch is authored by an agent actor',
      });
    }
  });
export type VideoEditorReview = z.infer<typeof videoEditorReviewSchema>;

export const applyVideoEditorReviewRequestSchema = z
  .object({ review: videoEditorReviewSchema })
  .strict();
export type ApplyVideoEditorReviewRequest = z.infer<typeof applyVideoEditorReviewRequestSchema>;

export const applyVideoEditorReviewResponseSchema = z
  .object({
    /** `already_applied`: the timeline already is this review's result (a repeated click). */
    status: z.enum(['applied', 'already_applied']),
    commit: videoEditorCommitSchema,
  })
  .strict();
export type ApplyVideoEditorReviewResponse = z.infer<typeof applyVideoEditorReviewResponseSchema>;

const frame = <T extends string, D extends z.ZodTypeAny>(type: T, data: D) =>
  streamEnvelopeSchema.extend({ type: z.literal(type), data });

export const videoEditorAgentFrameSchema = z.discriminatedUnion('type', [
  frame('turn_start', z.object({ turnId: z.string(), baseRevision: z.number().int() }).strict()),
  frame('text_delta', z.object({ text: z.string() }).strict()),
  frame('tool_start', z.object({ toolCallId: z.string(), op: videoEditorOpNameSchema }).strict()),
  frame(
    'tool_result',
    z
      .object({
        toolCallId: z.string(),
        op: videoEditorOpNameSchema,
        ok: z.boolean(),
        /** One human line, e.g. "Cut 7 pauses · −4.2 s". */
        summary: z.string().max(500),
        revision: z.number().int().optional(),
      })
      .strict(),
  ),
  frame(
    'project_revision',
    z.object({ revision: z.number().int(), fingerprint: z.string() }).strict(),
  ),
  /** The turn's edits, waiting for approval: at most one, just before `done`. */
  frame('edit_review', z.object({ review: videoEditorReviewSchema }).strict()),
  frame(
    'done',
    z
      .object({
        turnId: z.string(),
        baseRevision: z.number().int(),
        finalRevision: z.number().int(),
      })
      .strict(),
  ),
  frame('error', z.object({ message: z.string(), code: z.string().optional() }).strict()),
]);
export type VideoEditorAgentFrame = z.infer<typeof videoEditorAgentFrameSchema>;
