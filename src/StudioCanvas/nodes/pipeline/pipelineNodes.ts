// The canvas side of the `pipeline` node: building one from a brand's published pipeline
// row, telling whether its pin still runs, and Detach. Pure, so the palette drop, the node
// and their tests share one path.

import {
  createNodeData,
  inlinePipelineGraph,
  type PipelineNodeData,
  parsePipelineMetadata,
  pipelineNodeDataFrom,
} from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import type { AiStudioWorkflow } from '@/lib/schemas/aiStudio';
import type { StudioNode } from '../../types';

type Point = { x: number; y: number };
type GraphNode = { id: string; type?: string; position?: Point; data?: Record<string, unknown> };

/** The pin a brand's published pipeline row becomes; null for a row that was never published. */
export function pipelineNodeDataOf(workflow: AiStudioWorkflow): PipelineNodeData | null {
  const pipeline = parsePipelineMetadata(workflow.metadata);
  if (!pipeline) return null;
  return pipelineNodeDataFrom({
    id: workflow.id,
    name: workflow.name,
    nodes: workflow.nodes as GraphNode[],
    pipeline,
  });
}

/** The one node a pipeline template drops. */
export function pipelineNodeFor(data: PipelineNodeData, id: string, position: Point): StudioNode {
  const created = createNodeData('pipeline', data);
  return {
    id,
    type: 'pipeline',
    position,
    data: created.data,
    ...(created.style ? { style: created.style } : {}),
  } as StudioNode;
}

/**
 * Whether the pinned revision still runs. The server refuses a pin whose row was
 * republished (`stale`) or is gone (`missing`); `unknown` until the rows load.
 */
export function pipelinePinState(
  pin: PipelineNodeData,
  rows: readonly AiStudioWorkflow[] | undefined,
): 'unknown' | 'current' | 'stale' | 'missing' {
  if (!rows) return 'unknown';
  const row = rows.find((candidate) => candidate.id === pin.pipelineId);
  const pipeline = row ? parsePipelineMetadata(row.metadata) : undefined;
  if (!pipeline) return 'missing';
  return (pipeline.revision ?? 1) === pin.revision ? 'current' : 'stale';
}

/**
 * Detach: the canvas with the pipeline box replaced by its inlined graph. `graph` is the
 * pipeline row's nodes and edges, already normalized for the canvas. Null when `metadata`
 * is not a published pipeline's.
 */
export function detachPipelineNode(args: {
  node: StudioNode;
  graph: { nodes: StudioNode[]; edges: Edge[] };
  metadata: Record<string, unknown> | undefined;
  nodes: StudioNode[];
  edges: Edge[];
}): { nodes: StudioNode[]; edges: Edge[] } | null {
  const pipeline = parsePipelineMetadata(args.metadata);
  if (!pipeline) return null;
  const inlined = inlinePipelineGraph({
    node: { id: args.node.id, position: args.node.position },
    pipeline: {
      nodes: args.graph.nodes as GraphNode[],
      edges: args.graph.edges,
      inputPorts: pipeline.inputPorts,
      outputPorts: pipeline.outputPorts,
    },
    edges: args.edges,
  });
  return {
    nodes: [
      ...args.nodes.filter((candidate) => candidate.id !== args.node.id),
      ...(inlined.nodes as StudioNode[]),
    ],
    edges: inlined.edges as Edge[],
  };
}
