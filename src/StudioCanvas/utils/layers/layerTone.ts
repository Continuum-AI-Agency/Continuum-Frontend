import {
  LAYER_TONE_KEYS,
  LAYER_TONE_LIMIT,
  type LayerToneKey,
  layerToneSchema,
} from '@continuum/contracts';
import type { LayerEditorLayer, LayerTone } from '../../types';

export {
  applyToneTable,
  LAYER_TONE_KEYS,
  LAYER_TONE_LIMIT,
  type LayerToneKey,
  TONE_TABLE_SIZE,
  toneTable,
} from '@continuum/contracts';

/** True when the layer carries tone, including one this build cannot read. */
export const hasLayerTone = (layer: Pick<LayerEditorLayer, 'tone'>): boolean =>
  layer.tone !== undefined && layer.tone !== null;

export const isLayerToneReadable = (layer: Pick<LayerEditorLayer, 'tone'>): boolean =>
  !hasLayerTone(layer) || layerToneSchema.safeParse(layer.tone).success;

/**
 * The layer's tone, or undefined for an untouched photo.
 *
 * Throws on a stored value this build does not understand. Drawing the photo without it would
 * look like a finished picture that is quietly the wrong one.
 */
export function readLayerTone(layer: Pick<LayerEditorLayer, 'tone'>): LayerTone | undefined {
  if (!hasLayerTone(layer)) return undefined;
  if (!isLayerToneReadable(layer)) {
    throw new Error('This layer has a tone setting this editor cannot read. Reset its tone.');
  }
  const tone = layer.tone as LayerTone;
  return LAYER_TONE_KEYS.some((key) => tone[key]) ? tone : undefined;
}

/** One value changed. Zero removes it, and removing the last one removes the tone. */
export function withToneValue(
  tone: LayerTone | undefined,
  key: LayerToneKey,
  value: number,
): LayerTone | undefined {
  const limit = LAYER_TONE_LIMIT[key];
  const clamped = Number.isFinite(value) ? Math.min(limit, Math.max(-limit, value)) : 0;
  const next: LayerTone = { version: 1 };
  for (const name of LAYER_TONE_KEYS) {
    const kept = name === key ? clamped : tone?.[name];
    if (kept) next[name] = kept;
  }
  return LAYER_TONE_KEYS.some((name) => next[name]) ? next : undefined;
}
