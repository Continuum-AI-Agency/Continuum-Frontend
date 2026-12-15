// A layered Photoshop or Illustrator file, or a Premiere Pro project → an editable After Effects
// template.
//
// The Backend reads what only it can read cheaply (ag-psd: text engine data, visibility, smart
// objects, artboards) and sends the forge a plan; the forge imports the file the way After
// Effects' own "Import As Composition" does and writes the project around it. The map that comes
// back is the same `hyperframes-map.json` every authored package carries. A Premiere project is not
// read here at all: the forge fetches its whole package and writes the project from it.

import { z } from 'zod';
import { hyperframesAepChannelSchema, hyperframesAepKeySchema } from './scene';

export const designImportSourceSchema = z.enum(['photoshop', 'illustrator', 'premiere']);
export type DesignImportSource = z.infer<typeof designImportSourceSchema>;
/** A layered still, read into a `DesignPlan` by the Backend. */
export const layeredDesignSourceSchema = designImportSourceSchema.exclude(['premiere']);
export type LayeredDesignSource = z.infer<typeof layeredDesignSourceSchema>;

const boxSchema = z
  .object({ x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive() })
  .strict();

/** One style run of a text layer: characters [start, end) in UTF-16 units of `value`. */
export const designTextRunSchema = z
  .object({
    start: z.number().int().nonnegative(),
    end: z.number().int().positive(),
    postScriptName: z.string().min(1).nullable(),
    fontSizePx: z.number().positive(),
    lineHeightPx: z.number().positive(),
    letterSpacingPx: z.number(),
    color: z.string().regex(/^#[0-9a-f]{6}$/),
  })
  .strict();
export type DesignTextRun = z.infer<typeof designTextRunSchema>;

/** A Photoshop text layer, already in document pixels (the layer transform applied). */
export const designTextSpecSchema = z
  .object({
    value: z.string(),
    postScriptName: z.string().min(1).nullable(),
    fontFamily: z.string().min(1),
    fontWeight: z.number().int().min(100).max(1000),
    italic: z.boolean(),
    fontSizePx: z.number().positive(),
    lineHeightPx: z.number().positive(),
    letterSpacingPx: z.number(),
    align: z.enum(['left', 'center', 'right', 'justify']),
    color: z.string().regex(/^#[0-9a-f]{6}$/),
    uppercase: z.boolean(),
    box: boxSchema,
    /** Present when the layer mixes styles; the fields above are then its dominant run. */
    runs: z.array(designTextRunSchema).optional(),
  })
  .strict();
export type DesignTextSpec = z.infer<typeof designTextSpecSchema>;

export const designLeafKindSchema = z.enum(['text', 'smart', 'pixel', 'shape']);

const hexSchema = z.string().regex(/^#[0-9a-f]{6}$/);
const designKeysSchema = z.partialRecord(
  hyperframesAepChannelSchema,
  z.array(hyperframesAepKeySchema).min(2),
);

/** The Photoshop layer styles After Effects draws natively (its own Layer Styles, 1:1). */
export const designLayerStyleKindSchema = z.enum([
  'dropShadow',
  'innerShadow',
  'outerGlow',
  'innerGlow',
  'satin',
  'colorOverlay',
  'stroke',
]);
export const designLayerStyleChannelSchema = z.enum([
  'opacity',
  'size',
  'distance',
  'angle',
  'spread',
]);

/**
 * One layer style as the file sets it, in document pixels and degrees. `keys` animate it (a
 * Photoshop style track or Frame Animation): absolute values — `opacity` 0..1, `spread` 0..1 —
 * never relative, because a layer's pixels never carry its styles.
 */
export const designLayerStyleSchema = z
  .object({
    kind: designLayerStyleKindSchema,
    color: hexSchema.nullable(),
    opacity: z.number().min(0).max(1),
    /** Blur / glow size, stroke width. */
    size: z.number().nonnegative().nullable(),
    /** Shadow / satin offset. */
    distance: z.number().nullable(),
    /** The light's direction. */
    angle: z.number().nullable(),
    /** Photoshop's choke (shadows) or spread, 0..1. */
    spread: z.number().min(0).max(1).nullable(),
    /** A stroke's side of the edge. */
    position: z.enum(['outside', 'inside', 'center']).nullable(),
    keys: z
      .partialRecord(designLayerStyleChannelSchema, z.array(hyperframesAepKeySchema).min(2))
      .optional(),
  })
  .strict();
export type DesignLayerStyle = z.infer<typeof designLayerStyleSchema>;

/**
 * One drawable layer, in paint order, with everything its groups did to it already resolved:
 * visibility and opacity multiplied down from every enclosing group, and group masks and a
 * clipping base baked into its pixels. Groups themselves are gone — a design import flattens
 * them, so every layer can be a field of the delivery comp.
 */
export const designLeafSchema = z
  .object({
    /** Photoshop layer id (`lyid`); `<id>.png` in the pixels zip. */
    id: z.number().int(),
    name: z.string(),
    kind: designLeafKindSchema,
    /** The layer's own box in document pixels. */
    box: boxSchema,
    hidden: z.boolean(),
    /** Layer × fill × every enclosing group's opacity, 0..1. */
    opacity: z.number().min(0).max(1),
    /** ag-psd's blend name (`normal`, `multiply`, …). */
    blendMode: z.string().min(1),
    /** The artboard it sits on, or null for a document without artboards. */
    artboardId: z.number().int().nullable(),
    /** Explicit editor dimensions; other dimensions keep the importer's measured room. */
    textBoxOverride: z
      .object({ w: z.number().positive().optional(), h: z.number().positive().optional() })
      .strict()
      .optional(),
    /** A PNG of it is in the pixels zip (every non-text leaf with pixels). */
    pixels: z.boolean(),
    text: designTextSpecSchema.nullable(),
    /**
     * Photoshop timeline motion, relative to the layer as the file shows it (its record is the
     * state at the file's current time): `x`/`y` px offsets, `scaleX`/`scaleY` multipliers,
     * `rotation` degrees added, `opacity` 0..1 multiplied by `opacity` above. Absent = a still.
     */
    keys: designKeysSchema.optional(),
    /** When the layer is on the timeline; absent = the whole comp. */
    inSec: z.number().nonnegative().optional(),
    outSec: z.number().positive().optional(),
    /** The moving group it belongs to (a `groups[].id`): After Effects parents it to that group. */
    parentId: z.number().int().optional(),
    styles: z.array(designLayerStyleSchema).optional(),
  })
  .strict();
export type DesignLeaf = z.infer<typeof designLeafSchema>;

/**
 * A Photoshop group that moves: its layers are parented to it, so its motion carries them.
 * `x`/`y` offsets and `scaleX`/`scaleY`/`rotation` relative to the group as the file shows it;
 * `opacity` absolute, multiplied onto every layer inside.
 */
export const designGroupSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    artboardId: z.number().int().nullable(),
    /** The moving group it sits in, if any. */
    parentId: z.number().int().nullable(),
    keys: designKeysSchema,
  })
  .strict();
export type DesignGroup = z.infer<typeof designGroupSchema>;

/**
 * A Photoshop timeline audio clip. Photoshop links the sound (it is not inside the .psd): the
 * import finds a Library file of the same name. The clip's source starts at `startSec` on the
 * timeline and plays `inSec`..`outSec` of timeline time.
 */
export const designAudioClipSchema = z
  .object({
    fileName: z.string().min(1),
    startSec: z.number(),
    inSec: z.number().nonnegative(),
    outSec: z.number().positive(),
    /** 0..1 of full level. */
    volume: z.number().min(0),
  })
  .strict();
export type DesignAudioClip = z.infer<typeof designAudioClipSchema>;

export const designArtboardSchema = boxSchema
  .extend({ id: z.number().int(), name: z.string().min(1) })
  .strict();
export type DesignArtboard = z.infer<typeof designArtboardSchema>;

export const designPlanSchema = z
  .object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    /** A Photoshop timeline's length. Absent = a still, written as a one-frame comp. */
    durationSec: z.number().positive().optional(),
    /** Groups that move; their layers name them as `parentId`. */
    groups: z.array(designGroupSchema).optional(),
    audio: z.array(designAudioClipSchema).optional(),
    /** Bottom of the stack first. */
    leaves: z.array(designLeafSchema),
    artboards: z.array(designArtboardSchema),
    /** What the plan could not carry, named — never dropped silently. */
    unmapped: z.array(z.object({ elementId: z.string(), feature: z.string() }).strict()),
  })
  .strict();
export type DesignPlan = z.infer<typeof designPlanSchema>;

const forgeUploadTargetSchema = z
  .object({ url: z.url(), headers: z.record(z.string(), z.string()).optional() })
  .strict();

/** `POST /v1/aep/import-design` on template-forge. */
export const forgeDesignImportRequestSchema = z
  .object({
    version: z.literal(1),
    source: layeredDesignSourceSchema,
    title: z.string().min(1),
    /** The source itself — Illustrator only; a Photoshop import travels as `psd`. */
    file: z
      .object({ url: z.url(), fileName: z.string().min(1) })
      .strict()
      .nullable(),
    fonts: z.array(
      z
        .object({
          family: z.string().min(1),
          fontWeight: z.number().int().min(100).max(1000),
          italic: z.boolean(),
          url: z.url(),
        })
        .strict(),
    ),
    /**
     * Photoshop only: the leaves in paint order, and a zip of every non-text leaf's own pixels
     * (`<layer id>.png`, masks and clipping applied, at its box) — each layer's footage AND its
     * default, so a field left alone renders exactly what the designer drew.
     */
    design: z.object({ plan: designPlanSchema, pixelsUrl: z.url() }).strict().nullable(),
    /** The plan's audio clips the Library holds, each with a URL the forge fetches once. */
    audio: z.array(designAudioClipSchema.extend({ url: z.url() }).strict()).optional(),
    /** A signed PUT target for the zip: a PSD package reaches 250 MB, too big to carry as base64. */
    upload: forgeUploadTargetSchema,
  })
  .strict();
export type ForgeDesignImportRequest = z.infer<typeof forgeDesignImportRequestSchema>;

/**
 * `POST /v1/aep/import-design` for a Premiere Pro project. `packageUrl` is a signed GET of the
 * Library's file: a `.prproj`, or a zip of one top-level folder holding `<name>.prproj`, `media/…`
 * and `media.json` (`{ version: 1, media: [{ path, file }] }`). The forge answers like a design
 * import, plus `unmapped`: what the project holds that the template does not carry. It refuses
 * (422) with `premiere_package_invalid`, `premiere_media_missing`, `premiere_media_offline`,
 * `premiere_no_sequences` or `PARSE_FAILED`.
 */
export const forgePremiereImportRequestSchema = z
  .object({
    version: z.literal(1),
    source: z.literal('premiere'),
    title: z.string().min(1),
    design: z.object({ packageUrl: z.url() }).strict(),
    upload: forgeUploadTargetSchema,
  })
  .strict();
export type ForgePremiereImportRequest = z.infer<typeof forgePremiereImportRequestSchema>;

/**
 * `POST /api/ai-studio/templates/:assetId/import-design` — a Library PSD/AI/Premiere project as a
 * Forge template. `revisionOf` names a template of the same brand: the import becomes its next
 * revision (answered with that template's id and `status: 'revised'`) instead of a new template.
 */
export const designImportRequestSchema = z
  .object({ brandId: z.uuid(), revisionOf: z.uuid().optional() })
  .strict();
export type DesignImportRequest = z.infer<typeof designImportRequestSchema>;

export const designImportResponseSchema = z
  .object({
    /** The Library asset holding the authored package — the Forge template's source. */
    assetId: z.string().min(1),
    parseState: z.string().min(1),
    status: z.enum(['created', 'exists', 'revised']),
  })
  .strict();
export type DesignImportResponse = z.infer<typeof designImportResponseSchema>;

/**
 * An approved front-to-back arrangement of one artboard: the same layers, stacked in `order`. It
 * becomes its own delivery comp named `name`, sharing every field by layer name, so a render row
 * picks it like a format. Groups, masks and clipping are baked into each layer's pixels at import,
 * so ANY order of an artboard's layers is a valid 2D stack — nothing can be un-clipped by a move.
 */
export const designArrangementSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    /** The artboard it re-stacks; null for a document without artboards (the canvas). */
    artboardId: z.number().int().nullable(),
    /** Every layer of that artboard exactly once, by Photoshop layer id, bottom of the stack first. */
    order: z.array(z.number().int()).min(1),
  })
  .strict();
export type DesignArrangement = z.infer<typeof designArrangementSchema>;

/** `GET /api/ai-studio/templates/:assetId/design-layers` — what a design-import template stacks. */
export const designLayersResponseSchema = z
  .object({
    source: layeredDesignSourceSchema,
    /** The source file's artboards; a document without artboards is one canvas with id null. */
    artboards: z.array(
      z
        .object({
          id: z.number().int().nullable(),
          name: z.string().min(1),
          w: z.number().positive(),
          h: z.number().positive(),
        })
        .strict(),
    ),
    /** Every layer, bottom of the stack first, as the file stacks it. */
    layers: z.array(
      z
        .object({
          id: z.number().int(),
          name: z.string(),
          kind: designLeafKindSchema,
          artboardId: z.number().int().nullable(),
          hidden: z.boolean(),
        })
        .strict(),
    ),
    arrangements: z.array(designArrangementSchema),
  })
  .strict();
export type DesignLayersResponse = z.infer<typeof designLayersResponseSchema>;

/** `PUT /api/ai-studio/templates/:assetId/design-arrangements` — the whole approved set. */
export const designArrangementsRequestSchema = z
  .object({ brandId: z.uuid(), arrangements: z.array(designArrangementSchema).max(12) })
  .strict();
export type DesignArrangementsRequest = z.infer<typeof designArrangementsRequestSchema>;

export const designArrangementsResponseSchema = z
  .object({
    /** The template's new source revision: the file re-authored with one comp per arrangement. */
    versionId: z.string().min(1),
    parseState: z.string().min(1),
    /** Every delivery comp the revision carries — the file's own, then each arrangement. */
    comps: z.array(z.string()),
    arrangements: z.array(designArrangementSchema),
  })
  .strict();
export type DesignArrangementsResponse = z.infer<typeof designArrangementsResponseSchema>;

/** Layer footage conversion, preserving the uploaded AEP rather than authoring a new timeline. */
export const forgeArtworkRepairRequestSchema = z
  .object({
    filename: z.string().min(1),
    inlineBase64: z.string().min(1),
    artwork: z
      .array(
        z
          .object({
            file: z.string().min(1),
            source: layeredDesignSourceSchema,
            width: z.number().int().positive(),
            height: z.number().int().positive(),
            layers: z.array(
              z
                .object({
                  id: z.number().int(),
                  name: z.string(),
                  pixel: z.string().min(1),
                  x: z.number(),
                  y: z.number(),
                  w: z.number().positive(),
                  h: z.number().positive(),
                })
                .strict(),
            ),
          })
          .strict(),
      )
      .max(128),
  })
  .strict();
export type ForgeArtworkRepairRequest = z.infer<typeof forgeArtworkRepairRequestSchema>;
export const forgeArtworkRepairResponseSchema = z
  .object({
    filename: z.string().min(1),
    inlineBase64: z.string().min(1),
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
    repairs: z.number().int().nonnegative(),
  })
  .strict();

export const forgeArtworkInspectionSchema = z
  .object({ files: z.array(z.string().min(1)).max(128) })
  .strict();
