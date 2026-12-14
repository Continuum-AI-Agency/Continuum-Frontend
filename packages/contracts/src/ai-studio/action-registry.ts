import { z } from 'zod';

import {
  burnInAnchorSchema,
  VERNE_TITLE_ANCHOR_OFFSET_Y,
  VERNE_TITLE_MEASURE,
  VERNE_TITLE_MIN_CONTRAST,
  VERNE_TITLE_RIGHT_MARGIN,
} from '../design-system/placement';
import type { ImageSize } from './image-size';
import {
  CUTOUT_PLACEMENTS,
  IMAGE_BACKGROUND_MODES,
  IMAGE_TASKS_REQUIRING_SOURCE,
  IMAGE_THINKING_LEVELS,
  imageOutputRoleSchema,
  LAYER_COUNT_MAX,
  LAYER_COUNT_MIN,
  MAX_CUTOUT_TARGETS,
  NANO_BANANA_3_ASPECT_RATIOS,
  NANO_BANANA_3_MASK_MAX_SIZES,
  NANO_BANANA_3_SIZES,
  NANO_BANANA_3_UPSCALE_SIZES,
  type NanoBanana3Options,
  PERCEPTION_MAPS,
} from './nano-banana-3';
import { shaderActionConfigSchema } from './shader-stack';

// The Canvas action catalog — every deterministic operation an `action` node can run,
// declared in one place so a new op is a registry entry rather than a node type.
//
// Declared UP FRONT, all of them: the ids here are the contract the menu, the node
// component and the runner agree on. An op with no runner yet simply has no Frontend
// entry — declaring it costs nothing and keeps the later shells at one line each. The
// alternative (grow the list as ops land) is how `MEDIA_NODE_TYPES`, `RUNNABLE_NODE_TYPES`
// and `OWN_FIELDS_BY_TYPE` drifted into three disagreeing copies of "which nodes run".
//
// Data only — no React, no engine code. The Backend imports this through the root entry.

/** What an action produces and which catalog family it belongs to. */
export type ActionModality = 'image' | 'video' | 'text';
/** Inputs additionally accept Library audio, while no action produces audio. */
export type ActionInputModality = ActionModality | 'audio';

/** One input port on an action. `max` is the connection limit that handle enforces. */
export interface ActionPort {
  readonly handle: string;
  readonly modality: ActionInputModality;
  readonly max: number;
  readonly optional?: boolean;
}

export interface ActionDef {
  readonly id: ActionId;
  /** The id's prefix, and the menu family. Asserted equal to the prefix in the test. */
  readonly family: ActionModality;
  readonly label: string;
  readonly description: string;
  /** Menu grouping inside the family — two hover levels, never three (#260). */
  readonly group: string;
  /**
   * Where the work happens. The rule, asserted in the test: an op that RE-ENCODES video
   * goes through the splicer worker; anything whose output is a still or text runs sync
   * in-node (the `frameExtract` branch is the template). Equivalent to
   * `execution === 'worker'` ⟺ `output === 'video'`.
   */
  readonly execution: 'sync' | 'worker';
  readonly inputs: readonly ActionPort[];
  readonly output: ActionModality;
  /** True when the runner emits a collection of `output` rather than a single item. */
  readonly outputsCollection?: boolean;
  /**
   * Set when the op is DECLARED and coded but cannot run yet — a service it depends on
   * is not live. The string is the sentence every surface shows; the op stays in the
   * catalog (it is coming, not withdrawn) and every entry point refuses it.
   *
   * This is a reviewed code change, never an env flag: turning the op back on is
   * deleting this line, which is the same PR that proves the service works again.
   */
  readonly comingSoon?: string;
  /** Schema for `node.data.config`. Every op's defaults must parse from `{}`. */
  readonly config: z.ZodType;
}

export const ACTION_IDS = [
  'image.grade',
  'image.filter',
  'image.tint',
  'image.blur',
  'image.rotate',
  'image.flip',
  'image.duplicate',
  'image.chromaKey',
  'image.removeBackground',
  'image.upscale',
  'image.splitLayers',
  'image.cutout',
  'image.maskEdit',
  'image.layeredSvg',
  'image.perceptionMap',
  'image.crop',
  'image.pad',
  'image.text',
  'image.cta',
  'image.overlay',
  'image.shader',
  'video.grade',
  'video.filter',
  'video.effect',
  'video.blur',
  'video.speed',
  'video.kenBurns',
  'video.stitch',
  'video.audioBed',
  'video.split',
  'video.crop',
  'video.pad',
  'video.watermark',
  'video.greenscreen',
  'video.removeBackground',
  'video.reverse',
  'video.boomerang',
  'video.longExposure',
  'video.overlay',
  'video.subtitles',
  'video.editorialCaptions',
  'video.extractFrames',
  'video.frameGrid',
  'video.shader',
  'text.split',
  'text.findReplace',
  'text.concat',
] as const;

export type ActionId = (typeof ACTION_IDS)[number];

export const isActionId = (value?: unknown): value is ActionId =>
  typeof value === 'string' && (ACTION_IDS as readonly string[]).includes(value);

// ---------------------------------------------------------------------------
// Shared config fragments
// ---------------------------------------------------------------------------

/** The eight adjustments effectSpec already resolves, so preview == export. */
const gradeConfig = z.object({
  brightness: z.number().min(0).max(3).default(1),
  contrast: z.number().min(0).max(3).default(1),
  saturation: z.number().min(0).max(3).default(1),
  hueRotate: z.number().min(-180).max(180).default(0),
  sepia: z.number().min(0).max(1).default(0),
  grayscale: z.number().min(0).max(1).default(0),
  invert: z.number().min(0).max(1).default(0),
  opacity: z.number().min(0).max(1).default(1),
  warmth: z.number().min(-1).max(1).default(0),
});

const filterConfig = z.object({
  preset: z
    .enum([
      'none',
      'noir',
      'vivid',
      'faded',
      'fade',
      'warm',
      'cool',
      'mono',
      'grayscale',
      'sepia',
      'duotone',
      'clarendon',
      'moon',
      'nashville',
    ])
    .default('none'),
  intensity: z.number().min(0).max(1).default(1),
});

const tintConfig = z.object({
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#ffffff'),
  amount: z.number().min(0).max(1).default(0.25),
  blend: z.enum(['multiply', 'screen', 'overlay', 'soft-light']).default('multiply'),
});

// Shared with video.blur, whose engine reads radiusPx only — the kind-specific
// fields are inert there until the video engine wires them.
const blurConfig = z.object({
  kind: z
    .enum(['gaussian', 'box', 'motion', 'radial', 'bilateral', 'bokeh', 'tiltShift', 'targetColor'])
    .default('gaussian'),
  radiusPx: z.number().min(0).max(200).default(8),
  angleDeg: z.number().min(-180).max(180).default(0),
  centerX: z.number().min(0).max(1).default(0.5),
  centerY: z.number().min(0).max(1).default(0.5),
  focusY: z.number().min(0).max(1).default(0.5),
  focusHeight: z.number().min(0).max(1).default(0.25),
  edgeThreshold: z.number().min(0).max(1).default(0.12),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#00ff00'),
  tolerance: z.number().min(0).max(1).default(0.3),
  softness: z.number().min(0).max(1).default(0.1),
});

const chromaKeyConfig = z.object({
  mode: z.enum(['remove', 'isolate', 'replace']).default('remove'),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#00ff00'),
  replacement: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#ffffff'),
  tolerance: z.number().min(0).max(1).default(0.3),
  softness: z.number().min(0).max(1).default(0.1),
});

// The AI cutout's config, deliberately the SAME SHAPE as chromaKeyConfig minus the
// three fields that only mean something once you know the background COLOUR. Both
// keying families should read identically on the node, so `mode` and `replacement`
// keep their names and their semantics; a matte model just replaces the
// colour-distance test that used to produce the alpha.
//
// No `isolate`: it means "keep only the keyed colour", which has no counterpart when
// the thing being removed is "everything that is not the subject".
const removeBackgroundConfig = z.object({
  mode: z.enum(['remove', 'replace']).default('remove'),
  // Read in `replace` mode only, and only when nothing is wired to `background-in`.
  replacement: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#ffffff'),
  // Softens the matte edge so a cutout does not look scissored. Distinct from chroma
  // key's `softness`, which widens a colour tolerance band rather than blurring an edge.
  featherPx: z.number().min(0).max(20).default(0),
});

// The image half of Remove Background also runs on Nano Banana 3, which cuts the subject
// out natively (RGBA PNG, hair and glass edges kept). The matte job stays the video lane
// and the image fallback; video keeps the plain config because it has no second engine.
const removeImageBackgroundConfig = removeBackgroundConfig.extend({
  engine: z.enum(['nano-banana-3', 'matte']).default('nano-banana-3'),
});

// ---------------------------------------------------------------------------
// Nano Banana 3 edits. Each is ONE call to /api/ai-studio/generate with the model and a
// task set (see nano-banana-3.ts); the runner is orchestrated, like Remove Background.
// ---------------------------------------------------------------------------

const nanoBanana3Thinking = z.enum(IMAGE_THINKING_LEVELS).default('medium');
const nanoBanana3Aspect = z.enum(NANO_BANANA_3_ASPECT_RATIOS).optional();

const upscaleConfig = z.strictObject({
  size: z.enum(NANO_BANANA_3_UPSCALE_SIZES).default('4K'),
  background: z.enum(IMAGE_BACKGROUND_MODES).optional(),
});

const splitLayersConfig = z
  .strictObject({
    layerCount: z.number().int().min(LAYER_COUNT_MIN).max(LAYER_COUNT_MAX).default(4),
    layerNames: z.string().max(600).default(''),
    thinking: z.enum(IMAGE_THINKING_LEVELS).default('high'),
    // The provider uses the source ratio when one is not specified.
    size: z.enum(NANO_BANANA_3_SIZES).default('2K'),
    aspectRatio: nanoBanana3Aspect,
  })
  .superRefine((value, ctx) => {
    const names = listOf(value.layerNames);
    if (names.length >= value.layerCount || names.some((name) => name.length > 120)) {
      ctx.addIssue({
        code: 'custom',
        path: ['layerNames'],
        message: 'Name at most layerCount - 1 foreground layers, 120 characters each.',
      });
    }
  });

const cutoutConfig = z
  .strictObject({
    targets: z.string().max(1200).default(''),
    placement: z.enum(CUTOUT_PLACEMENTS).default('in_place'),
    size: z.enum(NANO_BANANA_3_SIZES).default('2K'),
    thinking: z.enum(IMAGE_THINKING_LEVELS).default('high'),
  })
  .superRefine((value, ctx) => {
    const targets = listOf(value.targets);
    if (targets.length > MAX_CUTOUT_TARGETS || targets.some((target) => target.length > 200)) {
      ctx.addIssue({
        code: 'custom',
        path: ['targets'],
        message: 'Name at most six objects, 200 characters each.',
      });
    }
  });

const maskEditConfig = z.strictObject({
  prompt: z.string().max(4000).default(''),
  size: z.enum(NANO_BANANA_3_MASK_MAX_SIZES).default('2K'),
  background: z.enum(IMAGE_BACKGROUND_MODES).default('auto'),
  thinking: nanoBanana3Thinking,
});

const layeredSvgConfig = z.strictObject({
  prompt: z.string().max(4000).default(''),
  thinking: z.enum(IMAGE_THINKING_LEVELS).default('high'),
  size: z.enum(NANO_BANANA_3_SIZES).default('2K'),
  aspectRatio: nanoBanana3Aspect,
});

const perceptionMapConfig = z.strictObject({
  map: z.enum(PERCEPTION_MAPS).default('depth'),
  focus: z.string().max(500).default(''),
  thinking: z.enum(IMAGE_THINKING_LEVELS).default('high'),
  size: z.enum(NANO_BANANA_3_SIZES).optional(),
});

const aspectConfig = z.object({
  aspectRatio: z
    .string()
    .regex(/^\d+(\.\d+)?:\d+(\.\d+)?$/)
    .default('1:1'),
});

const padConfig = z.object({
  aspectRatio: z
    .string()
    .regex(/^\d+(\.\d+)?:\d+(\.\d+)?$/)
    .default('1:1'),
  background: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#000000'),
});

/**
 * `image.text` — the placement INTENT, never the placement.
 *
 * The plan is COMPUTED at run time by `planPlacement` (design-system/placement.ts) from the
 * image, the text and these settings: the line breaks, the per-line sizes, the anchor pixel
 * and the contrast ladder all depend on pixels and font metrics that contracts cannot see.
 * Storing a `PlacementPlan` here would freeze a decision against an image that has since been
 * regenerated, and a stale plan is worse than none — it looks authoritative.
 *
 * Three rules shape the fields:
 *
 *   • PLACEMENT IS DIRECT MANIPULATION, not a form. An anchor plus a nudge is what a drag
 *     writes and what a snap clears, so the panel and the runner share one representation.
 *     An earlier cut of this schema exposed `typeSection`/`inkSection` as raw
 *     `designSectionSchema` enums purely so the generic Zod panel could render SOMETHING;
 *     that offered `motion` and `iconography` as the source of a text colour. Type comes
 *     from typography and ink comes from the palette — neither is a question with a second
 *     right answer, so neither is a field. `image.text` gets its own panel instead
 *     (`nodes/action/BurnInConfig.tsx`), the way `video.overlay` and `video.subtitles` do.
 *   • FRACTIONS, NEVER PIXELS. The same node has to hold when it runs against a 1080×1350
 *     and a 1080×1920 frame; a pixel offset silently means something different in each.
 *   • Calibrated defaults come from the `VERNE_*` constants rather than being retyped, so a
 *     retune moves both the planner and the node's default in one edit.
 */
const textPlacementConfig = z.object({
  /** Which of the nine anchor points the measure is pinned to. */
  anchor: burnInAnchorSchema.default('top-right'),
  /**
   * Nudge off the anchor, as a fraction of the frame's width and height.
   *
   * ZERO IS THE ANCHOR, and that is load-bearing: a snapped placement carries no offset, so
   * it stays anchor-relative and survives a change of output size. Only a hand-dragged block
   * that landed outside the snap radius keeps a residual here, expressed against whichever
   * anchor it ended up nearest.
   */
  offsetX: z.number().min(-1).max(1).default(0),
  offsetY: z.number().min(-1).max(1).default(VERNE_TITLE_ANCHOR_OFFSET_Y),
  /** Clear space between the block and the frame edge, as a fraction of the axis it is on. */
  marginFrac: z.number().min(0).max(0.45).default(VERNE_TITLE_RIGHT_MARGIN),
  /**
   * Token NAME in the brand's PALETTE — the one thing about the ink a user gets to choose.
   * Empty means the palette's default ink. A REFERENCE, not a value: re-tinting the palette
   * re-tints every headline instead of leaving hand-typed hexes behind.
   */
  inkToken: z.string().max(120).default(''),
  /**
   * A literal ink, picked by hand, that opts OUT of the palette chain above.
   *
   * MUTUALLY EXCLUSIVE with `inkToken` and deliberately the lesser of the two: a token is a
   * REFERENCE, so re-tinting the palette re-tints every headline, while a hex set here stays
   * whatever it was. Null — the default — means the token chain decides, which is what almost
   * every piece should do. Set, it also short-circuits the substitution ladder in
   * `setImageText`: a colour chosen by hand cannot fail to resolve, so there is nothing for
   * `fallbackInk` to fall back FROM.
   */
  inkHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .default(null),
  /** Composition measure — the width lines break to — as a fraction of the image width. */
  measure: z.number().min(0.1).max(1).default(VERNE_TITLE_MEASURE),
  /** WCAG ratio the headline must hold against whatever is behind it. */
  minContrast: z.number().min(1).max(21).default(VERNE_TITLE_MIN_CONTRAST),
  /**
   * May the treatment ladder touch the BACKGROUND (harmonise, then veil) to reach
   * `minContrast`? False pins the piece at rung 0: the plan comes back with the ratio it
   * actually measured and `cleared: false`, rather than a photo quietly washed out.
   *
   * The ladder outranks the placement, always: a hand-dragged block over a dark patch
   * escalates the BACKGROUND rather than moving the type somewhere friendlier.
   */
  escalate: z.boolean().default(true),
  /**
   * May the op set the headline in a face Continuum ships when the brand names none anywhere?
   *
   * DEFAULT ON, because a node that refuses to draw is worth less than one that draws and says
   * what it drew — and it says so: the resolved face and its rung are on the node and in the
   * panel either way. OFF restores a hard refusal, which is the right setting for a piece where
   * a substitute typeface is worse than no piece at all.
   */
  fallbackType: z.boolean().default(true),
  /**
   * May the op MEASURE a legible ink off the photo when no brand shape carries a colour?
   *
   * Same trade, and the same default. The fallback is never a hard-coded hex — `deriveLegibleInk`
   * compares near-black against the box's darkest slice and white against its brightest, and
   * takes the winner — so OFF is not "avoid a guess", it is "this piece must be in a brand
   * colour or not exist".
   */
  fallbackInk: z.boolean().default(true),
  /**
   * A solid plate behind the block, snug to the words — what makes a CTA read as a button.
   *
   * Part of the TREATMENT, not a second layer: the contrast probe composites it before it
   * measures, so a plated block clears on the plate's own contrast rather than walking a ladder
   * built for a headline over a photo. The plate is black or white, whichever the ink reads on.
   */
  plate: z.enum(['none', 'pill', 'box', 'band', 'column']).default('none'),
  /**
   * The plate's colour — a brand or product colour the caller contrast-checked against the
   * ink. Null keeps black or white. `band` is the split layout's colour block: full width, on to
   * the nearer frame edge; `column` is the same block split the other way, full height, on to
   * the nearer side edge.
   */
  plateHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .default(null),
  /** Paragraphs of a stack sit flush right (the reference headline) or centred on the column. */
  align: z.enum(['right', 'center']).default('right'),
  /**
   * Type size against the calibrated reference headline; 1 IS the reference. The measure is not
   * scaled, so a bigger headline breaks into more lines rather than overrunning its column. Up
   * to 10 for one display word set at 70-90 % of the frame width.
   */
  scale: z.number().min(0.5).max(10).default(1),
  /**
   * The size of an all-light paragraph — a subhead under a cover headline — on the same scale.
   * Null sizes it with `scale`, which is right for the reference headline and far too big under
   * a 1.6x cover line.
   */
  subScale: z.number().min(0.5).max(4).nullable().default(null),
  /**
   * A face Continuum ships and Render serves, named by the step instead of read off the brand:
   * the display face of a two-face layout (one giant word over a caption in the brand's face).
   * Null reads the brand's face.
   */
  family: z.enum(['Anton', 'Montserrat', 'Inter', 'Cormorant Garamond']).nullable().default(null),
  /**
   * Refuse, rather than draw, a word the lines broke in two. Off (the canvas) keeps drawing;
   * a headless still sets it, so a broken word fails the step instead of shipping.
   */
  refuseSplit: z.boolean().default(false),
});

/** The call-to-action components `image.cta` draws. */
export const CTA_COMPONENTS = ['button', 'sticker', 'endline'] as const;
export type CtaComponent = (typeof CTA_COMPONENTS)[number];

/**
 * Each component's box around its words, in ems of its type: the padding either side, the
 * padding above and below, and the trailing mark (the button's arrow disc, the end line's arrow)
 * with its gap. The renderer draws to these and a planner reserving the component's spot
 * estimates with them, so the two cannot disagree about how wide a button is.
 */
/** Every component sets one line of type at this line height, in ems. */
export const CTA_LINE_EM = 1.15;
export const CTA_COMPONENT_EM = {
  button: { padX: 0.8, padY: 0.5, trail: 1.65 },
  sticker: { padX: 0.8, padY: 0.5, trail: 0 },
  endline: { padX: 0, padY: 0.3, trail: 1.25 },
} as const satisfies Record<CtaComponent, { padX: number; padY: number; trail: number }>;

/**
 * A call to action's words as the component sets them: one line, or two broken at the space
 * that leaves the longer line shortest. A long offer ("¡Pídela ya, está fría!") on two lines is
 * a button half as wide; the planner and the renderer break it at the same word.
 */
export function ctaLines(text: string, lines: 1 | 2): string[] {
  const words = text.trim().split(/\s+/);
  if (lines === 1 || words.length < 2) return [words.join(' ')];
  let best: string[] = [words.join(' ')];
  let longest = Number.POSITIVE_INFINITY;
  for (let at = 1; at < words.length; at += 1) {
    const pair = [words.slice(0, at).join(' '), words.slice(at).join(' ')];
    const longer = Math.max(...pair.map((line) => [...line].length));
    if (longer < longest) {
      longest = longer;
      best = pair;
    }
  }
  return best;
}

/**
 * `image.cta`: a call to action as a designed component rather than a plate behind a line of
 * text. The words come in on `text-in` — the request's copy, never a default — and the component
 * is HTML/CSS the page rasterises, so the canvas and Render's Chrome lane draw the same pixels.
 */
const ctaComponentConfig = z.object({
  /** A button with depth, an offer sticker on a tilt, or an editorial end line under a rule. */
  component: z.enum(CTA_COMPONENTS).default('button'),
  anchor: burnInAnchorSchema.default('bottom-center'),
  /** Nudge off the anchor, as a fraction of the frame's width and height. */
  offsetX: z.number().min(-1).max(1).default(0),
  offsetY: z.number().min(-1).max(1).default(0),
  /** Clear space between the component and the frame edge, as a fraction of the axis it is on. */
  marginFrac: z.number().min(0).max(0.45).default(0.07),
  /** Type size against the calibrated reference headline's bold; 1 IS the reference. */
  scale: z.number().min(0.3).max(3).default(1),
  /** The widest the component may be, as a fraction of the frame width: the type shrinks to fit. */
  maxWidth: z.number().min(0.1).max(1).default(0.9),
  /** Set the words on two balanced lines (see `ctaLines`) instead of one. */
  twoLines: z.boolean().default(false),
  /** The button's face and the sticker's; the end line's rule. Null is near-black. */
  fillHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .default(null),
  /** The words' ink. Null is black or white, whichever reads on the fill. */
  inkHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .default(null),
  /** A face Continuum ships, named by the step; null reads the brand's. */
  family: z.enum(['Anton', 'Montserrat', 'Inter', 'Cormorant Garamond']).nullable().default(null),
});

/** WHERE a mark sits and how strongly it reads. Shared by the still and the clip
 *  burn-ins so one placement means one thing across the catalog. */
const overlayPlacementConfig = z.object({
  position: z
    .enum(['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'])
    .default('top-right'),
  scale: z.number().min(0.01).max(1).default(0.15),
  marginFrac: z.number().min(0).max(0.5).default(0.04),
  opacity: z.number().min(0).max(1).default(1),
});

/** The clip burn-ins add a timed window. A still has no time, so `image.overlay`
 *  takes the placement alone rather than carrying two inert fields. */
const overlayTransformConfig = overlayPlacementConfig.extend({
  startSec: z.number().min(0).nullable().default(null),
  endSec: z.number().min(0).nullable().default(null),
});

// ---------------------------------------------------------------------------
// The catalog
// ---------------------------------------------------------------------------

const singleImageIn: readonly ActionPort[] = [{ handle: 'in', modality: 'image', max: 1 }];
const singleVideoIn: readonly ActionPort[] = [{ handle: 'in', modality: 'video', max: 1 }];
const singleTextIn: readonly ActionPort[] = [{ handle: 'in', modality: 'text', max: 1 }];

export const ACTION_DEFS = {
  // ── image (sync canvas work) ───────────────────────────────────────────────
  'image.grade': {
    id: 'image.grade',
    family: 'image',
    label: 'Colour Grade',
    description: 'Brightness, contrast, saturation and hue, applied to a still.',
    group: 'Colour',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: gradeConfig,
  },
  'image.filter': {
    id: 'image.filter',
    family: 'image',
    label: 'Filter',
    description: 'A named look — noir, vivid, faded, warm, cool or mono.',
    group: 'Colour',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: filterConfig,
  },
  'image.tint': {
    id: 'image.tint',
    family: 'image',
    label: 'Tint',
    description: 'Washes the image toward one colour, by amount.',
    group: 'Colour',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: tintConfig,
  },
  'image.blur': {
    id: 'image.blur',
    family: 'image',
    label: 'Blur',
    description: 'Gaussian blur at a pixel radius.',
    group: 'Colour',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: blurConfig,
  },
  'image.rotate': {
    id: 'image.rotate',
    family: 'image',
    label: 'Rotate',
    description: 'Rotates the image by a quarter turn, or any angle.',
    group: 'Transform',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: z.object({
      degrees: z.number().min(-360).max(360).default(90),
      expand: z.boolean().default(true),
      background: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .nullable()
        .default(null),
    }),
  },
  'image.flip': {
    id: 'image.flip',
    family: 'image',
    label: 'Flip',
    description: 'Mirrors the image horizontally, vertically, or both.',
    group: 'Transform',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: z.object({
      horizontal: z.boolean().default(true),
      vertical: z.boolean().default(false),
    }),
  },
  'image.chromaKey': {
    id: 'image.chromaKey',
    family: 'image',
    label: 'Chroma Key',
    description: 'Knocks a background colour out to transparency.',
    group: 'Transform',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: chromaKeyConfig,
  },
  // `execution: 'sync'` is what the registry's worker⟺video invariant demands, but the
  // runner is an ORCHESTRATED op: it makes an authenticated call out to the matte
  // service. `video.subtitles` already carries the same mismatch in the other
  // direction, and `runAction` consults ORCHESTRATED_OPS before it reads `execution`.
  'image.removeBackground': {
    id: 'image.removeBackground',
    family: 'image',
    label: 'Remove Background',
    description: 'Cuts the subject out of any background — no green screen needed.',
    group: 'Transform',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: removeImageBackgroundConfig,
  },
  'image.upscale': {
    id: 'image.upscale',
    family: 'image',
    label: 'Upscale',
    description: 'Enlarges to 2K, 4K or 8K without changing the composition (Nano Banana 3).',
    group: 'AI Edit',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: upscaleConfig,
  },
  'image.splitLayers': {
    id: 'image.splitLayers',
    family: 'image',
    label: 'Split into Layers',
    description:
      'Splits the image into 3–6 registered layers: a clean background plus transparent foreground elements.',
    group: 'AI Edit',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    outputsCollection: true,
    config: splitLayersConfig,
  },
  'image.cutout': {
    id: 'image.cutout',
    family: 'image',
    label: 'Cut Out Objects',
    description: 'Isolates named objects onto transparent PNGs, one per object.',
    group: 'AI Edit',
    execution: 'sync',
    inputs: [
      { handle: 'in', modality: 'image', max: 1 },
      { handle: 'markup-in', modality: 'image', max: 1, optional: true },
    ],
    output: 'image',
    outputsCollection: true,
    config: cutoutConfig,
  },
  'image.maskEdit': {
    id: 'image.maskEdit',
    family: 'image',
    label: 'Edit with Mask',
    description: 'Changes only the white area of a mask; every other pixel is kept.',
    group: 'AI Edit',
    execution: 'sync',
    inputs: [
      { handle: 'in', modality: 'image', max: 1 },
      { handle: 'mask-in', modality: 'image', max: 1 },
      { handle: 'prompt-in', modality: 'text', max: 1, optional: true },
    ],
    output: 'image',
    config: maskEditConfig,
  },
  'image.layeredSvg': {
    id: 'image.layeredSvg',
    family: 'image',
    label: 'Layered SVG',
    description: 'Rebuilds the image as an editable layered SVG with live text, plus a preview.',
    group: 'AI Edit',
    execution: 'sync',
    inputs: [
      { handle: 'in', modality: 'image', max: 1, optional: true },
      { handle: 'prompt-in', modality: 'text', max: 1, optional: true },
    ],
    output: 'image',
    config: layeredSvgConfig,
  },
  'image.perceptionMap': {
    id: 'image.perceptionMap',
    family: 'image',
    label: 'Depth / Normals / Segments',
    description: 'Renders a pixel-aligned depth, surface-normal or instance-segmentation map.',
    group: 'AI Edit',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: perceptionMapConfig,
  },
  'image.crop': {
    id: 'image.crop',
    family: 'image',
    label: 'Crop to Ratio',
    description: 'Fills a new aspect ratio, cropping what does not fit.',
    group: 'Transform',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: aspectConfig,
  },
  'image.pad': {
    id: 'image.pad',
    family: 'image',
    label: 'Pad to Ratio',
    description: 'Fits a new aspect ratio, filling the margins with a colour.',
    group: 'Transform',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: padConfig,
  },
  'image.text': {
    id: 'image.text',
    family: 'image',
    label: 'Burn In Text',
    description:
      'Burns brand type into a still. The placement is measured from the image — line breaks, size and contrast — rather than guessed, and the ink is always the brand token.',
    group: 'Overlay',
    execution: 'sync',
    inputs: [
      { handle: 'in', modality: 'image', max: 1 },
      { handle: 'text-in', modality: 'text', max: 1 },
    ],
    output: 'image',
    config: textPlacementConfig,
  },
  'image.cta': {
    id: 'image.cta',
    family: 'image',
    label: 'Call To Action',
    description:
      'Sets a call to action over a still as a designed component: a button with depth, an offer sticker or an editorial end line, in the brand face. The words come from the text input.',
    group: 'Overlay',
    execution: 'sync',
    inputs: [
      { handle: 'in', modality: 'image', max: 1 },
      { handle: 'text-in', modality: 'text', max: 1 },
    ],
    output: 'image',
    config: ctaComponentConfig,
  },
  'image.overlay': {
    id: 'image.overlay',
    family: 'image',
    label: 'Burn In Image',
    description:
      'Composites a logo or mark over a still, at a corner or centred, inset from the edge. Same placement the clip burn-ins use.',
    group: 'Overlay',
    execution: 'sync',
    inputs: [
      { handle: 'in', modality: 'image', max: 1 },
      { handle: 'overlay-in', modality: 'image', max: 4 },
    ],
    output: 'image',
    config: overlayPlacementConfig,
  },
  'image.shader': {
    id: 'image.shader',
    family: 'image',
    label: 'Shader Effect',
    description:
      'Applies a curated shader stack to a still. Deferred mode preserves the source media reference and stack; bake materializes modified pixels.',
    group: 'Colour',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    config: shaderActionConfigSchema,
  },
  'image.duplicate': {
    id: 'image.duplicate',
    family: 'image',
    label: 'Duplicate',
    description: 'Emits N copies of its input, as a collection the batch fan-out loops over.',
    group: 'Transform',
    execution: 'sync',
    inputs: singleImageIn,
    output: 'image',
    outputsCollection: true,
    config: z.object({ copies: z.number().int().min(1).max(100).default(2) }),
  },

  // ── video: re-encoding ops go through the splicer worker ───────────────────
  'video.grade': {
    id: 'video.grade',
    family: 'video',
    label: 'Colour Grade',
    description: 'Brightness, contrast, saturation and hue, applied to every frame.',
    group: 'Colour',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: gradeConfig,
  },
  'video.filter': {
    id: 'video.filter',
    family: 'video',
    label: 'Filter',
    description: 'A named look applied across the clip.',
    group: 'Colour',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: filterConfig,
  },
  'video.effect': {
    id: 'video.effect',
    family: 'video',
    label: 'Effect',
    description: 'A transform, flip or blend from the clip effect spec.',
    group: 'Colour',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: z.object({
      preset: z.string().min(1).default('none'),
      intensity: z.number().min(0).max(1).default(1),
    }),
  },
  'video.blur': {
    id: 'video.blur',
    family: 'video',
    label: 'Blur',
    description: 'Gaussian blur across every frame.',
    group: 'Colour',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: blurConfig,
  },
  'video.speed': {
    id: 'video.speed',
    family: 'video',
    label: 'Speed',
    description:
      'Speeds the clip up or slows it down. Audio is dropped on a speed change — pitch-preserving resampling is not implemented.',
    group: 'Time',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: z.object({ rate: z.number().min(0.1).max(8).default(2) }),
  },
  'video.kenBurns': {
    id: 'video.kenBurns',
    family: 'video',
    label: 'Ken Burns',
    description: 'Slow push or pull across the frame.',
    group: 'Time',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: z.object({
      direction: z.enum(['in', 'out', 'left', 'right', 'up', 'down']).default('in'),
      amount: z.number().min(0).max(1).default(0.2),
    }),
  },
  'video.stitch': {
    id: 'video.stitch',
    family: 'video',
    label: 'Stitch',
    description: 'Joins clips end to end, in wiring order.',
    group: 'Assembly',
    execution: 'worker',
    inputs: [{ handle: 'in', modality: 'video', max: 20 }],
    output: 'video',
    config: z.object({
      transition: z.enum(['none', 'crossDissolve']).default('none'),
      transitionSec: z.number().min(0).max(3).default(0.5),
    }),
  },
  'video.audioBed': {
    id: 'video.audioBed',
    family: 'video',
    label: 'Audio Bed',
    description: 'Mixes an audio track under a video clip.',
    group: 'Assembly',
    execution: 'worker',
    inputs: [
      { handle: 'in', modality: 'video', max: 1 },
      { handle: 'audio-in', modality: 'audio', max: 1 },
    ],
    output: 'video',
    config: z
      .object({
        startSec: z.number().min(0).default(0),
        trimStartSec: z.number().min(0).nullable().default(null),
        trimEndSec: z.number().min(0).nullable().default(null),
        volume: z.number().min(0).max(2).default(0.5),
        fadeInSec: z.number().min(0).max(30).default(0.15),
        fadeOutSec: z.number().min(0).max(30).default(0.35),
        segments: z
          .array(
            z
              .object({
                startSec: z.number().min(0),
                trimStartSec: z.number().min(0).nullable().default(null),
                trimEndSec: z.number().min(0).nullable().default(null),
                volume: z.number().min(0).max(2),
                fadeInSec: z.number().min(0).max(30).default(0.05),
                fadeOutSec: z.number().min(0).max(30).default(0.05),
              })
              .refine(
                ({ trimStartSec, trimEndSec }) =>
                  trimStartSec === null || trimEndSec === null || trimEndSec > trimStartSec,
                { message: 'trimEndSec must be greater than trimStartSec', path: ['trimEndSec'] },
              ),
          )
          .max(12)
          .nullable()
          .default(null),
      })
      .refine(
        ({ trimStartSec, trimEndSec }) =>
          trimStartSec === null || trimEndSec === null || trimEndSec > trimStartSec,
        { message: 'trimEndSec must be greater than trimStartSec', path: ['trimEndSec'] },
      ),
  },
  'video.split': {
    id: 'video.split',
    family: 'video',
    label: 'Split',
    description: 'Cuts one clip at a timestamp into two clips.',
    group: 'Assembly',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    outputsCollection: true,
    config: z.object({ atSec: z.number().min(0).default(1) }),
  },
  'video.crop': {
    id: 'video.crop',
    family: 'video',
    label: 'Crop to Ratio',
    description: 'Fills a new aspect ratio, cropping what does not fit.',
    group: 'Transform',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: aspectConfig,
  },
  'video.pad': {
    id: 'video.pad',
    family: 'video',
    label: 'Pad to Ratio',
    description: 'Fits a new aspect ratio, filling the margins with a colour.',
    group: 'Transform',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: padConfig,
  },
  'video.watermark': {
    id: 'video.watermark',
    family: 'video',
    label: 'Watermark',
    description: 'Burns an image into every frame at a corner.',
    group: 'Overlay',
    execution: 'worker',
    inputs: [
      { handle: 'in', modality: 'video', max: 1 },
      { handle: 'overlay-in', modality: 'image', max: 1 },
    ],
    output: 'video',
    config: overlayTransformConfig,
  },
  'video.greenscreen': {
    id: 'video.greenscreen',
    family: 'video',
    label: 'Greenscreen',
    description: 'Keys a background colour out and replaces it with another clip or image.',
    group: 'Overlay',
    execution: 'worker',
    inputs: [
      { handle: 'in', modality: 'video', max: 1 },
      { handle: 'background-in', modality: 'image', max: 1 },
    ],
    output: 'video',
    config: chromaKeyConfig,
  },
  // The `background-in` port mirrors Greenscreen's and is read in `replace` mode only;
  // in `remove` mode the op emits a transparent VP9/WebM and the port goes unused.
  'video.removeBackground': {
    id: 'video.removeBackground',
    family: 'video',
    label: 'Remove Background',
    description: 'Cuts the subject out of every frame — no green screen needed.',
    group: 'Overlay',
    execution: 'worker',
    // The GPU job the clip lane runs on is not reachable in production — every request
    // dies as MATTE_FAILED after the user has waited. The STILL lane is a different job
    // and is unaffected, so only this one is held back. Delete this line when the clip
    // job answers again; `canvas:library-pointer:bench` is the check.
    comingSoon: 'Coming soon — video background removal is not live yet.',
    inputs: [
      { handle: 'in', modality: 'video', max: 1 },
      { handle: 'background-in', modality: 'image', max: 1 },
    ],
    output: 'video',
    config: removeBackgroundConfig,
  },
  'video.reverse': {
    id: 'video.reverse',
    family: 'video',
    label: 'Reverse',
    description: 'Plays the clip and its audio backwards.',
    group: 'Time',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: z.object({}),
  },
  'video.boomerang': {
    id: 'video.boomerang',
    family: 'video',
    label: 'Boomerang',
    description: 'Plays the clip forward, then backward.',
    group: 'Time',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: z.object({ overlapSec: z.number().min(0).max(2).default(0) }),
  },
  'video.longExposure': {
    id: 'video.longExposure',
    family: 'video',
    label: 'Long Exposure',
    description: 'Blends every frame into one still — light trails from motion.',
    group: 'Time',
    execution: 'sync',
    inputs: singleVideoIn,
    output: 'image',
    config: z.object({
      mode: z.enum(['average', 'lighten', 'darken']).default('average'),
      sampleFps: z.number().min(1).max(60).default(12),
    }),
  },
  'video.overlay': {
    id: 'video.overlay',
    family: 'video',
    label: 'Burn In',
    description: 'Composites an image or clip over the video for a timed window.',
    group: 'Overlay',
    execution: 'worker',
    inputs: [
      { handle: 'in', modality: 'video', max: 1 },
      { handle: 'overlay-in', modality: 'image', max: 4 },
    ],
    output: 'video',
    config: overlayTransformConfig,
  },
  'video.subtitles': {
    id: 'video.subtitles',
    family: 'video',
    label: 'Subtitles',
    description: 'Transcribes the clip and burns word-synced captions in.',
    group: 'Overlay',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: z.object({
      preset: z.enum(['pop', 'pulse', 'glide', 'fusion', 'classic', 'boxed']).default('pop'),
      emphasize: z.boolean().default(true),
      language: z.string().nullable().default(null),
      manualCaptions: z
        .array(
          z
            .object({
              text: z.string().trim().min(1).max(200),
              startSec: z.number().min(0),
              endSec: z.number().positive(),
            })
            .refine(({ startSec, endSec }) => endSec > startSec, {
              message: 'endSec must be greater than startSec',
              path: ['endSec'],
            }),
        )
        .max(100)
        // Defaulted, not optional. A custom key still has to be a key the schema
        // DECLARES — configFieldsFor lists it, and `parse({})` has to agree, or the
        // popover advertises a control the config never carries. Its sibling
        // `video.audioBed.segments` is nullable+default for the same reason, and the
        // only reader does Array.isArray(), which cannot tell null from undefined.
        .nullable()
        .default(null),
    }),
  },
  'video.editorialCaptions': {
    id: 'video.editorialCaptions',
    family: 'video',
    label: 'Editorial Captions',
    description:
      'Burns word-timed captions, editorial motion, an optional inset, and a styled CTA.',
    group: 'Overlay',
    execution: 'worker',
    inputs: [
      { handle: 'in', modality: 'video', max: 1 },
      { handle: 'inset-in', modality: 'image', max: 1 },
    ],
    output: 'video',
    config: z.object({
      style: z
        .enum(['focus_blur', 'paper_notes', 'neon_frame', 'editorial_split'])
        .default('focus_blur'),
      words: z
        .array(
          z
            .object({
              text: z.string().trim().min(1).max(80),
              startSec: z.number().nonnegative(),
              endSec: z.number().positive(),
            })
            .refine((word) => word.endSec > word.startSec),
        )
        .max(500)
        .nullable()
        .default(null),
      emphasisPhrases: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
      cta: z.string().trim().max(400).nullable().default(null),
      soundAccents: z.enum(['none', 'subtle']).default('subtle'),
    }),
  },
  'video.extractFrames': {
    id: 'video.extractFrames',
    family: 'video',
    label: 'Extract Frames',
    description: 'Pulls stills out of a clip — evenly spaced, on an interval, or at cuts.',
    group: 'Frames',
    execution: 'sync',
    inputs: singleVideoIn,
    output: 'image',
    outputsCollection: true,
    config: z.object({
      mode: z.enum(['single', 'evenly', 'interval', 'sceneChange']).default('evenly'),
      count: z.number().int().min(1).max(60).default(6),
      intervalSec: z.number().min(0.1).max(60).default(1),
      atSec: z.number().min(0).default(0),
      threshold: z.number().min(0).max(1).default(0.12),
    }),
  },
  'video.frameGrid': {
    id: 'video.frameGrid',
    family: 'video',
    label: 'Frame Grid',
    description: 'Tiles sampled frames into one contact-sheet image.',
    group: 'Frames',
    execution: 'sync',
    inputs: singleVideoIn,
    output: 'image',
    config: z.object({
      columns: z.number().int().min(1).max(8).default(3),
      rows: z.number().int().min(1).max(8).default(3),
      cellWidth: z.number().int().min(64).max(1024).default(480),
      gap: z.number().int().min(0).max(64).default(8),
      background: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .default('#000000'),
    }),
  },
  'video.shader': {
    id: 'video.shader',
    family: 'video',
    label: 'Shader Effect',
    description:
      'Applies a curated shader stack to a clip. Deferred mode preserves the source media reference and stack; bake materializes a modified video.',
    group: 'Colour',
    execution: 'worker',
    inputs: singleVideoIn,
    output: 'video',
    config: shaderActionConfigSchema,
  },

  // ── text (pure) ────────────────────────────────────────────────────────────
  'text.split': {
    id: 'text.split',
    family: 'text',
    label: 'Split Text',
    description: 'Breaks text into a list — by line, by comma, or on your own separator.',
    group: 'Text',
    execution: 'sync',
    inputs: singleTextIn,
    output: 'text',
    outputsCollection: true,
    config: z.object({
      mode: z
        .enum(['newline', 'comma', 'custom', 'regex', 'paragraph', 'lineCount', 'charCount'])
        .default('newline'),
      separator: z.string().default(''),
      trim: z.boolean().default(true),
      skipEmpty: z.boolean().default(true),
      size: z.number().int().min(1).max(10_000).default(1),
      maxParts: z.number().int().min(1).max(100).nullable().default(null),
    }),
  },
  'text.findReplace': {
    id: 'text.findReplace',
    family: 'text',
    label: 'Find & Replace',
    description: 'Swaps every occurrence of one string for another.',
    group: 'Text',
    execution: 'sync',
    inputs: singleTextIn,
    output: 'text',
    config: z.object({
      find: z.string().default(''),
      replace: z.string().default(''),
      caseSensitive: z.boolean().default(false),
      regex: z.boolean().default(false),
      wholeWord: z.boolean().default(false),
    }),
  },
  'text.concat': {
    id: 'text.concat',
    family: 'text',
    label: 'Join Text',
    description: 'Joins several text inputs into one, in wiring order.',
    group: 'Text',
    execution: 'sync',
    inputs: [{ handle: 'in', modality: 'text', max: 10 }],
    output: 'text',
    config: z.object({
      separator: z.string().default('\n'),
      prefix: z.string().default(''),
      suffix: z.string().default(''),
      trim: z.boolean().default(false),
      skipEmpty: z.boolean().default(true),
    }),
  },
} satisfies Record<ActionId, ActionDef>;

/** The definition for an id, when it is one. Accepts `unknown` so callers can hand it
 *  raw node data without narrowing first. */
export const actionDef = (id?: unknown): ActionDef | undefined =>
  isActionId(id) ? ACTION_DEFS[id] : undefined;

/** The modality an action node emits, or undefined when its op is not set yet. */
export const actionOutputModality = (id?: unknown): ActionModality | undefined =>
  actionDef(id)?.output;

/** The input port an action exposes under `handle`, when it has one. */
export const actionInputPort = (id: unknown, handle: string): ActionPort | undefined =>
  actionDef(id)?.inputs.find((port) => port.handle === handle);

/** "the lamp, the armchair" → ["the lamp", "the armchair"]: commas or new lines split. */
const listOf = (value: unknown): string[] =>
  typeof value === 'string'
    ? value
        .split(/[,\n]/)
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

/** The actions that run as one Nano Banana 3 call (Remove Background only on that engine). */
export const NANO_BANANA_3_ACTION_IDS = [
  'image.upscale',
  'image.splitLayers',
  'image.cutout',
  'image.maskEdit',
  'image.layeredSvg',
  'image.perceptionMap',
] as const satisfies readonly ActionId[];

/** One Nano Banana 3 request, built from an action node: the browser and the server both send this. */
export interface NanoBanana3ActionCall {
  readonly options: NanoBanana3Options;
  readonly imageSize?: ImageSize;
  readonly aspectRatio?: (typeof NANO_BANANA_3_ASPECT_RATIOS)[number];
  /** The task's free text: an edit, an SVG brief or steering. Empty sends none of its own. */
  readonly prompt: string;
}

/**
 * The request an action node makes, or `null` when the node is not a Nano Banana 3 call —
 * any other action, or Remove Background on the matte engine. `wiredPrompt` is text from a
 * `prompt-in` wire, which wins over the config's own prompt.
 */
export function nanoBanana3ActionCall(
  actionId: unknown,
  rawConfig: unknown,
  wiredPrompt = '',
): NanoBanana3ActionCall | null {
  const def = actionDef(actionId);
  if (!def) return null;
  const parsed = def.config.safeParse(rawConfig ?? {});
  if (!parsed.success) return null;
  const config = parsed.data as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const thinking = config.thinking as NanoBanana3Options['thinking_level'];
  switch (def.id) {
    case 'image.upscale':
      return {
        options: {
          task: 'upscale',
          background: config.background as NanoBanana3Options['background'],
        },
        imageSize: config.size as ImageSize,
        prompt: '',
      };
    case 'image.splitLayers': {
      const names = listOf(config.layerNames);
      return {
        options: {
          task: 'split_layers',
          layer_count: config.layerCount as number,
          ...(names.length ? { layer_names: names } : {}),
          thinking_level: thinking,
        },
        imageSize: config.size as ImageSize,
        aspectRatio: config.aspectRatio as NanoBanana3ActionCall['aspectRatio'],
        prompt: '',
      };
    }
    case 'image.cutout': {
      const targets = listOf(config.targets);
      return {
        options: {
          task: 'cutout',
          cutout_targets: targets.length ? targets : ['the main subject'],
          cutout_placement: config.placement as NanoBanana3Options['cutout_placement'],
          thinking_level: thinking,
        },
        imageSize: config.size as ImageSize,
        prompt: '',
      };
    }
    case 'image.maskEdit':
      return {
        options: {
          task: 'mask_edit',
          background: config.background as NanoBanana3Options['background'],
          thinking_level: thinking,
        },
        imageSize: config.size as ImageSize,
        prompt: text(wiredPrompt) || text(config.prompt),
      };
    case 'image.layeredSvg':
      return {
        options: { task: 'layered_svg', thinking_level: thinking },
        imageSize: config.size as ImageSize,
        aspectRatio: config.aspectRatio as NanoBanana3ActionCall['aspectRatio'],
        prompt: text(wiredPrompt) || text(config.prompt),
      };
    case 'image.perceptionMap':
      return {
        options: {
          task: 'perception',
          perception: config.map as NanoBanana3Options['perception'],
          thinking_level: thinking,
        },
        imageSize: config.size as ImageSize,
        prompt: text(config.focus),
      };
    case 'image.removeBackground':
      if (config.engine !== 'nano-banana-3' || config.mode !== 'remove') return null;
      return {
        options: {
          task: 'cutout',
          cutout_targets: ['the main subject'],
          cutout_placement: 'in_place',
        },
        prompt: '',
      };
    default:
      return null;
  }
}

/** Durable image outputs, including the SVG and its raster preview. */
export function nanoBanana3ActionOutputCount(actionId: unknown, config: unknown): number {
  const call = nanoBanana3ActionCall(actionId, config);
  switch (call?.options.task) {
    case 'layered_svg':
      return 2;
    case 'split_layers':
      return call.options.layer_count ?? 4;
    case 'cutout':
      return call.options.cutout_targets?.length ?? 1;
    default:
      return 1;
  }
}

export function nanoBanana3ActionOutputIndex(handle?: string | null): number | undefined {
  const matched = /^out-([0-5])$/.exec(handle ?? '');
  return matched ? Number(matched[1]) : undefined;
}

/** The canvas's Nano Banana 3 action route: one Library image in, every output registered. */
export const NANO_BANANA_3_ACTION_ROUTE = '/api/ai-studio/nano-banana-3/action';

export const nanoBanana3ActionRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    actionId: z.enum([...NANO_BANANA_3_ACTION_IDS, 'image.removeBackground']),
    config: z.record(z.string(), z.unknown()).default({}),
    sourceAssetId: z.string().uuid().optional(),
    sourceVersionId: z.string().uuid().optional(),
    /** The white-is-editable mask of an Edit with Mask. */
    maskAssetId: z.string().uuid().optional(),
    maskVersionId: z.string().uuid().optional(),
    /** An annotated copy of the base photo for a visual-markup cutout. */
    markupAssetId: z.string().uuid().optional(),
    markupVersionId: z.string().uuid().optional(),
    /** Text wired into `prompt-in`; wins over the config's own prompt. */
    prompt: z.string().max(4000).default(''),
  })
  .strict()
  .superRefine((input, ctx) => {
    const call = nanoBanana3ActionCall(input.actionId, input.config, input.prompt);
    const issue = (path: keyof typeof input, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (!call?.options.task) {
      issue('config', 'Invalid Nano Banana 3 action configuration.');
      return;
    }
    const task = call.options.task;
    if (IMAGE_TASKS_REQUIRING_SOURCE.has(task) && !input.sourceAssetId)
      issue('sourceAssetId', 'This action needs a source image.');
    if (task === 'layered_svg' && !input.sourceAssetId && !call.prompt)
      issue('prompt', 'Provide a source image or an SVG brief.');
    if (task === 'mask_edit' && (!input.maskAssetId || !call.prompt))
      issue('maskAssetId', 'A mask edit needs both a PNG mask and an edit prompt.');
    if (task !== 'mask_edit' && input.maskAssetId)
      issue('maskAssetId', 'Only a mask edit accepts a mask.');
    if (task !== 'cutout' && input.markupAssetId)
      issue('markupAssetId', 'Only cutouts accept a markup image.');
    if (input.markupAssetId === input.sourceAssetId && input.markupAssetId)
      issue('markupAssetId', 'The markup image must be distinct from the source.');
    for (const [asset, version] of [
      ['sourceAssetId', 'sourceVersionId'],
      ['maskAssetId', 'maskVersionId'],
      ['markupAssetId', 'markupVersionId'],
    ] as const)
      if (input[version] && !input[asset]) issue(version, 'A version needs its asset id.');
  });
export type NanoBanana3ActionRequest = z.infer<typeof nanoBanana3ActionRequestSchema>;

export const nanoBanana3ActionOutputSchema = z.object({
  assetId: z.string().uuid(),
  versionId: z.string().uuid(),
  bucket: z.string(),
  storagePath: z.string(),
  signedUrl: z.string().nullable(),
  mimeType: z.string(),
  role: imageOutputRoleSchema,
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});
export type NanoBanana3ActionOutput = z.infer<typeof nanoBanana3ActionOutputSchema>;

/** Outputs in the model's order: layer 0 (the background) first, cutouts in target order. */
export const nanoBanana3ActionResponseSchema = z.object({
  outputs: z.array(nanoBanana3ActionOutputSchema).min(1),
});
export type NanoBanana3ActionResponse = z.infer<typeof nanoBanana3ActionResponseSchema>;
