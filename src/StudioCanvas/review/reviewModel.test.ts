import { expect, it } from 'bun:test';
import { canvasRoomHref } from '@/lib/ai-studio/canvasRoomLocation';
import { resolvePublishingAssets } from '../nodes/publish/resolvePublishingAssets';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { reviewDrafts, reviewHref, reviewItems } from './reviewModel';

const position = { x: 0, y: 0 };
const source: StudioNode = {
  id: 'render',
  type: 'nanoGen',
  position,
  data: {
    generatedImageStoragePath: 'v2.png',
    generatedImageUrl: 'active',
    renderOutputAssetId: 'a',
    renderOutputAssetVersionId: 'v2',
    outputVersions: [
      { kind: 'image', storagePath: 'v1.png', assetId: 'a', assetVersionId: 'v1' },
      { kind: 'image', storagePath: 'v2.png', assetId: 'a', assetVersionId: 'v2' },
    ],
  },
};

it('keeps inactive revisions separate, deduplicates copies, and never borrows the active preview', () => {
  const items = reviewItems([source, { ...source, id: 'copy' }]);
  expect(items.map((item) => [item.assetVersionId, item.url])).toEqual([
    ['v1', undefined],
    ['v2', 'active'],
  ]);
});
it('collects 50 variations and refuses a mixed selection with an unpinned output', () => {
  const items = reviewItems([
    {
      id: 'batch',
      type: 'nanoGen',
      position,
      data: {
        generatedImages: Array.from({ length: 50 }, (_, i) => ({
          preview: String(i),
          assetId: 'a',
          assetVersionId: i ? String(i) : undefined,
        })),
      },
    },
  ]);
  expect(items).toHaveLength(50);
  expect(reviewDrafts([], items, 'paidPublisher')).toBeNull();
  expect(reviewDrafts([], items.slice(1, 6), 'plannerDraft')?.nodes).toHaveLength(10);
});
for (const target of ['plannerDraft', 'paidPublisher'] as const)
  it('stages pinned image and video in ' + target + ' through the real graph validator', () => {
    const items = reviewItems([
      source,
      {
        id: 'clip',
        type: 'video',
        position,
        data: { assetId: 'b', assetVersionId: 'movie', video: 'url' },
      },
    ]);
    const result = reviewDrafts([source], [items[0], items[2]], target);
    if (!result) throw new Error('No drafts');
    const saved = useStudioStore.getState();
    try {
      useStudioStore.setState({ nodes: result.nodes, edges: [] });
      saved.setEdges(result.edges);
      const edges = useStudioStore.getState().edges;
      expect(edges).toHaveLength(2);
      const drafts = result.nodes.filter((n) => n.type === target);
      if (target === 'plannerDraft') expect(drafts[0].data.mode).toBe('create');
      expect(
        drafts.flatMap((n, index) =>
          resolvePublishingAssets({
            nodeId: n.id,
            data: { format: index ? 'video' : 'image' },
            nodes: result.nodes,
            edges,
          }),
        ),
      ).toEqual([
        { kind: 'image', assetId: 'a', versionId: 'v1', order: 0 },
        { kind: 'video', assetId: 'b', versionId: 'movie', order: 0 },
      ]);
    } finally {
      useStudioStore.setState(saved);
    }
  });
it('links only selected IDs, clears stale parameters and drops selection on room switch', () => {
  const url = new URL(
    reviewHref(
      'https://app.test/canvas?secret=xyz&resume=1#private',
      'room',
      ['a', 'b', 'a'],
      ['v1', 'v2'],
    ),
  );
  expect(url.searchParams.getAll('studioSelection')).toEqual(['a', 'b']);
  expect(url.searchParams.getAll('reviewVersion')).toEqual(['v1', 'v2']);
  expect(url.toString()).not.toContain('secret');
  expect(url.hash).toBe('');
  expect(canvasRoomHref(url.search, 'another')).toEqual('?roomId=another');
});
