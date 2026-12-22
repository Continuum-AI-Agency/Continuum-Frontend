import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  type Edge,
  type NodeProps,
  type NodeTypes,
  ReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import { type ComponentType, Profiler } from 'react';
import { act, cleanup, render } from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { nodeTypes } from '../components/canvasNodeTypes';
import { createNodeConfig } from '../utils/createNodeConfig';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';

// Phase 0 of Canvas V2: on a large canvas, dragging one node or editing one node's data
// must re-render THAT node and nothing else. A node that subscribes to the whole graph
// (`useEdges()`, `state.nodes`, `state.edges`) re-renders on every drag frame anywhere on
// the canvas, which is what made a 650-node room unusable.
//
// The canvas here is a real <ReactFlow> fed from the real store, mounting the registered
// node components (the same `nodeTypes` map the shell uses), each wrapped in a Profiler
// that counts every commit inside that node's subtree.

mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    functions: { invoke: async () => ({ data: null, error: new Error('offline in test') }) },
  }),
}));

const renders = new Map<string, number>();

const countedNodeTypes: NodeTypes = Object.fromEntries(
  Object.entries(nodeTypes).map(([type, Component]) => {
    const Node = Component as ComponentType<NodeProps>;
    function Counted(props: NodeProps) {
      return (
        <Profiler
          id={props.id}
          onRender={() => renders.set(props.id, (renders.get(props.id) ?? 0) + 1)}
        >
          <Node {...props} />
        </Profiler>
      );
    }
    return [type, Counted];
  }),
);

// 200 nodes in 40 five-node groups — a prompt and an image feeding an image generator,
// and a clip feeding a stitch action — on a spaced grid so nothing overlaps.
const GROUPS = 40;
type GroupMember = 'string' | 'nanoGen' | 'image' | 'video' | 'action';
const node = (id: string, type: GroupMember, index: number): StudioNode => {
  const config =
    type === 'action'
      ? createNodeConfig('action', { actionId: 'video.stitch' })
      : createNodeConfig(type);
  return {
    id,
    type,
    position: { x: (index % 20) * 600, y: Math.floor(index / 20) * 600 },
    data: config.data,
  } as unknown as StudioNode;
};

const wire = (
  source: string,
  sourceHandle: string,
  target: string,
  targetHandle: string,
): Edge => ({ id: `e-${source}-${target}`, source, sourceHandle, target, targetHandle });

const buildGraph = (): { nodes: StudioNode[]; edges: Edge[] } => {
  const nodes: StudioNode[] = [];
  const edges: Edge[] = [];
  for (let group = 0; group < GROUPS; group += 1) {
    const base = group * 5;
    nodes.push(
      node(`prompt-${group}`, 'string', base),
      node(`gen-${group}`, 'nanoGen', base + 1),
      node(`image-${group}`, 'image', base + 2),
      node(`clip-${group}`, 'video', base + 3),
      node(`action-${group}`, 'action', base + 4),
    );
    edges.push(
      wire(`prompt-${group}`, 'text', `gen-${group}`, 'prompt'),
      wire(`image-${group}`, 'image', `gen-${group}`, 'ref-image'),
      wire(`clip-${group}`, 'video', `action-${group}`, 'in'),
    );
  }
  return { nodes, edges };
};

function Canvas() {
  const nodes = useStudioStore((state) => state.nodes);
  const edges = useStudioStore((state) => state.edges);
  return (
    <div style={{ width: 1200, height: 800 }}>
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={countedNodeTypes} />
    </div>
  );
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

const mountCanvas = async () => {
  const graph = buildGraph();
  useStudioStore.setState({ brandId: undefined, ...graph });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ToastProvider>
        <ReactFlowProvider>
          <Canvas />
        </ReactFlowProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  await settle();
  await settle();
  return graph;
};

/** Ids whose render count went up across `change`. */
const rerenderedBy = async (change: () => void): Promise<string[]> => {
  const before = new Map(renders);
  await act(async () => {
    change();
  });
  await settle();
  return [...renders.keys()].filter((id) => (renders.get(id) ?? 0) > (before.get(id) ?? 0));
};

// Mounting 200 real nodes in happy-dom takes seconds, well past bun's 5 s default.
const MOUNT_TIMEOUT_MS = 60_000;

describe('node render isolation on a 200-node canvas', () => {
  beforeEach(() => {
    renders.clear();
    useStudioStore.setState({ brandId: undefined, nodes: [], edges: [] });
  });

  afterEach(cleanup);

  it(
    'mounts every node',
    async () => {
      const graph = await mountCanvas();
      expect(graph.nodes).toHaveLength(200);
      expect(renders.size).toBe(200);
    },
    MOUNT_TIMEOUT_MS,
  );

  it(
    'a drag frame on a wired node re-renders only that node',
    async () => {
      await mountCanvas();

      for (const moved of ['prompt-7', 'gen-7', 'image-7', 'clip-7', 'action-7']) {
        const rerendered = await rerenderedBy(() => {
          useStudioStore
            .getState()
            .onNodesChange([
              { type: 'position', id: moved, position: { x: 40, y: 12_000 }, dragging: true },
            ]);
        });
        expect(rerendered).toEqual([moved]);
      }
    },
    MOUNT_TIMEOUT_MS,
  );

  it(
    "changing one node's data re-renders only that node",
    async () => {
      await mountCanvas();

      const rerenderedByPrompt = await rerenderedBy(() => {
        useStudioStore.getState().updateNodeData('prompt-3', { label: 'renamed' });
      });
      expect(rerenderedByPrompt).toEqual(['prompt-3']);

      // A generator setting that its upstream text box does not derive anything from.
      const rerenderedByGenerator = await rerenderedBy(() => {
        useStudioStore.getState().updateNodeData('gen-9', { isToolbarVisible: true });
      });
      expect(rerenderedByGenerator).toEqual(['gen-9']);
    },
    MOUNT_TIMEOUT_MS,
  );
});
