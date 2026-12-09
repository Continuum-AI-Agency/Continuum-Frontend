// Shared wire shapes for AI Studio canvas media. Signed URLs are the source of
// truth across the FE<->BE boundary; base64 is an emergency-only fallback.
//
// - Request side: a reference image carries a signed `image_url`; `data` (base64)
//   is only sent when the canvas could not upload the source (upload/sign failed)
//   or for legacy un-persisted media. The Backend resolves the URL to base64
//   in-process before calling Vertex/Gemini/FAL.
// - Response side: successful generation emits only `signed_url` + `bucket` +
//   `path` after persistence. Inline bytes are emergency fallback only.

import { z } from 'zod';
import { agentDelegatedFrameSchema } from '../agents/cross-agent';
import { canvasGraphChangeSetSchema } from '../ai-studio/canvas-graph-change';
import { pipelineCapabilityV2Schema } from '../ai-studio/pipeline-manifest';
import { pipelinePublicationRequestSchema } from '../ai-studio/pipeline-publication';
import { imageOutputRoleSchema } from '../ai-studio/nano-banana-3';
import {
  IMAGE_VARIATION_LIMIT,
  studioEdgeSchema,
  studioNodeSchema,
} from '../ai-studio/workflow-graph';
import { responseErrorSchema, toolCallSchema, toolResultSchema } from './agentFrames';

const REFERENCE_SOURCE_MESSAGE = 'reference image requires base64 data or image_url';

// One reference image input. At least one of { data, image_url, url, or
// storage_bucket+storage_path } must be present. `url` is accepted as an alias
// for `image_url`. `storage_bucket`+`storage_path` let the Backend download the
// bytes via the service-role storage client instead of an unauthenticated fetch
// of a signed URL (which expires and is not always publicly reachable) — this is
// how a generated canvas image round-trips back as a reference.
export const aiStudioReferenceImageSchema = z
  .object({
    data: z.string().min(10, 'reference image data must be base64').optional(),
    image_url: z.string().min(1).optional(),
    url: z.string().min(1).optional(),
    storage_bucket: z.string().min(1).optional(),
    storage_path: z.string().min(1).optional(),
    mime_type: z.string().default('image/png'),
    filename: z.string().optional(),
  })
  .superRefine((image, ctx) => {
    const hasStorageCoords = Boolean(image.storage_bucket && image.storage_path);
    if (!(image.data ?? image.image_url ?? image.url) && !hasStorageCoords) {
      ctx.addIssue({
        code: 'custom',
        path: ['data'],
        message: REFERENCE_SOURCE_MESSAGE,
      });
    }
  });
export type AiStudioReferenceImage = z.infer<typeof aiStudioReferenceImageSchema>;

// How many variations one image request asks for. Bounded by IMAGE_VARIATION_LIMIT
// because that is how many source handles an image node can draw; the request
// schema and the canvas must never disagree about the ceiling.
export const aiStudioNumImagesSchema = z
  .number()
  .int()
  .min(1)
  .max(IMAGE_VARIATION_LIMIT)
  .default(1);

// Generation result for an image. `signed_url` + `bucket` + `path` are the
// durable, authoritative outputs. Inline bytes are allowed only as a fallback
// when persistence fails.
export const aiStudioImageResultEventSchema = z.object({
  mime_type: z.string(),
  signed_url: z.string().optional(),
  bucket: z.string().optional(),
  path: z.string().optional(),
  // Which variation this event carries when the request asked for more than one
  // (see aiStudioNumImagesSchema). Absent on single-image generations, which is
  // why it is optional rather than defaulted — the FE treats absent as 0.
  variation_index: z.number().int().min(0).optional(),
  // What this file is when a Nano Banana 3 task returned several (a layer, a cutout, the
  // SVG and its preview). Absent on plain generations, which means 'image'.
  output_role: imageOutputRoleSchema.optional(),
  resolution: z.string().optional(),
  delivery: z.enum(['durable', 'fallback']).optional(),
  size_bytes: z.number().int().nonnegative().optional(),
  asset_id: z.string().optional(),
  thought: z.boolean().optional(),
  thought_signature: z.string().nullable().optional(),
  base64: z.string().optional(),
  data_url: z.string().optional(),
});
export type AiStudioImageResultEvent = z.infer<typeof aiStudioImageResultEventSchema>;

// Generation result for a video. `signed_url` (+ `download_url`) is the
// authoritative output; `base64` is fallback only.
export const aiStudioVideoResultEventSchema = z.object({
  mime_type: z.string(),
  signed_url: z.string().optional(),
  download_url: z.string().nullable().optional(),
  bucket: z.string().optional(),
  path: z.string().optional(),
  delivery: z.literal('durable').optional(),
  bytes: z.number().optional(),
  base64: z.string().optional(),
});
export type AiStudioVideoResultEvent = z.infer<typeof aiStudioVideoResultEventSchema>;

// ---------------------------------------------------------------------------
// Canvas Composer — the in-app "prompt -> workflow" agent stream
// ---------------------------------------------------------------------------
//
// The agent writes graph state to brand_profiles.canvas_sessions, then emits an
// optimistic `composer.patch` for immediate paint. Realtime remains the durable
// reconciliation path, so a dropped patch never loses the committed graph.

const composerStartedSchema = z.object({
  type: z.literal('composer.started'),
  data: z.object({ roomId: z.string().min(1), runId: z.string().min(1).optional() }).loose(),
});

const composerStatusSchema = z.object({
  type: z.literal('composer.status'),
  data: z.object({ message: z.string() }).loose(),
});

// Emitted after each CAS write lands. `addedNodeIds` are the ids as they exist on
// the canvas (post ref-namespacing), so the Frontend can select/zoom them and the
// bench can assert on `.react-flow__node[data-id=...]`.
const composerGraphSchema = z.object({
  type: z.literal('composer.graph'),
  data: z
    .object({
      nodeCount: z.number().int().nonnegative(),
      edgeCount: z.number().int().nonnegative(),
      addedNodeIds: z.array(z.string()),
    })
    .loose(),
});

// Optimistic graph state emitted immediately after the same CAS write that feeds
// Realtime. The browser can paint this without waiting for the database changefeed;
// Realtime remains the durable reconciliation path.
const composerPatchSchema = z.object({
  type: z.literal('composer.patch'),
  data: z.object({ nodes: z.array(studioNodeSchema), edges: z.array(studioEdgeSchema) }).strict(),
});

const composerProposalSchema = z.object({
  type: z.literal('composer.proposal'),
  data: canvasGraphChangeSetSchema,
});

/**
 * A Pipeline the composer built and checked, awaiting the user's approval. Nothing is
 * written until the user approves: the card POSTs `request` verbatim to
 * `PIPELINE_PUBLICATIONS_ROUTE`, the same call the Save dialog makes. `capability` is the
 * preview that publish would return, minus the server-assigned id and revision.
 */
const composerPipelineProposalSchema = z.object({
  type: z.literal('composer.pipeline_proposal'),
  data: z
    .object({
      request: pipelinePublicationRequestSchema,
      capability: pipelineCapabilityV2Schema,
    })
    .strict(),
});

/**
 * The machine-readable reason on a `composer.warning`. Exported as a constant so the
 * emit side and any future reader share ONE literal — a warning code that exists only as
 * a string typed twice is a warning code that drifts.
 */
export const CANVAS_NO_CHANGE_WARNING_CODE = 'no_canvas_change';

// A connection the canvas rules refused, an op that could not apply, or a turn that
// worked the canvas and changed nothing. The run still completes — the agent is told what
// was dropped and may repair it next step.
// `.loose()` is load-bearing: emitters attach case-specific detail beside the code
// (`referenceType` on `reference_type_unsupported`), and a strict object would strip it.
const composerWarningSchema = z.object({
  type: z.literal('composer.warning'),
  data: z
    .object({
      message: z.string(),
      /** e.g. `reference_type_unsupported`, `no_canvas_change`. Absent on plain warnings. */
      code: z.string().optional(),
    })
    .loose(),
});

/**
 * The composer's terminal frame.
 *
 * Declared here rather than reusing the shared `responseDoneSchema`, whose payload is an
 * open `z.record` that never named a single field — `summary`, which the Frontend renders
 * as the assistant's reply, has always crossed this boundary undeclared.
 *
 * `changed` is required on purpose. A completed turn that changed nothing is a real
 * outcome (the user asked a question, or the canvas already satisfied the ask), and a
 * reader cannot infer it from the absence of a `composer.graph` frame. Making it
 * mandatory means no future emitter can land a completion that stays silent about it.
 *
 * NOTE: this object is strict — an undeclared field added to the wire will be silently
 * STRIPPED here rather than reaching the Frontend. Declare it, do not work around it.
 */
const composerDoneSchema = z.object({
  type: z.literal('response.done'),
  data: z.object({
    /** The model's closing sentence. Rendered verbatim as the assistant's reply. */
    summary: z.string(),
    /** false when the turn answered without touching the canvas. */
    changed: z.boolean(),
  }),
});

export type AiStudioComposerDoneFrame = z.infer<typeof composerDoneSchema>;
export type AiStudioComposerPipelineProposalFrame = z.infer<typeof composerPipelineProposalSchema>;

export const aiStudioComposerFrameSchema = z.discriminatedUnion('type', [
  composerStartedSchema,
  composerStatusSchema,
  composerGraphSchema,
  composerPatchSchema,
  composerProposalSchema,
  composerPipelineProposalSchema,
  composerWarningSchema,
  agentDelegatedFrameSchema,
  toolCallSchema,
  toolResultSchema,
  composerDoneSchema,
  responseErrorSchema,
]);

export type AiStudioComposerFrame = z.infer<typeof aiStudioComposerFrameSchema>;
export type AiStudioComposerFrameType = AiStudioComposerFrame['type'];
