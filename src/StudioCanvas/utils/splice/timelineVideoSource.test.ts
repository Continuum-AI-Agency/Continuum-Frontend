// The GPU half of the limited-range export needs WebGL2 and WebCodecs, which bun has not; it is
// proven in Chrome by `studio:timeline:parity:e2e:bench` and the organic V2 reel bench (tier B).
// Here: the colour maths the shader embeds, the I420 read-back layout WebCodecs validates, and
// the wiring into Mediabunny's per-frame `process` hook, with a stand-in converter.

import { describe, expect, it } from 'bun:test';
import * as mb from 'mediabunny';
import {
  BT709_KB,
  BT709_KR,
  FRAGMENT_SHADER,
  i420Layout,
  LIMITED_BT709,
  limitedBt709,
  rgbToI420,
  timelineVideoEncoding,
} from './timelineVideoSource';

describe('limitedBt709', () => {
  it('maps SDR black and white to studio swing, not 0 and 255', () => {
    expect(limitedBt709(0, 0, 0)).toEqual([16, 128, 128]);
    expect(limitedBt709(255, 255, 255)).toEqual([235, 128, 128]);
    expect(limitedBt709(128, 128, 128)).toEqual([126, 128, 128]);
  });

  it('uses the BT.709 matrix (BT.601 would give red Y 81)', () => {
    expect(limitedBt709(255, 0, 0)).toEqual([63, 102, 240]);
    expect(limitedBt709(0, 255, 0)).toEqual([173, 42, 26]);
    expect(limitedBt709(0, 0, 255)).toEqual([32, 240, 118]);
  });

  it('keeps every code value inside 16-235 / 16-240', () => {
    for (let r = 0; r <= 255; r += 51)
      for (let g = 0; g <= 255; g += 51)
        for (let b = 0; b <= 255; b += 51) {
          const [y, cb, cr] = limitedBt709(r, g, b);
          expect(y).toBeGreaterThanOrEqual(16);
          expect(y).toBeLessThanOrEqual(235);
          for (const c of [cb, cr]) {
            expect(c).toBeGreaterThanOrEqual(16);
            expect(c).toBeLessThanOrEqual(240);
          }
        }
  });

  it('is the expression the GPU shader runs', () => {
    expect(FRAGMENT_SHADER).toContain(`vec3(${BT709_KR}, `);
    expect(FRAGMENT_SHADER).toContain(`, ${BT709_KB})`);
    expect(FRAGMENT_SHADER).toContain('16.0 + 219.0 * dot(');
    expect(FRAGMENT_SHADER).toContain(`CB_SCALE = ${224 / (2 * (1 - BT709_KB))}`);
    expect(FRAGMENT_SHADER).toContain(`CR_SCALE = ${224 / (2 * (1 - BT709_KR))}`);
    // GLSL ES 3.00 reserves these; a shader using them fails to compile in every browser.
    expect(FRAGMENT_SHADER).not.toMatch(/\b(half|packed|input|output|sample|filter)\b/);
  });
});

describe('i420Layout', () => {
  /** WebCodecs refuses a layout whose planes overlap or overrun the buffer. */
  function expectValid(width: number, height: number): void {
    const layout = i420Layout(width, height);
    const rows = [height, height / 2, height / 2];
    const widths = [width, width / 2, width / 2];
    const spans = layout.planes.map((plane, index) => {
      expect(plane.stride).toBeGreaterThanOrEqual(widths[index]);
      expect(plane.stride % 4).toBe(0);
      return [plane.offset, plane.offset + plane.stride * rows[index]] as const;
    });
    for (let a = 0; a < spans.length; a++) {
      expect(spans[a][1]).toBeLessThanOrEqual(layout.byteLength);
      for (let b = a + 1; b < spans.length; b++)
        expect(spans[a][1] <= spans[b][0] || spans[b][1] <= spans[a][0]).toBe(true);
    }
    expect(layout.byteLength).toBe(layout.texelWidth * 4 * layout.texelHeight);
    expect(layout.texelWidth % 2).toBe(0);
  }

  it('is exactly width x height x 1.5 bytes for a 1080x1920 Reel', () => {
    const layout = i420Layout(1080, 1920);
    expect(layout.byteLength).toBe(1080 * 1920 * 1.5);
    expect(layout.texelWidth).toBe(270);
    expect(layout.texelHeight).toBe(2880);
    expect(layout.planes).toEqual([
      { offset: 0, stride: 1080 },
      { offset: 1080 * 1920, stride: 540 },
      { offset: 1080 * 1920 + 540 * 960, stride: 540 },
    ]);
    expectValid(1080, 1920);
  });

  it('pads widths off the 8-pixel grid and odd chroma heights without overlap', () => {
    for (const [width, height] of [
      [1920, 1080],
      [1084, 1922],
      [2, 2],
      [642, 362],
      [2160, 3840],
    ])
      expectValid(width, height);
  });

  it('refuses dimensions I420 cannot carry', () => {
    expect(() => i420Layout(1081, 1920)).toThrow(/even/);
    expect(() => i420Layout(0, 2)).toThrow(/at least 2/);
  });
});

describe('rgbToI420', () => {
  /** What the shader is asked for: each pixel's Y, and Cb/Cr of each 2x2 block's mean colour. */
  function expected(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
    const layout = i420Layout(width, height);
    const [y, u, v] = layout.planes;
    const out = new Uint8Array(layout.byteLength);
    const at = (x: number, row: number) => rgba.subarray((row * width + x) * 4);
    for (let row = 0; row < height; row++)
      for (let x = 0; x < width; x++) {
        const [r, g, b] = at(x, row);
        out[y.offset + row * y.stride + x] = limitedBt709(r, g, b)[0];
      }
    for (let row = 0; row < height; row += 2)
      for (let x = 0; x < width; x += 2) {
        const mean = [0, 1, 2].map(
          (c) =>
            (at(x, row)[c] + at(x + 1, row)[c] + at(x, row + 1)[c] + at(x + 1, row + 1)[c]) / 4,
        );
        const [, cb, cr] = limitedBt709(mean[0], mean[1], mean[2]);
        out[u.offset + (row / 2) * u.stride + x / 2] = cb;
        out[v.offset + (row / 2) * v.stride + x / 2] = cr;
      }
    return out;
  }

  it('is the reference colour maths for every pixel and block, in the read-back layout', () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return (seed >> 8) & 255;
    };
    // Off the 8-pixel grid too, where the planes carry padding.
    for (const [width, height] of [
      [256, 128],
      [642, 6],
      [2, 2],
    ]) {
      const rgba = Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) =>
        i % 4 === 3 ? 255 : next(),
      );
      const layout = i420Layout(width, height);
      const out = new Uint8Array(layout.byteLength);
      rgbToI420(new Uint32Array(rgba.buffer), 'RGBA', layout, out);
      expect(out).toEqual(expected(rgba, width, height));

      const bgra = rgba.slice();
      for (let i = 0; i < bgra.length; i += 4) [bgra[i], bgra[i + 2]] = [rgba[i + 2], rgba[i]];
      const swapped = new Uint8Array(layout.byteLength);
      rgbToI420(new Uint32Array(bgra.buffer), 'BGRA', layout, swapped);
      expect(swapped).toEqual(out);
    }
  });

  it('maps black, white and the primaries as the reference does', () => {
    const layout = i420Layout(2, 2);
    for (const [r, g, b] of [
      [0, 0, 0],
      [255, 255, 255],
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
    ]) {
      const out = new Uint8Array(layout.byteLength);
      rgbToI420(
        new Uint32Array(4).fill(((255 << 24) | (b << 16) | (g << 8) | r) >>> 0),
        'RGBA',
        layout,
        out,
      );
      const [y, cb, cr] = limitedBt709(r, g, b);
      expect(layout.planes.map((plane) => out[plane.offset])).toEqual([y, cb, cr]);
    }
  });
});

describe('timelineVideoEncoding', () => {
  const base = { codec: 'avc' as const, bitrate: 6_000_000 };

  it('keeps the canvas (RGB) path, unchanged, when no converter can be made', () => {
    const encoding = timelineVideoEncoding(mb, base, 1080, 1920, () => 'WebGL2 is unavailable');
    expect(encoding.path).toBe('rgb');
    expect(encoding.reason).toBe('WebGL2 is unavailable');
    expect(encoding.config).toBe(base);
  });

  it('hands the encoder each frame as limited-range BT.709 I420 at its own time', async () => {
    const width = 4;
    const height = 2;
    const layout = i420Layout(width, height);
    const bytes = new Uint8Array(layout.byteLength).fill(16);
    const seen: unknown[] = [];
    let disposed = 0;
    const encoding = timelineVideoEncoding(mb, base, width, height, () => ({
      convert: (source) => {
        seen.push(source);
        return bytes;
      },
      dispose: () => {
        disposed += 1;
      },
    }));
    expect(encoding.path).toBe('limited-bt709');
    expect(encoding.config.codec).toBe('avc');
    expect(encoding.config.bitrate).toBe(6_000_000);

    const rgba = new Uint8Array(width * height * 4).fill(255);
    const frame = new mb.VideoSample(rgba, {
      format: 'RGBA',
      codedWidth: width,
      codedHeight: height,
      timestamp: 1.5,
      duration: 1 / 30,
    });
    const process = encoding.config.transform?.process;
    if (!process) throw new Error('expected a process hook');
    const converted = (await process(frame)) as mb.VideoSample;
    try {
      expect(seen).toHaveLength(1);
      expect(converted.format).toBe('I420');
      expect(converted.codedWidth).toBe(width);
      expect(converted.codedHeight).toBe(height);
      expect(converted.timestamp).toBe(1.5);
      expect(converted.duration).toBeCloseTo(1 / 30, 12);
      expect(converted.colorSpace.toJSON()).toEqual(LIMITED_BT709);
      expect(LIMITED_BT709.fullRange).toBe(false);
      // The read-back buffer is reused per frame: the sample must hold its own copy.
      bytes.fill(99);
      const copy = new Uint8Array(converted.allocationSize());
      await converted.copyTo(copy);
      expect(copy[0]).toBe(16);
    } finally {
      converted.close();
      frame.close();
    }
    encoding.dispose();
    expect(disposed).toBe(1);
  });

  it('refuses a frame that is not the export size rather than encode it misaligned', async () => {
    const encoding = timelineVideoEncoding(mb, base, 4, 2, () => ({
      convert: () => new Uint8Array(0),
      dispose: () => undefined,
    }));
    const frame = new mb.VideoSample(new Uint8Array(8 * 2 * 4), {
      format: 'RGBA',
      codedWidth: 8,
      codedHeight: 2,
      timestamp: 0,
    });
    try {
      await expect(async () => encoding.config.transform?.process?.(frame)).toThrow(/8x2/);
    } finally {
      frame.close();
    }
  });
});
