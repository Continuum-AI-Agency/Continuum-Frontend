import { z } from 'zod';
import { type ElementCategory, elementCategorySchema } from '../media/element';
import { fragmentPortIdSchema } from './workflow-fragment';

/**
 * A draft pipeline's ports, stored ON the canvas: `node.data.pipelinePorts`.
 *
 * Before this the declaration lived nowhere durable — an agent re-sent it as call arguments to
 * every pipeline_check/pipeline_publish, and the publish panel re-guessed it from open handles —
 * so a person looking at an agent-built draft could not see which nodes were its inputs and
 * outputs. A mark travels with its node: realtime, revisions, undo and deletion all carry it.
 *
 * One port feeding several nodes (one persona into every shot) is the SAME id marked on each
 * consumer; the first marked node in graph order is the primary, the rest become `alsoFeeds`.
 * An input marked on a placeholder (string / element / image) with no `handleId` means "this
 * node is the input" and is lifted onto the handles it feeds when the pipeline is drafted.
 */
export const PIPELINE_PORT_MARKS_KEY = 'pipelinePorts' as const;

/** `direction`: a run's whole cut, bound onto a direction node's `data.sequence` (direction.ts). */
export const pipelinePortKindSchema = z.enum(['text', 'image', 'video', 'audio', 'element', 'direction']);
export type PipelinePortKind = z.infer<typeof pipelinePortKindSchema>;

/**
 * The node types that may be marked as an input with no `handleId` — the node itself is the
 * input — and the kind each carries. One table for the builder's mark check, the drafter and the
 * canvas, which each kept their own copy and disagreed.
 */
export const PIPELINE_PLACEHOLDER_PORT_KIND = {
  string: 'text',
  image: 'image',
  element: 'element',
  direction: 'direction',
} as const satisfies Readonly<Record<string, PipelinePortKind>>;
export type PipelinePlaceholderNodeType = keyof typeof PIPELINE_PLACEHOLDER_PORT_KIND;

export const pipelinePlaceholderPortKind = (nodeType: string | undefined): PipelinePortKind | undefined =>
  nodeType && Object.hasOwn(PIPELINE_PLACEHOLDER_PORT_KIND, nodeType)
    ? PIPELINE_PLACEHOLDER_PORT_KIND[nodeType as PipelinePlaceholderNodeType]
    : undefined;

/**
 * The placeholders the drafter lifts out of a published pipeline, moving their mark onto the
 * handles they feed. A `direction` is not lifted: it stays in the graph and the run binds its
 * port by replacing `data.sequence`, so its published port names the direction node, no handle.
 */
export const PIPELINE_LIFTED_PLACEHOLDER_TYPES: ReadonlySet<'string' | 'image' | 'element'> = new Set([
  'string',
  'image',
  'element',
]);

export const pipelinePortMarkSchema = z.discriminatedUnion('direction', [
  z
    .object({
      direction: z.literal('input'),
      id: fragmentPortIdSchema,
      label: z.string().min(1).max(120),
      kind: pipelinePortKindSchema,
      /** Input handle on this node. Absent only on a placeholder node (lifted at draft time). */
      handleId: z.string().min(1).max(120).optional(),
      /** Default true. */
      required: z.boolean().optional(),
      /** element kind only: which Elements fit. */
      elementCategories: z.array(elementCategorySchema).min(1).max(8).optional(),
    })
    .strict(),
  z
    .object({
      direction: z.literal('output'),
      id: fragmentPortIdSchema,
      label: z.string().min(1).max(120),
    })
    .strict(),
]);
export type PipelinePortMark = z.infer<typeof pipelinePortMarkSchema>;

export const pipelinePortMarksSchema = z.array(pipelinePortMarkSchema).max(8);

/** The marks on one node's data; anything malformed reads as unmarked rather than throwing. */
export function readPipelinePortMarks(data: unknown): PipelinePortMark[] {
  if (!data || typeof data !== 'object') return [];
  const parsed = pipelinePortMarksSchema.safeParse(
    (data as Record<string, unknown>)[PIPELINE_PORT_MARKS_KEY],
  );
  return parsed.success ? parsed.data : [];
}

export interface DeclaredPipelineInput {
  id: string;
  label: string;
  kind: PipelinePortKind;
  nodeRef: string;
  handleId?: string;
  required?: boolean;
  elementCategories?: ElementCategory[];
  alsoFeeds?: { nodeRef: string; handleId?: string }[];
}
export interface DeclaredPipelineOutput {
  id: string;
  label: string;
  nodeRef: string;
}
export interface DeclaredPipelinePorts {
  inputs: DeclaredPipelineInput[];
  outputs: DeclaredPipelineOutput[];
  /** Sentences naming the port, for an agent or the publish panel. Empty = consistent. */
  problems: string[];
}

/** Every port marked on the graph, grouped by id, in node order. */
export function declaredPipelinePorts(
  nodes: ReadonlyArray<{ id: string; data?: unknown }>,
): DeclaredPipelinePorts {
  const inputs = new Map<string, DeclaredPipelineInput>();
  const outputs = new Map<string, DeclaredPipelineOutput>();
  const problems: string[] = [];
  for (const node of nodes) {
    for (const mark of readPipelinePortMarks(node.data)) {
      const named = `"${mark.label}" (${mark.id})`;
      if (mark.direction === 'output') {
        const existing = outputs.get(mark.id);
        if (existing) {
          problems.push(
            `Output ${named} is marked on both "${existing.nodeRef}" and "${node.id}". An output returns one node's media; give each its own id.`,
          );
          continue;
        }
        outputs.set(mark.id, { id: mark.id, label: mark.label, nodeRef: node.id });
        continue;
      }
      const existing = inputs.get(mark.id);
      if (!existing) {
        inputs.set(mark.id, {
          id: mark.id,
          label: mark.label,
          kind: mark.kind,
          nodeRef: node.id,
          ...(mark.handleId ? { handleId: mark.handleId } : {}),
          ...(mark.required === undefined ? {} : { required: mark.required }),
          ...(mark.elementCategories ? { elementCategories: mark.elementCategories } : {}),
        });
        continue;
      }
      if (existing.kind !== mark.kind) {
        problems.push(
          `Input ${named} is a ${existing.kind} on "${existing.nodeRef}" but a ${mark.kind} on "${node.id}". One port carries one kind of value.`,
        );
        continue;
      }
      existing.alsoFeeds = [
        ...(existing.alsoFeeds ?? []),
        { nodeRef: node.id, ...(mark.handleId ? { handleId: mark.handleId } : {}) },
      ];
    }
  }
  return { inputs: [...inputs.values()], outputs: [...outputs.values()], problems };
}
