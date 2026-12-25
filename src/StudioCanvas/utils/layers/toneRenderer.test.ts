import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { applyToneTable, toneTable } from './layerTone';
import { asSource, FakeCanvas, fakePhoto, installFakeCanvas } from './testing/fakeCanvas';
import type { ToneGpu } from './toneGpu';
import { createToneRenderer, PREVIEW_MAX_PIXELS, type ToneRequest } from './toneRenderer';

const table = toneTable({ version: 1, exposure: 1 });
const noGpu = async (): Promise<ToneGpu> => {
  throw new Error('no WebGPU here');
};

let restore: () => void;
let warn: ReturnType<typeof spyOn>;
beforeEach(() => {
  restore = installFakeCanvas();
  warn = spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  restore();
  warn.mockRestore();
});

const request = (photo: FakeCanvas, over: Partial<ToneRequest> = {}): ToneRequest => ({
  source: asSource(photo),
  width: photo.width,
  height: photo.height,
  table,
  quality: 'final',
  ...over,
});

const expected = (photo: FakeCanvas) => {
  const bytes = photo.data.slice();
  applyToneTable(bytes, table);
  return bytes;
};
const cpuPixels = () => FakeCanvas.created.reduce((sum, canvas) => sum + canvas.readPixels, 0);

function fakeGpu(over: Partial<ToneGpu> = {}) {
  const calls: string[] = [];
  const gpu: ToneGpu = {
    maxSize: 8192,
    upload: (_source, width, height) => calls.push(`upload ${width}x${height}`),
    draw: async () => {
      calls.push('draw');
      return new FakeCanvas(1, 1) as unknown as ImageBitmap;
    },
    freeSource: () => calls.push('free'),
    dispose: () => calls.push('dispose'),
    ...over,
  };
  return { gpu, calls };
}

describe('with WebGPU', () => {
  test('a slider drag uploads the photo once and never loops over pixels', async () => {
    const { gpu, calls } = fakeGpu();
    const renderer = createToneRenderer(async () => gpu);
    const photo = fakePhoto(40, 30);
    for (let step = 0; step < 20; step += 1) {
      const toned = await renderer.render(request(photo, { quality: 'preview' }));
      expect(toned.exact).toBe(true);
    }
    expect(calls).toEqual(['upload 40x30', ...Array.from({ length: 20 }, () => 'draw')]);
    expect(cpuPixels()).toBe(0);
  });

  test('another photo replaces the resident one, and a release forces a new upload', async () => {
    const { gpu, calls } = fakeGpu();
    const renderer = createToneRenderer(async () => gpu);
    const photo = fakePhoto(4, 4);
    await renderer.render(request(photo));
    await renderer.render(request(fakePhoto(8, 2)));
    renderer.releaseSource();
    await renderer.render(request(photo));
    expect(calls).toEqual([
      'upload 4x4',
      'draw',
      'upload 8x2',
      'draw',
      'free',
      'upload 4x4',
      'draw',
    ]);
  });

  test('a photo larger than the device allows goes to the CPU', async () => {
    const { gpu, calls } = fakeGpu({ maxSize: 8 });
    const photo = fakePhoto(9, 2);
    const toned = await createToneRenderer(async () => gpu).render(request(photo));
    expect((toned.image as unknown as FakeCanvas).data).toEqual(expected(photo));
    expect(calls).toEqual([]);
  });

  test('a lost device falls back at once, is reopened once, then left alone', async () => {
    let opened = 0;
    const renderer = createToneRenderer(async () => {
      opened += 1;
      return fakeGpu({
        draw: async () => {
          throw new Error('device lost');
        },
      }).gpu;
    });
    const photo = fakePhoto(6, 4);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const toned = await renderer.render(request(photo));
      expect((toned.image as unknown as FakeCanvas).data).toEqual(expected(photo));
    }
    expect(opened).toBe(2);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  test('a superseded request is not counted against the device', async () => {
    const superseded = new AbortController();
    superseded.abort();
    let opened = 0;
    let broken = true;
    const { gpu } = fakeGpu({
      upload: () => {
        if (broken) throw new Error('the photo was closed');
      },
    });
    const renderer = createToneRenderer(async () => {
      opened += 1;
      return gpu;
    });
    const photo = fakePhoto(2, 2);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(renderer.render(request(photo, { signal: superseded.signal }))).rejects.toThrow(
        'closed',
      );
    }
    broken = false;
    expect((await renderer.render(request(photo))).exact).toBe(true);
    expect(opened).toBe(1);
  });
});

describe('without WebGPU', () => {
  test('final is every pixel through the table', async () => {
    const photo = fakePhoto(33, 17);
    const toned = await createToneRenderer(noGpu).render(request(photo));
    expect(toned.exact).toBe(true);
    expect((toned.image as unknown as FakeCanvas).data).toEqual(expected(photo));
  });

  test('a small photo is already exact as a preview', async () => {
    const photo = fakePhoto(10, 10);
    const toned = await createToneRenderer(noGpu).render(request(photo, { quality: 'preview' }));
    expect(toned.exact).toBe(true);
  });

  test('a large photo previews within the limit, at full output size', async () => {
    const photo = fakePhoto(2000, 1500);
    const toned = await createToneRenderer(noGpu).render(request(photo, { quality: 'preview' }));
    const image = toned.image as unknown as FakeCanvas;
    expect(toned.exact).toBe(false);
    expect([image.width, image.height]).toEqual([2000, 1500]);
    expect(cpuPixels()).toBeGreaterThan(0);
    expect(cpuPixels()).toBeLessThanOrEqual(PREVIEW_MAX_PIXELS);
  });

  test('final stops between bands once superseded', async () => {
    const photo = fakePhoto(2000, 1500);
    const superseded = new AbortController();
    const pending = createToneRenderer(noGpu).render(request(photo, { signal: superseded.signal }));
    setTimeout(() => superseded.abort(), 0);
    await expect(pending).rejects.toThrow();
    expect(cpuPixels()).toBeLessThan(2000 * 1500);
  });
});
