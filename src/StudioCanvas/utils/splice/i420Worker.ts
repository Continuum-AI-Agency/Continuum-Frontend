import { I420_SIMD_WASM_BASE64 } from './i420SimdWasm';
import { type I420Layout, LIMITED_BT709 } from './timelineVideoSource';

export type PixelOrder = 'RGBA' | 'BGRA';
export type FrameTime = { timestampUs: number; durationUs: number };

/** Turns a canvas's pixels into the limited-range BT.709 frame the encoder takes. */
export type FrameConverter = {
  /** Room for one frame's pixels, four bytes each; `convert` takes it over. */
  pixels: () => ArrayBuffer;
  /** Frames sent together come back in the order sent. The caller closes them. */
  convert: (pixels: ArrayBuffer, order: PixelOrder, time: FrameTime) => Promise<VideoFrame>;
  dispose: () => void;
};

/** Runs in the worker as text, so it needs no file of its own to be served. */
const WORKER_SOURCE = `
let setup;
onmessage = ({ data }) => {
  const { id } = data;
  try {
    if (data.setup) {
      setup = data.setup;
      const code = Uint8Array.from(atob(setup.wasm), (char) => char.charCodeAt(0));
      const memory = new WebAssembly.Memory({ initial: Math.ceil(setup.end / 65536) });
      const instance = new WebAssembly.Instance(new WebAssembly.Module(code), { env: { memory } });
      setup.convert = instance.exports.convert;
      setup.memory = memory.buffer;
      return postMessage({ id });
    }
    const { width, height, base, input, out, planes, weights, colorSpace, memory } = setup;
    new Uint8Array(memory, input, width * height * 4).set(new Uint8Array(data.pixels));
    new Int32Array(memory, base, 9).set(weights[data.order]);
    const [y, u, v] = planes.map((plane) => out + plane.offset);
    setup.convert(input, width, height, base, y, u, v, planes[0].stride);
    const frame = new VideoFrame(new Uint8Array(memory, out, setup.end - out), {
      format: 'I420', codedWidth: width, codedHeight: height, layout: planes, colorSpace,
      timestamp: data.timestampUs, duration: data.durationUs,
    });
    postMessage({ id, frame, pixels: data.pixels }, [frame, data.pixels]);
  } catch (error) {
    postMessage({ id, error: String((error && error.message) || error) });
  }
};
`;

type Reply = { id: number; frame?: VideoFrame; pixels?: ArrayBuffer; error?: string };

/**
 * i420Simd.rs on a thread of its own, so the next frame is drawn while this one is converted. It is
 * sent plain pixels, not the canvas's `VideoFrame`: Chrome copies the whole canvas before the next
 * draw for as long as a frame of it is open. Null where the page cannot start it.
 */
export async function startWorkerI420(
  layout: I420Layout,
  weightsOf: (order: PixelOrder) => Int32Array,
): Promise<FrameConverter | null> {
  const { width, height, byteLength, planes } = layout;
  if (width % 8 !== 0 || typeof Worker === 'undefined') return null;
  const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
  const waiting = new Map<
    number,
    { resolve: (reply: Reply) => void; reject: (error: Error) => void }
  >();
  const spare: ArrayBuffer[] = [];
  let worker: Worker | undefined;
  let stopped: Error | undefined;
  const stop = (error: Error) => {
    stopped ??= error;
    worker?.terminate();
    for (const { reject } of waiting.values()) reject(stopped);
    waiting.clear();
  };
  let nextId = 0;
  const ask = (message: object, transfer: Transferable[]) =>
    new Promise<Reply>((resolve, reject) => {
      if (stopped || !worker) return reject(stopped ?? new Error('The worker did not start.'));
      const id = nextId;
      nextId += 1;
      waiting.set(id, { resolve, reject });
      worker.postMessage({ ...message, id }, transfer);
    });
  try {
    worker = new Worker(url);
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const asked = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error !== undefined) asked?.reject(new Error(data.error));
      else if (asked) asked.resolve(data);
      else data.frame?.close();
    };
    worker.onerror = (event) =>
      stop(new Error(`The colour worker stopped: ${event.message || 'it could not load'}`));
    // The module keeps its stack in the first page; the weights, the pixels and the result follow.
    const base = 65_536;
    const input = base + 64;
    const out = input + width * height * 4;
    const setup = {
      wasm: I420_SIMD_WASM_BASE64,
      width,
      height,
      planes,
      weights: { RGBA: weightsOf('RGBA'), BGRA: weightsOf('BGRA') },
      colorSpace: LIMITED_BT709,
      base,
      input,
      out,
      end: out + byteLength,
    };
    await ask({ setup }, []);
  } catch {
    stop(new Error('The colour worker did not start.'));
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
  return {
    pixels: () => spare.pop() ?? new ArrayBuffer(width * height * 4),
    async convert(pixels, order, time) {
      const reply = await ask({ pixels, order, ...time }, [pixels]);
      if (!reply.frame) throw new Error('The colour worker sent no picture back.');
      if (reply.pixels) spare.push(reply.pixels);
      return reply.frame;
    },
    dispose: () => stop(new Error('The export ended.')),
  };
}
