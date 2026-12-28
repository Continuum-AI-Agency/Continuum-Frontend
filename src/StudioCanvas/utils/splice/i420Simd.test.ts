import { afterEach, describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSimdI420 } from './i420Simd';
import { I420_SIMD_SOURCE_SHA256 } from './i420SimdWasm';
import { i420Layout, simdWeights, tableConverter } from './timelineVideoSource';

const ORDERS = ['RGBA', 'BGRA'] as const;

function pair(width: number, height: number) {
  const layout = i420Layout(width, height);
  const simd = createSimdI420(layout, simdWeights);
  if (!simd) throw new Error('This machine should run WebAssembly SIMD.');
  const table = tableConverter(layout);
  return {
    /** At most one level off, and for no more than 0.2% of the bytes. */
    expectClose(fill: (pixels: Uint32Array) => void) {
      for (const { pixels } of [simd, table]) fill(pixels);
      for (const order of ORDERS) {
        const [got, want] = [simd.convert(order), table.convert(order)];
        let differing = 0;
        let worst = 0;
        for (let i = 0; i < want.length; i++) {
          const off = Math.abs(got[i] - want[i]);
          if (off) differing += 1;
          worst = Math.max(worst, off);
        }
        expect(worst).toBeLessThanOrEqual(1);
        expect(differing / want.length).toBeLessThan(0.002);
      }
    },
  };
}

describe('createSimdI420', () => {
  const realWebAssembly = globalThis.WebAssembly;
  afterEach(() => {
    globalThis.WebAssembly = realWebAssembly;
  });

  it('gives the picture the TypeScript tables give, at export sizes', () => {
    for (const [width, height] of [
      [1080, 1920],
      [1920, 1080],
      [8, 2],
    ])
      pair(width, height).expectClose((pixels) => {
        let seed = 9;
        for (let i = 0; i < pixels.length; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          pixels[i] = seed;
        }
      });
  });

  it('gives it for every value each channel can take on its own and at the extremes', () => {
    pair(2048, 6).expectClose((pixels) => {
      for (let i = 0; i < pixels.length; i++) {
        const value = (i >> 1) & 255;
        const channel = (i >> 9) & 3;
        pixels[i] = channel === 3 ? (i & 1 ? 0xffffffff : 0) : (value << (8 * channel)) >>> 0;
      }
    });
  });

  it('leaves every grey without a tint, black at 16 and white at 235', () => {
    const layout = i420Layout(2048, 2);
    const simd = createSimdI420(layout, simdWeights);
    if (!simd) throw new Error('This machine should run WebAssembly SIMD.');
    for (let i = 0; i < simd.pixels.length; i++)
      simd.pixels[i] = (0xff000000 | (((i >> 1) & 255) * 0x010101)) >>> 0;
    const bytes = simd.convert('BGRA');
    const [y, u] = layout.planes;
    expect([bytes[y.offset], bytes[y.offset + 510]]).toEqual([16, 235]);
    expect(new Set(bytes.subarray(u.offset))).toEqual(new Set([128]));
  });

  it('leaves other widths, and pages that may not run WebAssembly, to the tables', () => {
    expect(createSimdI420(i420Layout(642, 6), simdWeights)).toBeNull();
    class Blocked {
      constructor() {
        throw new Error('blocked by the Content Security Policy');
      }
    }
    globalThis.WebAssembly = {
      ...realWebAssembly,
      Memory: realWebAssembly.Memory,
      Module: Blocked,
    } as unknown as typeof WebAssembly;
    expect(createSimdI420(i420Layout(8, 2), simdWeights)).toBeNull();
  });

  it('was compiled from the source beside it (bun run build:i420)', () => {
    const source = readFileSync(join(import.meta.dir, 'i420Simd.rs'));
    expect(createHash('sha256').update(source).digest('hex')).toBe(I420_SIMD_SOURCE_SHA256);
  });
});