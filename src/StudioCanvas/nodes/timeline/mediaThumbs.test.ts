import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  addWaveformChunk,
  computePeaks,
  getWaveform,
  leaseWaveform,
  type PreviewReadLimits,
  previewSourceIdentity,
  readPreviewMedia,
} from './mediaThumbs';

it('clips decoded chunks to the source window and preserves gaps and exclusive ends', () => {
  const peaks = [0, 0, 0, 0];
  addWaveformChunk(peaks, new Float32Array([9, 0.2, -0.4]), 2, 0, 0.5, 2.5);
  addWaveformChunk(peaks, new Float32Array([-0.8, 9]), 2, 2, 0.5, 2.5);
  expect(peaks[0]).toBeCloseTo(0.2);
  expect(peaks[1]).toBeCloseTo(0.4);
  expect(peaks[2]).toBe(0);
  expect(peaks[3]).toBeCloseTo(0.8);
  addWaveformChunk(peaks, new Float32Array([1]), 0, 0, 0.5, 2.5);
  expect(peaks[0]).toBeCloseTo(0.2);
});

describe('computePeaks', () => {
  it('returns the max absolute amplitude per bucket, clamped to 0..1', () => {
    const channel = new Float32Array([0, 0.5, -0.9, 0.1, -1.4, 0.2]);
    const peaks = computePeaks(channel, 3);
    expect(peaks).toHaveLength(3);
    expect(peaks[0]).toBeCloseTo(0.5, 5); // max(|0|, |0.5|)
    expect(peaks[1]).toBeCloseTo(0.9, 5); // max(|-0.9|, |0.1|)
    expect(peaks[2]).toBe(1); // |-1.4| clamped
  });

  it('handles empty input and non-positive bucket counts', () => {
    expect(computePeaks(new Float32Array(0), 8)).toEqual([]);
    expect(computePeaks(new Float32Array([0.5]), 0)).toEqual([]);
  });

  it('produces the requested number of buckets even when longer than the data', () => {
    expect(computePeaks(new Float32Array([1, 1]), 5)).toHaveLength(5);
  });
});

// The real Mediabunny reads a real PCM file here; only the network is simulated.
const RATE = 8_000;
const FILE_SEC = 600;

/** Mono 16-bit WAV: full scale except 500..502 s, which steps from 0.25 to 0.5 at 501.25 s. */
function wavFile(): Uint8Array<ArrayBuffer> {
  const samples = RATE * FILE_SEC;
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => bytes.set(new TextEncoder().encode(value), at);
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples * 2, true);
  const pcm = new Int16Array(bytes.buffer, 44, samples).fill(32_767);
  pcm.fill(8_192, 500 * RATE, 501.25 * RATE);
  pcm.fill(16_384, 501.25 * RATE, 502 * RATE);
  return bytes;
}

class PcmAudioBuffer {
  readonly length: number;
  readonly sampleRate: number;
  readonly numberOfChannels: number;
  private readonly channels: Float32Array[];

  constructor(options: { length: number; sampleRate: number; numberOfChannels?: number }) {
    this.length = options.length;
    this.sampleRate = options.sampleRate;
    this.numberOfChannels = options.numberOfChannels ?? 1;
    this.channels = Array.from(
      { length: this.numberOfChannels },
      () => new Float32Array(options.length),
    );
  }

  get duration() {
    return this.length / this.sampleRate;
  }

  getChannelData(channel: number) {
    return this.channels[channel]!;
  }

  copyToChannel(source: Float32Array, channel: number, offset = 0) {
    this.channels[channel]!.set(source, offset);
  }
}

describe('ranged preview reads', () => {
  const wav = wavFile();
  const realFetch = globalThis.fetch;
  const realAudioBuffer = globalThis.AudioBuffer;
  let requests: Array<{ url: string; range: string | null; signal: AbortSignal | null }> = [];
  let sentBytes = 0;
  let urlCount = 0;
  const newUrl = () => `https://media.example/${++urlCount}.wav`;

  /** Streams 64 KiB at a time, so what the reader never pulls is never counted. */
  const serve = (init: RequestInit | undefined, ranged = true): Response => {
    const range = new Headers(init?.headers).get('Range');
    let at = ranged ? Number(/bytes=(\d+)-/.exec(range ?? '')?.[1] ?? 0) : 0;
    const headers: Record<string, string> = { 'Content-Length': String(wav.length - at) };
    if (ranged) headers['Content-Range'] = `bytes ${at}-${wav.length - 1}/${wav.length}`;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (at >= wav.length) return controller.close();
          const chunk = wav.slice(at, at + 65_536);
          at += chunk.length;
          sentBytes += chunk.length;
          controller.enqueue(chunk);
        },
      },
      { highWaterMark: 0 },
    );
    return new Response(body, { status: ranged ? 206 : 200, headers });
  };

  const stubFetch = (
    answer: (init: RequestInit | undefined, call: number) => Promise<Response>,
  ) => {
    globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(url),
        range: new Headers(init?.headers).get('Range'),
        signal: init?.signal ?? null,
      });
      return answer(init, requests.length);
    }) as typeof fetch;
  };
  /** Never answers; rejects when the request is aborted, as fetch does. */
  const hang = (init: RequestInit | undefined) =>
    new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    });

  beforeEach(() => {
    requests = [];
    sentBytes = 0;
    globalThis.AudioBuffer = PcmAudioBuffer as unknown as typeof AudioBuffer;
    stubFetch(async (init) => serve(init));
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    globalThis.AudioBuffer = realAudioBuffer;
  });

  it('reads the exact interval of a long file without downloading the file', async () => {
    const peaks = await getWaveform(newUrl(), 4, 500, 502);
    expect(peaks.map((peak) => Math.round(peak * 100) / 100)).toEqual([0.25, 0.25, 0.5, 0.5]);
    expect(requests.every((request) => request.range?.startsWith('bytes='))).toBe(true);
    expect(sentBytes).toBeGreaterThan(0);
    expect(sentBytes).toBeLessThan(wav.length / 4);
  });

  it('answers a repeat, a reversed clip and a re-signed URL from one read', async () => {
    const signed = (token: string) =>
      `https://db.example/storage/v1/object/sign/library/${urlCount}.wav?token=${token}`;
    urlCount += 1;
    const [first, repeat] = await Promise.all([
      getWaveform(signed('one'), 4, 500, 502),
      getWaveform(signed('one'), 4, 500, 502),
    ]);
    const after = requests.length;
    const reversed = await getWaveform(signed('two'), 4, 500, 502, true);
    expect(repeat).toEqual(first);
    expect(reversed).toEqual([...first].reverse());
    expect(await getWaveform(signed('two'), 4, 500, 502)).toEqual(first);
    expect(requests).toHaveLength(after);
  });

  it('reads a local object URL as a blob', async () => {
    globalThis.fetch = realFetch;
    const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
    try {
      const peaks = await getWaveform(url, 2, 500, 502);
      expect(peaks[0]).toBeCloseTo(0.25, 2);
      expect(peaks[1]).toBeCloseTo(0.5, 2);
    } finally {
      URL.revokeObjectURL(url);
    }
  });

  it('retries a transient status and then reads normally', async () => {
    stubFetch(async (init, call) =>
      call === 1 ? new Response('busy', { status: 503 }) : serve(init),
    );
    const peaks = await getWaveform(newUrl(), 2, 500, 502);
    expect(peaks[1]).toBeCloseTo(0.5, 2);
    expect(requests.length).toBeGreaterThan(1);
  });

  it('does not retry a refused URL, and reads it when it is asked for again', async () => {
    const url = newUrl();
    stubFetch(async () => new Response('expired', { status: 403 }));
    expect(await getWaveform(url, 2, 500, 502)).toEqual([]);
    expect(requests).toHaveLength(1);
    stubFetch(async (init) => serve(init));
    expect(await getWaveform(url, 2, 500, 502)).toHaveLength(2);
  });

  it('remembers a file it cannot decode', async () => {
    const url = newUrl();
    stubFetch(async () => new Response('not media at all', { status: 200 }));
    expect(await getWaveform(url, 2, 0, 1)).toEqual([]);
    const after = requests.length;
    expect(await getWaveform(url, 2, 0, 1)).toEqual([]);
    expect(requests).toHaveLength(after);
  });

  it('never fetches for an invalid window', async () => {
    expect(await getWaveform(newUrl(), 0, 0, 1)).toEqual([]);
    expect(await getWaveform(newUrl(), 4, 2, 2)).toEqual([]);
    expect(await getWaveform(newUrl(), 4, -1, 2)).toEqual([]);
    expect(requests).toHaveLength(0);
  });

  it('opens two files at a time, aborts a released one and skips a released waiter', async () => {
    stubFetch((init) => hang(init));
    const urls = [newUrl(), newUrl(), newUrl(), newUrl()];
    const leases = urls.map((url) => leaseWaveform({ url, count: 2, startSec: 0, endSec: 1 }));
    const requested = () => [...new Set(requests.map((request) => request.url))];
    const until = async (ready: () => boolean) => {
      for (let turn = 0; turn < 200 && !ready(); turn += 1) await Bun.sleep(5);
      expect(ready()).toBe(true);
    };
    await until(() => requested().length === 2);
    await Bun.sleep(20);
    expect(requested()).toEqual(urls.slice(0, 2));

    leases[2]!.release();
    leases[0]!.release();
    expect(await leases[0]!.value).toEqual([]);
    expect(requests[0]!.signal?.aborted).toBe(true);
    await until(() => requested().length === 3);
    expect(requested()).toEqual([urls[0]!, urls[1]!, urls[3]!]);
    for (const lease of leases) lease.release();
    await Promise.all(leases.map((lease) => lease.value));
  });

  describe('readPreviewMedia limits', () => {
    const limits: PreviewReadLimits = {
      maxNetworkBytes: 2 ** 20,
      retryDelaysSec: [0, 0],
      stallMs: 5_000,
    };
    const readAll = (
      overrides: Partial<PreviewReadLimits>,
      signal = new AbortController().signal,
    ) =>
      readPreviewMedia(
        newUrl(),
        signal,
        { ...limits, ...overrides },
        'empty',
        async (mb, input) => {
          const track = await input.getPrimaryAudioTrack();
          for await (const _ of new mb.EncodedPacketSink(track!).packets());
          return 'read';
        },
      );

    it('stops at the network byte limit, with or without range support', async () => {
      expect(await readAll({})).toBe('empty');
      expect(sentBytes).toBeLessThan(2 ** 21);
      sentBytes = 0;
      stubFetch(async (init) => serve(init, false));
      expect(await readAll({})).toBe('empty');
      expect(sentBytes).toBeLessThan(2 ** 21);
      expect(await readAll({ maxNetworkBytes: wav.length * 2 })).toBe('read');
    });

    it('gives up after its retries and rejects, so the failure is not cached', async () => {
      stubFetch(async () => {
        throw new TypeError('Failed to fetch');
      });
      expect(await readAll({}).catch((error: Error) => error.message)).toBe('Failed to fetch');
      expect(requests).toHaveLength(3);
    });

    it('abandons a source that stops answering and aborts its request', async () => {
      stubFetch((init) => hang(init));
      const outcome = await readAll({ stallMs: 20 }).catch((error: Error) => error.message);
      expect(outcome).toBe('Preview source stalled');
      expect(requests[0]!.signal?.aborted).toBe(true);
    });

    it('disposes the input after a successful read', async () => {
      let opened: { disposed: boolean } | undefined;
      await readPreviewMedia(
        newUrl(),
        new AbortController().signal,
        limits,
        null,
        async (_, input) => {
          opened = input;
          await input.getPrimaryAudioTrack();
          return null;
        },
      );
      expect(opened?.disposed).toBe(true);
    });
  });
});

describe('previewSourceIdentity', () => {
  it('drops only the token of a Supabase signed URL', () => {
    const base = 'https://db.example/storage/v1/object/sign/library/a.mp4';
    expect(previewSourceIdentity(`${base}?token=a`)).toBe(base);
    expect(previewSourceIdentity(`${base}?token=a&download=x`)).toBe(`${base}?download=x`);
  });

  it('leaves every other URL alone', () => {
    for (const url of [
      'https://cdn.example/a.mp4?token=a',
      'https://cdn.example/a.mp4?generation=2',
      'blob:https://app.example/1',
      'data:audio/wav;base64,AA==',
    ])
      expect(previewSourceIdentity(url)).toBe(url);
  });
});
