import { afterAll, afterEach, beforeEach, describe, expect, it, jest, mock } from 'bun:test';
import { act, cleanup, waitFor } from '@testing-library/react';
import { renderHook } from '@/i18n/__tests__/render';

// A browser render that stalled before anything reached the server (a voice-over export parked
// at 28%) had no clock on its client steps. These drive the hook's local path end to end with
// the worker and the byte resolvers mocked: a hang must end in a named error, not a spinner.

const show = mock((_toast: { title: string; description?: string }) => undefined);
const runTimelineInWorker = mock(
  async (_options: { signal?: AbortSignal; onProgress?: (p: { progress: number }) => void }) => ({
    blob: new Blob(['mp4'], { type: 'video/mp4' }),
    objectUrl: 'blob:render',
    durationSec: 4,
    width: 1080,
    height: 1920,
  }),
);

const capture = mock((_event: string, _props: Record<string, unknown>) => undefined);
mock.module('posthog-js', () => ({ default: { capture } }));
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));
mock.module('@/lib/studio-render/StudioRenderProvider', () => ({
  useStudioRenderQueue: () => ({ enqueue: mock(), cancel: mock() }),
}));
mock.module('../../workers/spliceWorkerClient', () => ({ runTimelineInWorker }));
mock.module('../../utils/splice/webcodecsSupport', () => ({
  checkSpliceSupport: async () => ({ ok: true }),
}));

afterAll(() => mock.restore());

import type { TimelineEditorAdapter } from './adapter';
import { RENDER_STEP_IDLE_MS } from './renderSteps';
import { useTimelineRender } from './useTimelineRender';

const document = {
  items: [{ id: 'item-1', order: 0, sourceNodeId: 'video-1', durationSec: 4 }],
  audioTracks: [],
} as unknown as TimelineEditorAdapter['document'];

function makeAdapter(overrides: Partial<TimelineEditorAdapter> = {}) {
  const adapter = {
    scope: 'canvas',
    brandId: null,
    header: { title: 'Video Editor', description: '' },
    document,
    getDocument: () => document,
    patchDocument: mock(),
    pool: [],
    resolveSources: mock(async () => []),
    resolveOverlays: mock(async () => []),
    resolveAudioTracks: mock(async () => []),
    renderSinks: [{ kind: 'canvas', label: 'Canvas' }],
    completeRender: mock(async () => ({ outcome: 'committed' as const })),
    reportRenderProgress: mock(),
    reportRenderState: mock((_state: { isExecuting: boolean; error?: string }) => undefined),
    onEditorOpenChange: mock(),
    ...overrides,
  } as unknown as TimelineEditorAdapter;
  return adapter;
}

const lastState = (adapter: TimelineEditorAdapter) =>
  (adapter.reportRenderState as ReturnType<typeof mock>).mock.calls.at(-1)?.[0] as {
    isExecuting: boolean;
    error?: string;
  };

/** Lets the awaited step chain run between timer jumps. */
async function settle() {
  await act(async () => {
    for (let tick = 0; tick < 50; tick += 1) await Promise.resolve();
  });
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await settle();
}

async function mounted(adapter: TimelineEditorAdapter) {
  const hook = renderHook(() => useTimelineRender(adapter));
  await waitFor(() => expect(hook.result.current.support).not.toBeNull());
  return hook;
}

describe('useTimelineRender client steps', () => {
  beforeEach(() => {
    show.mockClear();
    capture.mockClear();
    runTimelineInWorker.mockClear();
  });
  afterEach(() => {
    jest.useRealTimers();
    runTimelineInWorker.mockImplementation(async () => ({
      blob: new Blob(['mp4'], { type: 'video/mp4' }),
      objectUrl: 'blob:render',
      durationSec: 4,
      width: 1080,
      height: 1920,
    }));
    cleanup();
  });

  it('happy path: renders and hands the blob to completeRender (the submit)', async () => {
    const adapter = makeAdapter();
    const { result } = await mounted(adapter);

    let accepted = false;
    await act(async () => {
      accepted = await result.current.render();
    });

    expect(accepted).toBe(true);
    expect(runTimelineInWorker).toHaveBeenCalledTimes(1);
    expect(adapter.completeRender).toHaveBeenCalledTimes(1);
    expect((adapter.completeRender as ReturnType<typeof mock>).mock.calls[0]?.[0]).toBeInstanceOf(
      Blob,
    );
  });

  it('a hung media download times out, retries once, then names the step', async () => {
    const resolveAudioTracks = mock(() => new Promise<never>(() => undefined));
    const adapter = makeAdapter({ resolveAudioTracks });
    const { result } = await mounted(adapter);

    jest.useFakeTimers();
    let rendering: Promise<boolean> = Promise.resolve(false);
    act(() => {
      rendering = result.current.render();
    });
    await settle();
    expect(resolveAudioTracks).toHaveBeenCalledTimes(1);
    await advance(RENDER_STEP_IDLE_MS.prepare);
    expect(resolveAudioTracks).toHaveBeenCalledTimes(2);
    await advance(RENDER_STEP_IDLE_MS.prepare);
    let accepted = true;
    await act(async () => {
      accepted = await rendering;
    });

    expect(accepted).toBe(false);
    expect(runTimelineInWorker).not.toHaveBeenCalled();
    expect(adapter.completeRender).not.toHaveBeenCalled();
    const error = lastState(adapter).error;
    expect(error).toBe(
      "Couldn't load the clips and audio for this render. No response after one automatic retry.",
    );
    expect(show.mock.calls.at(-1)?.[0].description).toBe(error);
    await waitFor(() => expect(capture).toHaveBeenCalledTimes(2));
    expect(capture.mock.calls[0]).toEqual([
      'studio_render_step_failed',
      expect.objectContaining({ step: 'prepare', attempt: 1, timed_out: true }),
    ]);
  });

  it('a worker that stops reporting progress is restarted once, then named', async () => {
    runTimelineInWorker.mockImplementation(async ({ onProgress }) => {
      onProgress?.({ progress: 0.28 });
      return new Promise<never>(() => undefined);
    });
    const adapter = makeAdapter();
    const { result } = await mounted(adapter);

    jest.useFakeTimers();
    let rendering: Promise<boolean> = Promise.resolve(false);
    act(() => {
      rendering = result.current.render();
    });
    await settle();
    expect(runTimelineInWorker).toHaveBeenCalledTimes(1);
    await advance(RENDER_STEP_IDLE_MS.render);
    expect(runTimelineInWorker).toHaveBeenCalledTimes(2);
    await advance(RENDER_STEP_IDLE_MS.render);
    let accepted = true;
    await act(async () => {
      accepted = await rendering;
    });

    expect(accepted).toBe(false);
    expect(runTimelineInWorker).toHaveBeenCalledTimes(2);
    expect(runTimelineInWorker.mock.calls[0]?.[0].signal?.aborted).toBe(true);
    expect(lastState(adapter).error).toBe(
      'Rendering stopped in this browser. No response after one automatic retry.',
    );
    expect(adapter.completeRender).not.toHaveBeenCalled();
  });

  it('a rejecting step fails at once, without a retry, keeping its reason', async () => {
    const resolveSources = mock(async () => {
      throw new Error('Timeline item 1: no connected source');
    });
    const adapter = makeAdapter({ resolveSources });
    const { result } = await mounted(adapter);

    let accepted = true;
    await act(async () => {
      accepted = await result.current.render();
    });

    expect(accepted).toBe(false);
    expect(resolveSources).toHaveBeenCalledTimes(1);
    expect(lastState(adapter).error).toBe(
      "Couldn't load the clips and audio for this render. Timeline item 1: no connected source",
    );
  });
});
