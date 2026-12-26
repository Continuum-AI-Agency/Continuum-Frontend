import { z } from 'zod';
import { ACTION_DEFS, type ActionId } from './action-registry';
import { buildWorkflowGraph } from './workflow-builder';
import { canvasTechniqueMetadataSchema } from './workflow-fragment';
import { ACTION_OUTPUT_HANDLE } from './workflow-graph';

export const CUSTOM_ACTION_DRAFT_ROUTE = '/api/ai-studio/canvas/custom-actions/draft';
export const CUSTOM_ACTION_STEP_LIMIT = 8;

// Deliberately opt in only deterministic, single-source operations with scalar controls.
// New registry entries (especially paid calls and shaders) never opt in automatically.
export const CUSTOM_ACTION_IDS = [
  'image.crop',
  'image.pad',
  'image.grade',
  'image.filter',
  'image.tint',
  'image.blur',
  'image.rotate',
  'image.flip',
  'image.chromaKey',
  'video.crop',
  'video.pad',
  'video.grade',
  'video.filter',
  'video.speed',
  'video.kenBurns',
  'video.reverse',
  'video.boomerang',
  'video.longExposure',
] as const satisfies readonly ActionId[];

const customActionStepSchema = z
  .object({
    actionId: z.enum(CUSTOM_ACTION_IDS),
    config: z.record(
      z.string(),
      z.union([z.string().max(64), z.number().finite(), z.boolean(), z.null()]),
    ),
  })
  .strict()
  .superRefine(({ actionId, config }, ctx) => {
    const op = ACTION_DEFS[actionId];
    const parsed = op.config.safeParse(config);
    // The registry strips unknown fields for backwards compatibility. Generated controls
    // must never promise a setting that would silently disappear during execution.
    if (!parsed.success || Object.keys(config).some((key) => !Object.hasOwn(parsed.data, key))) {
      ctx.addIssue({
        code: 'custom',
        path: ['config'],
        message: 'Unknown or invalid setting for ' + actionId,
      });
    }
    if (
      typeof config.aspectRatio === 'string' &&
      config.aspectRatio.split(':').some((value) => Number(value) <= 0)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['config', 'aspectRatio'],
        message: 'Aspect dimensions must be positive.',
      });
    }
  });
export type CustomActionStep = z.infer<typeof customActionStepSchema>;

export const customActionRecipeSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    steps: z.array(customActionStepSchema).min(1).max(CUSTOM_ACTION_STEP_LIMIT),
  })
  .strict()
  .superRefine(({ steps }, ctx) => {
    steps.forEach((step, index) => {
      const previous = steps[index - 1];
      if (
        previous &&
        ACTION_DEFS[previous.actionId].output !== ACTION_DEFS[step.actionId].inputs[0]?.modality
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['steps', index, 'actionId'],
          message: 'Incompatible input and output types.',
        });
      }
    });
  });
export type CustomActionRecipe = z.infer<typeof customActionRecipeSchema>;

export const customActionDraftRequestSchema = z
  .object({
    brandProfileId: z.string().uuid(),
    instruction: z.string().trim().min(1).max(1600),
    current: customActionRecipeSchema.optional(),
  })
  .strict();
export type CustomActionDraftRequest = z.infer<typeof customActionDraftRequestSchema>;

export const customActionDraftResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ready'), recipe: customActionRecipeSchema }).strict(),
  z.object({ status: z.literal('unsupported') }).strict(),
]);
export type CustomActionDraftResponse = z.infer<typeof customActionDraftResponseSchema>;

// Expand only from the validated recipe. A reopened draft never imports arbitrary
// nodes or wiring from workflow metadata, and uses the same graph builder as MCP.
export function buildCustomActionTechnique(input: CustomActionRecipe) {
  const recipe = customActionRecipeSchema.parse(input);
  const first = recipe.steps[0];
  const last = recipe.steps.at(-1);
  if (!first || !last) throw new Error('No action steps.');
  const source = ACTION_DEFS[first.actionId].inputs[0];
  if (!source) throw new Error('Missing action input.');
  const ref = (index: number) => 'step-' + (index + 1);
  const technique = canvasTechniqueMetadataSchema.parse({
    version: 1,
    kind: 'transformation',
    inputPorts: [
      {
        id: 'source',
        nodeRef: ref(0),
        handleId: source.handle,
        dataType: source.modality,
        origin: 'open',
      },
    ],
    outputPorts: [
      {
        id: 'result',
        nodeRef: ref(recipe.steps.length - 1),
        handleId: ACTION_OUTPUT_HANDLE,
        dataType: ACTION_DEFS[last.actionId].output,
        origin: 'terminal',
      },
    ],
  });
  const { graph, errors, warnings } = buildWorkflowGraph(
    recipe.steps.map((step, index) => ({ ref: ref(index), type: 'action', data: { ...step } })),
    recipe.steps.slice(1).map((_, index) => ({ from_ref: ref(index), to_ref: ref(index + 1) })),
  );
  if (errors.length || warnings.length) throw new Error([...errors, ...warnings].join('; '));
  // Action handles are always "out", so the generic handle-based edge fallback is text.
  const edges = graph.edges.map((edge, index) => {
    const step = recipe.steps[index];
    if (!step) throw new Error('Missing action source.');
    return { ...edge, data: { ...edge.data, dataType: ACTION_DEFS[step.actionId].output } };
  });
  return {
    name: recipe.name,
    nodes: graph.nodes,
    edges,
    metadata: { technique, customAction: recipe },
  };
}
