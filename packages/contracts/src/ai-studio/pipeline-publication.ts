import { z } from 'zod';
import { pipelineAgentGuideSchema, pipelineCapabilityV2Schema } from './pipeline-manifest';
import { pipelineQuoteSchema } from './pipeline-quote';
import { canvasPipelineMetadataSchema } from './workflow-fragment';
import { studioEdgeSchema, studioNodeSchema } from './workflow-graph';

/** The public facts an author sends for both guide drafting and final publication. */
export const pipelinePublicationCandidateSchema = z
  .object({
    brand_profile_id: z.string().uuid(),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(1_000).optional(),
    nodes: z.array(studioNodeSchema),
    edges: z.array(studioEdgeSchema),
    source_room_id: z.string().min(1).max(200).optional(),
    pipeline: canvasPipelineMetadataSchema,
  })
  .strict();
export type PipelinePublicationCandidate = z.infer<typeof pipelinePublicationCandidateSchema>;

export const pipelineAgentGuideDraftResponseSchema = z
  .object({
    description: z.string().min(1).max(1_000),
    agent_guide: pipelineAgentGuideSchema,
    /**
     * `fallback`: the writer model failed or stayed vague twice, so the guide was derived from
     * the public contract by rule. Absent from a pre-rule Backend.
     */
    source: z.enum(['model', 'fallback']).optional(),
  })
  .strict();
export type PipelineAgentGuideDraftResponse = z.infer<typeof pipelineAgentGuideDraftResponseSchema>;

export const pipelinePublicationRequestSchema = pipelinePublicationCandidateSchema.extend({
  description: z.string().trim().min(1).max(1_000),
  agent_guide: pipelineAgentGuideSchema,
  /** Provenance only: who assembled the request. The Save dialog, or the canvas agent's proposal card. */
  created_via: z.enum(['canvas_ui', 'canvas_agent']).optional(),
});
export type PipelinePublicationRequest = z.infer<typeof pipelinePublicationRequestSchema>;

export const pipelinePublicationResponseSchema = z
  .object({ capability: pipelineCapabilityV2Schema })
  .strict();
export type PipelinePublicationResponse = z.infer<typeof pipelinePublicationResponseSchema>;

export const PIPELINE_GUIDE_DRAFT_ROUTE = '/api/ai-studio/pipeline-publications/guide';
export const PIPELINE_PUBLICATIONS_ROUTE = '/api/ai-studio/pipeline-publications';

/** The publish checks as a dry run: nothing is written, nothing is spent. */
export const PIPELINE_CHECK_ROUTE = '/api/ai-studio/pipeline-publications/check';

/** The seven static checks publish enforces, in the order they run. */
export const PIPELINE_PUBLISH_CHECK_IDS = [
  'runnable',
  'inputs_unwired',
  'declares_output',
  'outputs_produced',
  'outputs_terminal',
  'acyclic',
  'batch_bounded',
] as const;

export const pipelinePublishCheckSchema = z
  .object({
    check_id: z.enum(PIPELINE_PUBLISH_CHECK_IDS),
    ok: z.boolean(),
    /** Why it fails, in the sentence a person should read; absent when it passes. */
    reason: z.string().optional(),
    /** The canvas nodes a failure points at, so the author can find them; absent when none. */
    node_ids: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type PipelinePublishCheck = z.infer<typeof pipelinePublishCheckSchema>;

/** The verdict publish would reach on a candidate (the request is the candidate itself). */
export const pipelineCheckResponseSchema = z
  .object({
    publishable: z.boolean(),
    /** The first failing check's reason; absent when every check passes. */
    blocked: z.string().optional(),
    checks: z.array(pipelinePublishCheckSchema),
    /** The app form and MCP entry publishing would create. */
    capability: pipelineCapabilityV2Schema,
    /** One run's price at the authored format; absent while a check fails. */
    quote: pipelineQuoteSchema.optional(),
  })
  .strict();
export type PipelineCheckResponse = z.infer<typeof pipelineCheckResponseSchema>;
