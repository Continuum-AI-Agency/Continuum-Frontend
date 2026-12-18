'use client';

// Config for the nanoGen (image generator) node.
//
// The model roster, its per-model size ladder, its aspect ratios and its "this model takes
// no size at all" honesty all come from contracts `image-size.ts`. A model that renders one
// fixed size says so instead of offering a picker it does not have. Nano Banana 3's own
// controls (background, thinking, Google Search grounding) appear only on that model.

import {
  type ExternalImageOptions,
  IMAGE_BACKGROUND_MODES,
  IMAGE_THINKING_LEVELS,
  type ImageBackgroundMode,
  type ImageGeneratorModel,
  type ImageSize,
  type ImageThinkingLevel,
  imageAspectRatiosFor,
  imageModelOptions,
  imageOutputFormatsFor,
  imageQualityOptions,
  isFluxImageModel,
  isGptImageModel,
  isImageGeneratorModel,
  NANO_BANANA_3_CANVAS_MODEL,
  NANO_BANANA_3_GENERATOR_TASKS,
  NANO_BANANA_3_MEDIA_RESOLUTIONS,
  PERCEPTION_MAPS,
  type PerceptionMap,
  supportsImageSize,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import type { NanoGenNodeData } from '../../types';
import { imageGeneratorSizeOptions } from '../../utils/imageGeneratorTasks';
import {
  InspectorNote,
  InspectorSection,
  InspectorSettingInput,
  InspectorTextarea,
  OptionRow,
} from './controls';

const TASK_LABEL_KEYS = {
  generate: 'nb3_task_generate',
  mask_edit: 'nb3_task_mask_edit',
  upscale: 'nb3_task_upscale',
  perception: 'nb3_task_perception',
} as const;
const MAP_LABEL_KEYS = {
  depth: 'nb3_map_depth',
  normals: 'nb3_map_normals',
  instances: 'nb3_map_instances',
} as const;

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
  const isNanoBanana3 = model === NANO_BANANA_3_CANVAS_MODEL;
  const task = isNanoBanana3 ? (data.task ?? 'generate') : 'generate';
  const sizes = imageGeneratorSizeOptions(model, task);
  const preserveSourceRatio = task === 'upscale' || task === 'perception' || task === 'mask_edit';
  const searchMode =
    !data.grounding && !data.searchTypes
      ? 'off'
      : data.searchTypes?.length === 1
        ? data.searchTypes[0]
        : 'both';

  return (
    <>
      <InspectorSection title={translateUi('model_5e2c614c')}>
        <OptionRow<ImageGeneratorModel>
          label={translateUi('generator_1ade60ab')}
          value={model}
          options={imageModelOptions(undefined, model).map((option) => ({
            value: option.model,
            label: option.label,
            note: option.note,
            disabled: !option.selectable,
          }))}
          onChange={(value) => {
            if (value !== model) onPatch({ model: value, imageOptions: undefined });
          }}
        />
      </InspectorSection>

      {isNanoBanana3 ? (
        <InspectorSection title={translateUi('nb3_task')}>
          <OptionRow
            label={translateUi('nb3_task_mode')}
            value={NANO_BANANA_3_GENERATOR_TASKS.find((mode) => mode === task)}
            options={NANO_BANANA_3_GENERATOR_TASKS.map((value) => ({
              value,
              label: translateUi(TASK_LABEL_KEYS[value]),
            }))}
            onChange={(value) => {
              if (value !== task) onPatch({ task: value });
            }}
          />
          {task === 'mask_edit' ? (
            <>
              <InspectorNote>{translateUi('nb3_mask_note')}</InspectorNote>
              <InspectorTextarea
                label={translateUi('nb3_edit_prompt')}
                value={data.positivePrompt ?? ''}
                onChange={(positivePrompt) => onPatch({ positivePrompt })}
              />
            </>
          ) : null}
          {task === 'upscale' || task === 'perception' ? (
            <InspectorNote>
              {translateUi(task === 'perception' ? 'nb3_perception_note' : 'nb3_source_required')}
            </InspectorNote>
          ) : null}
          {task === 'perception' ? (
            <OptionRow<PerceptionMap>
              label={translateUi('nb3_map_type')}
              value={data.perception}
              options={PERCEPTION_MAPS.map((value) => ({
                value,
                label: translateUi(MAP_LABEL_KEYS[value]),
              }))}
              onChange={(perception) => onPatch({ perception })}
            />
          ) : null}
        </InspectorSection>
      ) : null}

      <InspectorSection title={translateUi('output_b2439bcb')}>
        {supportsImageSize(model) ? (
          <OptionRow<ImageSize>
            label={translateUi('size_1af85190')}
            value={data.imageSize}
            options={sizes.map((value) => ({ value, label: value }))}
            onChange={(value) => onPatch({ imageSize: value })}
          />
        ) : isGptImageModel(model) || isFluxImageModel(model) ? null : (
          <InspectorNote>
            {translateUi('this_model_takes_no_size_parameter__9337720c')}
          </InspectorNote>
        )}
        {task !== 'upscale' && !data.imageOptions?.resolution ? (
          <OptionRow
            label={translateUi('aspect_ratio_d7ad336f')}
            value={data.aspectRatio || '16:9'}
            options={imageAspectRatiosFor(model).map((value) => ({ value, label: value }))}
            onChange={(value) => onPatch({ aspectRatio: value })}
          />
        ) : null}
      </InspectorSection>

      {isGptImageModel(model) || isFluxImageModel(model) ? (
        <ExternalImageSettings
          model={model}
          options={data.imageOptions ?? {}}
          onChange={(imageOptions) => onPatch({ imageOptions })}
        />
      ) : null}

      {isNanoBanana3 && task !== 'upscale' ? (
        <InspectorSection title={translateUi('nb3_section_title')}>
          {task !== 'perception' ? (
            <OptionRow<ImageBackgroundMode>
              label={translateUi('nb3_background')}
              value={data.background ?? 'auto'}
              options={IMAGE_BACKGROUND_MODES.map((value) => ({
                value,
                label: translateUi(BACKGROUND_LABEL_KEYS[value]),
              }))}
              onChange={(value) =>
                onPatch({
                  background: value === 'auto' ? undefined : value,
                  ...(value === 'transparent' && data.outputMimeType === 'image/jpeg'
                    ? { outputMimeType: undefined }
                    : {}),
                })
              }
            />
          ) : null}
          <OptionRow<ImageThinkingLevel>
            label={translateUi('nb3_thinking')}
            value={data.thinkingLevel ?? 'medium'}
            options={IMAGE_THINKING_LEVELS.map((value) => ({
              value,
              label: translateUi(THINKING_LABEL_KEYS[value]),
            }))}
            onChange={(value) => onPatch({ thinkingLevel: value })}
          />
          <OptionRow<'off' | 'web' | 'image' | 'both'>
            label={translateUi('nb3_grounding')}
            value={searchMode}
            options={[
              { value: 'off', label: translateUi('nb3_grounding_off') },
              { value: 'web', label: translateUi('nb3_search_web') },
              { value: 'image', label: translateUi('nb3_search_images') },
              { value: 'both', label: translateUi('nb3_search_both') },
            ]}
            onChange={(value) =>
              onPatch({
                grounding: value === 'off' ? undefined : true,
                searchTypes: value === 'web' || value === 'image' ? [value] : undefined,
              })
            }
          />
          <OptionRow<'off' | 'on'>
            label={translateUi('nb3_thought_summaries')}
            value={data.includeThoughts ? 'on' : 'off'}
            options={[
              { value: 'off', label: translateUi('nb3_grounding_off') },
              { value: 'on', label: translateUi('nb3_grounding_on') },
            ]}
            onChange={(value) => onPatch({ includeThoughts: value === 'on' ? true : undefined })}
          />
          {task === 'generate' ? (
            <OptionRow<'auto' | 'image/png' | 'image/jpeg'>
              label={translateUi('nb3_output_format')}
              value={data.outputMimeType ?? 'auto'}
              options={[
                { value: 'auto', label: translateUi('nb3_background_auto') },
                { value: 'image/png', label: 'PNG' },
                { value: 'image/jpeg', label: 'JPEG', disabled: data.background === 'transparent' },
              ]}
              onChange={(value) =>
                onPatch({ outputMimeType: value === 'auto' ? undefined : value })
              }
            />
          ) : null}
          {task !== 'mask_edit' ? (
            <OptionRow<'auto' | NonNullable<NanoGenNodeData['mediaResolution']>>
              label={translateUi('nb3_input_detail')}
              value={data.mediaResolution ?? 'auto'}
              options={[
                { value: 'auto', label: translateUi('nb3_background_auto') },
                ...NANO_BANANA_3_MEDIA_RESOLUTIONS.map((value) => ({
                  value,
                  label: translateUi(
                    value === 'ultra_high'
                      ? 'nb3_detail_ultra'
                      : value === 'high'
                        ? 'nb3_detail_high'
                        : value === 'medium'
                          ? 'nb3_detail_medium'
                          : 'nb3_detail_low',
                  ),
                })),
              ]}
              onChange={(value) =>
                onPatch({ mediaResolution: value === 'auto' ? undefined : value })
              }
            />
          ) : null}
          <InspectorNote>{translateUi('nb3_grounding_note')}</InspectorNote>
        </InspectorSection>
      ) : null}
    </>
  );
}

function ExternalImageSettings({
  model,
  options,
  onChange,
}: {
  model: ImageGeneratorModel;
  options: ExternalImageOptions;
  onChange: (options: ExternalImageOptions) => void;
}) {
  const t = useUiTranslations('studio');
  const gpt = isGptImageModel(model);
  const format = options.output_format;
  const patch = (changes: ExternalImageOptions) => onChange({ ...options, ...changes });

  return (
    <InspectorSection title={t('image_generation_options')}>
      {gpt ? (
        <OptionRow
          label={t('image_generation_quality')}
          value={options.quality ?? 'high'}
          options={imageQualityOptions(model).map((value) => ({ value, label: value }))}
          onChange={(quality) => patch({ quality })}
        />
      ) : null}
      <OptionRow
        label={t('image_generation_format')}
        value={format ?? (gpt ? 'png' : 'jpeg')}
        options={imageOutputFormatsFor(model).map((value) => ({
          value,
          label: value.toUpperCase(),
          disabled: value === 'jpeg' && options.background === 'transparent',
        }))}
        onChange={(output_format) =>
          patch({
            output_format,
            output_compression: output_format === 'png' ? undefined : options.output_compression,
          })
        }
      />
      {gpt && model !== 'gpt-image-2' ? (
        <OptionRow
          label={t('nb3_background')}
          value={options.background ?? 'auto'}
          options={IMAGE_BACKGROUND_MODES.map((value) => ({
            value,
            label: t(BACKGROUND_LABEL_KEYS[value]),
            disabled: value === 'transparent' && format === 'jpeg',
          }))}
          onChange={(background) => patch({ background })}
        />
      ) : null}
      <InspectorSettingInput
        label={t('image_generation_dimensions')}
        value={options.resolution}
        placeholder="1536x864"
        onChange={(resolution) => patch({ resolution: resolution || undefined })}
      />
      {gpt && (format === 'jpeg' || format === 'webp') ? (
        <InspectorSettingInput
          label={t('image_generation_compression')}
          type="number"
          min={0}
          max={100}
          value={options.output_compression}
          onChange={(value) => patch({ output_compression: value ? Number(value) : undefined })}
        />
      ) : null}
      {!gpt ? (
        <InspectorSettingInput
          label={t('image_generation_seed')}
          type="number"
          min={0}
          max={0xffffffff}
          value={options.seed}
          onChange={(value) => patch({ seed: value ? Number(value) : undefined })}
        />
      ) : null}
    </InspectorSection>
  );
}
