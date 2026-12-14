import { z } from 'zod';

// Nano Banana 3 (`gemini-nano-banana-3`, GA 2026-12-08) — the controls it adds over every
// earlier Nano Banana, declared once for the canvas, the chat surface, the agents, MCP and
// the Backend request schema. Source: https://aistudio.google.com/docs/models/gemini-nano-banana-3
// and docs/research/nano-banana-3-api-2026-12-09.md.
//
// Data only. `image-size.ts` reads the model ids from here, so this file imports nothing
// from the ai-studio graph.

export const NANO_BANANA_3_WIRE_MODEL = 'gemini-nano-banana-3' as const;
export const NANO_BANANA_3_CANVAS_MODEL = 'nano-banana-3' as const;

/** `imageConfig.background`. `transparent` forces an RGBA PNG; JPEG is refused with it. */
export const IMAGE_BACKGROUND_MODES = ['auto', 'transparent', 'opaque'] as const;
export const imageBackgroundModeSchema = z.enum(IMAGE_BACKGROUND_MODES);
export type ImageBackgroundMode = z.infer<typeof imageBackgroundModeSchema>;

/** `thinkingConfig.thinkingLevel`. Medium is the model's own default. */
export const NANO_BANANA_3_SEARCH_TYPES = ['web', 'image'] as const;
export const NANO_BANANA_3_OUTPUT_MIME_TYPES = ['image/png', 'image/jpeg'] as const;
export const NANO_BANANA_3_MEDIA_RESOLUTIONS = ['low', 'medium', 'high', 'ultra_high'] as const;

export const IMAGE_THINKING_LEVELS = ['minimal', 'medium', 'high'] as const;
export const imageThinkingLevelSchema = z.enum(IMAGE_THINKING_LEVELS);
export type ImageThinkingLevel = z.infer<typeof imageThinkingLevelSchema>;

/**
 * What one Nano Banana 3 call is FOR.
 *
 * Two are native API tasks (`imageConfig.task`): `upscale` and `layered_svg`. The rest
 * are documented modes the model performs from an instruction plus fixed output settings —
 * the Backend owns those instructions (`nanoBanana3Tasks.ts`) so every surface asks the
 * model the same way.
 */
export const IMAGE_TASKS = [
  'generate',
  'upscale',
  'layered_svg',
  'split_layers',
  'cutout',
  'perception',
  'mask_edit',
] as const;
export const imageTaskSchema = z.enum(IMAGE_TASKS);
export type ImageTask = z.infer<typeof imageTaskSchema>;

/** Tasks that transform an image the caller supplies as the FIRST reference image. */
export const IMAGE_TASKS_REQUIRING_SOURCE: ReadonlySet<ImageTask> = new Set([
  'upscale',
  'split_layers',
  'cutout',
  'perception',
  'mask_edit',
]);

export const PERCEPTION_MAPS = ['depth', 'normals', 'instances'] as const;
export const perceptionMapSchema = z.enum(PERCEPTION_MAPS);
export type PerceptionMap = z.infer<typeof perceptionMapSchema>;

/** `in_place` keeps the canvas position (re-composite); `centered` is a catalog cutout. */
export const CUTOUT_PLACEMENTS = ['in_place', 'centered'] as const;
export const cutoutPlacementSchema = z.enum(CUTOUT_PLACEMENTS);
export type CutoutPlacement = z.infer<typeof cutoutPlacementSchema>;

/** What each returned file is, so a client can stack layers or offer the SVG download. */
export const IMAGE_OUTPUT_ROLES = ['image', 'layer', 'cutout', 'svg', 'preview', 'map'] as const;
export const imageOutputRoleSchema = z.enum(IMAGE_OUTPUT_ROLES);
export type ImageOutputRole = z.infer<typeof imageOutputRoleSchema>;

export const LAYER_COUNT_MIN = 3;
export const LAYER_COUNT_MAX = 6;
export const MAX_CUTOUT_TARGETS = 6;
export const NANO_BANANA_3_MAX_REFERENCES = 14;

export const NANO_BANANA_3_SIZES = ['1K', '2K', '4K', '8K'] as const;
/** Upscale only goes UP: 1K is the input floor, not a target. */
export const NANO_BANANA_3_UPSCALE_SIZES = ['2K', '4K', '8K'] as const;
/** Mask edits and layered SVG rasters cap at 2K. */
export const NANO_BANANA_3_MASK_MAX_SIZES = ['1K', '2K'] as const;

/** The 14 preset ratios the API accepts on `imageConfig.aspectRatio`. */
export const NANO_BANANA_3_ASPECT_RATIOS = [
  '1:1',
  '2:3',
  '3:2',
  '3:4',
  '4:3',
  '4:5',
  '5:4',
  '9:16',
  '16:9',
  '21:9',
  '1:4',
  '4:1',
  '1:8',
  '8:1',
] as const;

/**
 * The Nano Banana 3 options a request may carry. Every field is optional and means
 * "the model's default" when absent, so a plain generation is byte-for-byte the request
 * every older surface already sends.
 */
export const nanoBanana3OptionsSchema = z.object({
  task: imageTaskSchema.optional(),
  background: imageBackgroundModeSchema.optional(),
  thinking_level: imageThinkingLevelSchema.optional(),
  /** Google Web + Image Search grounding. */
  grounding: z.boolean().optional(),
  search_types: z.array(z.enum(NANO_BANANA_3_SEARCH_TYPES)).min(1).max(2).optional(),
  include_thoughts: z.boolean().optional(),
  output_mime_type: z.enum(NANO_BANANA_3_OUTPUT_MIME_TYPES).optional(),
  media_resolution: z.enum(NANO_BANANA_3_MEDIA_RESOLUTIONS).optional(),
  layer_count: z.number().int().min(LAYER_COUNT_MIN).max(LAYER_COUNT_MAX).optional(),
  /** Names of the layers to split out, in z-order after the background (optional). */
  layer_names: z
    .array(z.string().min(1).max(120))
    .max(LAYER_COUNT_MAX - 1)
    .optional(),
  cutout_targets: z.array(z.string().min(1).max(200)).min(1).max(MAX_CUTOUT_TARGETS).optional(),
  cutout_placement: cutoutPlacementSchema.optional(),
  perception: perceptionMapSchema.optional(),
});
export type NanoBanana3Options = z.infer<typeof nanoBanana3OptionsSchema>;

export const NANO_BANANA_3_GENERATOR_TASKS = [
  'generate',
  'mask_edit',
  'upscale',
  'perception',
] as const;
export const NANO_BANANA_3_MASK_INPUT = 'mask-in';

export function parseNanoBanana3NodeOptions(data: Record<string, unknown>) {
  const options = {
    task: data.task,
    background: data.background,
    thinking_level: data.thinkingLevel,
    grounding: data.grounding,
    search_types: data.searchTypes,
    include_thoughts: data.includeThoughts,
    output_mime_type: data.outputMimeType,
    media_resolution: data.mediaResolution,
    layer_count: data.layerCount,
    layer_names: data.layerNames,
    cutout_targets: data.cutoutTargets,
    cutout_placement: data.cutoutPlacement,
    perception: data.perception,
  };
  return nanoBanana3OptionsSchema.safeParse(
    Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)),
  );
}

export function nanoBanana3GeneratorIssues(
  options: NanoBanana3Options,
  context: { references: number; masks: number; imageSize?: string; variations?: number },
): string[] {
  const task = options.task ?? 'generate';
  if (!NANO_BANANA_3_GENERATOR_TASKS.some((mode) => mode === task))
    return [`task "${task}" needs its dedicated Canvas action node`];
  const issues = nanoBanana3OptionIssues(options, {
    hasSourceImage: context.references > 0,
    hasMask: context.masks > 0,
    imageSize: context.imageSize,
  });
  if (context.masks > 1) issues.push('mask_edit accepts one mask');
  if (task !== 'generate' && (context.variations ?? 1) > 1)
    issues.push(`task "${task}" returns one image per generator node`);
  if ((task === 'upscale' || task === 'perception') && context.references > 1)
    issues.push(`task "${task}" accepts exactly one source image`);
  if (task === 'upscale' && !context.imageSize)
    issues.push('upscale requires imageSize 2K, 4K or 8K');
  if (
    task === 'upscale' &&
    (options.thinking_level || options.include_thoughts || options.media_resolution)
  )
    issues.push('upscale does not use thinking or media resolution controls');
  if (task === 'perception' && options.background && options.background !== 'opaque')
    issues.push('perception maps have an opaque background');
  return issues;
}

export const NANO_BANANA_3_OPTION_KEYS = Object.keys(
  nanoBanana3OptionsSchema.shape,
) as readonly (keyof NanoBanana3Options)[];

/** True when any Nano Banana 3-only control is set. */
export const usesNanoBanana3Options = (options: NanoBanana3Options): boolean =>
  NANO_BANANA_3_OPTION_KEYS.some((key) => options[key] !== undefined);

/** The role one returned file plays, from the task that produced it and its media type. */
export function imageOutputRoleFor(task: ImageTask | undefined, mimeType: string): ImageOutputRole {
  if (mimeType === 'image/svg+xml') return 'svg';
  switch (task) {
    case 'layered_svg':
      return 'preview';
    case 'split_layers':
      return 'layer';
    case 'cutout':
      return 'cutout';
    case 'perception':
      return 'map';
    default:
      return 'image';
  }
}

/**
 * Why a Nano Banana 3 request cannot run as asked, or `[]`. Shared by the Backend
 * request schema and the canvas so the node refuses BEFORE the user pays for a 400.
 */
export function nanoBanana3OptionIssues(
  options: NanoBanana3Options,
  context: { hasSourceImage: boolean; hasMask: boolean; imageSize?: string },
): string[] {
  const issues: string[] = [];
  const task = options.task ?? 'generate';
  if (IMAGE_TASKS_REQUIRING_SOURCE.has(task) && !context.hasSourceImage) {
    issues.push(`task "${task}" needs a source image as the first reference image`);
  }
  if (task === 'mask_edit' && !context.hasMask) {
    issues.push('task "mask_edit" needs a mask_image (white = editable)');
  }
  if (task !== 'mask_edit' && context.hasMask) {
    issues.push('mask_image is only read by task "mask_edit"');
  }
  if (
    task === 'upscale' &&
    context.imageSize &&
    !(NANO_BANANA_3_UPSCALE_SIZES as readonly string[]).includes(context.imageSize)
  ) {
    issues.push(`upscale targets 2K, 4K or 8K, not ${context.imageSize}`);
  }
  if (
    task === 'mask_edit' &&
    context.imageSize &&
    !(NANO_BANANA_3_MASK_MAX_SIZES as readonly string[]).includes(context.imageSize)
  ) {
    issues.push(`${task} renders at most 2K, not ${context.imageSize}`);
  }
  if (task === 'split_layers' && options.background === 'transparent') {
    issues.push('split_layers keeps an opaque background layer; leave background on auto');
  }
  if ((options.layer_count !== undefined || options.layer_names) && task !== 'split_layers') {
    issues.push('layer_count and layer_names are only read by task "split_layers"');
  }
  if (task === 'split_layers' && (options.layer_names?.length ?? 0) >= (options.layer_count ?? 4)) {
    issues.push('layer_names names only the foreground layers');
  }
  if (task !== 'cutout' && (options.cutout_targets || options.cutout_placement)) {
    issues.push('cutout targets and placement are only read by task "cutout"');
  }
  if (task !== 'perception' && options.perception !== undefined) {
    issues.push('perception is only read by task "perception"');
  }
  if (
    (task === 'upscale' || task === 'layered_svg') &&
    (options.grounding || options.search_types)
  ) {
    issues.push(`${task} does not accept search tools`);
  }
  if (
    options.search_types &&
    (options.grounding === false ||
      new Set(options.search_types).size !== options.search_types.length)
  ) {
    issues.push('search_types must select enabled, distinct search tools');
  }
  if (task === 'mask_edit' && (options.output_mime_type || options.media_resolution)) {
    issues.push('the native mask adapter does not take explicit output MIME or media resolution');
  }
  if (
    task === 'upscale' &&
    (options.output_mime_type ||
      options.media_resolution ||
      options.include_thoughts ||
      options.thinking_level)
  ) {
    issues.push('native upscale takes the source, target size and optional background');
  }
  if (
    options.output_mime_type === 'image/jpeg' &&
    (options.background === 'transparent' ||
      ['cutout', 'perception', 'layered_svg', 'split_layers'].includes(task))
  ) {
    issues.push('this task or background requires lossless PNG output');
  }
  if (task === 'cutout' && !options.cutout_targets?.length) {
    issues.push('task "cutout" needs at least one cutout_targets entry');
  }
  if (task === 'perception' && !options.perception) {
    issues.push('task "perception" needs perception: depth, normals or instances');
  }
  return issues;
}
