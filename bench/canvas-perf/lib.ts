/**
 * The strobe script() target: each export is one canvas operation on the 1,000-node fixture,
 * through the variant's own Frontend code (strobe overlays this folder onto the base
 * checkout, and the relative imports then read base's src). Each call loops the operation a
 * fixed number of times so ctx.call's relay stays a small share of the run; per-operation
 * cost is cpu.work / OPS. The loop counts are identical on both sides.
 */
import type { Edge } from '@xyflow/react';
import { validateWorkflowGraph } from '@continuum/contracts';
import { mergeEdges, mergeNodes } from '../../src/components/ai-studio/hooks/merge-strategy';
import { useStudioStore } from '../../src/StudioCanvas/stores/useStudioStore';
import type { StudioNode } from '../../src/StudioCanvas/types';
import { computeReadyNodeIds, computeStyledEdges } from '../../src/StudioCanvas/utils/edgeStyling';
import {
  serializeForBroadcast,
  serializeWorkflowSnapshot,
} from '../../src/StudioCanvas/utils/workflowSerialization';
import { buildCanvas, PAIRS } from './fixture';

export const OPS = { remoteApply: 5, validate: 10, styledEdges: 10, leanSave: 5, collisionDrop: 5 };

const canvas = buildCanvas();
const rowJson = JSON.stringify(canvas);
useStudioStore.getState().setNodes(canvas.nodes);
useStudioStore.getState().setEdges(canvas.edges);

// A Realtime row arrives parsed: every node a fresh object. Revision r is the agent's write
// that finished nano-r, so consecutive revisions differ from the store in one or two nodes.
const REVISIONS = 64;
const revisions = Array.from({ length: REVISIONS }, (_, r) => {
  const row = JSON.parse(rowJson) as { nodes: StudioNode[]; edges: Edge[] };
  const finished = row.nodes.find((node) => node.id === `nano-${r % PAIRS}`);
  if (finished) {
    (finished.data as Record<string, unknown>).generatedImageStoragePath = `bench/canvas-perf/nano-${r}-v${r}.png`;
  }
  return row;
});
const remoteNodeIds = new Set(canvas.nodes.map((node) => node.id));
const remoteEdgeIds = new Set(canvas.edges.map((edge) => edge.id));
let revision = 0;
let tick = 0;

function state() {
  return useStudioStore.getState();
}

/** One remote update: merge the row into the store, as useCanvasRealtime applies it. */
export function remoteApply(): number {
  for (let i = 0; i < OPS.remoteApply; i++) {
    const row = revisions[revision++ % REVISIONS];
    const store = state();
    const nodes = mergeNodes(store.nodes, row.nodes, [], remoteNodeIds);
    const edges = mergeEdges(store.edges, row.edges, [], remoteEdgeIds);
    store.setNodes(nodes);
    store.setEdges(edges);
  }
  return state().nodes.length;
}

/** Validation over the whole graph, as the canvas runs it when the graph changes. */
export function validate(): number {
  let issues = 0;
  for (let i = 0; i < OPS.validate; i++) {
    const { nodes, edges } = state();
    issues += validateWorkflowGraph({ nodes, edges } as Parameters<typeof validateWorkflowGraph>[0]).issues.length;
  }
  return issues;
}

// One node moved by a drag frame: a new nodes array with one new node object.
function nudged(nodes: StudioNode[]): StudioNode[] {
  const index = tick++ % nodes.length;
  return nodes.map((node, i) =>
    i === index ? { ...node, position: { x: node.position.x + 1, y: node.position.y } } : node,
  );
}

/** Readiness + edge styling after a one-node change. */
export function styledEdges(): number {
  let styled = 0;
  for (let i = 0; i < OPS.styledEdges; i++) {
    const { edges } = state();
    const nodes = nudged(state().nodes);
    styled += computeStyledEdges(edges, nodes, computeReadyNodeIds(nodes, edges)).length;
  }
  return styled;
}

/** An autosave after a one-node edit: the persisted snapshot plus the broadcast one. */
export function leanSave(): number {
  let bytes = 0;
  for (let i = 0; i < OPS.leanSave; i++) {
    const store = state();
    const nodes = nudged(store.nodes);
    store.setNodes(nodes);
    bytes += serializeWorkflowSnapshot(nodes, store.edges, store.defaultEdgeType).nodes.length;
    bytes += serializeForBroadcast(nodes, store.edges, store.defaultEdgeType).nodes.length;
  }
  return bytes;
}

/** A drag that ends on top of its pair: the store's drag-end path resolves the collision. */
export function collisionDrop(): number {
  for (let i = 0; i < OPS.collisionDrop; i++) {
    const pair = tick++ % PAIRS;
    const target = state().nodes.find((node) => node.id === `nano-${pair}`);
    if (!target) throw new Error(`fixture lost nano-${pair}`);
    state().onNodesChange([
      { type: 'position', id: `string-${pair}`, position: { ...target.position }, dragging: false },
    ]);
  }
  return state().nodes.length;
}
