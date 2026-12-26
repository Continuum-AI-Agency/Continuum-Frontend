import { afterEach, describe, expect, it } from 'bun:test';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { Edge } from '@xyflow/react';
import type { StudioNode } from '../types';
import {
  sameNeighborhood,
  selectNodeNeighborhood,
  useNodeHasEdges,
  useNodeNeighborhood,
} from './studioSelectors';
import { useStudioStore } from './useStudioStore';

const node = (id: string, type = 'string', data: Record<string, unknown> = {}): StudioNode =>
  ({ id, type, position: { x: 0, y: 0 }, data }) as unknown as StudioNode;
const edge = (source: string, target: string, targetHandle = 'in'): Edge => ({
  id: `${source}->${target}:${targetHandle}`,
  source,
  target,
  targetHandle,
});

// a → b → c → d, and e → b. f stands alone.
const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => node(id));
const edges = [edge('a', 'b'), edge('b', 'c'), edge('c', 'd'), edge('e', 'b', 'second')];

const ids = (list: readonly { id: string }[]) => list.map((item) => item.id);

describe('selectNodeNeighborhood', () => {
  it('holds the node, its own edges in store order, and the nodes at their far ends', () => {
    const local = selectNodeNeighborhood({ nodes, edges }, 'b');

    expect(ids(local.nodes).sort()).toEqual(['a', 'b', 'c', 'e']);
    expect(ids(local.edges)).toEqual(['a->b:in', 'b->c:in', 'e->b:second']);
  });

  it('widens one hop per radius step and keeps the store order of the edges', () => {
    const local = selectNodeNeighborhood({ nodes, edges }, 'a', 2);

    expect(ids(local.nodes).sort()).toEqual(['a', 'b', 'c', 'e']);
    expect(ids(local.edges)).toEqual(['a->b:in', 'b->c:in', 'e->b:second']);
  });

  it('is empty of edges for an unwired node and leaves out an endpoint the store lacks', () => {
    expect(selectNodeNeighborhood({ nodes, edges }, 'f')).toEqual({
      nodes: [nodes[5]],
      edges: [],
    });
    const dangling = selectNodeNeighborhood({ nodes, edges: [edge('ghost', 'f')] }, 'f');
    expect(ids(dangling.nodes)).toEqual(['f']);
    expect(ids(dangling.edges)).toEqual(['ghost->f:in']);
  });
});

describe('sameNeighborhood', () => {
  const before = selectNodeNeighborhood({ nodes, edges }, 'b');

  it('ignores a neighbour that only moved', () => {
    const moved = nodes.map((item) =>
      item.id === 'a' ? ({ ...item, position: { x: 50, y: 50 } } as StudioNode) : item,
    );
    expect(sameNeighborhood(before, selectNodeNeighborhood({ nodes: moved, edges }, 'b'))).toBe(
      true,
    );
  });

  it('sees a neighbour whose data changed, and ignores a stranger whose data changed', () => {
    const touch = (id: string) =>
      nodes.map((item) => (item.id === id ? { ...item, data: { value: 'new' } } : item));
    expect(
      sameNeighborhood(before, selectNodeNeighborhood({ nodes: touch('a'), edges }, 'b')),
    ).toBe(false);
    expect(
      sameNeighborhood(before, selectNodeNeighborhood({ nodes: touch('d'), edges }, 'b')),
    ).toBe(true);
  });

  it('sees an edge added or removed at the node, and ignores one elsewhere', () => {
    expect(
      sameNeighborhood(
        before,
        selectNodeNeighborhood({ nodes, edges: [...edges, edge('f', 'b')] }, 'b'),
      ),
    ).toBe(false);
    expect(
      sameNeighborhood(
        before,
        selectNodeNeighborhood({ nodes, edges: [...edges, edge('f', 'd')] }, 'b'),
      ),
    ).toBe(true);
  });
});

describe('store hooks', () => {
  afterEach(() => {
    cleanup();
    useStudioStore.setState({ nodes: [], edges: [] });
  });

  it('useNodeNeighborhood returns the same object until something it holds changes', () => {
    useStudioStore.setState({ nodes, edges });
    const { result } = renderHook(() => useNodeNeighborhood('b'));
    const first = result.current;

    act(() => {
      useStudioStore.setState({
        nodes: nodes.map((item) =>
          item.id === 'f' ? { ...item, data: { value: 'elsewhere' } } : item,
        ),
      });
    });
    expect(result.current).toBe(first);

    act(() => {
      useStudioStore.setState({ edges: edges.filter((item) => item.source !== 'e') });
    });
    expect(ids(result.current.edges)).toEqual(['a->b:in', 'b->c:in']);
  });

  it('useNodeHasEdges follows the store graph', () => {
    useStudioStore.setState({ nodes, edges });
    const { result } = renderHook(() => useNodeHasEdges('f'));
    expect(result.current).toBe(false);

    act(() => {
      useStudioStore.setState({ edges: [...edges, edge('f', 'a')] });
    });
    expect(result.current).toBe(true);
  });
});

it('retains the graph through pointer samples, ignores repeats and publishes edits during drag', () => {
  let edgeReads = 0;
  const wire = {
    ...edge('a', 'b'),
    get source() {
      edgeReads++;
      return 'a';
    },
  };
  useStudioStore.setState({ nodes, edges: [wire] });
  const { result, unmount } = renderHook(() => useNodeNeighborhood('b'));
  const before = result.current;
  const { onNodesChange, updateNodeData } = useStudioStore.getState();
  let writes = 0;
  const unsubscribe = useStudioStore.subscribe(() => {
    writes++;
  });
  edgeReads = 0;
  try {
    act(() => {
      for (let x = 1; x <= 24; x++) {
        const move = { type: 'position' as const, id: 'a', dragging: true, position: { x, y: 4 } };
        onNodesChange([move]);
        onNodesChange([move]);
      }
    });
    expect(writes).toBe(24);
    expect(edgeReads).toBe(0);
    expect(result.current).toBe(before);
    expect(useStudioStore.getState().nodes[0]).toMatchObject({
      position: { x: 24, y: 4 },
      dragging: true,
    });
    expect(useStudioStore.getState().nodes[1]).toBe(nodes[1]);
    expect(nodes[0]?.position.x).toBe(0);
    act(() => updateNodeData('a', { value: 'changed' }));
    expect(result.current).not.toBe(before);
    expect(edgeReads).toBeGreaterThan(0);
    act(() =>
      onNodesChange([
        { type: 'position', id: 'a', dragging: false },
        { type: 'select', id: 'a', selected: true },
      ]),
    );
    expect(useStudioStore.getState().nodes[0]).toMatchObject({
      dragging: false,
      selected: true,
      position: { x: 24, y: 4 },
    });
  } finally {
    unsubscribe();
    unmount();
    useStudioStore.setState({ nodes: [], edges: [] });
  }
});
