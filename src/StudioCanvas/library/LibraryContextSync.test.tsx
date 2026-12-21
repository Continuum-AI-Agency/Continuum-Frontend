import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import type { CanvasLibraryAssetContext } from '@continuum/contracts';
import { act } from '@testing-library/react';
import { mergeNodes } from '@/components/ai-studio/hooks/merge-strategy';
import { cleanup, render } from '@/components/library/__tests__/renderWithCreativeI18n';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { LibraryContextSync } from './LibraryContextSync';
import { useLibraryContextStore } from './libraryContextStore';

const libraryNode = (id: string, assetId: string): StudioNode =>
  ({
    id,
    type: 'image',
    position: { x: 0, y: 0 },
    data: { assetId, assetVersionId: `${assetId}-v1` },
  }) as StudioNode;

const asset = (id: string) =>
  ({ id, reviewStatus: 'approved' }) as unknown as CanvasLibraryAssetContext;

describe('LibraryContextSync', () => {
  beforeEach(() => {
    // No brand: the Library read and its Realtime topics stay off; the stamp needs neither.
    useStudioStore.setState({ nodes: [], edges: [], saveTrigger: 0, brandId: undefined });
    useLibraryContextStore.setState({ brandId: null, assets: {}, versions: {}, error: null });
  });
  afterEach(cleanup);

  // An agent writing 200 Library nodes onto the room used to earn 200 store writes and an
  // autosave of the whole graph — a save racing the agent's own next revision.
  it('stamps the seen review decision in one store write and never asks for a save', () => {
    const nodes = Array.from({ length: 200 }, (_, i) => libraryNode(`n${i}`, `a${i}`));
    useStudioStore.setState({ nodes });
    useLibraryContextStore.setState({
      assets: Object.fromEntries(nodes.map((_, i) => [`a${i}`, asset(`a${i}`)])),
    });

    let writes = 0;
    const stop = useStudioStore.subscribe((state, previous) => {
      if (state.nodes !== previous.nodes) writes += 1;
    });
    render(<LibraryContextSync />);
    stop();

    const stamped = useStudioStore.getState().nodes;
    expect(stamped.every((node) => node.data.libraryAckReviewStatus === 'approved')).toBe(true);
    expect(writes).toBe(1);
    expect(useStudioStore.getState().saveTrigger).toBe(0);
  });

  it('leaves a node that already acknowledged its decision untouched', () => {
    const acked = {
      ...libraryNode('n0', 'a0'),
      data: { assetId: 'a0', libraryAckReviewStatus: 'in_review' },
    } as StudioNode;
    useStudioStore.setState({ nodes: [acked] });
    useLibraryContextStore.setState({ assets: { a0: asset('a0') } });

    act(() => {
      render(<LibraryContextSync />);
    });

    expect(useStudioStore.getState().nodes[0]).toBe(acked);
  });
});

describe('LibraryContextSync after a remote merge', () => {
  beforeEach(() => {
    useStudioStore.setState({ nodes: [], edges: [], saveTrigger: 0, brandId: undefined });
    useLibraryContextStore.setState({ brandId: null, assets: {}, versions: {}, error: null });
  });
  afterEach(cleanup);

  it('leaves a stamped node the same object when a row without the stamp merges in', () => {
    useStudioStore.setState({ nodes: [libraryNode('n0', 'a0')] });
    useLibraryContextStore.setState({ assets: { a0: asset('a0') } });
    act(() => {
      render(<LibraryContextSync />);
    });
    const [stamped] = useStudioStore.getState().nodes;
    expect(stamped.data.libraryAckReviewStatus).toBe('approved');

    // The row as an agent or peer writes it: same node, the local-only stamp not saved yet.
    act(() => {
      const store = useStudioStore.getState();
      store.setNodes(mergeNodes(store.nodes, [libraryNode('n0', 'a0')], []));
    });

    expect(useStudioStore.getState().nodes[0]).toBe(stamped);
  });
});
