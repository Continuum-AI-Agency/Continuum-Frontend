import { describe, expect, it } from 'bun:test';
import type { ElevenLabsLipSyncRequest, ElevenLabsLipSyncStatus } from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import { ApiError } from '@/lib/api/errors';
import { runLipSyncNode } from './runLipSyncNode';

const edges: Edge[] = [
  { id: 'f', source: 'face', target: 'ls', targetHandle: 'faces' },
  { id: 'l', source: 'line', target: 'ls', targetHandle: 'lines' },
];
const nodeById = new Map([
  ['face', { id: 'face', type: 'image', data: { assetId: 'face-asset' } }],
  ['line', { id: 'line', type: 'audio', data: { assetId: 'line-asset' } }],
]);
const done: ElevenLabsLipSyncStatus = {
  jobId: 'ell_g1',
  status: 'completed',
  completedClips: 1,
  totalClips: 1,
  video: {
    assetId: 'video-asset',
    bucket: 'media',
    storagePath: 'b/v.mp4',
    url: 'https://signed/v.mp4',
    mimeType: 'video/mp4',
  },
  error: null,
};

function harness(node: { id: string; type: string; data: Record<string, unknown> }) {
  const jobs: Array<string | null> = [];
  const sent: ElevenLabsLipSyncRequest[] = [];
  const hashes: Array<string | undefined> = [];
  return {
    jobs,
    sent,
    hashes,
    params: {
      brandId: 'brand',
      node,
      edges,
      nodeById,
      resolvedOutputs: new Map(),
      onJob: (jobId: string | null, hash?: string) => { jobs.push(jobId); hashes.push(hash); },
      onProgress: () => {},
      sleep: async () => {},
    },
    api: (status: () => Promise<ElevenLabsLipSyncStatus>) => ({
      startLipSync: async (request: ElevenLabsLipSyncRequest) => {
        sent.push(request);
        return { jobId: 'ell_g1', clips: 1 };
      },
      lipSyncStatus: status,
    }),
  };
}

describe('runLipSyncNode', () => {
  it('starts one job, waits for it, and returns the filed video', async () => {
    const h = harness({ id: 'ls', type: 'lipSync', data: {} });
    const run = await runLipSyncNode({ ...h.params, api: h.api(async () => done) });
    expect(run).toEqual({
      ok: true,
      output: {
        type: 'video',
        url: 'https://signed/v.mp4',
        mimeType: 'video/mp4',
        storagePath: 'b/v.mp4',
        storageBucket: 'media',
        assetId: 'video-asset',
      },
    });
    expect(h.sent[0].turns[0].audio).toEqual({ assetId: 'line-asset' });
    expect(h.jobs).toEqual(['ell_g1', null]);
  });

  it('resumes only a pending job with matching inputs', async () => {
    const first = harness({ id: 'ls', type: 'lipSync', data: {} });
    await runLipSyncNode({ ...first.params, api: first.api(async () => { throw new Error('offline'); }) });
    const same = harness({ id: 'ls', type: 'lipSync', data: { lipSyncPendingJobId: 'ell_g1', lipSyncPendingInputHash: first.hashes[0] } });
    expect((await runLipSyncNode({ ...same.params, api: same.api(async () => done) })).ok).toBe(true);
    expect(same.sent).toHaveLength(0);
    const changed = harness({ id: 'ls', type: 'lipSync', data: { lipSyncPendingJobId: 'ell_g1', lipSyncPendingInputHash: first.hashes[0], resolution: '1080p' } });
    expect((await runLipSyncNode({ ...changed.params, api: changed.api(async () => done) })).ok).toBe(true);
    expect(changed.sent).toHaveLength(1);
  });

  it('keeps an accepted job when polling fails', async () => {
    const h = harness({ id: 'ls', type: 'lipSync', data: {} });
    const result = await runLipSyncNode({ ...h.params, api: h.api(async () => { throw new Error('unavailable'); }) });
    expect(result.ok).toBe(false);
    expect(h.jobs).toEqual(['ell_g1']);
  });

  it('names a missing key as a settings fix, not a generic failure', async () => {
    const h = harness({ id: 'ls', type: 'lipSync', data: {} });
    const api = {
      startLipSync: async () => {
        throw new ApiError('No key', 409, undefined, {
          error: 'elevenlabs_key_missing',
          message: 'No key',
        });
      },
      lipSyncStatus: async () => done,
    };
    const run = await runLipSyncNode({ ...h.params, api });
    expect(run.ok).toBe(false);
    if (!run.ok)
      expect(run.uiFailure.code).toBe('workflow_connect_an_elevenlabs_key_in_s_5a9adbfb');
  });

  it('reports a line ElevenLabs refused as a failed run and clears the job', async () => {
    const h = harness({ id: 'ls', type: 'lipSync', data: {} });
    const run = await runLipSyncNode({
      ...h.params,
      api: h.api(async () => ({
        ...done,
        status: 'failed',
        video: null,
        error: 'Line 1 failed to lip sync: moderated',
      })),
    });
    expect(run).toMatchObject({ ok: false, error: 'Line 1 failed to lip sync: moderated' });
    expect(h.jobs.at(-1)).toBeNull();
  });
});
