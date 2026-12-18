import { z } from 'zod';
import { isModelSelectable, type ModelStatus } from './model-catalog';
import {
  NANO_BANANA_3_ASPECT_RATIOS,
  NANO_BANANA_3_CANVAS_MODEL,
  NANO_BANANA_3_SIZES,
} from './nano-banana-3';

// The image-generation size vocabulary — ONE definition, shared by the canvas, the
// chat surface, the agent write path, and the Backend request schema.
//
// This enum used to be hand-copied into eight files and two of the copies had
// already dropped `512px`, so a value the canvas could legally produce was rejected
// by a sibling validator. Import from here; never re-declare it.

export const IMAGE_SIZES = ['512px', '1K', '2K', '4K', '8K'] as const;
export const imageSizeSchema = z.enum(IMAGE_SIZES);
export type ImageSize = z.infer<typeof imageSizeSchema>;

/** The longest edge, in pixels, each size tier renders at (before aspect ratio). */
export const IMAGE_SIZE_PIXELS: Record<ImageSize, number> = {
  '512px': 512,
  '1K': 1024,
  '2K': 2048,
  '4K': 4096,
  '8K': 8192,
};

// The values a nanoGen node's `data.model` accepts — the canvas maps them to backend
// model ids at payload time (buildNodePayload). An agent that invents a model id here
// produces a node that 400s the moment the user presses Run.
export const IMAGE_GENERATOR_MODELS = [
  NANO_BANANA_3_CANVAS_MODEL,
  'nano-banana',
  'nano-banana-pro',
  'nano-banana-2',
  'nano-banana-2-lite',
  'gpt-image-2',
  'gpt-image-2.5-sunburst',
  'gpt-image-2.5-flare',
  'flux-2-pro',
  'flux-2-max',
] as const;

export type ImageGeneratorModel = (typeof IMAGE_GENERATOR_MODELS)[number];
export const imageGeneratorModelSchema = z.enum(IMAGE_GENERATOR_MODELS);

/**
 * Nano Banana 3 is the canvas default (owner decision 2026-12-09): better than Pro at a
 * quarter of its price. Organic and headless drafts keep their own faster defaults.
 */
export const DEFAULT_IMAGE_GENERATOR_MODEL: ImageGeneratorModel = NANO_BANANA_3_CANVAS_MODEL;

export const isImageGeneratorModel = (value: unknown): value is ImageGeneratorModel =>
  typeof value === 'string' && (IMAGE_GENERATOR_MODELS as readonly string[]).includes(value);

/**
 * The OpenAI image models, served from our Azure AI Foundry resource. Each id is also its
 * Foundry deployment name, so the Backend sends it as-is.
 */
export const GPT_IMAGE_MODELS = [
  'gpt-image-2',
  'gpt-image-2.5-sunburst',
  'gpt-image-2.5-flare',
] as const satisfies readonly ImageGeneratorModel[];
export type GptImageModel = (typeof GPT_IMAGE_MODELS)[number];

export const isGptImageModel = (value: unknown): value is GptImageModel =>
  typeof value === 'string' && (GPT_IMAGE_MODELS as readonly string[]).includes(value);

export const FLUX_IMAGE_MODELS = ['flux-2-pro', 'flux-2-max'] as const;
export const isFluxImageModel = (model: ImageGeneratorModel): boolean =>
  FLUX_IMAGE_MODELS.some((candidate) => candidate === model);

export const IMAGE_REFERENCE_LIMITS: Record<ImageGeneratorModel, number> = {
  'nano-banana-3': 14,
  'nano-banana': 3,
  'nano-banana-pro': 14,
  'nano-banana-2': 14,
  'nano-banana-2-lite': 14,
  'gpt-image-2': 16,
  'gpt-image-2.5-sunburst': 16,
  'gpt-image-2.5-flare': 16,
  'flux-2-pro': 9,
  'flux-2-max': 9,
};
export const imageReferenceLimit = (model: ImageGeneratorModel): number =>
  IMAGE_REFERENCE_LIMITS[model];
export const imageCanvasReferenceLimit = (model: ImageGeneratorModel): number =>
  Math.min(14, imageReferenceLimit(model));

export const GPT_IMAGE_QUALITIES = ['auto', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export const EXTERNAL_IMAGE_OUTPUT_FORMATS = ['png', 'jpeg', 'webp'] as const;
export const externalImageOptionsSchema = z.object({
  quality: z.enum(GPT_IMAGE_QUALITIES).optional(),
  output_format: z.enum(EXTERNAL_IMAGE_OUTPUT_FORMATS).optional(),
  output_compression: z.number().int().min(0).max(100).optional(),
  background: z.enum(['auto', 'opaque', 'transparent']).optional(),
  seed: z.number().int().min(0).max(0xffffffff).optional(),
  resolution: z.string().regex(/^\d{3,4}x\d{3,4}$/).optional(),
}).strict();
export type ExternalImageOptions = z.infer<typeof externalImageOptionsSchema>;

export const imageQualityOptions = (model: ImageGeneratorModel) =>
  model === 'gpt-image-2' ? GPT_IMAGE_QUALITIES.slice(0, 4) : GPT_IMAGE_QUALITIES;

export const imageOutputFormatsFor = (model: ImageGeneratorModel) =>
  model === 'flux-2-pro' ? EXTERNAL_IMAGE_OUTPUT_FORMATS.slice(0, 2) : EXTERNAL_IMAGE_OUTPUT_FORMATS;

export function externalImageOptionIssues(model: ImageGeneratorModel, options: ExternalImageOptions) {
  const gpt = isGptImageModel(model);
  const flux = isFluxImageModel(model);
  const fields = Object.entries(options).filter(([, value]) => value !== undefined);
  if (!gpt && !flux && fields.length) return ['The selected model has no external image options.'];
  const issues: string[] = [];
  if (options.quality && (!gpt || !imageQualityOptions(model).includes(options.quality))) {
    issues.push(`Quality "${options.quality}" is unsupported on ${model}.`);
  }
  if (options.output_format && !imageOutputFormatsFor(model).includes(options.output_format)) {
    issues.push(`Output format "${options.output_format}" is unsupported on ${model}.`);
  }
  if (options.seed !== undefined && !flux) issues.push('Seed is available only on FLUX.2.');
  if (options.background && (!gpt || model === 'gpt-image-2')) issues.push('Background is available only on GPT Image 2.5.');
  if (options.background === 'transparent' && options.output_format === 'jpeg') {
    issues.push('Transparent output requires PNG or WebP.');
  }
  if (options.output_compression !== undefined &&
      (!gpt || (options.output_format !== 'jpeg' && options.output_format !== 'webp'))) {
    issues.push('Compression requires GPT Image JPEG or WebP output.');
  }
  if (options.resolution) {
    const [width = 0, height = 0] = options.resolution.split('x').map(Number);
    const pixels = width * height;
    if (gpt && (width % 16 || height % 16 || width > 3840 || height > 3840 ||
        pixels < 655360 || pixels > 8294400 || width > 3 * height || height > 3 * width)) {
      issues.push('GPT Image dimensions must be multiples of 16, with a 1:3–3:1 ratio, up to 3840 per edge and 655360–8294400 pixels.');
    }
    if (flux && (width < 512 || width > 2048 || height < 512 || height > 2048)) {
      issues.push('FLUX.2 dimensions must be between 512 and 2048 pixels per edge.');
    }
  }
  return issues;
}

/**
 * The sizes each generator actually ACCEPTS.
 *
 * An empty list means the model takes no size parameter at all — it is not that we
 * forgot to wire one, and offering the user a picker for it would be a lie.
 *
 * `gemini-2.5-flash-image` ("Nano Banana") is the one that matters, and it is worse
 * than a rejection: measured against the live API, it ACCEPTS `imageConfig.imageSize:
 * "2K"` with a 200 and then renders 1024x1024 anyway. A silently-ignored size is
 * indistinguishable from one that worked, which is exactly why it was reported as
 * "images create in 1024px". The node therefore offers no size for it and says
 * `1024px (fixed)` on its label instead of implying a choice it does not have.
 *
 * `nano-banana-2-lite` is the honest opposite and was measured the same way: every
 * tier other than `1K` comes back `400 Image size <N> is not supported for this
 * model`, including `512px`. It is genuinely 1K-only, so offering any other tier
 * would ship a guaranteed 400 rather than a silent downgrade.
 *
 * GPT Image and FLUX.2 use aspect-ratio presets or explicit dimensions.
 */
export const IMAGE_MODEL_SIZES: Record<ImageGeneratorModel, readonly ImageSize[]> = {
  'nano-banana-3': NANO_BANANA_3_SIZES,
  'nano-banana': [],
  'nano-banana-pro': ['1K', '2K', '4K'],
  'nano-banana-2': ['512px', '1K', '2K', '4K'],
  'nano-banana-2-lite': ['1K'],
  'gpt-image-2': [],
  'gpt-image-2.5-sunburst': [],
  'gpt-image-2.5-flare': [],
  'flux-2-pro': [],
  'flux-2-max': [],
};

/** What a size-less model renders at regardless. The node label says so honestly. */
export const FIXED_IMAGE_PIXELS: Partial<Record<ImageGeneratorModel, number>> = {
  'nano-banana': 1024,
};

export const DEFAULT_IMAGE_SIZE: Partial<Record<ImageGeneratorModel, ImageSize>> = {
  'nano-banana-3': '1K',
  'nano-banana-pro': '1K',
  'nano-banana-2': '512px',
  'nano-banana-2-lite': '1K',
};

/**
 * The aspect ratios a model's picker offers, where the contracts own the list. Models absent
 * here keep the canvas's own per-model lists.
 */
const GEMINI_IMAGE_ASPECT_RATIOS = [
  '1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9',
] as const;

export const IMAGE_MODEL_ASPECT_RATIOS: Partial<Record<ImageGeneratorModel, readonly string[]>> = {
  'nano-banana-3': NANO_BANANA_3_ASPECT_RATIOS,
  'nano-banana': GEMINI_IMAGE_ASPECT_RATIOS,
  'nano-banana-pro': GEMINI_IMAGE_ASPECT_RATIOS,
  'nano-banana-2': [...GEMINI_IMAGE_ASPECT_RATIOS, '1:4', '4:1', '1:8', '8:1'],
  'nano-banana-2-lite': GEMINI_IMAGE_ASPECT_RATIOS,
  'flux-2-pro': ['1:1', '4:5', '5:4', '16:9', '9:16', '4:3', '3:4', '21:9'],
  'flux-2-max': ['1:1', '4:5', '5:4', '16:9', '9:16', '4:3', '3:4', '21:9'],
};

const DEFAULT_IMAGE_ASPECT_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4'] as const;

/** The aspect ratios the picker offers for a model: the node menu and the inspector both read this. */
export const imageAspectRatiosFor = (model: ImageGeneratorModel): readonly string[] =>
  IMAGE_MODEL_ASPECT_RATIOS[model] ?? DEFAULT_IMAGE_ASPECT_RATIOS;

/** Every GPT Image model renders these exact sizes (2.5 Sunburst and Flare measured on Foundry). */
export const GPT_IMAGE_RESOLUTIONS = {
  '1:1': '1024x1024',
  '16:9': '1344x768',
  '9:16': '768x1344',
  '4:3': '1152x864',
  '3:4': '864x1152',
} as const;

/**
 * What the picker says about each generator, and whether it can be picked at all.
 *
 * The picker used to be hardcoded JSX with no disabled state: every model was always
 * clickable and the only way to learn a model was out of reach was a red node reading
 * "Generation failed — Forbidden" (Airtable #248).
 *
 * External models have no fallback provider. They stay selectable because a configured
 * workspace runs them fine — the note names the provider, and a run
 * that comes back `model_unavailable` disables that model for the rest of the session
 * (see `imageModelOptions`).
 *
 * `hidden` takes a model out of the picker and the agent's vocabulary while leaving it
 * legal node data, so a saved canvas that holds it still runs.
 */
export const IMAGE_MODEL_INFO: Record<
  ImageGeneratorModel,
  { label: string; status: ModelStatus; note?: string; hidden?: true }
> = {
  'nano-banana-3': { label: 'Nano Banana 3', status: 'available' },
  'nano-banana': { label: 'Nano Banana', status: 'available' },
  'nano-banana-pro': { label: 'Nano Banana Pro (legacy)', status: 'available' },
  'nano-banana-2': { label: 'Nano Banana 2', status: 'available' },
  'nano-banana-2-lite': { label: 'Nano Banana 2 Lite', status: 'available' },
  // GPT Image 2.5 renders the same brief for a quarter of the output tokens (983 vs 4,003
  // at quality high, measured 2026-09-21), so 2.5 replaces it in the picker.
  'gpt-image-2': { label: 'GPT Image 2', status: 'available', note: 'Azure', hidden: true },
  'gpt-image-2.5-sunburst': { label: 'GPT Image 2.5 Sunburst', status: 'available', note: 'Azure' },
  'gpt-image-2.5-flare': { label: 'GPT Image 2.5 Flare', status: 'available', note: 'Azure' },
  'flux-2-pro': { label: 'FLUX.2 Pro', status: 'beta', note: 'Needs fal credits' },
  'flux-2-max': { label: 'FLUX.2 Max', status: 'beta', note: 'Needs fal credits' },
};

/** The models a user or the agent may newly pick. */
export const PICKABLE_IMAGE_GENERATOR_MODELS: readonly ImageGeneratorModel[] =
  IMAGE_GENERATOR_MODELS.filter((model) => !IMAGE_MODEL_INFO[model].hidden);

export const imageModelLabel = (model: unknown): string =>
  isImageGeneratorModel(model)
    ? IMAGE_MODEL_INFO[model].label
    : IMAGE_MODEL_INFO[DEFAULT_IMAGE_GENERATOR_MODEL].label;

export type ImageModelOption = {
  model: ImageGeneratorModel;
  label: string;
  status: ModelStatus;
  /** One short clause under the label: the ceiling to expect, or why it cannot be picked. */
  note?: string;
  selectable: boolean;
};

/** The single size a model always renders at, when it has exactly one. */
const sizeCeilingNote = (model: ImageGeneratorModel): string | undefined => {
  const fixed = FIXED_IMAGE_PIXELS[model];
  if (fixed) return `${fixed}px only`;
  const sizes = IMAGE_MODEL_SIZES[model];
  return sizes.length === 1 ? `${sizes[0]} only` : undefined;
};

const NOTHING_UNAVAILABLE: ReadonlySet<string> = new Set();

/**
 * Every model the picker offers, in the status it should be drawn in.
 *
 * `unavailableModels` is what the session has LEARNED: a run that came back
 * `model_unavailable` proves this workspace cannot reach that model, so the picker
 * greys it out rather than letting the user retry into the same wall.
 *
 * A hidden model is offered only when it is `current` — the node's own model — so a saved
 * canvas still shows what it runs and can switch away from it.
 */
export function imageModelOptions(
  unavailableModels: ReadonlySet<string> = NOTHING_UNAVAILABLE,
  current?: unknown,
): readonly ImageModelOption[] {
  return IMAGE_GENERATOR_MODELS.filter(
    (model) => !IMAGE_MODEL_INFO[model].hidden || model === current,
  ).map((model) => {
    const info = IMAGE_MODEL_INFO[model];
    const status: ModelStatus = unavailableModels.has(model) ? 'unavailable' : info.status;
    return {
      model,
      label: info.label,
      status,
      note:
        status === 'unavailable'
          ? 'Not enabled on this workspace'
          : (info.note ?? sizeCeilingNote(model)),
      selectable: isModelSelectable(status),
    };
  });
}

export const supportsImageSize = (model: ImageGeneratorModel): boolean =>
  IMAGE_MODEL_SIZES[model].length > 0;

export const imageSizesForModel = (model: ImageGeneratorModel): readonly ImageSize[] =>
  IMAGE_MODEL_SIZES[model];

// What a model, an agent, or a stale persisted node might plausibly MEAN by a size.
// `1024px` is the one that actually shipped a 400 to every user of the canvas: it is
// not a legal value anywhere in the system, and nothing rejected it until the
// generation endpoint did.
const SIZE_ALIASES: Record<string, ImageSize> = {
  '512': '512px',
  '512px': '512px',
  '0.5k': '512px',
  '1024': '1K',
  '1024px': '1K',
  '1k': '1K',
  '2048': '2K',
  '2048px': '2K',
  '2k': '2K',
  '4096': '4K',
  '4096px': '4K',
  '4k': '4K',
  '8192': '8K',
  '8192px': '8K',
  '8k': '8K',
};

/**
 * The size this model will actually be sent, whatever was asked for.
 *
 * `undefined` means the model takes no size at all. Anything unrecognised — or legal
 * but unsupported by this model, like `512px` on Nano Banana Pro — falls back to the
 * model's default rather than travelling on to the provider as a 400.
 */
export function coerceImageSize(model: unknown, value: unknown): ImageSize | undefined {
  if (!isImageGeneratorModel(model)) return undefined;
  const allowed = IMAGE_MODEL_SIZES[model];
  if (allowed.length === 0) return undefined;

  const fallback = DEFAULT_IMAGE_SIZE[model] ?? allowed[0];
  if (typeof value !== 'string') return fallback;

  const alias = SIZE_ALIASES[value.trim().toLowerCase()];
  if (alias && allowed.includes(alias)) return alias;
  return fallback;
}

/** The `resolution` string the Backend's image request carries alongside the size. */
export function imageResolutionFor(
  model: unknown,
  size: ImageSize | undefined,
  aspectRatio?: string,
): string {
  if (isGptImageModel(model)) {
    return (
      GPT_IMAGE_RESOLUTIONS[aspectRatio as keyof typeof GPT_IMAGE_RESOLUTIONS] ??
      GPT_IMAGE_RESOLUTIONS['16:9']
    );
  }
  if (isImageGeneratorModel(model) && !supportsImageSize(model)) {
    const fixed = FIXED_IMAGE_PIXELS[model] ?? 1024;
    return `${fixed}x${fixed}`;
  }
  const pixels = size ? IMAGE_SIZE_PIXELS[size] : 1024;
  return `${pixels}x${pixels}`;
}
