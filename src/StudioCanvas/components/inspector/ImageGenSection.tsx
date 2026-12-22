'use client';

// Config for the nanoGen (image generator) node.
//
// The model roster, its per-model size ladder, its aspect ratios and its "this model takes
// no size at all" honesty all come from contracts `image-size.ts`. A model that renders one
// fixed size says so instead of offering a picker it does not have. Nano Banana 3's own
// controls (background, thinking, Google Search grounding) appear only on that model.

import {
  IMAGE_BACKGROUND_MODES,
  IMAGE_THINKING_LEVELS,
  type ImageBackgroundMode,
  type ImageGeneratorModel,
  type ImageSize,
  type ImageThinkingLevel,
  imageAspectRatiosFor,
  imageModelOptions,
  imageSizesForModel,
  isImageGeneratorModel,
  NANO_BANANA_3_CANVAS_MODEL,
  supportsImageSize,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import type { NanoGenNodeData } from '../../types';
import { InspectorNote, InspectorSection, OptionRow } from './controls';

const BACKGROUND_LABEL_KEYS = {
  auto: 'nb3_background_auto',
  transparent: 'nb3_background_transparent',
  opaque: 'nb3_background_opaque',
} as const satisfies Record<ImageBackgroundMode, string>;

const THINKING_LABEL_KEYS = {
  minimal: 'nb3_thinking_minimal',
  medium: 'nb3_thinking_medium',
  high: 'nb3_thinking_high',
} as const satisfies Record<ImageThinkingLevel, string>;

export function ImageGenSection({
  data,
  onPatch,
}: {
  data: NanoGenNodeData;
  onPatch: (patch: Record<string, unknown>) => void;
}) {
  const translateUi = useUiTranslations('studio');

  const model = isImageGeneratorModel(data.model) ? data.model : 'nano-banana-2-lite';
  const sizes = imageSizesForModel(model);

  return (
    <>
      <InspectorSection title={translateUi('model_5e2c614c')}>
        <OptionRow<ImageGeneratorModel>
          field="model"
          label={translateUi('generator_1ade60ab')}
          value={model}
          options={imageModelOptions(undefined, model).map((option) => ({
            value: option.model,
            label: option.label,
            note: option.note,
            disabled: !option.selectable,
          }))}
          onChange={(value) => onPatch({ model: value })}
        />
      </InspectorSection>

      <InspectorSection title={translateUi('output_b2439bcb')}>
        {supportsImageSize(model) ? (
          <OptionRow<ImageSize>
            field="imageSize"
            label={translateUi('size_1af85190')}
            value={data.imageSize}
            options={sizes.map((value) => ({ value, label: value }))}
            onChange={(value) => onPatch({ imageSize: value })}
          />
        ) : (
          <InspectorNote>
            {translateUi('this_model_takes_no_size_parameter__9337720c')}
          </InspectorNote>
        )}
        <OptionRow
          field="aspectRatio"
          label={translateUi('aspect_ratio_d7ad336f')}
          value={data.aspectRatio || '16:9'}
          options={imageAspectRatiosFor(model).map((value) => ({ value, label: value }))}
          onChange={(value) => onPatch({ aspectRatio: value })}
        />
      </InspectorSection>

      {model === NANO_BANANA_3_CANVAS_MODEL ? (
        <InspectorSection title={translateUi('nb3_section_title')}>
          <OptionRow<ImageBackgroundMode>
            label={translateUi('nb3_background')}
            value={data.background ?? 'auto'}
            options={IMAGE_BACKGROUND_MODES.map((value) => ({
              value,
              label: translateUi(BACKGROUND_LABEL_KEYS[value]),
            }))}
            onChange={(value) => onPatch({ background: value === 'auto' ? undefined : value })}
          />
          <OptionRow<ImageThinkingLevel>
            label={translateUi('nb3_thinking')}
            value={data.thinkingLevel ?? 'medium'}
            options={IMAGE_THINKING_LEVELS.map((value) => ({
              value,
              label: translateUi(THINKING_LABEL_KEYS[value]),
            }))}
            onChange={(value) => onPatch({ thinkingLevel: value })}
          />
          <OptionRow<'off' | 'on'>
            label={translateUi('nb3_grounding')}
            value={data.grounding ? 'on' : 'off'}
            options={[
              { value: 'off', label: translateUi('nb3_grounding_off') },
              { value: 'on', label: translateUi('nb3_grounding_on') },
            ]}
            onChange={(value) => onPatch({ grounding: value === 'on' ? true : undefined })}
          />
          <InspectorNote>{translateUi('nb3_grounding_note')}</InspectorNote>
        </InspectorSection>
      ) : null}
    </>
  );
}
