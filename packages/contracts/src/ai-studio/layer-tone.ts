import { z } from 'zod';

const amount = z.number().min(-1).max(1).optional();
export const layerToneSchema = z
  .object({
    version: z.literal(1),
    exposure: z.number().min(-2).max(2).optional(),
    contrast: amount,
    highlights: amount,
    shadows: amount,
  })
  .strict();
export type LayerTone = z.infer<typeof layerToneSchema>;

/**
 * The tone curve of a photo layer: four values in, one 256-entry table out.
 *
 * The table is the whole definition. The GPU pass, the CPU fallback and any later server
 * renderer read the same bytes, so they cannot disagree about what "+1 exposure" means. It is
 * applied to R, G and B alike and never to alpha.
 *
 * This is a global curve on 8-bit pixels: it does not recover clipped highlights and it is
 * not local tone mapping.
 */

export const LAYER_TONE_KEYS = ['exposure', 'contrast', 'highlights', 'shadows'] as const;
export type LayerToneKey = (typeof LAYER_TONE_KEYS)[number];

export const LAYER_TONE_LIMIT: Readonly<Record<LayerToneKey, number>> = {
  exposure: 2,
  contrast: 1,
  highlights: 1,
  shadows: 1,
};

export const TONE_TABLE_SIZE = 256;

/**
 * How far highlights and shadows bend the curve. Below 1 on purpose: at 1 the slope reaches
 * zero at the end of the range, and past it the curve turns back and inverts tones.
 */
const REGION_STRENGTH = 0.9;

const decodeSrgb = (value: number): number =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;

const encodeSrgb = (value: number): number =>
  value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;

/** Exposure, shadows, highlights, contrast, in that order. Each step alone never decreases. */
export function toneTable(tone: LayerTone): Uint8ClampedArray {
  const { exposure = 0, contrast = 0, highlights = 0, shadows = 0 } = tone;
  const gain = 2 ** exposure;
  const table = new Uint8ClampedArray(TONE_TABLE_SIZE);
  for (let index = 0; index < TONE_TABLE_SIZE; index += 1) {
    let value = index / 255;
    if (exposure) value = encodeSrgb(Math.min(1, decodeSrgb(value) * gain));
    if (shadows) value += REGION_STRENGTH * shadows * value * (1 - value) ** 2;
    if (highlights) value += REGION_STRENGTH * highlights * value ** 2 * (1 - value);
    if (contrast > 0) value += (value ** 2 * (3 - 2 * value) - value) * contrast;
    else if (contrast < 0) value = 0.5 + (value - 0.5) * (1 + 0.5 * contrast);
    table[index] = Math.round(value * 255);
  }
  return table;
}

/** Apply the table to straight-alpha RGBA bytes, in place. */
export function applyToneTable(rgba: Uint8ClampedArray, table: Uint8ClampedArray): void {
  for (let index = 0; index < rgba.length; index += 4) {
    rgba[index] = table[rgba[index]];
    rgba[index + 1] = table[rgba[index + 1]];
    rgba[index + 2] = table[rgba[index + 2]];
  }
}
