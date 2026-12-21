import { z } from 'zod';
import { studioNodeSignatureFields } from '../ai-studio/node-registry';
import { pipelineQuoteSchema } from '../ai-studio/pipeline-quote';
import type { StudioNodeType } from '../ai-studio/workflow-graph';
import { connectSpecSchema, nodeSpecSchema } from '../ai-studio/workflow-spec';
import { publishPlatformSchema } from './publishing';

// Only a result with this projection renders as a Canvas context card.
export const creativeContextRoomSchema = z
  .object({
    roomId: z.string().min(1),
    total: z.number().int().nonnegative(),
    nodes: z.array(z.object({ selected: z.boolean() })).max(64),
  })
  .refine(({ nodes, total }) => nodes.length <= total);

// Publishing and account changes have separate approvals and cannot be Canvas recipes.
export const CREATIVE_NODE_TYPES = [
  'string',
  'note',
  'nanoGen',
  'videoGen',
  'omniGen',
  'image',
  'video',
  'audio',
  'element',
  'action',
  'direction',
  'sequence',
  'timelineEditor',
  'fastCut',
  'frameExtract',
  'layerEditor',
  'lipSync',
  'extendVideo',
  'hyperframesAgent',
] as const satisfies readonly StudioNodeType[];

/**
 * Data a script may set: a node's creative recipe (its contract signature fields) plus the
 * prompt and display fields every type shares. Everything else — produced media, storage paths,
 * run state, storyboard approvals, revision pins, sessions — is written by the system or by a
 * person, so a script that sets it is refused rather than trusted.
 */
const SHARED_DATA_KEYS = [
  'label',
  'value',
  'prompt',
  'positivePrompt',
  'negativePrompt',
  'promptMode',
  'model',
  'aspectRatio',
  'resolution',
  'durationSeconds',
  'referenceMode',
  'elementId',
  'energy',
  'useIntent',
  'sequence',
] as const;
export const creativeDataKeys = (type: StudioNodeType): ReadonlySet<string> =>
  new Set([...SHARED_DATA_KEYS, ...(studioNodeSignatureFields(type) ?? [])]);

export const CREATIVE_WORKSPACE_ROUTE = '/api/organic/agent/workspace';
const key = z.string().trim().min(1).max(200);
export const creativeWorkspaceContextSchema = z
  .object({
    brandId: key,
    sessionId: key,
    roomId: z.string().uuid(),
    selection: z.array(key).max(32).default([]),
  })
  .strict();
export type CreativeWorkspaceContext = z.infer<typeof creativeWorkspaceContextSchema>;
export const creativePlacementSchema = z
  .object({
    ref: key,
    caption: z.string().trim().min(1).max(10000),
    accountId: key,
    platform: publishPlatformSchema,
    scheduledAt: z.string().datetime({ offset: true }),
  })
  .strict();
const creativeEditTarget = key.refine(
  (ref) => !Object.hasOwn(Object.prototype, ref),
  'Reserved node reference',
);
const editorOperations = z.array(z.record(z.string(), z.unknown())).min(1).max(64);
export const creativeEditSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('edit'),
      ref: creativeEditTarget,
      data: z.record(z.string(), z.unknown()),
    })
    .strict(),
  z
    .object({ kind: z.literal('layers'), ref: creativeEditTarget, operations: editorOperations })
    .strict(),
  z
    .object({ kind: z.literal('timeline'), ref: creativeEditTarget, operations: editorOperations })
    .strict(),
]);
export type CreativeEdit = z.infer<typeof creativeEditSchema>;

export const creativeInputSchema = z
  .object({
    title: key,
    nodes: z.array(nodeSpecSchema).max(50),
    edits: z.array(creativeEditSchema).min(1).max(32).optional(),
    connections: z.array(connectSpecSchema.extend({ fromHandle: key.optional() })).max(100),
    placements: z.array(creativePlacementSchema).max(50),
  })
  .strict()
  .superRefine((input, ctx) => {
    const refs = new Set(input.nodes.map((n) => n.ref));
    if (refs.size !== input.nodes.length)
      ctx.addIssue({ code: 'custom', message: 'Duplicate canvas reference' });
    const edits = input.edits ?? [];
    if (!refs.size && !edits.length)
      ctx.addIssue({ code: 'custom', message: 'Provide a node or edit' });
    if (new Set(edits.map((e) => e.ref)).size !== edits.length)
      ctx.addIssue({ code: 'custom', message: 'Use one edit batch per target' });
    for (const edit of edits) refs.add(edit.ref);
    for (const item of input.placements)
      if (!refs.has(item.ref))
        ctx.addIssue({ code: 'custom', message: 'Unknown placement reference' });
    if (new TextEncoder().encode(JSON.stringify(input)).byteLength > 128 * 1024)
      ctx.addIssue({ code: 'custom', message: 'Proposal too large' });
  });
export type CreativeInput = z.infer<typeof creativeInputSchema>;
export const creativeReceiptSchema = z
  .object({
    status: key,
    ref: key.optional(),
    draftId: key.optional(),
    revision: key.optional(),
    assetId: key.optional(),
    versionId: key.optional(),
    runId: key.optional(),
  })
  .strict();
export type CreativeExecutionReceipt = z.infer<typeof creativeReceiptSchema>;
export const creativeProposalSchema = z
  .object({
    id: z.string().uuid(),
    sessionId: key,
    roomId: z.string().uuid(),
    revision: z.number().int().positive(),
    baseRevision: z.number().int().nonnegative(),
    status: z.enum([
      'proposed',
      'applying',
      'running',
      'placed',
      'delivered',
      'rejected',
      'failed',
    ]),
    input: creativeInputSchema,
    quote: pipelineQuoteSchema.nullable(),
    editReview: z
      .array(
        z
          .object({
            ref: key,
            label: key,
            summary: z.string().max(4096),
            fingerprint: z.string().max(512).optional(),
            effect: z
              .object({ actionId: key, config: z.record(z.string(), z.unknown()) })
              .strict()
              .optional(),
          })
          .strict(),
      )
      .max(32)
      .optional(),
    refToId: z.record(z.string(), z.string()),
    receipts: z.array(creativeReceiptSchema),
    error: z.string().max(500).optional(),
  })
  .strict();
export type CreativeProposal = z.infer<typeof creativeProposalSchema>;
export const creativeDecisionSchema = z
  .object({
    id: z.string().uuid(),
    revision: z.number().int().positive(),
    action: z.enum(['run', 'place', 'schedule', 'publish', 'reject']),
  })
  .strict();
export type CreativeDecision = z.infer<typeof creativeDecisionSchema>;
export const creativeWorkspaceRequestSchema = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('bind'), context: creativeWorkspaceContextSchema }).strict(),
  z.object({ operation: z.literal('read'), brandId: key, sessionId: key }).strict(),
  z
    .object({
      operation: z.literal('revise'),
      context: creativeWorkspaceContextSchema,
      id: z.string().uuid(),
      revision: z.number().int().positive(),
      input: creativeInputSchema,
    })
    .strict(),
  z
    .object({
      operation: z.literal('decide'),
      context: creativeWorkspaceContextSchema,
      decision: creativeDecisionSchema,
    })
    .strict(),
]);
export type CreativeWorkspaceRequest = z.infer<typeof creativeWorkspaceRequestSchema>;
export const creativeWorkspaceResponseSchema = z
  .object({ roomId: z.string().uuid().nullable(), proposal: creativeProposalSchema.nullable() })
  .strict();
