// What we learned by opening an uploaded project file.
//
// One shape for every design source — After Effects, Figma, later Photoshop — so a template
// card, a font pre-flight and a search facet do not each learn a different vocabulary. The
// producers differ wildly (py_aep reads a reverse-engineered RIFX container; Figma returns
// documented JSON) and that is exactly why the shape they agree on is worth pinning here.
//
// Deliberately NOT in this shape: semantic roles. No generic role deriver exists — the only
// one in the tree is hardcoded to one client's comp names — and a guessed role is worse than
// no role, because it silently binds the wrong field. Slots come out typed and unlabelled.

import { z } from 'zod';
import { slotPlacementSchema } from '../ai-studio/api-render-fit';
import { apiRenderVariableKindSchema } from '../ai-studio/api-renders';
import { LIBRARY_PROJECT_FILE_MAX_BYTES } from './asset-formats';
import { type FontLicenceScope, fontLicenceScopeSchema } from './fonts';
import { hyperframesStructureSchema } from './hyperframes';
import { presentationDocumentSchema } from './presentation';
import { templateAuthoringKeyframesInventorySchema } from './template-authoring-keyframes';

const maskSourceBoundsSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
  })
  .strict();
const maskSourceLocalToCompSchema = z
  .object({
    matrix: z.tuple([
      z.number().finite(),
      z.number().finite(),
      z.number().finite(),
      z.number().finite(),
      z.number().finite(),
      z.number().finite(),
    ]),
    corners: z.tuple([
      z.tuple([z.number().finite(), z.number().finite()]),
      z.tuple([z.number().finite(), z.number().finite()]),
      z.tuple([z.number().finite(), z.number().finite()]),
      z.tuple([z.number().finite(), z.number().finite()]),
    ]),
    verifiedWithPyAep: z.literal(true),
  })
  .strict();
export const templateLayerPositionSourceSchema = z
  .object({
    kind: z.enum([
      'native-composition-default',
      'explicit',
      'keyframed',
      'expression',
      'separated',
      'pending',
    ]),
    value: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).nullable(),
    reason: z.string().nullable(),
  })
  .strict();
export const templateMaskSourceGeometrySchema = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('authored'),
      coordinateSpace: z.literal('layer-source-pixels'),
      sourceKind: z.literal('shape-path'),
      draftNodeId: z.string().uuid(),
      workspaceChecksum: z.string().regex(/^[a-f0-9]{64}$/i),
      target: z.union([
        z.object({ compId: z.number().int().positive(), artboardId: z.null() }).strict(),
        z.object({ compId: z.null(), artboardId: z.string().uuid() }).strict(),
      ]),
      bounds: maskSourceBoundsSchema,
      anchor: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
      position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
      scale: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
      rotation: z.number().finite(),
      localToComp: z
        .object({
          matrix: z.tuple([
            z.number().finite(),
            z.number().finite(),
            z.number().finite(),
            z.number().finite(),
            z.number().finite(),
            z.number().finite(),
          ]),
          corners: z.tuple([
            z.tuple([z.number().finite(), z.number().finite()]),
            z.tuple([z.number().finite(), z.number().finite()]),
            z.tuple([z.number().finite(), z.number().finite()]),
            z.tuple([z.number().finite(), z.number().finite()]),
          ]),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      status: z.literal('verified'),
      coordinateSpace: z.literal('layer-source-pixels'),
      sourceKind: z.enum(['shape-path', 'footage', 'solid', 'precomposition']),
      sourceRef: z
        .object({
          kind: z.enum(['native-path', 'footage-item', 'solid-item', 'composition-item']),
          id: z.number().int().nullable(),
          name: z.string().nullable(),
        })
        .strict(),
      bounds: maskSourceBoundsSchema,
      anchor: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
      position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
      scale: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
      rotation: z.number().finite(),
      localToComp: maskSourceLocalToCompSchema,
      measurement: z.string().min(1),
      packageSha256: z.string().regex(/^[a-f0-9]{64}$/i),
      sourceAepSha256: z.string().regex(/^[a-f0-9]{64}$/i),
      compId: z.number().int().positive(),
      layerUid: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      status: z.literal('pending'),
      reason: z.string().min(1),
      packageSha256: z.string().regex(/^[a-f0-9]{64}$/i),
      sourceAepSha256: z.string().regex(/^[a-f0-9]{64}$/i),
      compId: z.number().int().positive(),
      layerUid: z.number().int().positive(),
    })
    .strict(),
]);
export type TemplateMaskSourceGeometry = z.infer<typeof templateMaskSourceGeometrySchema>;
export type TemplateAuthoredMaskGeometry = Extract<
  TemplateMaskSourceGeometry,
  { status: 'authored' }
>;

/** Geometry is a writer expectation until compilation joins it to a Rust/Python readback. */
export function authoredShapeMaskGeometry(input: {
  draftNodeId: string;
  workspaceChecksum: string;
  target: TemplateAuthoredMaskGeometry['target'];
  position: readonly [number, number];
  size: readonly [number, number];
  scale?: readonly [number, number];
  rotation?: number;
}): TemplateAuthoredMaskGeometry {
  const [x, y] = input.position;
  const [width, height] = input.size;
  const bounds = { x: -width / 2, y: -height / 2, width, height };
  const [sx, sy] = input.scale ?? [100, 100];
  const rotation = input.rotation ?? 0;
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const a = (cos * sx) / 100;
  const b = (sin * sx) / 100;
  const c = (-sin * sy) / 100;
  const d = (cos * sy) / 100;
  const matrix: [number, number, number, number, number, number] = [a, b, c, d, x, y];
  const point = (px: number, py: number): [number, number] => [
    a * px + c * py + x,
    b * px + d * py + y,
  ];
  const corners: [[number, number], [number, number], [number, number], [number, number]] = [
    point(bounds.x, bounds.y),
    point(bounds.x + width, bounds.y),
    point(bounds.x + width, bounds.y + height),
    point(bounds.x, bounds.y + height),
  ];
  return {
    status: 'authored',
    coordinateSpace: 'layer-source-pixels',
    sourceKind: 'shape-path',
    draftNodeId: input.draftNodeId,
    workspaceChecksum: input.workspaceChecksum,
    target: input.target,
    bounds,
    anchor: [0, 0, 0],
    position: [x, y, 0],
    scale: [sx, sy, 100],
    rotation,
    localToComp: { matrix, corners },
  };
}

/**
 * The largest project file the Forge can actually accept, in bytes — the ONE number.
 *
 * There are four ceilings on this path and only the smallest is ever real. Measured against the
 * live project on 2026-09-23, via the Management API and `storage.buckets`:
 *
 * | Ceiling | Value | Binding? |
 * |---|---|---|
 * | Supabase **project-global** upload limit (Settings → Storage) | 5 GB since 2026-12-29 | no |
 * | `storage.buckets.file_size_limit` for `media-source` | 5 GB | no |
 * | Template Forge's own package limit | 250 MB | at the same number as this constant |
 * | `library-upload`'s register-time refusal | this constant | **yes, once deployed** |
 *
 * The project-global cap was the binding one while it sat at 50 MB and nothing in this project
 * had ever stored an object over 46.8 MB. It is readable from neither SQL nor the browser — only
 * the Management API — which is why it was copied by hand into the drop zone and then drifted
 * from the two bench scripts and the edge function, giving four different answers to one
 * question. Read it before believing this table:
 *
 *   curl -H "Authorization: Bearer $TOKEN" \
 *     https://api.supabase.com/v1/projects/<ref>/config/storage
 *
 * And the edge function's copy is only as real as its last deploy: on 2026-09-23 the LIVE
 * function still held 5 GB (its pre-2026-09-20 value) while this repo had said 50 MB for days,
 * so the only thing that ever refused an 85 MB package was the project-global cap. A committed
 * ceiling is not an enforced one.
 *
 * So this number is NOT trusted: `forge:intake:e2e:bench` proves the effective ceiling
 * empirically by pushing one byte over it and requiring the upload to refuse. Change this when
 * the dashboard changes and let the bench tell you if you are wrong.
 */
export const FORGE_PROJECT_FILE_MAX_BYTES = LIBRARY_PROJECT_FILE_MAX_BYTES;

/** The same ceiling in whole MB, for the sentence a refusal shows a person. */
export const FORGE_PROJECT_FILE_MAX_MB = Math.floor(FORGE_PROJECT_FILE_MAX_BYTES / (1024 * 1024));

export const templateSourceFamilySchema = z.enum([
  'after_effects',
  'after_effects_package',
  'figma',
  'photoshop',
  'blender',
  'hyperframes',
  'presentation',
  'web_component',
  'unity',
]);
export type TemplateSourceFamily = z.infer<typeof templateSourceFamilySchema>;

/** What a template was authored in, as a person sorts by it — not the package family it arrived as. */
export const templateSourceKindSchema = z.enum([
  'photoshop',
  'illustrator',
  'after_effects',
  'premiere',
  'figma',
  'hyperframes',
  'blender',
  'presentation',
  'web_component',
  'unity',
  'other',
]);
export type TemplateSourceKind = z.infer<typeof templateSourceKindSchema>;

/** How a person reads each kind, in the order the Templates filter lists them. */
export const TEMPLATE_SOURCE_KIND_LABELS: Record<TemplateSourceKind, string> = {
  photoshop: 'Photoshop',
  illustrator: 'Illustrator',
  after_effects: 'After Effects',
  premiere: 'Premiere Pro',
  figma: 'Figma',
  hyperframes: 'HyperFrames',
  blender: 'Blender',
  presentation: 'Presentation',
  web_component: 'Web component',
  unity: 'Unity',
  other: 'Other',
};

export const templateParseStateSchema = z.enum([
  'pending',
  'parsed',
  // We will never read this family — not a retry, not an error the user can clear.
  'unsupported',
  // We tried and the file said no. A fact about the file.
  'failed',
]);
export type TemplateParseState = z.infer<typeof templateParseStateSchema>;

/**
 * How a slot's value is currently driven.
 *
 * `expression` is NOT the same as unwritable: rigs read `thisProperty.value` and animate
 * around it, so a write still moves the layer. It is reported, never acted on — deciding is
 * the fleet's job, and asserting either way from a static read would be a guess.
 */
export const templateSlotDriverSchema = z.enum(['static', 'expression', 'keyframed']);

/**
 * `essential` = an After Effects Essential Property, i.e. the template author saying "this is
 * a knob". `direct` = a property we inferred is bindable. Both are real slots; they are not
 * equally intended, and a mapping UI should offer the author's own knobs first.
 */
export const templateSlotOriginSchema = z.enum(['essential', 'direct']);

export const templateSlotSchema = z
  .object({
    key: z.string().min(1),
    name: z.string(),
    // The same vocabulary the render contract speaks, so a parsed slot and a promoted
    // template's variable are the same kind of thing and a UI needs one control set.
    kind: apiRenderVariableKindSchema,
    origin: templateSlotOriginSchema,
    driver: templateSlotDriverSchema,
    // Which delivery comps / frames carry this slot. A template ships one design at N ratios,
    // so a slot present in 7 comps is one slot, not seven.
    comps: z.array(z.string()).default([]),
    layerIds: z.array(z.number().int()).default([]),
    /**
     * The designer's own composed length in the tightest comp — not a limit After Effects
     * enforces. It is the only honest budget available without a render, and it is a ceiling
     * to shrink toward when `warnings` says the authored text already overflows.
     */
    charBudget: z.number().int().nonnegative().optional(),
    box: z.array(z.number()).length(4).optional(),
    sample: z.string().optional(),
    /**
     * Where this slot lands: the projected box in comp coordinates, the footage's own pixel size,
     * and which comp the box belongs to. Null for a slot the parse could not place.
     *
     * The same `slotPlacementSchema` the render path's fit check consumes — one shape, so a box
     * measured at upload and a box measured at preflight cannot disagree.
     */
    placement: slotPlacementSchema.nullish(),
    /**
     * Every place this slot actually appears, one entry per comp.
     *
     * A template ships one design at N ratios, so the slot itself is deduped on layer name — this
     * is the un-deduped truth underneath it, and the reason a per-comp box exists at all: the same
     * knob is a different rectangle in 1:1 than in 9:16, and a fit check that used one box for
     * both would pass a headline that clips in the vertical cut.
     */
    instances: z
      .array(
        z
          .object({
            compId: z.number().int(),
            comp: z.string(),
            layerId: z.number().int(),
            layerName: z.string().optional(),
            box: z.array(z.number()).length(4).nullish(),
            compSize: z.array(z.number()).length(2).nullish(),
            charBudget: z.number().int().nonnegative().nullish(),
            sample: z.string().nullish(),
            /**
             * Video only: when this layer is on screen in `comp` (`inSec..outSec`) and which
             * seconds of its clip it plays (`clipInSec..clipOutSec`). A render swaps the clip and
             * keeps the layer's timing, so a clip shorter than `clipOutSec` runs out early and the
             * layer is empty for the rest. `clipWhy` says why a video instance has none.
             */
            clip: z
              .object({
                inSec: z.number(),
                outSec: z.number(),
                clipInSec: z.number(),
                clipOutSec: z.number(),
              })
              .passthrough()
              .nullish(),
            clipWhy: z.string().nullish(),
          })
          .passthrough(),
      )
      .optional(),
    /**
     * The Essential Graphics controller behind this slot, when one drives it.
     *
     * Present for a slot reached through a sourced precomp, where the family is keyed on the
     * CONTROLLER's name rather than the layer's — the controller is the thing the designer
     * actually exposed.
     */
    control: z
      .object({
        controllerType: z.number().int().nullish(),
        name: z.string().nullish(),
        uuid: z.string().nullish(),
      })
      .passthrough()
      .nullish(),
  })
  // Passthrough, NOT strict — and the switch was not cosmetic.
  //
  // This is a mirror of a shape another repo owns and extends. It was strict, the forge added
  // `placement` (its `forge:placement` work, 2026-09-05), and `parseProjectFile` runs
  // `templateParseSchema.safeParse` and throws `template_forge_invalid_parse` on failure — so
  // from that day every real upload's parse 502'd and every row stayed `pending`. An additive
  // change upstream took the whole feature down silently.
  //
  // The drift signal is worth keeping, but it belongs somewhere loud rather than somewhere fatal:
  // `library:forge:e2e:bench` asserts the live parse carries no key this build does not know, so
  // the next added field is a red bench instead of a dead ingestion.
  .passthrough();
export type TemplateSlot = z.infer<typeof templateSlotSchema>;

export const templateCompSchema = z
  .object({
    id: z.number().int().nullable().optional(),
    name: z.string(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    // Seconds and frames-per-second, already divided out of the file's rationals. A frame rate
    // above 120 means someone read a dividend without its divisor.
    frameRate: z.number().positive().max(240).optional(),
    durationSec: z.number().nonnegative().optional(),
    workArea: z.array(z.number()).length(2).optional(),
    layerCount: z.number().int().nonnegative(),
    isTop: z.boolean(),
    /**
     * Carries a real layer stack, so it is a comp the designer delivers rather than an asset
     * precomp. Neither "top level" nor "largest" works: a wrapper comp hides the very comp
     * holding the 9:16 layout, and asset precomps dwarf the delivery comp.
     */
    isDelivery: z.boolean(),
  })
  .passthrough();
export type TemplateComp = z.infer<typeof templateCompSchema>;

export const templateRatioSchema = z
  .object({
    // '9:16' where the reduction is legible, else 'WxH' — a 1447:2160-shaped label is not a
    // filter anyone can use.
    ratio: z.string().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    comps: z.array(z.string()).default([]),
  })
  // Passthrough for the same reason every sibling here is: this mirrors a shape the forge owns
  // and extends, and a strict mirror turns an additive upstream change into a dead ingestion.
  .passthrough();
export type TemplateRatio = z.infer<typeof templateRatioSchema>;

export const templateFontSchema = z
  .object({
    /** What After Effects reports, which is a PostScript name far more often than a family. */
    family: z.string().min(1),
    layers: z.number().int().nonnegative(),
    /**
     * The face's own PostScript name, when the parse read one.
     *
     * `family` has always carried this in practice — AE reports `HeadingNow-36CompBold`, not
     * "Heading Now" — which is why the font-gap diff is case- and separator-insensitive.
     */
    postScriptName: z.string().nullish(),
    /**
     * Whether the face is installed where the parse ran. **`null` is the normal answer**: the
     * library verb is called without `--fonts`, so it cannot know, and null means UNKNOWN rather
     * than "missing". Treating it as missing would report every template as unrenderable.
     */
    installed: z.boolean().nullish(),
  })
  .passthrough();
export type TemplateFont = z.infer<typeof templateFontSchema>;

/**
 * One Essential Graphics knob that is not a text or media slot — a colour, checkbox, fill,
 * opacity, slider, point, angle, tint or dropdown control a template publishes — keyed per
 * (name, AE property). The forge emits these since 6e059a4; an older parse simply has none.
 *
 * `kind` stays a string, not an enum: the forge names unknown knobs `other` today, and a closed
 * enum here would turn a new upstream kind into a rejected parse, i.e. a dead ingestion.
 */
export const templateControlSchema = z
  .object({
    key: z.string().min(1),
    name: z.string(),
    kind: z.string().min(1),
    /** The AE match name the knob drives, e.g. "ADBE Color Control-0001". */
    property: z.string(),
    comps: z.array(z.number().int()).default([]),
    instances: z
      .array(
        z
          .object({
            compId: z.number().int(),
            layerId: z.number().int(),
            /** False when the knob sits under a precomp switched off in this comp. */
            active: z.boolean().optional(),
          })
          .passthrough(),
      )
      .default([]),
    /** The knob's static value when the parse could read one. */
    default: z.unknown().optional(),
  })
  .passthrough();
export type TemplateControl = z.infer<typeof templateControlSchema>;

export const templateParseSchema = z
  .object({
    /** Derived at ingestion by Forge, never accepted as a Part save argument. */
    reuse: z
      .union([
        z.object({ unavailable: z.literal(true), reason: z.string() }),
        z.object({
          sourceAepChecksum: z.string().regex(/^[a-f0-9]{64}$/),
          document: z.object({
            protocol: z.literal('continuum-comp/0.1'),
            comps: z
              .array(
                z
                  .object({
                    id: z.string(),
                    layers: z.array(
                      z
                        .object({
                          id: z.string(),
                          source: z.object({ kind: z.string() }).catchall(z.unknown()),
                          transform: z.record(z.string(), z.unknown()),
                          visible: z.boolean(),
                          slots: z.array(z.string()).default([]),
                        })
                        .passthrough(),
                    ),
                  })
                  .passthrough(),
              )
              .max(4096),
            unmapped: z.array(z.unknown()).default([]),
          }),
          template: z.object({
            slots: z.array(
              z.object({
                key: z.string(),
                kind: z.string(),
                label: z.string(),
              }),
            ),
          }),
        }),
      ])
      .optional(),
    presentation: presentationDocumentSchema.optional(),
    parser: z.string().min(1),
    sourceFamily: templateSourceFamilySchema,
    native: hyperframesStructureSchema.optional(),
    bundle: z.object({ entry: z.string(), fileCount: z.number().int().nonnegative() }).optional(),
    appVersion: z.string().nullable().default(null),
    filename: z.string().optional(),
    sizeBytes: z.number().int().nonnegative().optional(),
    checksum: z.string().optional(),
    /** Hash of the extracted AEP bytes; checksum above remains the uploaded package hash. */
    sourceAepChecksum: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    /** Rust-authoritative project graph with explicit Python measurement joins and diagnostics. */
    structure: z
      .object({
        authority: z.literal('aep2json-rust'),
        sourceAepChecksum: z.string().regex(/^[a-f0-9]{64}$/),
        sourcePackageChecksum: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .nullable(),
        raw: z.record(z.string(), z.unknown()),
        comps: z.array(
          z
            .object({
              id: z.number().int().nullable(),
              name: z.string().nullable(),
              width: z.number().nullable(),
              height: z.number().nullable(),
              frameRate: z.number().nullable(),
              durationSec: z.number().nullable(),
              containedByCompIds: z.array(z.number().int()),
              artboardReason: z.string().nullable().optional(),
              pythonProjection: z.record(z.string(), z.unknown()).optional(),
              clock: z.record(z.string(), z.unknown()),
              essentialProperties: z.unknown().nullable(),
              layers: z.array(
                z
                  .object({
                    id: z.number().int().nullable(),
                    compId: z.number().int().nullable(),
                    index: z.number().int().nullable(),
                    name: z.string().nullable(),
                    sourceId: z.number().int().nullable(),
                    sourceCompositionId: z.number().int().nullable(),
                    nativeParentUid: z.number().int().nullable().optional(),
                    parentUidKnown: z.boolean().optional(),
                    parentHierarchyValid: z.boolean().optional(),
                    parentLayerUid: z.number().int().nullable().optional(),
                    trackMatteTypeRaw: z.number().int().nullable().optional(),
                    trackMatteLayerUid: z.number().int().nullable().optional(),
                    trackMatteUidKnown: z.boolean().optional(),
                    trackMatteLayerResolved: z.boolean().optional(),
                    trackMatteForUids: z.array(z.number().int().nullable()).optional(),
                    layerHeaderBytes: z.number().int().nonnegative().nullable().optional(),
                    timingReason: z.string().nullable().optional(),
                    keyframeReasons: templateAuthoringKeyframesInventorySchema
                      .unwrap()
                      .shape.keyframeReasons.optional(),
                    keyframeChannels: templateAuthoringKeyframesInventorySchema
                      .unwrap()
                      .shape.keyframeChannels.optional(),
                    positionSource: templateLayerPositionSourceSchema.optional(),
                    maskReason: z.string().nullable().optional(),
                    maskSourceGeometry: templateMaskSourceGeometrySchema.optional(),
                    groupingReason: z.string().nullable().optional(),
                    effectsEnabled: z.boolean().nullable(),
                    effects: z.array(z.unknown()),
                    expressions: z.unknown().nullable(),
                    raw: z.record(z.string(), z.unknown()),
                    measurement: z.record(z.string(), z.unknown()).nullable(),
                    measurements: z.array(z.record(z.string(), z.unknown())),
                  })
                  .passthrough(),
              ),
              raw: z.record(z.string(), z.unknown()),
            })
            .passthrough(),
        ),
        dependencies: z.array(z.record(z.string(), z.unknown())),
        essentialProperties: z.array(z.record(z.string(), z.unknown())),
        diagnostics: z.array(
          z
            .object({
              code: z.string(),
              feature: z.string(),
              message: z.string(),
              severity: z.enum(['info', 'warning', 'error']),
              status: z.enum(['ready', 'warning', 'pending', 'blocked']),
            })
            .passthrough(),
        ),
        status: z.enum(['ready', 'warning', 'pending', 'blocked']),
        python: z.record(z.string(), z.unknown()),
      })
      .passthrough()
      .optional(),
    /** Number of distinct AEP projects in the uploaded package. */
    projectCount: z.number().int().positive().optional(),
    comps: z.array(templateCompSchema).default([]),
    ratios: z.array(templateRatioSchema).default([]),
    slots: z.array(templateSlotSchema).default([]),
    fonts: z.array(templateFontSchema).default([]),
    /** Essential Graphics knobs that are not text/media slots. Without this key the outer
     *  `.strip()` dropped every knob the forge read, so a template's colour/checkbox/fill
     *  inputs never reached `media.template_sources.parse`. */
    controls: z.array(templateControlSchema).optional(),
    /**
     * Every DISTINCT string the design currently contains — which is NOT what the name says.
     *
     * Measured 2026-09-20 against the real parse: 5 of 5 entries on template 133 and 14 of 15
     * on a real animated template are also slot values. That is not a bug in either producer,
     * it is what both of them do by construction: `_slot_kind` makes EVERY enabled text layer
     * in a delivery comp a slot, and `figmaTemplateParse` pushes every text node's characters
     * the same way. So "static" cannot mean "copy the API will never change" — there is
     * essentially no such copy in a delivery comp, and a caller filtering on this field to
     * find untouchable text would be wrong about nearly every line.
     *
     * Read it as: the authored copy corpus, useful for tone and length samples. To find copy
     * a render will not touch, compare against `slots[].instances[].sample` yourself.
     * Renaming it is a producer-side change across both the AEP and Figma paths.
     */
    staticText: z
      .array(
        z
          .object({
            value: z.string().nullable(),
            font: z.string().nullable().default(null),
            comp: z.string(),
          })
          .passthrough(),
      )
      .default([]),
    warnings: z.array(z.string()).default([]),
    /** Footage referenced by the AEP but absent from its uploaded package. */
    missingFootage: z
      .array(
        z.object({
          name: z.string().nullable(),
          file: z.string(),
          projectPath: z.string().optional(),
          ascend: z
            .object({ base: z.number().int().nonnegative(), target: z.number().int().positive() })
            .optional(),
        }),
      )
      .optional(),
  })
  .strip();
export type TemplateParse = z.infer<typeof templateParseSchema>;

export function publicationCompsOfParse<
  T extends { name: string; isDelivery: boolean; durationSec?: number },
>(
  parse:
    | { comps: T[]; slots?: ReadonlyArray<{ key: string; comps: readonly string[] }> }
    | null
    | undefined,
): T[] {
  const candidates = parse?.comps.filter((comp) => comp.isDelivery) ?? [];
  const explicit = candidates.filter((comp) => /^RENDER\b/i.test(comp.name));
  const delivery = explicit.length ? explicit : candidates;
  if (isOneDesign(delivery, parse?.slots ?? [])) return [];
  const identity = (name: string) => {
    const label = name.replace(/^RENDER\s*/i, '').trim();
    if (
      /^(?:\d{1,4}[:x]\d{1,4}|story|square|portrait|landscape|vertical|horizontal|feed)$/i.test(
        label,
      )
    )
      return '';
    return label
      .replace(
        /(?:[\s_(-]+(?:\d{1,4}[:x]\d{1,4}|story|square|portrait|landscape|vertical|horizontal|feed)\)?)+$/i,
        '',
      )
      .trim()
      .toLowerCase();
  };
  return delivery.length > 1 && new Set(delivery.map((comp) => identity(comp.name))).size > 1
    ? delivery
    : [];
}

/**
 * Comps that carry exactly the same fields over the same timeline are ONE design shown several
 * ways — a PSD whose artboards stack the same layers differently ("model in front" / "headline in
 * front") — so they publish as one template whose rows pick the comp. Different fields (Inyogo
 * Card A/B) or a different length (Animado vs Fijo, which would turn the stills into video) still
 * split. Measured 2026-09-30 over every prod parse: no other multi-comp source qualifies.
 */
function isOneDesign(
  comps: ReadonlyArray<{ name: string; durationSec?: number }>,
  slots: ReadonlyArray<{ key: string; comps: readonly string[] }>,
): boolean {
  const fieldsOf = (comp: string) =>
    slots
      .filter((slot) => slot.comps.includes(comp))
      .map((slot) => slot.key)
      .sort()
      .join('\n');
  const [first] = comps;
  if (comps.length < 2 || !first || !fieldsOf(first.name)) return false;
  return comps.every(
    (comp) =>
      comp.durationSec === first.durationSec && fieldsOf(comp.name) === fieldsOf(first.name),
  );
}

/** The AEP-to-Forge field review shown before and after publication. */
export const templateMappingReviewSchema = z
  .object({
    state: z.enum(['ready', 'needs_review', 'unavailable']),
    identityAvailable: z.boolean(),
    slotCount: z.number().int().nonnegative(),
    matchedSlots: z.number().int().nonnegative(),
    fields: z.array(
      z
        .object({
          key: z.string(),
          label: z.string(),
          kind: apiRenderVariableKindSchema,
          slotKey: z.string().nullable(),
          slotName: z.string().nullable(),
          comps: z.array(z.string()),
          sample: z.string().nullable(),
          match: z.enum(['layer_id', 'name', 'forge_only', 'ambiguous']),
        })
        .strict(),
    ),
    unmatchedSlots: z.array(
      z
        .object({
          key: z.string(),
          name: z.string(),
          kind: apiRenderVariableKindSchema,
          comps: z.array(z.string()),
        })
        .strict(),
    ),
    ignoredSlots: z.array(
      z
        .object({
          key: z.string(),
          name: z.string(),
          comps: z.array(z.string()),
        })
        .strict(),
    ),
  })
  .strict();
export type TemplateMappingReview = z.infer<typeof templateMappingReviewSchema>;

/** The geometry a gallery card needs, without the full AEP parse document. */
export const templatePreviewSchema = z
  .object({
    parser: z.string().min(1),
    sourceFamily: templateSourceFamilySchema,
    missingFootage: templateParseSchema.shape.missingFootage,
    filename: z.string().optional(),
    comps: z.array(
      templateCompSchema.pick({
        name: true,
        width: true,
        height: true,
        durationSec: true,
        frameRate: true,
        isDelivery: true,
      }),
    ),
    ratios: z.array(
      templateRatioSchema.pick({ ratio: true, width: true, height: true, comps: true }),
    ),
    slots: z.array(
      templateSlotSchema
        .pick({
          key: true,
          kind: true,
          comps: true,
          box: true,
          placement: true,
          instances: true,
        })
        // The layer's own name, for the wireframe's hover label. Optional so a Frontend that
        // ships before the Backend still reads the previews it is sent today.
        .extend({ name: templateSlotSchema.shape.name.optional() }),
    ),
  })
  .strict();
export type TemplatePreview = z.infer<typeof templatePreviewSchema>;

/** Parse completion and native compilation are independent facts. */
export const templateNativeIngestStatusSchema = z.object({
  state: z.enum(['pending', 'compiling', 'compiled', 'unsupported', 'failed']),
  error: z.string().max(1000).nullable(),
  parseDurationMs: z.number().int().min(0).max(600000).nullable(),
  compileDurationMs: z.number().int().min(0).max(600000).nullable(),
  sceneSha256: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
}).strict().refine(value => (value.state === 'compiled') === (value.sceneSha256 !== null), { message: 'Compiled native status requires its scene identity' });
export type TemplateNativeIngestStatus = z.infer<typeof templateNativeIngestStatusSchema>;

/** A `media.template_sources` row on the wire. */
export const templateSourceSchema = z
  .object({
    assetId: z.string().uuid(),
    brandId: z.string().uuid(),
    versionId: z.string().uuid(),
    family: templateSourceFamilySchema,
    parseState: templateParseStateSchema,
    nativeIngest: templateNativeIngestStatusSchema.optional(),
    parser: z.string().nullable().default(null),
    parse: templateParseSchema.nullable().default(null),
    fonts: z.array(z.string()).default([]),
    ratios: z.array(z.string()).default([]),
    slotCount: z.number().int().nonnegative().nullable().default(null),
    forgeRunId: z.string().nullable().default(null),
    forgeState: z.string().nullable().default(null),
    /**
     * Set once the fleet has promoted this source into its catalog. Until then the template is
     * browsable and pre-flightable but NOT renderable, and a card that implies otherwise is
     * lying — the fleet can finish a job against an unpromoted package and hand back a blank
     * frame, which looks exactly like success.
     */
    templateKey: z.string().nullable().default(null),
    /**
     * The workspace binding `templateKey` belongs to. A key is a number per binding, so two of a
     * brand's bindings can both hold a 133: the key names a template only with this id. Null for
     * a source promoted before bindings were recorded.
     */
    renderBindingId: z.string().uuid().nullable().optional(),
    /**
     * What a person calls this template: `media.assets.title`, which members can write. Null
     * means nobody named it — render `templateDisplayName(parse.filename)` rather than a uuid.
     */
    displayName: z.string().nullable().default(null),
    /**
     * The exact template bytes this source was PROMOTED as — the version a render is pinned to.
     *
     * Not the source revision (that is `versionId`, an upload of the file someone dropped in) and
     * not the contract hash (that is the field vocabulary). This is the digest of the package the
     * renderer opens. Null until promotion, and null for a source the fleet never published.
     *
     * A template's LIVE version can differ from this one: the graph's pointer moves during a fork
     * delivery. Where that matters, ask the fleet through the pin route rather than assuming this
     * row is current — see template-forge `docs/TEMPLATE_IDENTITY.md`.
     */
    aepSha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .nullable()
      .default(null),
    /**
     * sha256 of the file someone dropped in for the CURRENT source revision (the browser computes
     * it at upload, `media.assets.checksum`). Lets a drop of the same bytes open this template
     * instead of creating a second one. Null for an upload that recorded none.
     */
    sourceChecksum: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .nullable()
      .default(null),
    parseError: z.string().nullable().default(null),
    parsedAt: z.string().nullable().default(null),
    createdAt: z.string(),
    updatedAt: z.string().nullable().default(null),
    /**
     * A house scene: owned by the Continuum House brand and listed for every brand. `brandId`
     * stays the owner's, which is why a house card cannot be renamed or removed by the brand
     * looking at it.
     */
    house: z.boolean().default(false),
  })
  .strict();
export type TemplateSource = z.infer<typeof templateSourceSchema>;

/** `GET /api/ai-studio/templates` item: full source facts plus only card-sized parse geometry. */
export const templateSourceSummarySchema = templateSourceSchema
  .omit({ parse: true })
  .extend({ parse: templatePreviewSchema.nullable().default(null) })
  .strict();
export type TemplateSourceSummary = z.infer<typeof templateSourceSummarySchema>;

/**
 * `GET /api/ai-studio/templates`: one page, newest first. `nextCursor` (pass it back as `cursor`)
 * is null on the last page. A page can be empty while `nextCursor` is set, so keep reading.
 */
export const templateSourceListResponseSchema = z
  .object({
    items: z.array(templateSourceSummarySchema),
    nextCursor: z.string().nullable().default(null),
  })
  .strict();
export type TemplateSourceListResponse = z.infer<typeof templateSourceListResponseSchema>;

/** One uploaded project can publish several independently rendered delivery compositions. */
export const templateForgeBundleSchema = z
  .object({
    id: z.string().min(1),
    sourceSha256: z.string().regex(/^[a-f0-9]{64}$/i),
    children: z
      .array(
        z
          .object({
            compId: z.number().int(),
            compName: z.string().min(1),
            runId: z.string().min(1),
            templateKey: z.string().min(1),
            state: z.string().min(1),
            draftId: z.number().int().nullable().optional(),
            smoke: z.unknown().nullable().optional(),
            smokeFiles: z.array(z.string().url()).optional(),
            needs: z.array(z.unknown()).optional(),
            error: z.unknown().nullable().optional(),
          })
          .passthrough(),
      )
      .min(1),
    approval: z
      .object({ confirmation: z.string().min(1) })
      .passthrough()
      .nullable()
      .optional(),
    activation: z.object({ state: z.string() }).passthrough().nullable().optional(),
  })
  .passthrough();
export type TemplateForgeBundle = z.infer<typeof templateForgeBundleSchema>;

/** `PATCH /api/ai-studio/templates/:assetId` — rename the template's Library asset. */
export const renameTemplateSourceRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    title: z.string().trim().min(1).max(120),
  })
  .strict();
export type RenameTemplateSourceRequest = z.infer<typeof renameTemplateSourceRequestSchema>;

/** A font the template needs, against what the brand actually holds. */
export const templateFontStatusSchema = z
  .object({
    family: z.string().min(1),
    layers: z.number().int().nonnegative(),
    held: z.boolean(),
    /**
     * Which repository the held face came from. Absent when the caller only had family
     * names to compare and could not say. `house` is how a vendor face (Gotham,
     * Urbanchrome) reads once it is in the shared repository — before it existed, such a
     * face was reported missing for every brand, because no brand had "uploaded" it.
     */
    scope: fontLicenceScopeSchema.optional(),
    /**
     * How it resolved. `substitute` means nobody holds this NAME and a person accepted a face
     * we do hold in its place — the chip must say so. A substitution that reads as a plain
     * `uploaded` is the 2026-09-15 failure with a green tick on it.
     */
    via: z.enum(['direct', 'substitute', 'package']).optional(),
    issue: z
      .enum(['ambiguous_package', 'package_inventory_pending', 'exact_face_required'])
      .optional(),
    /** The face standing in, when `via` is `substitute`. For the chip, never for resolution. */
    substitutedBy: z
      .object({
        fontId: z.string().uuid(),
        family: z.string().min(1),
        weight: z.number().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type TemplateFontStatus = z.infer<typeof templateFontStatusSchema>;

export const templateFontReadinessSchema = z
  .object({
    fonts: z.array(templateFontStatusSchema),
    missing: z.number().int().nonnegative(),
    parseState: templateParseStateSchema,
  })
  .strict();
export type TemplateFontReadiness = z.infer<typeof templateFontReadinessSchema>;

/**
 * A face we hold that could stand in for one we do not.
 *
 * Identity only — no storage path, no bucket, no URL. The same rule the whole font subsystem
 * runs on: a path in a browser is one signed-URL call away from redistributing a licensed face.
 */
export const templateFontCandidateSchema = z
  .object({
    fontId: z.string().uuid(),
    family: z.string().min(1),
    postScriptName: z.string().nullish(),
    weight: z.number().int().nullish(),
    style: z.string().nullish(),
    scope: fontLicenceScopeSchema.optional(),
    /** 90 same typeface and cut · 60 same typeface, different cut · 10 same cut, other typeface. */
    score: z.number().int(),
    why: z.string().min(1),
  })
  .strict();
export type TemplateFontCandidate = z.infer<typeof templateFontCandidateSchema>;

export const templateFontCandidatesResponseSchema = z
  .object({
    missing: z.array(
      z
        .object({
          family: z.string().min(1),
          candidates: z.array(templateFontCandidateSchema),
          /** The one to pre-select, when exactly one is an unambiguous same-cut match. */
          suggested: z.string().uuid().nullable(),
          /** What already answers for this name, when a person has already decided. */
          aliasedTo: z.string().uuid().nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type TemplateFontCandidatesResponse = z.infer<typeof templateFontCandidatesResponseSchema>;

/** Accept a held face in place of one the template asks for, or clear that decision. */
export const templateFontAliasRequestSchema = z
  .object({
    requestedFamily: z.string().trim().min(1),
    /** `null` clears the alias. */
    fontId: z.string().uuid().nullable(),
    /** `template` writes this template's override; `brand` the brand-wide default. */
    scope: z.enum(['brand', 'template']).default('template'),
  })
  .strict();
export type TemplateFontAliasRequest = z.infer<typeof templateFontAliasRequestSchema>;

/** Browser-safe request for the explicit dry-run-then-install flow. */
export const templateFontPushRequestSchema = z
  .object({
    families: z.array(z.string().trim().min(1)).min(1).optional(),
    fire: z.boolean().default(false),
  })
  .strict();
export type TemplateFontPushRequest = z.infer<typeof templateFontPushRequestSchema>;

const templateFontPushFileSchema = z
  .object({ filename: z.string().min(1), bytes: z.number().int().nonnegative() })
  .strict();
const templateFontPushOutcomeSchema = z
  .object({ filename: z.string().min(1), postScriptName: z.string().min(1) })
  .strict();

/** Public result only. Forge workspace coordinates, URLs, headers and attachment ids stay server-side. */
export const templateFontPushResponseSchema = z.discriminatedUnion('fired', [
  z
    .object({
      fired: z.literal(false),
      families: z.array(z.string().min(1)),
      files: z.array(templateFontPushFileSchema),
    })
    .strict(),
  z
    .object({
      fired: z.literal(true),
      families: z.array(z.string().min(1)),
      linked: z.array(templateFontPushOutcomeSchema),
      alreadyLinked: z.array(templateFontPushOutcomeSchema),
      refused: z.array(
        z.object({ filename: z.string().min(1), reason: z.string().min(1) }).strict(),
      ),
      wrote: z.boolean(),
    })
    .strict(),
]);
export type TemplateFontPushResponse = z.infer<typeof templateFontPushResponseSchema>;

export const TEMPLATE_SOURCE_FAMILIES_FROM_LIBRARY_FORMAT: Record<string, TemplateSourceFamily> = {
  presentation: 'presentation',
  after_effects: 'after_effects',
  after_effects_package: 'after_effects_package',
  blender: 'blender',
  hyperframes: 'hyperframes',
  html_bundle: 'hyperframes',
  web_component: 'web_component',
};

/**
 * Which uploaded files become template sources.
 *
 * `design_source` (psd/ai/svg/tiff) and `document` (pdf) are project files too, but nothing
 * reads them yet — giving them a row would put a permanently-`pending` card in the Templates
 * section, which reads as broken rather than as not-yet-built.
 */
export function templateFamilyForLibraryFormat(family: string): TemplateSourceFamily | null {
  return TEMPLATE_SOURCE_FAMILIES_FROM_LIBRARY_FORMAT[family] ?? null;
}

/**
 * Distinct font families a parse needs, normalized and deduped for the `fonts[]` column.
 *
 * `layers: 0` faces are dropped, and that is not tidying — the `fonts[]` column IS the render
 * gate. `fleetFontsFor` refuses the whole render with "No stored face for: X. Upload them
 * before rendering" if the brand does not hold every name in it, so a face no delivery layer
 * renders is a face that can block a render nobody needed it for. Measured on production:
 * template 133's gate demanded Poppins-Bold, Poppins-Light and Poppins-SemiBold while only
 * SemiBold reaches a delivery layer (9 of them); the other two come from `used_fonts`, which
 * reads the WHOLE project — an animator keyframe or a comp that never ships.
 *
 * The guard matters more than the filter. When NOTHING reads above zero the tally itself is
 * untrustworthy — the parse counts text off delivery layers only, so a design whose copy all
 * lives one precomp down legitimately reports zero everywhere — and an empty gate list would
 * let a render go out in a substituted face, which is the failure this gate exists to prevent.
 * So: filter when the tally demonstrably counted something, keep every face when it did not.
 */
export function templateParseFontFamilies(parse: TemplateParse): string[] {
  const counted = parse.fonts.some((font) => (font.layers ?? 0) > 0);
  const used = counted ? parse.fonts.filter((font) => (font.layers ?? 0) > 0) : parse.fonts;
  return [...new Set(used.map((font) => font.family.trim()).filter(Boolean))].sort();
}

/** Distinct ratio labels, for the `ratios[]` column and the facet chips. */
export function templateParseRatios(parse: TemplateParse): string[] {
  return [...new Set(parse.ratios.map((entry) => entry.ratio.trim()).filter(Boolean))].sort();
}

/**
 * Diff what a template needs against what the brand holds.
 *
 * Case- and space-insensitive on purpose: After Effects reports a PostScript name
 * (`HeadingNow-36CompBold`) and a font store keys on whatever the uploader's file said. A
 * comparison strict enough to miss that reports every font as absent, and a pre-flight that
 * always fails is one nobody reads.
 */
export function templateFontStatuses(
  needed: readonly TemplateFont[],
  held: readonly string[],
  /**
   * Licence scope per held family key, when the caller resolved from the shared font
   * repository and therefore knows. Optional so the plain family-name call sites keep
   * working unchanged.
   */
  scopeByKey?: ReadonlyMap<string, FontLicenceScope>,
  /**
   * Which keys resolved only because a person aliased them, and to what. Optional, so the call
   * sites that never ask about substitution keep reading the same as before.
   */
  substituteByKey?: ReadonlyMap<string, { fontId: string; family: string; weight?: number }>,
): TemplateFontStatus[] {
  const heldSet = new Set(held.map(normalizeTemplateFontFamily));
  return needed.map((font) => {
    const key = normalizeTemplateFontFamily(font.family);
    const scope = scopeByKey?.get(key);
    const held = heldSet.has(key);
    const substitutedBy = held ? substituteByKey?.get(key) : undefined;
    return {
      family: font.family,
      layers: font.layers,
      held,
      ...(scope ? { scope } : {}),
      // Only when it is a substitution. `templateFontStatusSchema` is strict, so a field on
      // EVERY held face would be rejected outright by any client built before it existed —
      // and `direct` tells a reader nothing the `held` flag has not already said.
      ...(substitutedBy ? { via: 'substitute' as const } : {}),
      ...(substitutedBy ? { substitutedBy } : {}),
    };
  });
}

/** One comparison key for parsed PostScript names, uploaded families and install selection. */
export function normalizeTemplateFontFamily(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

/** A text move is measured in the layer's own composition, not the browser's preview pixels. */
export const templateTextMoveRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    expectedVersionId: z.string().uuid(),
    moves: z
      .array(
        z
          .object({
            compId: z.number().int().positive(),
            layerId: z.number().int().positive(),
            dx: z.number().finite(),
            dy: z.number().finite(),
            dw: z.number().finite().optional(),
            dh: z.number().finite().optional(),
            font: z.string().trim().min(1).max(200).optional(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();
export type TemplateTextMoveRequest = z.infer<typeof templateTextMoveRequestSchema>;

export const templateTextMoveResponseSchema = z
  .object({
    filename: z.string().min(1),
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
    slotKeys: z.array(z.string().min(1)).min(1),
    inlineBase64: z.string().min(1),
  })
  .strict();
export type TemplateTextMoveResponse = z.infer<typeof templateTextMoveResponseSchema>;
