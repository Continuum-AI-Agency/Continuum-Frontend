import { describe, expect, it } from 'bun:test';
import type { Edge } from '@xyflow/react';
import type { NodeOutput } from '../types/execution';
import { buildLipSyncRequest, speakerForLine } from './lipSyncRequest';

const edge = (source: string, targetHandle: string): Edge => ({
  id: `${source}-${targetHandle}`,
  source,
  target: 'ls',
  targetHandle,
});

const nodes = (list: Array<{ id: string; type: string; data: Record<string, unknown> }>) =>
  new Map(list.map((n) => [n.id, n]));

const lipSync = (data: Record<string, unknown> = {}) => ({ id: 'ls', type: 'lipSync', data });

describe('buildLipSyncRequest', () => {
  it('turns one face and one line into a one-clip request', () => {
    const built = buildLipSyncRequest({
      brandId: 'brand',
      node: lipSync(),
      edges: [edge('face', 'faces'), edge('line', 'lines')],
      nodeById: nodes([
        { id: 'face', type: 'image', data: { assetId: 'asset-face' } },
        { id: 'line', type: 'audio', data: { audio: 'data:audio/mpeg;base64,SUQzBAAAAAAA' } },
      ]),
      resolvedOutputs: new Map(),
    });
    expect(built).toEqual({
      ok: true,
      request: {
        brandId: 'brand',
        speakers: [{ id: 'A', image: { assetId: 'asset-face' } }],
        turns: [{ speakerId: 'A', audio: { base64: 'SUQzBAAAAAAA', mimeType: 'audio/mpeg' } }],
        model: 'creatify-aurora-2',
        resolution: '720p',
      },
    });
  });

  it('alternates two speakers across lines in wiring order unless a line says otherwise', () => {
    const outputs = new Map<string, NodeOutput>([
      ['gen', { type: 'image', mimeType: 'image/png', url: 'https://cdn/face-b.png' }],
    ]);
    const built = buildLipSyncRequest({
      brandId: 'brand',
      node: lipSync({ turnSpeakers: [0, 1, 1], resolution: '1080p' }),
      edges: [
        edge('l1', 'lines'),
        edge('faceA', 'faces'),
        edge('l2', 'lines'),
        edge('gen', 'faces'),
        edge('l3', 'lines'),
        edge('l4', 'lines'),
      ],
      nodeById: nodes([
        { id: 'faceA', type: 'image', data: { libraryAssetId: 'asset-a' } },
        { id: 'gen', type: 'nanoGen', data: {} },
        { id: 'l1', type: 'audio', data: { assetId: 'line-1' } },
        { id: 'l2', type: 'audio', data: { assetId: 'line-2' } },
        { id: 'l3', type: 'audio', data: { audio: 'https://cdn/line-3.wav' } },
        { id: 'l4', type: 'audio', data: { assetId: 'line-4' } },
      ]),
      resolvedOutputs: outputs,
    });
    if (!built.ok) throw new Error(built.reason);
    expect(built.request.speakers).toEqual([
      { id: 'A', image: { assetId: 'asset-a' } },
      { id: 'B', image: { url: 'https://cdn/face-b.png' } },
    ]);
    expect(built.request.turns.map((t) => t.speakerId)).toEqual(['A', 'B', 'B', 'B']);
    expect(built.request.turns[2].audio).toEqual({ url: 'https://cdn/line-3.wav' });
    expect(built.request.resolution).toBe('1080p');
  });

  it('uses the selected fresh image instead of the stale node asset', () => {
    const built = buildLipSyncRequest({
      brandId: 'brand', node: lipSync(),
      edges: [{ ...edge('face', 'faces'), sourceHandle: 'image-1' }, edge('line', 'lines')],
      nodeById: nodes([{ id: 'face', type: 'image', data: { assetId: 'old' } }, { id: 'line', type: 'audio', data: { assetId: 'audio' } }]),
      resolvedOutputs: new Map([['face', { type: 'images', items: [{ type: 'image', assetId: 'first', mimeType: 'image/png', url: 'https://cdn/1' }, { type: 'image', assetId: 'second', mimeType: 'image/png', url: 'https://cdn/2' }] }]]),
    });
    if (!built.ok) throw new Error(built.reason);
    expect(built.request.speakers[0].image).toEqual({ assetId: 'second' });
  });

  it('names what is missing instead of sending a partial request', () => {
    const base = { brandId: 'brand', node: lipSync(), resolvedOutputs: new Map() };
    expect(
      buildLipSyncRequest({ ...base, edges: [edge('l', 'lines')], nodeById: nodes([]) }),
    ).toEqual({
      ok: false,
      reason: 'no_faces',
    });
    expect(
      buildLipSyncRequest({
        ...base,
        edges: [edge('f', 'faces'), edge('l', 'lines')],
        nodeById: nodes([
          { id: 'f', type: 'image', data: { assetId: 'a' } },
          { id: 'l', type: 'audio', data: {} },
        ]),
      }),
    ).toEqual({ ok: false, reason: 'line_missing', index: 0 });
  });
});

describe('speakerForLine', () => {
  it('ignores a choice that points past the wired faces', () => {
    expect(speakerForLine([5], 0, 2)).toBe(0);
    expect(speakerForLine(undefined, 3, 2)).toBe(1);
    expect(speakerForLine([1], 0, 1)).toBe(0);
  });
});
