import { describe, expect, it } from 'bun:test';
import {
  canvasRenderCompleteRequestSchema,
  canvasRenderContinuationClaimRequestSchema,
  canvasRenderContinuationClaimResponseSchema,
  canvasRenderContinuationSchema,
  timelineRenderFingerprint,
} from './canvas-render';

const graph = () => ({
  nodes: [
    {
      id: 'source',
      type: 'video',
      data: {
        generatedVideoBucket: 'media-library',
        generatedVideoStoragePath: 'brand/source.mp4',
        label: 'Ignored presentation label',
      },
    },
    {
      id: 'editor',
      type: 'timelineEditor',
      data: {
        items: [{ id: 'item', order: 0, sourceNodeId: 'source' }],
        exportPresetId: '1080p',
        progress: 0.42,
      },
    },
  ],
  edges: [
    {
      id: 'edge',
      source: 'source',
      target: 'editor',
      sourceHandle: 'video',
      targetHandle: 'media-in',
    },
  ],
});

describe('timelineRenderFingerprint', () => {
  it('is stable across non-render state changes', () => {
    const before = graph();
    const after = graph();
    after.nodes[0].data.label = 'Renamed';
    after.nodes[1].data.progress = 0.9;
    after.nodes[0].data.generatedVideoUrl = 'https://example.com/refreshed-signed-url.mp4';

    expect(timelineRenderFingerprint(after, 'editor')).toBe(
      timelineRenderFingerprint(before, 'editor'),
    );
  });

  it('changes when the document or durable source changes', () => {
    const before = graph();
    const edited = graph();
    edited.nodes[1].data.exportPresetId = '720p';
    const replaced = graph();
    replaced.nodes[0].data.generatedVideoStoragePath = 'brand/replacement.mp4';

    expect(timelineRenderFingerprint(edited, 'editor')).not.toBe(
      timelineRenderFingerprint(before, 'editor'),
    );
    expect(timelineRenderFingerprint(replaced, 'editor')).not.toBe(
      timelineRenderFingerprint(before, 'editor'),
    );
  });

  it('returns null for a missing or non-timeline node', () => {
    expect(timelineRenderFingerprint(graph(), 'missing')).toBeNull();
    expect(timelineRenderFingerprint(graph(), 'source')).toBeNull();
  });
});

describe('canvas render continuation lease contracts', () => {
  it('keeps old pending continuation JSON readable while defaulting recovery fields', () => {
    const parsed = canvasRenderContinuationSchema.parse({
      jobId: 'ab71d94a-b25b-4917-a28e-6780eb427355',
      status: 'pending',
      downstreamLeafIds: ['leaf-1'],
    });
    expect(parsed.completedLeafIds).toEqual([]);
    expect(parsed.attempt).toBe(0);
  });

  it('requires a stable claimant and returns an opaque lease token when claimed', () => {
    const origin = {
      jobId: 'ab71d94a-b25b-4917-a28e-6780eb427355',
      brandProfileId: '5b90a36d-445c-4138-90ce-64f2550dfd72',
      roomId: '43b352da-68c5-44c4-b0b9-9286230a1cae',
      nodeId: 'editor',
    };
    expect(canvasRenderContinuationClaimRequestSchema.safeParse(origin).success).toBe(false);
    expect(
      canvasRenderContinuationClaimResponseSchema.safeParse({
        claimed: true,
        downstreamLeafIds: ['leaf-1'],
        completedLeafIds: [],
        claimToken: 'bb33fc0c-3ac0-4f4a-bf43-25a19f02c4ce',
        leaseExpiresAt: '2026-07-26T12:01:00.000Z',
        attempt: 1,
      }).success,
    ).toBe(true);
  });
});

describe('canvas render completion output', () => {
  const completion = (output: Record<string, unknown>) => ({
    jobId: 'ab71d94a-b25b-4917-a28e-6780eb427355',
    brandProfileId: '5b90a36d-445c-4138-90ce-64f2550dfd72',
    roomId: '43b352da-68c5-44c4-b0b9-9286230a1cae',
    nodeId: 'editor',
    inputFingerprint: 'fingerprint',
    output: {
      assetId: '0c1d2e3f-4a5b-4c6d-8e7f-8091a2b3c4d5',
      bucket: 'media-library',
      storagePath: 'brand/asset/render.mp4',
      signedUrl: 'https://cdn.example.com/render.mp4',
      durationSec: 6,
      width: 1080,
      height: 1920,
      ...output,
    },
  });

  it('carries the concrete version the render registered', () => {
    const versionId = 'd1e2f3a4-b5c6-4d7e-8f90-a1b2c3d4e5f6';
    const parsed = canvasRenderCompleteRequestSchema.parse(completion({ versionId }));
    expect(parsed.output.versionId).toBe(versionId);
  });

  it('refuses a version id that is not a uuid', () => {
    expect(
      canvasRenderCompleteRequestSchema.safeParse(completion({ versionId: 'head' })).success,
    ).toBe(false);
  });

  it('still reads a completion from a client built before the field', () => {
    expect(canvasRenderCompleteRequestSchema.parse(completion({})).output.versionId).toBeUndefined();
  });
});
