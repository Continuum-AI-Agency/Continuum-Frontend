// A stand-in for Mediabunny and the canvas globals, so the timeline compositor's own arithmetic
// (which frames, which source seconds, which samples, what closes) runs under bun. It decodes
// nothing: a frame is its source and second, a sample is a known function of its position.

export type FakeSource = {
  name: string;
  durationSec: number;
  audio?: { sampleRate: number; channels: number; chunkFrames?: number };
  /** The step of opening this source that rejects ('track' finds no video track instead). */
  broken?: 'track' | 'dimensions' | 'duration' | 'still';
};

/** One kind of resource: how many are held now, the most held at once, and how many ever were. */
export type Meter = { opened: number; held: number; peak: number };
const meter = (): Meter => ({ opened: 0, held: 0, peak: 0 });
const take = (of: Meter) => {
  of.opened += 1;
  of.held += 1;
  of.peak = Math.max(of.peak, of.held);
  let released = false;
  return () => {
    if (!released) of.held -= 1;
    released = true;
  };
};

export type DrawnLayer = { source: string; sourceSec: number; alpha: number };
export type EncodedFrame = { timestamp: number; duration: number; layers: DrawnLayer[] };

export const sampleValue = (frame: number, channel: number): number =>
  Math.sin(frame * 0.013 + channel) * 0.4;

type FakeImage = { source?: string; sourceSec?: number; layers?: DrawnLayer[] };

export function fakeMediabunny() {
  const sources = new Map<Blob, FakeSource>();
  const log = {
    frames: [] as EncodedFrame[],
    audio: [] as { timestamp: number; left: Float32Array }[],
    requested: [] as { source: string; times: number[] }[],
    /** Source audio frames handed out so far, per source. */
    audioRead: new Map<string, number>(),
    opened: [] as string[],
    disposed: [] as string[],
    readers: { opened: 0, closed: 0 },
    canceled: 0,
    finalized: 0,
    snapshots: [] as DrawnLayer[][],
    /** Source audio frames copied out of decoded samples, first channel only. */
    audioCopied: 0,
  };
  const media = {
    inputs: meter(),
    /** Inputs that have been decoded from, so they hold packets as well as an index. */
    decodedInputs: meter(),
    stills: meter(),
    /** Canvases with an area. */
    surfaces: meter(),
    decoders: meter(),
    decodedSamples: meter(),
    encoderSamples: meter(),
  };
  /** Called as each source or still opens, so a test can cancel at that moment. */
  const hooks: { onOpen?: (name: string) => void; failAudioEncodeAt?: number } = {};

  const openDecoder = (input: Input) => {
    input.decoded ??= take(media.decodedInputs);
    log.readers.opened += 1;
    const release = take(media.decoders);
    return () => {
      log.readers.closed += 1;
      release();
    };
  };

  class FakeCanvas {
    layers: DrawnLayer[] = [];
    private size: [number, number] = [0, 0];
    private release?: () => void;
    constructor(width: number, height: number) {
      this.resize(width, height);
    }
    private resize(width: number, height: number) {
      this.size = [width, height];
      this.layers = [];
      if (width * height > 0) this.release ??= take(media.surfaces);
      else {
        this.release?.();
        this.release = undefined;
      }
    }
    get width() {
      return this.size[0];
    }
    set width(value: number) {
      this.resize(value, this.size[1]);
    }
    get height() {
      return this.size[1];
    }
    set height(value: number) {
      this.resize(this.size[0], value);
    }
    getContext(kind: string) {
      if (kind !== '2d') return null;

      const state: Record<string, unknown> = { globalAlpha: 1 };
      const stack: Record<string, unknown>[] = [];
      const methods: Record<string, (...args: never[]) => unknown> = {
        save: () => stack.push({ ...state }),
        restore: () => Object.assign(state, stack.pop()),
        // Only a fill of the whole frame clears it: that is how a new frame starts.
        fillRect: () => {
          this.layers = [];
        },
        clearRect: () => {
          this.layers = [];
        },
        drawImage: ((image: FakeImage) => {
          const alpha = state.globalAlpha as number;
          if (image.layers) this.layers.push(...image.layers);
          else
            this.layers.push({
              source: image.source ?? '?',
              sourceSec: image.sourceSec ?? 0,
              alpha,
            });
        }) as never,
        measureText: () => ({ width: 1, fontBoundingBoxAscent: 1, fontBoundingBoxDescent: 0 }),
      };
      return new Proxy(state, {
        get: (target, key: string) => methods[key] ?? target[key] ?? (() => undefined),
        set: (target, key: string, value) => {
          target[key] = value;
          return true;
        },
      });
    }
    async convertToBlob() {
      log.snapshots.push(this.layers);
      return new Blob(['png'], { type: 'image/png' });
    }
  }

  class Input {
    source: FakeSource;
    decoded?: () => void;
    private release: () => void;
    constructor(options: { source: { blob: Blob } }) {
      const source = sources.get(options.source.blob);
      if (!source) throw new Error('Unknown fake source');
      this.source = source;
      log.opened.push(source.name);
      this.release = take(media.inputs);
      hooks.onOpen?.(source.name);
    }
    async computeDuration() {
      if (this.source.broken === 'duration') throw new Error('Broken duration');
      return this.source.durationSec;
    }
    async getPrimaryVideoTrack() {
      if (this.source.broken === 'track') return null;
      return {
        input: this,
        getCodedWidth: async () => {
          if (this.source.broken === 'dimensions') throw new Error('Broken dimensions');
          return 64;
        },
        getCodedHeight: async () => 36,
        getFirstTimestamp: async () => 0,
      };
    }
    async getPrimaryAudioTrack() {
      return this.source.audio ? { input: this } : null;
    }
    dispose() {
      this.release();
      this.decoded?.();
      log.disposed.push(this.source.name);
    }
  }

  class CanvasSink {
    private source: FakeSource;
    constructor(private track: { input: Input }) {
      this.source = track.input.source;
    }
    private frame(sourceSec: number) {
      const canvas = { source: this.source.name, sourceSec };
      return { canvas, timestamp: sourceSec, duration: 1 / 30 };
    }
    async getCanvas(time: number) {
      log.requested.push({ source: this.source.name, times: [time] });
      openDecoder(this.track.input)();
      return this.frame(time);
    }
    async *canvasesAtTimestamps(times: Iterable<number>) {
      const wanted = [...times];
      log.requested.push({ source: this.source.name, times: wanted });
      const close = openDecoder(this.track.input);
      try {
        for (const time of wanted) yield this.frame(time);
      } finally {
        close();
      }
    }
    async *canvases(start = 0, end = this.source.durationSec) {
      const close = openDecoder(this.track.input);
      try {
        // Native 30 fps frames, from the one on screen at `start`.
        for (let frame = Math.floor(start * 30 + 1e-6); frame / 30 < end - 1e-9; frame += 1)
          yield this.frame(frame / 30);
      } finally {
        close();
      }
    }
  }

  class AudioSampleSink {
    constructor(private track: { input: Input }) {}
    async *samples(start: number, end: number) {
      const { name, durationSec, audio } = this.track.input.source;
      if (!audio) return;
      const { sampleRate, channels, chunkFrames = 1024 } = audio;
      const total = Math.round(durationSec * sampleRate);
      const firstChunk = Math.max(0, Math.floor((start * sampleRate) / chunkFrames));
      const close = openDecoder(this.track.input);
      try {
        for (let at = firstChunk * chunkFrames; at < total; at += chunkFrames) {
          if (at / sampleRate >= end) return;
          const numberOfFrames = Math.min(chunkFrames, total - at);
          log.audioRead.set(name, at + numberOfFrames);
          yield {
            timestamp: at / sampleRate,
            sampleRate,
            numberOfChannels: channels,
            numberOfFrames,
            copyTo(
              dest: Float32Array,
              options: { planeIndex: number; frameOffset: number; frameCount: number },
            ) {
              if (options.planeIndex === 0) log.audioCopied += options.frameCount;
              for (let i = 0; i < options.frameCount; i += 1)
                dest[i] = sampleValue(at + options.frameOffset + i, options.planeIndex);
            },
            close: take(media.decodedSamples),
          };
        }
      } finally {
        close();
      }
    }
  }

  const mb = {
    ALL_FORMATS: [],
    BlobSource: class {
      constructor(public blob: Blob) {}
    },
    Input,
    CanvasSink,
    AudioSampleSink,
    AudioSample: class {
      close = take(media.encoderSamples);
      constructor(public init: { data: Float32Array; timestamp: number }) {}
    },
    CanvasSource: class {
      constructor(private canvas: FakeCanvas) {}
      async add(timestamp: number, duration: number) {
        log.frames.push({ timestamp, duration, layers: this.canvas.layers });
      }
    },
    AudioSampleSource: class {
      async add(sample: { init: { data: Float32Array; timestamp: number } }) {
        const { data, timestamp } = sample.init;
        if (log.audio.length === hooks.failAudioEncodeAt) throw new Error('Audio encoder failed');
        log.audio.push({ timestamp, left: data.slice(0, data.length / 2) });
      }
    },
    BufferTarget: class {
      buffer = new ArrayBuffer(8);
    },
    WebMOutputFormat: class {},
    Mp4OutputFormat: class {},
    Output: class {
      target: unknown;
      constructor(options: { target: unknown }) {
        this.target = options.target;
      }
      addVideoTrack() {}
      addAudioTrack() {}
      async start() {}
      async finalize() {
        log.finalized += 1;
      }
      async cancel() {
        log.canceled += 1;
      }
      async getMimeType() {
        return 'video/webm';
      }
    },
  };

  const globals = {
    OffscreenCanvas: FakeCanvas,
    createImageBitmap: async (blob: Blob) => {
      const source = sources.get(blob);
      if (source?.broken === 'still') throw new Error('Broken still');
      const close = take(media.stills);
      hooks.onOpen?.(source?.name ?? 'still');
      return { source: source?.name ?? 'still', width: 64, height: 36, close };
    },
  };
  const before = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Reflect.get(globalThis, key)]),
  );

  return {
    mb: mb as unknown as typeof import('mediabunny'),
    log,
    media,
    hooks,
    addSource(source: FakeSource): Blob {
      const blob = new Blob([source.name]);
      sources.set(blob, source);
      return blob;
    },
    install: () => Object.assign(globalThis, globals),
    restore() {
      for (const [key, value] of Object.entries(before))
        if (value === undefined) Reflect.deleteProperty(globalThis, key);
        else Reflect.set(globalThis, key, value);
    },
  };
}
