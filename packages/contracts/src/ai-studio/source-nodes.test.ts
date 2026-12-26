import { describe, expect, it } from 'bun:test';
import {
  instagramPullNodeDataSchema,
  readSourceNodeRun,
  SOURCE_NODE_IMAGE_OUTPUT_HANDLE,
  SOURCE_NODE_MAX_COUNT,
  unsplashSearchNodeDataSchema,
} from './source-nodes';
import {
  createNodeData,
  getAllowedSourceHandles,
  getAllowedTargetHandles,
  validateConnection,
} from './workflow-graph';

const source = (type: 'unsplashSearch' | 'instagramPull') => ({
  id: 'src',
  type,
  data: createNodeData(type).data,
});
const generator = { id: 'gen', type: 'nanoGen', data: createNodeData('nanoGen').data };

describe('source node settings', () => {
  it('defaults a fresh node to an empty query or handle and six items', () => {
    expect(unsplashSearchNodeDataSchema.parse(createNodeData('unsplashSearch').data)).toEqual({
      query: '',
      count: 6,
    });
    expect(instagramPullNodeDataSchema.parse(createNodeData('instagramPull').data)).toEqual({
      handle: '',
      count: 6,
    });
  });

  it('refuses a count outside 1..24', () => {
    expect(unsplashSearchNodeDataSchema.safeParse({ query: 'x', count: 0 }).success).toBe(false);
    expect(
      instagramPullNodeDataSchema.safeParse({ count: SOURCE_NODE_MAX_COUNT + 1 }).success,
    ).toBe(false);
  });

  it('reads back the run a node holds, and nothing from a node that never ran', () => {
    const run = {
      ranAt: '2026-12-06T00:00:00.000Z',
      items: [{ assetId: 'a', assetVersionId: 'v', thumbUrl: 'https://images.unsplash.com/x' }],
    };
    expect(readSourceNodeRun({ sourceRun: run })).toEqual(run);
    expect(readSourceNodeRun({})).toBeNull();
    expect(readSourceNodeRun({ sourceRun: { items: 'nope' } })).toBeNull();
  });

  it('an Unsplash item is a hotlinked url with its credit; an item with neither url nor asset is refused', () => {
    const photo = {
      url: 'https://images.unsplash.com/photo-1?ixid=a',
      thumbUrl: 'https://images.unsplash.com/photo-1?ixid=a&w=400',
      attribution: {
        provider: 'unsplash',
        photographerName: 'Ana',
        photographerUrl: 'https://unsplash.com/@ana',
        sourceUrl: 'https://unsplash.com/photos/1',
      },
    };
    expect(readSourceNodeRun({ sourceRun: { ranAt: 'now', items: [photo] } })?.items).toEqual([
      photo,
    ]);
    expect(
      readSourceNodeRun({ sourceRun: { ranAt: 'now', items: [{ thumbUrl: photo.thumbUrl }] } }),
    ).toBeNull();
  });
});

describe('source node wiring', () => {
  for (const type of ['unsplashSearch', 'instagramPull'] as const) {
    it(`${type} takes no inputs and emits stills a generator accepts`, () => {
      const node = source(type);
      expect(getAllowedTargetHandles(node)).toEqual([]);
      expect(getAllowedSourceHandles(node)).toEqual([SOURCE_NODE_IMAGE_OUTPUT_HANDLE]);
      const result = validateConnection(
        { source: 'src', sourceHandle: 'image', target: 'gen', targetHandle: 'ref-image' },
        [],
        [node, generator],
      );
      expect(result.code).toBe('valid');
    });

    it(`${type} cannot be wired into a prompt`, () => {
      const result = validateConnection(
        { source: 'src', sourceHandle: 'image', target: 'gen', targetHandle: 'prompt' },
        [],
        [source(type), generator],
      );
      expect(result.valid).toBe(false);
    });
  }
});
