'use client';

import { useTranslations as useUiTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { SliderField } from '@/components/ui/slider-field';
import type { LayerEditorLayer } from '../../types';
import {
  hasLayerTone,
  isLayerToneReadable,
  LAYER_TONE_LIMIT,
  type LayerToneKey,
  withToneValue,
} from '../../utils/layers/layerTone';

/** The three relative values are stored -1..1 and shown -100..100, converted only here. */
const PERCENT = 100;

/**
 * Tone of one photo layer. A drag previews and its release settles, so it is one undo step.
 *
 * A tone this build cannot read locks the sliders and leaves Reset, because writing one value
 * would silently throw the rest away.
 */
export function LayerToneControls({
  layer,
  onChange,
  onCommit,
}: {
  layer: LayerEditorLayer;
  onChange: (patch: Partial<LayerEditorLayer>) => void;
  onCommit: (patch: Partial<LayerEditorLayer>) => void;
}) {
  const translateUi = useUiTranslations('studio');
  const readable = isLayerToneReadable(layer);
  const tone = readable ? layer.tone : undefined;
  const disabled = layer.locked || !readable;

  const field = (key: LayerToneKey, label: string, scale: number, step: number) => (
    <SliderField
      key={key}
      label={label}
      value={scale === 1 ? (tone?.[key] ?? 0) : Math.round((tone?.[key] ?? 0) * scale)}
      min={-LAYER_TONE_LIMIT[key] * scale}
      max={LAYER_TONE_LIMIT[key] * scale}
      step={step}
      disabled={disabled}
      onChange={(value) => onChange({ tone: withToneValue(tone, key, value / scale) })}
      onCommit={(value) => onCommit({ tone: withToneValue(tone, key, value / scale) })}
    />
  );

  return (
    <section className="flex flex-col gap-2" data-testid="layer-tone">
      <div className="flex items-center justify-between gap-1">
        <h3 className="text-3xs font-medium uppercase tracking-wide text-muted-foreground">
          {translateUi('layerToneTitle')}
        </h3>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 shrink-0 text-3xs"
          disabled={layer.locked || !hasLayerTone(layer)}
          onClick={() => onCommit({ tone: undefined })}
        >
          {translateUi('reset_daee7606')}
        </Button>
      </div>
      {field('exposure', translateUi('layerToneExposure'), 1, 0.05)}
      {field('contrast', translateUi('contrast_08795ba0'), PERCENT, 1)}
      {field('highlights', translateUi('layerToneHighlights'), PERCENT, 1)}
      {field('shadows', translateUi('layerToneShadows'), PERCENT, 1)}
    </section>
  );
}
