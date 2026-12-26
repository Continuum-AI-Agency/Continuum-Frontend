import { describe, expect, test } from 'bun:test';
import type { LayerTone } from '../../types';
import {
  applyToneTable,
  hasLayerTone,
  isLayerToneReadable,
  readLayerTone,
  toneTable,
  withToneValue,
} from './layerTone';

const tone = (values: Omit<LayerTone, 'version'>): LayerTone => ({ version: 1, ...values });
const at = (values: Omit<LayerTone, 'version'>) => {
  const table = toneTable(tone(values));
  return [0, 64, 128, 192, 255].map((index) => table[index]);
};

describe('toneTable', () => {
  test('is the identity when nothing is set', () => {
    expect([...toneTable({ version: 1 })]).toEqual(Array.from({ length: 256 }, (_, i) => i));
  });

  // Stored documents depend on these numbers. A later contract or server port has to match them.
  test('keeps its published values', () => {
    expect(at({ exposure: 1 })).toEqual([0, 90, 176, 255, 255]);
    expect(at({ exposure: -1 })).toEqual([0, 44, 92, 140, 188]);
    expect(at({ contrast: 0.5 })).toEqual([0, 52, 128, 204, 255]);
    expect(at({ contrast: -0.5 })).toEqual([32, 80, 128, 176, 223]);
    expect(at({ highlights: -1 })).toEqual([0, 53, 99, 160, 255]);
    expect(at({ shadows: 1 })).toEqual([0, 96, 157, 203, 255]);
    expect(at({ exposure: 0.5, contrast: 0.25, highlights: -0.5, shadows: 0.5 })).toEqual([
      0, 78, 147, 221, 255,
    ]);
  });

  test('never turns back, at any combination', () => {
    const steps = [-1, -0.5, 0, 0.5, 1];
    for (const e of steps)
      for (const contrast of steps)
        for (const highlights of steps)
          for (const shadows of steps) {
            const table = toneTable(tone({ exposure: e * 2, contrast, highlights, shadows }));
            for (let i = 1; i < 256; i += 1) {
              if (table[i] < table[i - 1]) {
                throw new Error(
                  `falls at ${i}: ${JSON.stringify({ e, contrast, highlights, shadows })}`,
                );
              }
            }
          }
  });
});

test('applyToneTable maps colour and leaves alpha alone', () => {
  const pixels = new Uint8ClampedArray([64, 128, 192, 7, 0, 255, 64, 0]);
  applyToneTable(pixels, toneTable(tone({ exposure: 1 })));
  expect([...pixels]).toEqual([90, 176, 255, 7, 0, 255, 90, 0]);
});

describe('withToneValue', () => {
  test('sets one value and keeps the others', () => {
    expect(withToneValue(tone({ shadows: 0.2 }), 'exposure', 1)).toEqual(
      tone({ exposure: 1, shadows: 0.2 }),
    );
  });

  test('drops a zero, and the whole tone with the last one', () => {
    expect(withToneValue(tone({ exposure: 1, shadows: 0.2 }), 'exposure', 0)).toEqual(
      tone({ shadows: 0.2 }),
    );
    expect(withToneValue(tone({ exposure: 1 }), 'exposure', 0)).toBeUndefined();
  });

  test('clamps to the range and refuses NaN', () => {
    expect(withToneValue(undefined, 'exposure', 9)).toEqual(tone({ exposure: 2 }));
    expect(withToneValue(undefined, 'shadows', -9)).toEqual(tone({ shadows: -1 }));
    expect(withToneValue(undefined, 'shadows', Number.NaN)).toBeUndefined();
  });

  test('does not touch the tone it was given: undo still holds it', () => {
    const before = Object.freeze(tone({ exposure: 1 }));
    withToneValue(before, 'exposure', 2);
    expect(before.exposure).toBe(1);
  });
});

describe('readLayerTone', () => {
  test('an untouched layer has none', () => {
    expect(readLayerTone({})).toBeUndefined();
    expect(hasLayerTone({})).toBe(false);
    expect(readLayerTone({ tone: { version: 1 } })).toBeUndefined();
  });

  test('refuses what it cannot read instead of ignoring it', () => {
    const unreadable = [
      { version: 2, exposure: 1 },
      { version: 1, exposure: Number.NaN },
      { version: 1, exposure: 3 },
      { version: 1, exposure: '1' },
      { version: 1, clarity: 1 },
    ];
    for (const stored of unreadable) {
      const layer = { tone: stored as unknown as LayerTone };
      expect(isLayerToneReadable(layer)).toBe(false);
      expect(hasLayerTone(layer)).toBe(true);
      expect(() => readLayerTone(layer)).toThrow('Reset its tone');
    }
  });
});
