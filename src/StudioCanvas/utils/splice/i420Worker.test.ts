import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import * as mb from 'mediabunny';
import { startWorkerI420 } from './i420Worker';
import { i420Layout, ON_CPU, simdWeights, tableConverter } from './timelineVideoSource';
import { timelineVideoTrack } from './timelineVideoTrack';

// bun has no VideoFrame and no wasm-ready worker of this shape, so the worker's own text runs here
// behind the same messages. Real Chrome runs it in the Render benches.

const layout = i420Layout(16, 4);
type Message = { data: unknown };
let blobs: Blob[] = [];
let terminated = 0;
let refuse: 'start' | 'load' | undefined;
/** Frames open now, of each kind. */
const open = { canvas: 0, converted: 0 };

class FakeFrame {
  readonly format: string;
  readonly timestamp: number;
  readonly duration: number;
  readonly bytes: Uint8Array;
  readonly displayWidth = 16;
  readonly displayHeight = 4;
  readonly codedWidth = 16;
  readonly codedHeight = 4;
  readonly colorSpace: unknown;
  private closed = false;
  constructor(
    source: { seed: number } | Uint8Array,
    init: { format?: string; timestamp: number; duration?: number; colorSpace?: unknown },
  ) {
    this.format = init.format ?? 'BGRA';
    this.timestamp = init.timestamp;
    this.duration = init.duration ?? 0;
    this.colorSpace = init.colorSpace ?? {};
    this.bytes = source instanceof Uint8Array ? source.slice() : bytesOf(source.seed);
    open[this.kind] += 1;
  }
  private get kind() {
    return this.format === 'I420' ? 'converted' : 'canvas';
  }
  async copyTo(target: ArrayBuffer) {
    await Bun.sleep(1);
    new Uint8Array(target).set(this.bytes);
  }
  close() {
    if (!this.closed) open[this.kind] -= 1;
    this.closed = true;
  }
}

class InlineWorker {
  onmessage?: (event: Message) => void;
  onerror?: (event: { message: string }) => void;
  private run: Promise<(event: Message) => void>;
  constructor() {
    if (refuse === 'start') throw new Error('blocked by the Content Security Policy');
    if (refuse === 'load') setTimeout(() => this.onerror?.({ message: '' }), 1);
    this.run = blobs[0].text().then((source) =>
      new Function('postMessage', `var onmessage; ${source}; return (event) => onmessage(event);`)(
        (data: unknown) => this.onmessage?.({ data }),
      ),
    );
  }
  postMessage(data: unknown) {
    if (!refuse) this.run.then((receive) => receive({ data }));
  }
  terminate() {
    terminated += 1;
  }
}

const pixelsOf = (seed: number) =>
  Uint32Array.from({ length: 64 }, (_, i) => Math.imul(i + 1, seed) >>> 0);
const bytesOf = (seed: number) => new Uint8Array(pixelsOf(seed).buffer);

/** How far a converted frame is from the TypeScript tables' picture of the same pixels. */
function worstError(frame: { bytes: Uint8Array }, seed: number, order: 'RGBA' | 'BGRA' = 'BGRA') {
  const table = tableConverter(layout);
  table.pixels.set(pixelsOf(seed));
  const want = table.convert(order);
  expect(frame.bytes).toHaveLength(want.length);
  return Math.max(...frame.bytes.map((byte, i) => Math.abs(byte - want[i])));
}

const real = {
  Worker: globalThis.Worker,
  VideoFrame: globalThis.VideoFrame,
  create: URL.createObjectURL,
};
beforeEach(() => {
  blobs = [];
  terminated = 0;
  refuse = undefined;
  open.canvas = 0;
  open.converted = 0;
  globalThis.Worker = InlineWorker as unknown as typeof Worker;
  globalThis.VideoFrame = FakeFrame as unknown as typeof VideoFrame;
  URL.createObjectURL = (blob) => {
    blobs.push(blob as Blob);
    return real.create(blob as Blob);
  };
});
afterEach(() => {
  globalThis.Worker = real.Worker;
  globalThis.VideoFrame = real.VideoFrame;
  URL.createObjectURL = real.create;
});

describe('startWorkerI420', () => {
  const at = (timestampUs: number) => ({ timestampUs, durationUs: 10 });
  const send = (seed: number) => bytesOf(seed).buffer;

  it('gives pixels sent together their own frames, in order, and the buffers back', async () => {
    const worker = await startWorkerI420(layout, simdWeights);
    if (!worker) throw new Error('expected a worker');
    const seeds = [2654435764, 40503, 77777];
    const sent = seeds.map(send);
    const frames = (await Promise.all(
      sent.map((pixels, i) => worker.convert(pixels, i === 2 ? 'RGBA' : 'BGRA', at(i * 10))),
    )) as unknown as FakeFrame[];
    expect(frames.map((frame) => [frame.format, frame.timestamp, frame.duration])).toEqual([
      ['I420', 0, 10],
      ['I420', 10, 10],
      ['I420', 20, 10],
    ]);
    expect(worstError(frames[0], seeds[0])).toBeLessThanOrEqual(1);
    expect(worstError(frames[1], seeds[1])).toBeLessThanOrEqual(1);
    expect(worstError(frames[2], seeds[2], 'RGBA')).toBeLessThanOrEqual(1);
    expect(sent).toContain(worker.pixels());
    worker.dispose();
    expect(terminated).toBe(1);
  });

  it('leaves no frame waiting once the export ends', async () => {
    const worker = await startWorkerI420(layout, simdWeights);
    const waiting = worker?.convert(send(4), 'BGRA', at(0));
    worker?.dispose();
    await expect(waiting).rejects.toThrow('The export ended.');
    await expect(worker?.convert(send(4), 'BGRA', at(0))).rejects.toThrow('The export ended.');
  });

  it('answers null where the page cannot start it, or for widths the module does not take', async () => {
    refuse = 'start';
    expect(await startWorkerI420(layout, simdWeights)).toBeNull();
    refuse = 'load';
    expect(await startWorkerI420(layout, simdWeights)).toBeNull();
    refuse = undefined;
    expect(await startWorkerI420(i420Layout(642, 6), simdWeights)).toBeNull();
  });
});

describe('timelineVideoTrack on the CPU', () => {
  type Added = { seconds: number; frame: FakeFrame };
  function setUp(encode: (index: number) => Promise<void> = async () => undefined) {
    const added: Added[] = [];
    class VideoSampleSource {
      async add(sample: { timestamp: number; frame: FakeFrame }) {
        await encode(added.length);
        added.push({ seconds: sample.timestamp, frame: sample.frame });
      }
    }
    class VideoSample {
      timestamp: number;
      constructor(
        readonly frame: FakeFrame,
        init: { timestamp: number },
      ) {
        this.timestamp = init.timestamp;
      }
    }
    const canvas = { width: 16, height: 4, seed: 0 };
    const video = timelineVideoTrack(
      { ...mb, VideoSampleSource, VideoSample } as unknown as typeof mb,
      { codec: 'avc', bitrate: 1 },
      canvas as unknown as OffscreenCanvas,
      () => ON_CPU,
    );
    const draw = async (count: number) => {
      for (let i = 0; i < count; i += 1) {
        canvas.seed = 1000 + i * 77;
        await video.frames.add(i / 10, 0.1);
        // Chrome copies the canvas before the next draw while a frame of it is open.
        expect(open.canvas).toBe(0);
      }
      await video.frames.flush();
    };
    return { video, draw, added };
  }

  for (const [where, refused] of [
    ['in the worker', undefined],
    ['on this thread when the page cannot start one', 'start'],
  ] as const)
    it(`encodes every frame once, in order, with its own picture, ${where}`, async () => {
      refuse = refused;
      const { video, draw, added } = setUp((index) => Bun.sleep(index % 3));
      await draw(8);
      expect(added.map(({ seconds }) => seconds)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]);
      for (const [i, { frame }] of added.entries())
        expect(worstError(frame, 1000 + i * 77)).toBeLessThanOrEqual(1);
      expect(open.converted).toBe(0);
      video.dispose();
    });

  it('draws at most two frames ahead of a slow encoder', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { video, added } = setUp(() => held);
    await video.frames.add(0, 0.1);
    await video.frames.add(0.1, 0.1);
    let third = false;
    const adding = video.frames.add(0.2, 0.1).then(() => {
      third = true;
    });
    await Bun.sleep(20);
    expect(third).toBe(false);
    release();
    await adding;
    await video.frames.flush();
    expect(added).toHaveLength(3);
  });

  it('stops at the first frame the encoder refuses, and closes the rest', async () => {
    const { draw, added } = setUp(async (index) => {
      if (index === 2) throw new Error('the encoder stopped');
    });
    await expect(draw(8)).rejects.toThrow('the encoder stopped');
    await Bun.sleep(20);
    expect(added).toHaveLength(2);
    expect(open).toEqual({ canvas: 0, converted: 0 });
  });

  it('starts no worker until a frame is added', () => {
    setUp().video.dispose();
    expect(blobs).toHaveLength(0);
  });
});
