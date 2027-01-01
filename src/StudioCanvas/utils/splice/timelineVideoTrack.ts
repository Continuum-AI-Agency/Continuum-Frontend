import { createSimdI420 } from './i420Simd';
import { type FrameConverter, startWorkerI420 } from './i420Worker';
import {
  createConverter,
  type I420Layout,
  i420Layout,
  LIMITED_BT709,
  ON_CPU,
  simdWeights,
  tableConverter,
  timelineVideoEncoding,
} from './timelineVideoSource';

type MediabunnyModule = typeof import('mediabunny');
type VideoEncodingConfig = import('mediabunny').VideoEncodingConfig;

/** Where the compositor puts the picture it just drew; the canvas may be drawn on again after. */
export type FrameSink = Pick<import('mediabunny').CanvasSource, 'add'>;

export type TimelineVideoTrack = {
  /** Hand to `output.addVideoTrack`. */
  track: import('mediabunny').VideoSource;
  /** `flush` waits for the frames still on their way: call it before finalizing the output. */
  frames: FrameSink & { flush: () => Promise<void> };
  /** `'limited-bt709'` when frames reach the encoder as limited-range I420; `'rgb'` when they
   *  reach it as the canvas (the browser picks the range), with the reason. */
  path: 'limited-bt709' | 'rgb';
  reason?: string;
  dispose: () => void;
};

/** How many frames may still be on their way to the encoder while the next one is drawn. */
const FRAMES_AHEAD = 2;

/** The same work on this thread, for a page that cannot start the worker. */
function convertHere(layout: I420Layout): FrameConverter {
  const own = createSimdI420(layout, simdWeights) ?? tableConverter(layout);
  const { width, height, planes } = layout;
  const room = new ArrayBuffer(width * height * 4);
  return {
    // One buffer is enough: `convert` is done with it when it returns.
    pixels: () => room,
    convert: async (pixels, order, { timestampUs, durationUs }) => {
      own.pixels.set(new Uint32Array(pixels));
      return new VideoFrame(own.convert(order), {
        format: 'I420',
        codedWidth: width,
        codedHeight: height,
        layout: planes,
        colorSpace: LIMITED_BT709,
        timestamp: timestampUs,
        duration: durationUs,
      });
    },
    dispose: () => undefined,
  };
}

/** The export's frames where WebGL2 is itself software: converted on the CPU, off this thread. */
function cpuTrack(
  mb: MediabunnyModule,
  config: VideoEncodingConfig,
  canvas: OffscreenCanvas,
  layout: I420Layout,
): TimelineVideoTrack {
  const track = new mb.VideoSampleSource(config);
  // Nothing starts before the first frame: a request for one composed picture encodes none.
  let started: Promise<FrameConverter> | undefined;
  let last: Promise<void> = Promise.resolve();
  const waiting: Promise<void>[] = [];
  const settle = async (left: number) => {
    while (waiting.length > left) await waiting.shift();
  };
  return {
    track,
    path: 'limited-bt709',
    frames: {
      async add(timestamp, duration = 0) {
        started ??= startWorkerI420(layout, simdWeights).then((it) => it ?? convertHere(layout));
        const converter = await started;
        const time = {
          timestampUs: Math.trunc(timestamp * 1e6),
          durationUs: Math.trunc(duration * 1e6),
        };
        const pixels = converter.pixels();
        const shot = new VideoFrame(canvas, { timestamp: time.timestampUs });
        // Chrome keeps a canvas frame as BGRA; asking for its own order is a plain copy.
        const order = shot.format === 'BGRA' ? 'BGRA' : 'RGBA';
        try {
          await shot.copyTo(pixels, order === shot.format ? {} : { format: order });
        } finally {
          shot.close();
        }
        const converted = converter.convert(pixels, order, time);
        const before = last;
        last = (async () => {
          const frame = await converted;
          try {
            await before;
            await track.add(new mb.VideoSample(frame, { timestamp, duration }));
          } finally {
            frame.close();
          }
        })();
        // Its error is read when its turn comes; until then it must not count as unhandled.
        last.catch(() => undefined);
        waiting.push(last);
        await settle(FRAMES_AHEAD);
      },
      flush: () => settle(0),
    },
    dispose: () => {
      started?.then((converter) => converter.dispose());
    },
  };
}

/**
 * The export's video track, fed from `canvas`, with its frames in limited-range BT.709 I420 where
 * the browser can: see timelineVideoSource.ts. `dispose` once the export is done.
 */
export function timelineVideoTrack(
  mb: MediabunnyModule,
  config: VideoEncodingConfig,
  canvas: OffscreenCanvas,
  converterFactory: typeof createConverter = createConverter,
): TimelineVideoTrack {
  const { width, height } = canvas;
  const layout = i420Layout(width, height);
  const converter = converterFactory(layout);
  if (converter === ON_CPU) return cpuTrack(mb, config, canvas, layout);
  const encoding = timelineVideoEncoding(mb, config, width, height, () => converter);
  const track = new mb.CanvasSource(canvas, encoding.config);
  return {
    track,
    frames: {
      add: (...frame) => track.add(...frame),
      flush: async () => undefined,
    },
    path: encoding.path,
    ...(encoding.reason ? { reason: encoding.reason } : {}),
    dispose: encoding.dispose,
  };
}