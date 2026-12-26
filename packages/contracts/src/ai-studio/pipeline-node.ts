import { z } from 'zod';
import type { CanvasPipelineMetadata, CanvasPipelinePort } from './workflow-fragment';

// The `pipeline` node: a published pipeline dropped onto a canvas as ONE collapsed box.
//
// It pins a revision ({pipelineId, familyId, revision}) and carries that revision's typed
// ports, so contracts can answer "what wires in, what comes out" without reading the
// pipeline row. A run executes the pinned pipeline on the server, through the pipelines
// runtime; a pipeline republished since the node was placed is refused, never silently run
// at the newer revision. "View inside" shows the pinned graph read-only, and Detach inlines
// it, one way, as ordinary nodes (`inlinePipelineGraph`).
//
// Imports only TYPES from workflow-fragment: workflow-graph imports this module at runtime,
// and workflow-fragment imports workflow-graph.

export const PIPELINE_INPUT_HANDLE_PREFIX = 'in:';
export const PIPELINE_OUTPUT_HANDLE_PREFIX = 'out:';

export const pipelineInputHandle = (portId: string): string =>
  `${PIPELINE_INPUT_HANDLE_PREFIX}${portId}`;
export const pipelineOutputHandle = (portId: string): string =>
  `${PIPELINE_OUTPUT_HANDLE_PREFIX}${portId}`;

/** The same values as `studioPortDataTypeSchema` (workflow-graph), which this cannot import. */
export const pipelineNodePortKindSchema = z.enum([
  'text',
  'image',
  'video',
  'audio',
  'document',
  'media',
  'direction',
]);
export type PipelineNodePortKind = z.infer<typeof pipelineNodePortKindSchema>;

export const pipelineNodePortSchema = z
  .object({
    id: z.string().min(1).max(120),
    label: z.string().min(1).max(120),
    kind: pipelineNodePortKindSchema,
    required: z.boolean().default(false),
  })
  .strict();
export type PipelineNodePort = z.infer<typeof pipelineNodePortSchema>;

/** Not strict: node data also carries what a run filed onto it. */
export const pipelineNodeDataSchema = z.object({
  /** The `canvas_workflows` row the brand runs. */
  pipelineId: z.string().min(1),
  familyId: z.string().min(1),
  revision: z.number().int().positive(),
  name: z.string().min(1).max(160),
  inputs: z.array(pipelineNodePortSchema).max(24),
  outputs: z.array(pipelineNodePortSchema).max(24),
  collapsed: z.boolean().default(true),
});
export type PipelineNodeData = z.infer<typeof pipelineNodeDataSchema>;

/**
 * The node-data key a server run files each output port's media under:
 * `{ [portId]: { kind, assetId, assetVersionId, bucket, storagePath, mimeType } }`.
 */
export const PIPELINE_OUTPUTS_KEY = 'pipelineOutputs';

export const readPipelineNodeData = (data: unknown): PipelineNodeData | null => {
  const parsed = pipelineNodeDataSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
};

/** The declared port a handle on this node stands for, if any. */
export function pipelineNodePort(
  data: unknown,
  handle: string | null | undefined,
  direction: 'input' | 'output',
): PipelineNodePort | undefined {
  const parsed = readPipelineNodeData(data);
  if (!parsed || !handle) return undefined;
  const prefix =
    direction === 'input' ? PIPELINE_INPUT_HANDLE_PREFIX : PIPELINE_OUTPUT_HANDLE_PREFIX;
  if (!handle.startsWith(prefix)) return undefined;
  const id = handle.slice(prefix.length);
  return (direction === 'input' ? parsed.inputs : parsed.outputs).find((port) => port.id === id);
}

/** What an output handle emits, when it is a wireable modality. */
export function pipelineOutputModality(
  data: unknown,
  handle: string | null | undefined,
): 'text' | 'image' | 'video' | undefined {
  const kind = pipelineNodePort(data, handle, 'output')?.kind;
  return kind === 'text' || kind === 'image' || kind === 'video' ? kind : undefined;
}

// What a port carries when the publisher did not declare `dataType`, read off the node it
// sits on. Unknown stays 'media': an output nobody can type cannot be wired, which is the
// honest answer rather than a guess.
const IMAGE_NODE_TYPES = new Set(['nanoGen', 'image', 'frameExtract', 'layerEditor', 'designRef']);
const VIDEO_NODE_TYPES = new Set([
  'videoGen',
  'veoDirector',
  'veoFast',
  'omniGen',
  'extendVideo',
  'timelineEditor',
  'fastCut',
  'hyperframesAgent',
  'video',
]);
const TEXT_INPUT_HANDLES = new Set(['prompt', 'prompt-in', 'negative', 'text-in']);

interface PipelineGraphNodeLike {
  readonly id: string;
  readonly type?: string;
  readonly position?: { readonly x: number; readonly y: number };
  readonly data?: Record<string, unknown>;
}
interface PipelineGraphEdgeLike {
  readonly id?: string;
  readonly source: string;
  readonly target: string;
  readonly sourceHandle?: string | null;
  readonly targetHandle?: string | null;
}

const portKind = (
  port: CanvasPipelinePort,
  nodes: readonly PipelineGraphNodeLike[],
  direction: 'input' | 'output',
): PipelineNodePortKind => {
  if (port.dataType) return port.dataType;
  const type = nodes.find((node) => node.id === port.nodeRef)?.type ?? '';
  if (direction === 'input') {
    if (type === 'string' || TEXT_INPUT_HANDLES.has(port.handleId ?? '')) return 'text';
    if (type === 'image' || type === 'video' || type === 'audio' || type === 'document')
      return type;
    return 'media';
  }
  if (type === 'string' || type === 'videoDecode') return 'text';
  if (type === 'audio') return 'audio';
  if (IMAGE_NODE_TYPES.has(type)) return 'image';
  if (VIDEO_NODE_TYPES.has(type)) return 'video';
  return 'media';
};

/** The node data a published pipeline row becomes when it is dropped onto a canvas. */
export function pipelineNodeDataFrom(row: {
  readonly id: string;
  readonly name: string;
  readonly nodes: readonly PipelineGraphNodeLike[];
  readonly pipeline: CanvasPipelineMetadata;
}): PipelineNodeData {
  const port = (candidate: CanvasPipelinePort, direction: 'input' | 'output') => ({
    id: candidate.id,
    label: candidate.label ?? candidate.id,
    kind: portKind(candidate, row.nodes, direction),
    // A declared input that only an open handle feeds has nothing else to fill it.
    required: direction === 'input' && candidate.origin === 'open',
  });
  return {
    pipelineId: row.id,
    familyId: row.pipeline.familyId ?? row.id,
    revision: row.pipeline.revision ?? 1,
    name: row.name.slice(0, 160),
    inputs: row.pipeline.inputPorts.map((candidate) => port(candidate, 'input')),
    outputs: row.pipeline.outputPorts.map((candidate) => port(candidate, 'output')),
    collapsed: true,
  };
}

/**
 * Detach: the pinned pipeline's graph inlined in place of the node, one way.
 *
 * Inner node ids are prefixed with the pipeline node's id so two detaches of one pipeline
 * never collide, and the graph is moved so its top-left lands where the node stood. A wire
 * into an input port is re-pointed at every node that port feeds (`nodeRef` plus `alsoFeeds`);
 * a wire out of an output port leaves from the port's node. A wire on a port the pipeline no
 * longer declares is dropped. Returns the nodes to add and the canvas's full next edge list.
 */
export function inlinePipelineGraph<E extends PipelineGraphEdgeLike>(args: {
  readonly node: {
    readonly id: string;
    readonly position: { readonly x: number; readonly y: number };
  };
  readonly pipeline: {
    readonly nodes: readonly PipelineGraphNodeLike[];
    readonly edges: readonly PipelineGraphEdgeLike[];
    readonly inputPorts: readonly CanvasPipelinePort[];
    readonly outputPorts: readonly CanvasPipelinePort[];
  };
  readonly edges: readonly E[];
}): {
  nodes: Array<PipelineGraphNodeLike & { position: { x: number; y: number } }>;
  edges: PipelineGraphEdgeLike[];
} {
  const { node, pipeline } = args;
  const inner = (id: string) => `${node.id}-${id}`;
  const xs = pipeline.nodes.map((candidate) => candidate.position?.x ?? 0);
  const ys = pipeline.nodes.map((candidate) => candidate.position?.y ?? 0);
  const left = xs.length > 0 ? Math.min(...xs) : 0;
  const top = ys.length > 0 ? Math.min(...ys) : 0;

  const nodes = pipeline.nodes.map((candidate) => ({
    ...candidate,
    id: inner(candidate.id),
    position: {
      x: node.position.x + (candidate.position?.x ?? 0) - left,
      y: node.position.y + (candidate.position?.y ?? 0) - top,
    },
  }));

  const internal = pipeline.edges.map((edge, index) => ({
    ...edge,
    id: inner(edge.id ?? `edge-${index}`),
    source: inner(edge.source),
    target: inner(edge.target),
  }));

  const portById = (ports: readonly CanvasPipelinePort[], handle: string, prefix: string) =>
    handle.startsWith(prefix)
      ? ports.find((port) => port.id === handle.slice(prefix.length))
      : undefined;

  const rewired = args.edges.flatMap((edge): PipelineGraphEdgeLike[] => {
    if (edge.target === node.id) {
      const port = portById(
        pipeline.inputPorts,
        edge.targetHandle ?? '',
        PIPELINE_INPUT_HANDLE_PREFIX,
      );
      if (!port) return [];
      const feeds = [{ nodeRef: port.nodeRef, handleId: port.handleId }, ...(port.alsoFeeds ?? [])];
      return feeds.map((feed, index) => ({
        ...edge,
        id: `${edge.id ?? `${edge.source}-${node.id}`}-${index}`,
        target: inner(feed.nodeRef),
        targetHandle: feed.handleId ?? null,
      }));
    }
    if (edge.source === node.id) {
      const port = portById(
        pipeline.outputPorts,
        edge.sourceHandle ?? '',
        PIPELINE_OUTPUT_HANDLE_PREFIX,
      );
      if (!port) return [];
      return [{ ...edge, source: inner(port.nodeRef), sourceHandle: port.handleId ?? null }];
    }
    return [edge];
  });

  return { nodes, edges: [...rewired, ...internal] };
}

// ---------------------------------------------------------------------------
// Templates: the global curated set (public.workflow_library, `curated = true`)
// ---------------------------------------------------------------------------
//
// A brand's own published pipelines are already on the Frontend (its saved workflows), so the
// palette builds their nodes with `pipelineNodeDataFrom`. A curated template is not the brand's
// to run until it is ADOPTED: adopting copies it into the brand's pipelines once (the same
// template adopted twice reuses the copy) and answers with the node to drop.

export const PIPELINE_TEMPLATES_ROUTE = '/api/ai-studio/pipeline-templates';
export const PIPELINE_TEMPLATE_ADOPT_ROUTE = `${PIPELINE_TEMPLATES_ROUTE}/adopt`;

export const curatedPipelineTemplateSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().min(1),
    description: z.string().nullable(),
    inputs: z.array(pipelineNodePortSchema),
    outputs: z.array(pipelineNodePortSchema),
  })
  .strict();
export type CuratedPipelineTemplate = z.infer<typeof curatedPipelineTemplateSchema>;

export const curatedPipelineTemplateListResponseSchema = z
  .object({ templates: z.array(curatedPipelineTemplateSchema) })
  .strict();
export type CuratedPipelineTemplateListResponse = z.infer<
  typeof curatedPipelineTemplateListResponseSchema
>;

export const pipelineTemplateAdoptRequestSchema = z
  .object({ brandProfileId: z.string().uuid(), templateId: z.string().uuid() })
  .strict();
export type PipelineTemplateAdoptRequest = z.infer<typeof pipelineTemplateAdoptRequestSchema>;

export const pipelineTemplateAdoptResponseSchema = z
  .object({ node: pipelineNodeDataSchema })
  .strict();
export type PipelineTemplateAdoptResponse = z.infer<typeof pipelineTemplateAdoptResponseSchema>;
