import { applyToneTable } from './layerTone';
import type { ToneGpu } from './toneGpu';

/**
 * Puts a tone table on a photo: WebGPU first, a bounded CPU path where there is none.
 *
 * Without a GPU, a full-size photo is too much work to repeat on every slider step. A
 * `preview` therefore runs the table over a copy of at most `PREVIEW_MAX_PIXELS` and says so
 * with `exact: false`; the caller asks for `final` once the slider rests. `final` covers every
 * pixel, a band at a time, and lets the page respond between bands.
 */

export const PREVIEW_MAX_PIXELS = 1_000_000;
const BAND_PIXELS = 1_000_000;
/** After this many failures in a row the device is left alone until the page reloads. */
const MAX_GPU_FAILURES = 2;

export type ToneQuality = 'preview' | 'final';

export interface ToneRequest {
  source: CanvasImageSource;
  width: number;
  height: number;
  table: Uint8ClampedArray;
  quality: ToneQuality;
  /** Stops a `final` CPU pass between bands. A GPU draw is never cut short. */
  signal?: AbortSignal;
}

export interface TonedPhoto {
  /** Always `width` x `height`, whatever size it was computed at. */
  image: ImageBitmap | OffscreenCanvas;
  exact: boolean;
  release: () => void;
}

export interface ToneRenderer {
  render(request: ToneRequest): Promise<TonedPhoto>;
  /** Drop the photo held on the GPU. The next render uploads again. */
  releaseSource(): void;
}

const createReadableCanvas = (width: number, height: number) => {
  if (typeof OffscreenCanvas === 'undefined') {
    throw new Error('Tone needs OffscreenCanvas, which this browser does not have');
  }
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Could not create a canvas for the tone');
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
};

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function renderOnCpu(request: ToneRequest): Promise<TonedPhoto> {
  const { source, width, height, table, quality, signal } = request;
  const scale =
    quality === 'preview' ? Math.min(1, Math.sqrt(PREVIEW_MAX_PIXELS / (width * height))) : 1;
  const workWidth = Math.max(1, Math.floor(width * scale));
  const workHeight = Math.max(1, Math.floor(height * scale));
  const { canvas, context } = createReadableCanvas(workWidth, workHeight);
  context.drawImage(source, 0, 0, workWidth, workHeight);

  const bandHeight = Math.max(1, Math.floor(BAND_PIXELS / workWidth));
  for (let top = 0; top < workHeight; top += bandHeight) {
    if (top > 0) await nextTask();
    signal?.throwIfAborted();
    const rows = Math.min(bandHeight, workHeight - top);
    const band = context.getImageData(0, top, workWidth, rows);
    applyToneTable(band.data, table);
    context.putImageData(band, 0, top);
  }
  if (workWidth === width && workHeight === height) {
    return { image: canvas, exact: true, release: () => undefined };
  }
  const full = createReadableCanvas(width, height);
  full.context.drawImage(canvas, 0, 0, width, height);
  return { image: full.canvas, exact: false, release: () => undefined };
}

export function createToneRenderer(openGpu: () => Promise<ToneGpu>): ToneRenderer {
  let device: ToneGpu | undefined;
  let failures = 0;
  let resident: { source: CanvasImageSource; width: number; height: number } | undefined;
  let tail: Promise<unknown> = Promise.resolve();

  /** One photo and one table live on the device, so work on it never overlaps. */
  const serialize = <Result>(task: () => Promise<Result>): Promise<Result> => {
    const result = tail.then(task);
    tail = result.catch(() => undefined);
    return result;
  };

  const renderOnGpu = async (request: ToneRequest): Promise<TonedPhoto | undefined> => {
    const { source, width, height, table, signal } = request;
    if (failures >= MAX_GPU_FAILURES) return undefined;
    try {
      device ??= await openGpu();
      if (Math.max(width, height) > device.maxSize) return undefined;
      const loaded =
        resident?.source === source && resident.width === width && resident.height === height;
      if (!loaded) {
        resident = undefined;
        device.upload(source, width, height);
        resident = { source, width, height };
      }
      const image = await device.draw(table);
      failures = 0;
      return { image, exact: true, release: () => image.close() };
    } catch (problem) {
      // A superseded request can hold a photo that has since been closed: not the device's fault.
      if (signal?.aborted) throw problem;
      failures += 1;
      // The CPU path draws the same table, so the picture is still right. Only the reason
      // would be lost.
      console.warn('[layer-tone] WebGPU unavailable, using the CPU', problem);
      device?.dispose();
      device = undefined;
      resident = undefined;
      return undefined;
    }
  };

  return {
    render: (request) =>
      serialize(async () => (await renderOnGpu(request)) ?? (await renderOnCpu(request))),
    releaseSource: () => {
      void serialize(async () => {
        device?.freeSource();
        resident = undefined;
      });
    },
  };
}

export const toneRenderer = createToneRenderer(async () => {
  const { openToneGpu } = await import('./toneGpu');
  return openToneGpu();
});
