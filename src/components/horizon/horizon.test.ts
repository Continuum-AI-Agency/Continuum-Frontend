import { afterAll, describe, expect, test } from 'bun:test';
import { effect, frame, init, target } from 'vgpu/node';
import { arcAt, layoutHorizon, STRIKE_LIFE, strikeAge } from './horizonModel';
import { createHorizonRenderer, SETTLED } from './horizonRenderer';

describe('layoutHorizon', () => {
  test('puts the rim across the upper stage and its centre below the page', () => {
    const layout = layoutHorizon(1440, 900, 960);
    expect(layout.centerY - layout.rim).toBeCloseTo(297);
    expect(layout.centerY).toBeGreaterThan(900);
  });

  test('a press maps to the point of the rim beneath it', () => {
    const layout = layoutHorizon(1440, 900, 960);
    expect(arcAt(layout, layout.centerX, 100)).toBeCloseTo(0);
    expect(arcAt(layout, layout.centerX + 300, 300)).toBeGreaterThan(0.25);
  });
});

test('a press glows from when it lands until its life is over', () => {
  const strike = { arc: 0.2, at: 10 };
  expect(strikeAge(10)).toBe(-1);
  expect(strikeAge(9.9, strike)).toBe(-1);
  expect(strikeAge(10 + STRIKE_LIFE / 2, strike)).toBeCloseTo(0.5);
  expect(strikeAge(10.01 + STRIKE_LIFE, strike)).toBe(-1);
});

// Needs a WebGPU adapter. Without one the pictures are SKIPPED by name, never passed.
const gpu = await init().catch(() => undefined);
afterAll(() => gpu?.dispose());

const SOFTWARE_GPU_MS = 60_000;

describe('the picture', () => {
  const width = 1200;
  const height = 600;
  const quiet = [40, 440, 400, 580] as const; // left, top, right, bottom

  async function brightness(storm = SETTLED.storm) {
    if (!gpu) throw new Error('no adapter');
    const output = target(gpu, { size: [width, height], format: 'rgba8unorm' });
    const renderer = createHorizonRenderer({ effect, frame, target }, gpu, output);
    renderer.resize(layoutHorizon(width, height, width, [quiet, quiet]));
    renderer.draw({ ...SETTLED, storm });
    const pixels = await output.read();
    return (left: number, top: number, right: number, bottom: number) => {
      let sum = 0;
      for (let y = top; y < bottom; y += 1) {
        for (let x = left; x < right; x += 1) sum += pixels[(y * width + x) * 4 + 1] ?? 0;
      }
      return sum / ((right - left) * (bottom - top));
    };
  }

  test.skipIf(!gpu)(
    'burns along the rim and stays dark behind the copy',
    async () => {
      const at = await brightness();
      expect(at(400, 170, 700, 230)).toBeGreaterThan(60);
      expect(at(...quiet)).toBeLessThan(16);
      // Nothing falls from the rim into the dark below it.
      expect(at(400, 250, 560, 390)).toBeLessThan(14);
    },
    SOFTWARE_GPU_MS,
  );

  test.skipIf(!gpu)(
    'keeps moving',
    async () => {
      const [now, later] = [await brightness(43), await brightness(43.5)];
      expect(now(300, 100, 360, 200)).not.toBeCloseTo(later(300, 100, 360, 200), 1);
    },
    SOFTWARE_GPU_MS,
  );
});
