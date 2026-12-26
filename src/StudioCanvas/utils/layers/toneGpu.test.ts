import { describe, expect, test } from 'bun:test';
import { effect, frame, init, target } from 'vgpu/node';
import { applyToneTable, toneTable } from './layerTone';
import { openToneGpu, TONE_WGSL } from './toneGpu';

/**
 * The shader itself, run on a headless device against the CPU table.
 *
 * Needs a WebGPU adapter. Where the machine has none the comparison is SKIPPED by name, never
 * passed. The browser canvas around it (upload, alpha, snapshot) is not exercised here.
 */
const gpu = await init().catch(() => undefined);

describe('TONE_WGSL', () => {
  test.skipIf(!gpu)('gives the CPU table byte for byte on every opaque value', async () => {
    if (!gpu) return;
    const pixels = new Uint8ClampedArray(256 * 4);
    for (let value = 0; value < 256; value += 1) {
      pixels.set([value, 255 - value, (value * 7) % 256, 255], value * 4);
    }
    const table = toneTable({
      version: 1,
      exposure: 0.7,
      contrast: 0.3,
      highlights: -0.6,
      shadows: 0.4,
    });
    const texture = (width: number, height: number, format: 'r8unorm' | 'rgba8unorm') =>
      gpu.device.createTexture({
        size: [width, height],
        format,
        usage: ['copy_dst', 'texture_binding'],
      });
    const src = texture(16, 16, 'rgba8unorm');
    const lookup = texture(256, 1, 'r8unorm');
    const { queue } = gpu.gpu;
    queue.writeTexture({ texture: src.gpu }, new Uint8Array(pixels), { bytesPerRow: 64 }, [16, 16]);
    queue.writeTexture(
      { texture: lookup.gpu },
      new Uint8Array(table),
      { bytesPerRow: 256 },
      [256, 1],
    );

    const output = target(gpu, { size: [16, 16], format: 'rgba8unorm' });
    const shader = effect(gpu, TONE_WGSL, { set: { src, toneTable: lookup } });
    frame(gpu, (current) => current.pass(output, shader));
    const drawn = await output.read();
    applyToneTable(pixels, table);
    expect([...drawn]).toEqual([...pixels]);
  });
});

test('openToneGpu refuses a browser without WebGPU', async () => {
  await expect(openToneGpu()).rejects.toThrow('WebGPU');
});
