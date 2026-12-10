import { describe, expect, it } from 'bun:test';
import type { ElevenLabsLipSyncStatus } from '@continuum/contracts';
import { LipSyncTimeoutError, waitForLipSync } from './elevenlabs.client';

const running = (done: number): ElevenLabsLipSyncStatus => ({
  jobId: 'ell_a.b',
  status: 'running',
  completedClips: done,
  totalClips: 2,
  video: null,
  error: null,
});

describe('waitForLipSync', () => {
  it('polls until the job completes, reporting progress, and backs off', async () => {
    const answers: ElevenLabsLipSyncStatus[] = [
      running(0),
      running(1),
      {
        ...running(2),
        status: 'completed',
        video: {
          assetId: 'asset-1',
          bucket: 'media',
          storagePath: 'b/x.mp4',
          url: 'https://signed',
          mimeType: 'video/mp4',
        },
      },
    ];
    const sleeps: number[] = [];
    const progress: number[] = [];
    const result = await waitForLipSync('brand', 'ell_a.b', {
      read: async () => answers.shift() as ElevenLabsLipSyncStatus,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      onProgress: (s) => progress.push(s.completedClips),
    });
    expect(result.status).toBe('completed');
    expect(result.video?.assetId).toBe('asset-1');
    expect(progress).toEqual([0, 1, 2]);
    expect(sleeps).toEqual([10_000, 15_000]);
  });

  it('returns a failed job as it is', async () => {
    const result = await waitForLipSync('brand', 'ell_a', {
      read: async () => ({
        ...running(0),
        status: 'failed',
        error: 'Line 2 failed to lip sync: moderated',
      }),
      sleep: async () => {},
    });
    expect(result.error).toContain('Line 2');
  });

  it('gives up after the ceiling instead of polling forever', async () => {
    const error = await waitForLipSync('brand', 'ell_a', {
      read: async () => running(0),
      sleep: async () => {},
      maxWaitMs: 20_000,
    }).catch((e) => e);
    expect(error).toBeInstanceOf(LipSyncTimeoutError);
  });

  it('stops when the run is cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    const error = await waitForLipSync('brand', 'ell_a', {
      read: async () => running(0),
      signal: controller.signal,
    }).catch((e) => e);
    expect(error.name).toBe('AbortError');
  });
});
