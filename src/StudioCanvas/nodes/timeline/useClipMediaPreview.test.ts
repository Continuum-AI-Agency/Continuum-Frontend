import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useClipMediaPreview } from './useClipMediaPreview';

// Runs the real cache and reader. Requests are held open or refused, so what the hook asks for
// and lets go of is visible at the network.

type Params = Parameters<typeof useClipMediaPreview>[0];

const realFetch = globalThis.fetch;
let requests: Array<{ url: string; signal: AbortSignal | null }> = [];
let clip = 0;

const until = async (ready: () => boolean) => {
  for (let turn = 0; turn < 200 && !ready(); turn += 1)
    await act(async () => {
      await Bun.sleep(5);
    });
  expect(ready()).toBe(true);
};
const audioClip = (overrides: Partial<Params> = {}): Params => ({
  url: `https://media.example/hook-${clip}.wav`,
  isVideo: false,
  hasAudio: true,
  sourceStartSec: 0,
  sourceEndSec: 1,
  ...overrides,
});

/** One second of mono 16-bit PCM at half scale. */
function halfScaleWav(): Uint8Array<ArrayBuffer> {
  const header = [
    [0, 'RIFF'],
    [8, 'WAVEfmt '],
    [36, 'data'],
  ] as const;
  const bytes = new Uint8Array(44 + 16_000);
  const view = new DataView(bytes.buffer);
  for (const [at, value] of header) bytes.set(new TextEncoder().encode(value), at);
  view.setUint32(4, 36 + 16_000, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8_000, true);
  view.setUint32(28, 16_000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, 16_000, true);
  new Int16Array(bytes.buffer, 44).fill(16_384);
  return bytes;
}

class MonoAudioBuffer {
  readonly sampleRate: number;
  private readonly samples: Float32Array;

  constructor(options: { length: number; sampleRate: number }) {
    this.sampleRate = options.sampleRate;
    this.samples = new Float32Array(options.length);
  }

  getChannelData() {
    return this.samples;
  }

  copyToChannel(source: Float32Array) {
    this.samples.set(source);
  }
}

beforeEach(() => {
  clip += 1;
  requests = [];
  globalThis.fetch = ((url: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ url: String(url), signal: init?.signal ?? null });
    return new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    });
  }) as typeof fetch;
});
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

describe('useClipMediaPreview', () => {
  it('asks for nothing without a URL or a wanted track', async () => {
    const { result } = renderHook(() =>
      useClipMediaPreview(audioClip({ hasAudio: false, isVideo: false })),
    );
    renderHook(() => useClipMediaPreview(audioClip({ url: undefined, isVideo: true })));
    await act(async () => {
      await Bun.sleep(30);
    });
    expect(result.current).toEqual({ thumbnails: [], peaks: [] });
    expect(requests).toHaveLength(0);
  });

  it('aborts its read on unmount', async () => {
    const { unmount } = renderHook(() => useClipMediaPreview(audioClip()));
    await until(() => requests.length === 1);
    unmount();
    await until(() => requests[0]!.signal?.aborted === true);
  });

  it('keeps a read another clip still shows', async () => {
    const first = renderHook(() => useClipMediaPreview(audioClip()));
    const second = renderHook(() => useClipMediaPreview(audioClip()));
    await until(() => requests.length === 1);
    first.unmount();
    await act(async () => {
      await Bun.sleep(20);
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]!.signal?.aborted).toBe(false);
    second.unmount();
    await until(() => requests[0]!.signal?.aborted === true);
  });

  it('drops the old range during a trim and reads only the one it rests on', async () => {
    const url = (range: number) => `https://media.example/trim-${clip}-${range}.wav`;
    const { rerender, unmount } = renderHook((props: Params) => useClipMediaPreview(props), {
      initialProps: audioClip({ url: url(0) }),
    });
    await until(() => requests.length === 1);
    for (const range of [1, 2, 3])
      rerender(audioClip({ url: url(range), sourceEndSec: 1 + range }));
    await until(() => requests.length === 2);
    expect(requests[0]!.signal?.aborted).toBe(true);
    expect(requests.map((request) => request.url)).toEqual([url(0), url(3)]);
    unmount();
  });

  it('keeps the read in flight when the same media is signed again', async () => {
    const signed = (token: string) =>
      `https://db.example/storage/v1/object/sign/library/hook-${clip}.wav?token=${token}`;
    const { rerender, unmount } = renderHook((props: Params) => useClipMediaPreview(props), {
      initialProps: audioClip({ url: signed('one') }),
    });
    await until(() => requests.length === 1);
    rerender(audioClip({ url: signed('two') }));
    await act(async () => {
      await Bun.sleep(150);
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]!.signal?.aborted).toBe(false);
    unmount();
  });

  it('shows the peaks it read, and keeps them on screen when the media is signed again', async () => {
    const realAudioBuffer = globalThis.AudioBuffer;
    globalThis.AudioBuffer = MonoAudioBuffer as unknown as typeof AudioBuffer;
    const wav = halfScaleWav();
    let answered = 0;
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      answered += 1;
      const from = Number(/bytes=(\d+)-/.exec(new Headers(init?.headers).get('Range') ?? '')?.[1]);
      return new Response(wav.slice(from), {
        status: 206,
        headers: { 'Content-Range': `bytes ${from}-${wav.length - 1}/${wav.length}` },
      });
    }) as typeof fetch;
    const signed = (token: string) =>
      `https://db.example/storage/v1/object/sign/library/shown-${clip}.wav?token=${token}`;
    try {
      const seen: number[] = [];
      const { result, rerender } = renderHook(
        (props: Params) => {
          const preview = useClipMediaPreview(props);
          seen.push(preview.peaks.length);
          return preview;
        },
        { initialProps: audioClip({ url: signed('one'), waveformBuckets: 2 }) },
      );
      await until(() => result.current.peaks.length === 2);
      expect(result.current.peaks[0]).toBeCloseTo(0.5, 2);
      const before = answered;
      seen.length = 0;
      rerender(audioClip({ url: signed('two'), waveformBuckets: 2 }));
      await act(async () => {
        await Bun.sleep(20);
      });
      expect(seen.every((count) => count === 2)).toBe(true);
      expect(answered).toBe(before);
    } finally {
      globalThis.AudioBuffer = realAudioBuffer;
    }
  });
});
