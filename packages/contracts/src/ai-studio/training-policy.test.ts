import { describe, expect, test } from 'bun:test';
import { IMAGE_GENERATOR_MODELS, imageModelOptions } from './image-size';
import {
  generatorModelProvider,
  MODEL_BARRED_FOR_BRAND,
  modelBarredForBrandMessage,
  modelMayTrainOnInput,
  modelsAllowedForBrand,
  providerMayTrainOnInput,
} from './training-policy';
import { isStudioGenerationErrorCode } from './generation-error';
import { VIDEO_GENERATOR_MODELS, videoModelOptions } from './workflow-graph';

describe('training policy', () => {
  test('fal is the provider that may train on customer input', () => {
    expect(providerMayTrainOnInput('fal')).toBe(true);
    expect(providerMayTrainOnInput('google')).toBe(false);
    expect(providerMayTrainOnInput('azure')).toBe(false);
  });

  test('FLUX and the fal video models may train; Google and Azure models do not', () => {
    const mayTrain = [...IMAGE_GENERATOR_MODELS, ...VIDEO_GENERATOR_MODELS].filter(
      modelMayTrainOnInput,
    );
    expect(mayTrain.sort()).toEqual(
      ['flux-2-max', 'flux-2-pro', 'kling-omni', 'pixverse-v6', 'seedance-2.0'].sort(),
    );
  });

  test('every image and video model names its provider', () => {
    for (const model of [...IMAGE_GENERATOR_MODELS, ...VIDEO_GENERATOR_MODELS]) {
      expect(generatorModelProvider(model)).toBeString();
    }
    expect(generatorModelProvider('not-a-model')).toBeUndefined();
    expect(modelMayTrainOnInput('not-a-model')).toBe(false);
  });

  test('a barred brand loses the training-provider models from a picker list, nobody else does', () => {
    const options = imageModelOptions();
    expect(modelsAllowedForBrand(options, false)).toEqual(options);
    const barred = modelsAllowedForBrand(options, true).map((option) => option.model);
    expect(barred).not.toContain('flux-2-pro');
    expect(barred).not.toContain('flux-2-max');
    expect(barred).toContain('nano-banana-2-lite');
    const videos = modelsAllowedForBrand(videoModelOptions(), true).map((o) => o.model);
    expect(videos).not.toContain('kling-omni');
    expect(videos).toContain('veo-3.1');
  });

  test('the refusal is a studio error code and names the model', () => {
    expect(isStudioGenerationErrorCode(MODEL_BARRED_FOR_BRAND)).toBe(true);
    expect(modelBarredForBrandMessage('FLUX.2 Pro')).toContain('FLUX.2 Pro');
  });
});
