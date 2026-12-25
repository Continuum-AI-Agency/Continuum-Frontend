import { type ImageGeneratorModel, isImageGeneratorModel } from './image-size';
import { getVideoGeneratorProvider, isVideoGeneratorModel } from './workflow-graph';

// Which model providers may train on what a brand sends them, and how a brand bars them.
//
// fal.ai's terms let fal use "Usage Data", which "may include data based on or derived from
// Customer Input", to "design, develop, and offer Company products, services, and AI models"
// (fal.ai/terms §1.5, §6.3). So a model that runs on fal cannot carry a no-training promise.
// Vertex AI and Azure AI Foundry both contract out of training
// (docs/pilot/trading-hearts-security-package.md §7).
//
// The bar itself is per brand: `brand_profiles.training_providers_barred`. The Backend
// refuses a barred model where it is about to call the provider, and every model listing
// (canvas pickers, the MCP catalog) drops it for that brand. A barred model is refused,
// never swapped for another one.

export const PROVIDERS_THAT_MAY_TRAIN: readonly string[] = ['fal'];

export const providerMayTrainOnInput = (provider: string): boolean =>
  PROVIDERS_THAT_MAY_TRAIN.includes(provider);

/** A Record so a new image model cannot ship without naming who hosts it. */
const IMAGE_GENERATOR_PROVIDER_BY_MODEL: Record<ImageGeneratorModel, 'google' | 'azure' | 'fal'> =
  {
    'nano-banana': 'google',
    'nano-banana-pro': 'google',
    'nano-banana-2': 'google',
    'nano-banana-2-lite': 'google',
    'gpt-image-2': 'azure',
    'gpt-image-2.5-sunburst': 'azure',
    'gpt-image-2.5-flare': 'azure',
    'flux-2-pro': 'fal',
    'flux-2-max': 'fal',
  };

/** The provider behind a canvas/MCP generator id, or undefined for an id this catalog does not know. */
export function generatorModelProvider(model: string): string | undefined {
  if (isImageGeneratorModel(model)) return IMAGE_GENERATOR_PROVIDER_BY_MODEL[model];
  if (isVideoGeneratorModel(model)) return getVideoGeneratorProvider(model);
  return undefined;
}

export const modelMayTrainOnInput = (model: string): boolean => {
  const provider = generatorModelProvider(model);
  return provider !== undefined && providerMayTrainOnInput(provider);
};

/** What a listing shows a brand: everything, or everything but the training-provider models. */
export function modelsAllowedForBrand<T extends { model: string }>(
  options: readonly T[],
  trainingProvidersBarred: boolean,
): readonly T[] {
  return trainingProvidersBarred
    ? options.filter((option) => !modelMayTrainOnInput(option.model))
    : options;
}

/** The studio error code a refused model carries (see `STUDIO_GENERATION_ERROR_CODES`). */
export const MODEL_BARRED_FOR_BRAND = 'model_barred_for_brand' as const;

export const modelBarredForBrandMessage = (label: string): string =>
  `${label} is turned off for this brand because its provider may train on customer content. Pick another model.`;
