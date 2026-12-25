import { TONE_TABLE_SIZE } from './layerTone';

/**
 * The WebGPU half of layer tone, behind an interface of our own.
 *
 * The photo is uploaded once and stays on the GPU. A slider step then writes the 256-byte
 * table and draws; no photo pixel is read or looped over on the CPU.
 */
export interface ToneGpu {
  /** The longest side this device can hold. */
  readonly maxSize: number;
  /** Make `source` the resident photo, replacing the one before it. */
  upload(source: CanvasImageSource, width: number, height: number): void;
  /** The resident photo through `table`. The caller closes the bitmap. */
  draw(table: Uint8ClampedArray): Promise<ImageBitmap>;
  /** Free the resident photo and keep the device. */
  freeSource(): void;
  dispose(): void;
}

/**
 * `textureLoad` at the pixel's own position, never a sampler: a table lookup is only exact on
 * unfiltered bytes. The canvas is premultiplied, so colour is multiplied by alpha on the way out.
 */
export const TONE_WGSL = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var toneTable: texture_2d<f32>;

fn toned(value: f32) -> f32 {
  return textureLoad(toneTable, vec2i(i32(round(value * 255.0)), 0), 0).r;
}

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let color = textureLoad(src, vec2i(position.xy), 0);
  return vec4f(vec3f(toned(color.r), toned(color.g), toned(color.b)) * color.a, color.a);
}
`;

/** Opens a device, or throws when this browser has none. */
export async function openToneGpu(): Promise<ToneGpu> {
  if (typeof OffscreenCanvas === 'undefined' || !globalThis.navigator?.gpu) {
    throw new Error('This browser does not provide WebGPU');
  }
  const api = await import('vgpu');
  const gpu = await api.init({ label: 'continuum.layer-tone' });
  let failure: unknown;
  gpu.onError((error) => {
    failure = error;
  });
  void gpu.gpu.lost.then((info) => {
    failure = new Error(`The graphics device was lost: ${info.message || info.reason}`);
  });

  const table = gpu.device.createTexture({
    size: [TONE_TABLE_SIZE, 1],
    format: 'r8unorm',
    usage: ['copy_dst', 'texture_binding'],
    label: 'continuum.layer-tone.table',
  });
  const shader = api.effect(gpu, TONE_WGSL, {
    label: 'continuum.layer-tone',
    set: { toneTable: table },
  });

  type Resident = {
    input: ReturnType<typeof gpu.device.createTexture>;
    canvas: OffscreenCanvas;
    output: ReturnType<typeof api.surface>;
  };
  let resident: Resident | undefined;

  const freeSource = () => {
    resident?.output.dispose();
    resident?.input.dispose();
    resident = undefined;
  };

  return {
    maxSize: gpu.device.limits.maxTextureDimension2D,
    freeSource,
    upload(source, width, height) {
      freeSource();
      // The copy below moves pixels one to one, so a source of another size is fitted first.
      // Stage and Compose both arrive here with the layer's own size.
      const fitted = new OffscreenCanvas(width, height);
      const context = fitted.getContext('2d');
      if (!context) throw new Error('Could not read the photo for its tone');
      context.imageSmoothingQuality = 'high';
      context.drawImage(source, 0, 0, width, height);

      // New textures for every photo: vgpu keeps a bind group per texture wrapper, so a
      // resized one would go on showing the photo before it.
      const input = gpu.device.createTexture({
        size: [width, height],
        format: 'rgba8unorm',
        // WebGPU requires RENDER_ATTACHMENT on copyExternalImageToTexture destinations.
        usage: ['copy_dst', 'texture_binding', 'render_attachment'],
        label: 'continuum.layer-tone.photo',
      });
      const canvas = new OffscreenCanvas(width, height);
      const output = api.surface(gpu, canvas, {
        autoResize: false,
        size: [width, height],
        format: 'rgba8unorm',
        alphaMode: 'premultiplied',
        label: 'continuum.layer-tone.output',
      });
      resident = { input, canvas, output };
      gpu.gpu.queue.copyExternalImageToTexture(
        { source: fitted },
        { texture: input.gpu, premultipliedAlpha: false },
        [width, height],
      );
      shader.set({ src: input });
    },
    async draw(values) {
      if (!resident) throw new Error('No photo is loaded for its tone');
      const { canvas, output } = resident;
      gpu.gpu.queue.writeTexture(
        { texture: table.gpu },
        new Uint8Array(values),
        { bytesPerRow: TONE_TABLE_SIZE },
        [TONE_TABLE_SIZE, 1],
      );
      api.frame(gpu, (frame) => frame.pass({ target: output, clear: [0, 0, 0, 0] }, shader));
      // Capture this frame before yielding. Presentation can discard the surface while we wait.
      const bitmap = canvas.transferToImageBitmap();
      try {
        await gpu.gpu.queue.onSubmittedWorkDone();
        await gpu.settled();
        if (failure) throw failure;
        return bitmap;
      } catch (error) {
        bitmap.close();
        throw error;
      }
    },
    dispose() {
      freeSource();
      gpu.dispose();
    },
  };
}
