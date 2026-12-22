import { describe, expect, it } from 'bun:test';
import {
  type LiveAdBrief,
  liveAdTargetFor,
  readLiveAdBrief,
  storeLiveAdBrief,
} from '@/lib/ai-studio/liveAdHandoff';
import type { StudioNode } from '../types';
import { buildLiveDrafts, draftsStillWired, liveSourceItem } from './liveAdDrafts';

const uuid = () => crypto.randomUUID();
const source = {
  nodeId: 'node',
  roomId: uuid(),
  assetId: uuid(),
  versionId: uuid(),
  kind: 'image' as const,
};
const target = {
  adAccountId: 'act_99',
  campaignId: '1',
  adsetId: '2',
  targetAdId: '3',
  targetAdName: 'ad',
  expectedCreativeId: '45',
};
const brief: LiveAdBrief = {
  brandId: uuid(),
  createdAt: Date.now(),
  adId: '3',
  source,
  target,
  token: uuid(),
  name: 'Sensitive title',
  performance: 'Sensitive metrics',
  kind: 'image',
};
const node = {
  id: 'node',
  type: 'image',
  position: { x: 1, y: 1 },
  data: {
    assetId: source.assetId,
    assetVersionId: source.versionId,
    sourcePath: 'original.png',
    bucket: 'media',
  },
} as StudioNode;
const prompts = ['one', 'two', 'three'] as const;

describe('Live to Canvas', () => {
  it('only hands off the verified brand and token, with no metrics or names in the URL', () => {
    let saved = '';
    const storage = {
      setItem: (_key: string, value: string) => {
        saved = value;
      },
      getItem: () => saved,
    };
    const href = storeLiveAdBrief(brief, storage);
    expect(href).toContain(`roomId=${source.roomId}`);
    expect(href).not.toContain('Sensitive');
    expect(readLiveAdBrief(brief.brandId, brief.token, storage)).toEqual(brief);
    expect(readLiveAdBrief(uuid(), brief.token, storage)).toBeNull();
    expect(readLiveAdBrief(brief.brandId, uuid(), storage)).toBeNull();
    storeLiveAdBrief({ ...brief, createdAt: 0 }, storage);
    expect(readLiveAdBrief(brief.brandId, brief.token, storage)).toBeNull();
  });
  it('pins the exact variation and refuses a changed or absent version', () => {
    const gallery = {
      ...node,
      type: 'nanoGen',
      data: {
        variationCount: 4,
        generatedImages: [
          {},
          {
            storagePath: 'second.png',
            storageBucket: 'media',
            assetId: source.assetId,
            assetVersionId: source.versionId,
          },
        ],
      },
    } as StudioNode;
    expect(liveSourceItem(source, gallery)?.storagePath).toBe('second.png');
    expect(liveSourceItem({ ...source, versionId: uuid() }, node)).toBeNull();
    expect(liveSourceItem(source, undefined)).toBeNull();
  });
  it('only adds typed reference edges to fresh, selected variants and no publisher', () => {
    const result = buildLiveDrafts(brief, prompts, [node], [], true);
    expect(result?.edges.map((e) => e.targetHandle)).toEqual([
      'ref-image',
      'ref-image',
      'ref-image',
    ]);
    if (!result?.reference) throw new Error('missing pinned source');
    const ids = result.drafts.map((n) => n.id);
    const nodes = [node, result.reference, ...result.drafts];
    expect(draftsStillWired(ids, result.reference, nodes, result.edges)).toBe(true);
    expect(draftsStillWired(ids, result.reference, nodes, result.edges.slice(1))).toBe(false);
    expect(
      draftsStillWired(
        ids,
        result.reference,
        nodes.filter((n) => n.id !== result.reference?.id),
        result.edges,
      ),
    ).toBe(false);
    expect(result?.drafts.map((n) => n.data.positivePrompt)).toEqual(prompts);
    expect(result?.drafts.every((n) => n.selected && n.type === 'nanoGen')).toBe(true);
    expect(liveAdTargetFor(result?.drafts ?? [])).toEqual(target);
    expect(liveAdTargetFor([...(result?.drafts ?? []), node])).toEqual({});
    expect(buildLiveDrafts(brief, prompts, [], [], true)).toBeNull();
  });
  it('uses editable Omni references for video and supports an explicit text-only fallback', () => {
    const video = {
      ...brief,
      kind: 'video' as const,
      source: { ...source, kind: 'video' as const },
    };
    const result = buildLiveDrafts(video, prompts, [{ ...node, type: 'video' }], [], true);
    expect(result?.edges.map((e) => e.targetHandle)).toEqual([
      'ref-video',
      'ref-video',
      'ref-video',
    ]);
    expect(result?.drafts.map((n) => n.data.videoTask)).toEqual(['edit', 'edit', 'edit']);
    const fallback = buildLiveDrafts({ ...brief, source: null }, prompts, [], [], false);
    expect(fallback?.drafts).toHaveLength(3);
    expect(fallback?.edges).toHaveLength(0);
  });
});
