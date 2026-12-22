import { describe, expect, it, mock } from 'bun:test';
import { DEFAULT_CAPTION_STYLE } from '@/lib/clips/clipCaptionStyle';
import type { StudioNode, TimelineEditorNodeData, TimelineItem } from '../../types';
import { placeOverlayItem } from './multiTrack';
import {
  applyDocumentPatch,
  patchNodeDocument,
  renderCompleteRequest,
  renderCompletionPatch,
  type TimelineCanvasWriter,
} from './useCanvasTimelineAdapter';
import { normalizeOrder, placeItem, toggleMarkerTime } from './useTimelineEditorModel';

// The break-point gate (`committed`) is what parks the workflow at the Video
// Editor until a human renders. Edits that can change the output must reset it;
// edits that cannot — dropping a ruler marker, toggling caption visibility — must
// not, or a glance at the timeline would force the whole downstream chain to be
// re-rendered. This locks that matrix, plus the autosave every patch owes the
// canvas session, through the same updaters the editor's call sites use.

const item = (id: string, order: number): TimelineItem => ({
  id,
  order,
  sourceNodeId: `src-${id}`,
  kind: 'video',
});

const committedData = (
  overrides: Partial<TimelineEditorNodeData> = {},
): TimelineEditorNodeData => ({
  items: [item('a', 0)],
  committed: true,
  ...overrides,
});

describe('applyDocumentPatch — the committed break-point matrix', () => {
  it('resets committed for an items write (the base-track model)', () => {
    const next = applyDocumentPatch(
      committedData({
        agentRenderRequest: {
          requestId: 'request-1',
          requestedFingerprint: 'old-fingerprint',
          requestedAt: '2026-07-26T00:00:00.000Z',
          status: 'completed',
        },
        renderContinuation: {
          jobId: 'f5f608a9-cbac-49d2-9572-72b0c6f4f80e',
          status: 'pending',
          downstreamLeafIds: ['leaf'],
        },
      }),
      (document) => ({
        ...document,
        items: normalizeOrder(placeItem(document.items, 'src-b', 'image')),
      }),
    );
    expect(next.items).toHaveLength(2);
    expect(next.committed).toBe(false);
    expect(next.renderContinuation).toBeUndefined();
    expect(next.agentRenderRequest).toBeUndefined();
  });

  it('resets committed for an overlay-tracks write (the overlay model)', () => {
    const next = applyDocumentPatch(committedData(), (document) => ({
      ...document,
      overlayTracks: placeOverlayItem(document.overlayTracks ?? [], 'src-b', 'video', 2),
    }));
    expect(next.overlayTracks?.[0].items).toHaveLength(1);
    expect(next.committed).toBe(false);
  });

  it('resets committed for an export-preset write', () => {
    const next = applyDocumentPatch(committedData(), (document) => ({
      ...document,
      exportPresetId: 'vertical-1080',
    }));
    expect(next.exportPresetId).toBe('vertical-1080');
    expect(next.committed).toBe(false);
  });

  it('resets committed when generated captions land on the document', () => {
    const next = applyDocumentPatch(committedData(), (document) => ({
      ...document,
      captionWords: [{ text: 'hi', startSec: 0, endSec: 0.4 }],
      captionsEnabled: true,
      captionStyle: document.captionStyle ?? DEFAULT_CAPTION_STYLE,
    }));
    expect(next.captionWords).toHaveLength(1);
    expect(next.captionStyle).toEqual(DEFAULT_CAPTION_STYLE);
    expect(next.committed).toBe(false);
  });

  it('leaves committed alone when a ruler marker is toggled', () => {
    const next = applyDocumentPatch(
      committedData({ markers: [1] }),
      (document) => ({ ...document, markers: toggleMarkerTime(document.markers ?? [], 3) }),
      { invalidatesRender: false },
    );
    expect(next.markers).toEqual([1, 3]);
    expect(next.committed).toBe(true);
  });

  it('leaves committed alone when caption visibility is toggled', () => {
    const next = applyDocumentPatch(
      committedData({ captionsEnabled: false, captionWords: [] }),
      (document) => ({ ...document, captionsEnabled: true }),
      { invalidatesRender: false },
    );
    expect(next.captionsEnabled).toBe(true);
    expect(next.committed).toBe(true);
  });

  it('preserves the host-owned fields the editor does not author', () => {
    const next = applyDocumentPatch(
      committedData({ progress: 0.5, generatedVideo: 'blob:x', isExecuting: true }),
      (document) => ({ ...document, items: [] }),
    );
    expect(next.progress).toBe(0.5);
    expect(next.generatedVideo).toBe('blob:x');
    expect(next.isExecuting).toBe(true);
  });
});

function createCanvasWriter(initial: TimelineEditorNodeData) {
  let node = { id: 'edit-1', type: 'timelineEditor', data: initial } as unknown as StudioNode;
  const takeSnapshot = mock(() => undefined);
  const triggerSave = mock(() => undefined);
  const updateNode = mock((_id: string, updater: (node: StudioNode) => StudioNode) => {
    node = updater(node);
  });
  const writer: TimelineCanvasWriter = { updateNode, takeSnapshot, triggerSave };
  return {
    writer,
    takeSnapshot,
    triggerSave,
    updateNode,
    data: () => node.data as TimelineEditorNodeData,
  };
}

describe('patchNodeDocument', () => {
  it('writes the patched document back onto the node and autosaves the session', () => {
    const host = createCanvasWriter(committedData());

    patchNodeDocument(host.writer, 'edit-1', (document) => ({
      ...document,
      items: [...document.items, item('b', 1)],
    }));

    expect(host.updateNode).toHaveBeenCalledTimes(1);
    expect(host.updateNode.mock.calls[0][0]).toBe('edit-1');
    expect(host.data().items).toHaveLength(2);
    expect(host.data().committed).toBe(false);
    expect(host.takeSnapshot).toHaveBeenCalledTimes(1);
    expect(host.triggerSave).toHaveBeenCalledTimes(1);
  });

  it('autosaves a non-invalidating patch too, without touching the render gate', () => {
    const host = createCanvasWriter(committedData());

    patchNodeDocument(host.writer, 'edit-1', (document) => ({ ...document, markers: [2] }), {
      invalidatesRender: false,
    });

    expect(host.data().markers).toEqual([2]);
    expect(host.data().committed).toBe(true);
    expect(host.takeSnapshot).toHaveBeenCalledTimes(1);
    expect(host.triggerSave).toHaveBeenCalledTimes(1);
  });

  it('hands the updater the node current document, never a stale snapshot', () => {
    const host = createCanvasWriter(committedData());

    patchNodeDocument(host.writer, 'edit-1', (document) => ({
      ...document,
      items: [...document.items, item('b', 1)],
    }));
    patchNodeDocument(host.writer, 'edit-1', (document) => ({
      ...document,
      items: [...document.items, item('c', 2)],
    }));

    expect(host.data().items.map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
    expect(host.takeSnapshot).toHaveBeenCalledTimes(2);
    expect(host.triggerSave).toHaveBeenCalledTimes(2);
  });
});

// Planner places the node's `renderOutputAsset*` version. A render the timeline outran (stale)
// or whose node was deleted (missing) must never become that output, or a review would send a
// cut nobody approved; it stays reachable in the Library as `unappliedRenderAssetId`.
describe('renderCompletionPatch', () => {
  const persisted = {
    assetId: 'asset-new',
    versionId: 'version-new',
    bucket: 'media',
    storagePath: 'brand/clip.mp4',
    signedUrl: 'https://example.test/clip.mp4',
  };
  const earlier = {
    ...committedData(),
    renderOutputAssetId: 'asset-approved',
    renderOutputAssetVersionId: 'version-approved',
  } as TimelineEditorNodeData;
  const apply = (outcome: 'committed' | 'stale' | 'missing') =>
    ({
      ...earlier,
      ...renderCompletionPatch({
        outcome,
        downstreamLeafIds: ['planner'],
        jobId: 'job-2',
        persisted,
        request: undefined,
      }),
    }) as TimelineEditorNodeData;

  it('a committed render becomes the exact output version and clears an unapplied one', () => {
    const node = apply('committed');
    expect([node.renderOutputAssetId, node.renderOutputAssetVersionId]).toEqual([
      'asset-new',
      'version-new',
    ]);
    expect(node.committed).toBe(true);
    expect(node.unappliedRenderAssetId).toBeUndefined();
    expect(node.renderContinuation).toMatchObject({ jobId: 'job-2', status: 'pending' });
  });

  it.each([
    'stale',
    'missing',
  ] as const)('a %s render keeps the earlier output and names the new clip separately', (outcome) => {
    const node = apply(outcome);
    expect([node.renderOutputAssetId, node.renderOutputAssetVersionId]).toEqual([
      'asset-approved',
      'version-approved',
    ]);
    expect(node.committed).toBe(false);
    expect(node.unappliedRenderAssetId).toBe('asset-new');
    expect(node.error).toContain('in your Library');
  });

  it('settles the agent request with the render job', () => {
    const request = {
      requestId: 'req-1',
      status: 'accepted',
      requestedFingerprint: 'fp',
    } as unknown as TimelineEditorNodeData['agentRenderRequest'];
    const stale = renderCompletionPatch({
      outcome: 'stale',
      downstreamLeafIds: [],
      jobId: 'job-3',
      persisted,
      request,
    }) as TimelineEditorNodeData;
    expect(stale.agentRenderRequest).toMatchObject({
      status: 'stale',
      jobId: 'job-3',
      error: 'Timeline changed while this render was running.',
    });
  });
});

describe('renderCompleteRequest', () => {
  const persisted = {
    assetId: '44444444-4444-4444-8444-444444444444',
    versionId: '99999999-9999-4999-8999-999999999991',
    bucket: 'media-library',
    storagePath: 'brand/asset/render.mp4',
    signedUrl: 'https://example.test/render.mp4',
  };
  const build = (mimeType: string) =>
    renderCompleteRequest({
      brandProfileId: '22222222-2222-4222-8222-222222222222',
      roomId: '33333333-3333-4333-8333-333333333333',
      nodeId: 'editor',
      context: {
        jobId: '11111111-1111-4111-8111-111111111111',
        inputFingerprint: 'fp',
        result: { durationSec: 8, width: 1080, height: 1920 },
      },
      persisted,
      mimeType,
    });

  it('reports the exact version the upload registered for this render', () => {
    const request = build('video/webm');
    expect(request.output).toEqual({
      assetId: persisted.assetId,
      versionId: persisted.versionId,
      bucket: 'media-library',
      storagePath: 'brand/asset/render.mp4',
      signedUrl: 'https://example.test/render.mp4',
      mimeType: 'video/webm',
      durationSec: 8,
      width: 1080,
      height: 1920,
    });
    expect(request.inputFingerprint).toBe('fp');
  });

  it('falls back to mp4 when the blob names no type', () => {
    expect(build('').output.mimeType).toBe('video/mp4');
  });
});
