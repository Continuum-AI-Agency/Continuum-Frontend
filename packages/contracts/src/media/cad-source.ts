/**
 * AutoCAD drawings as template sources: the forge's parse (template-forge `rust/source-library`,
 * `POST /v1/autocad/parse`), stored in `media.template_sources.parse`, and what the drawing's page
 * reads. Nothing renders a drawing yet, so no field is exposed and there is no render request here.
 *
 * Objects are not strict: the reader is young and gains facts between releases, and an extra key
 * must not refuse a drawing it read well.
 */

import { z } from 'zod';
import { templateParseSchema } from './template-source';

const count = z.number().int().nonnegative();
/** The parser writes null for a coordinate that is not a finite number. */
const coordinate = z.number().nullable();

/** What the parser refuses, by the code it answers with, as the person who sent the file reads it. */
export const CAD_REFUSALS = {
  autocad_version_unsupported:
    'This drawing was saved by a version of AutoCAD that Forge cannot read. Save it as an AutoCAD 2018 drawing and upload it again.',
  autocad_password_protected:
    'This drawing is locked with a password. Remove the password in AutoCAD and upload it again.',
  autocad_not_a_drawing:
    'This file is not an AutoCAD drawing. Upload a .dwg file saved by AutoCAD.',
  autocad_file_damaged:
    'This drawing is damaged or incomplete. Open it in AutoCAD, run RECOVER, save it and upload it again.',
  autocad_too_large:
    'This drawing is too large for Forge to read. Purge what it does not use, or split it, and upload it again.',
  autocad_source_refused:
    'Forge could not read this drawing. Open it in AutoCAD, run AUDIT, save it and upload it again.',
  /** Ours: the bytes are a DXF and the parser that answered reads only DWG. */
  autocad_dxf_unsupported:
    'Forge cannot read DXF files yet. Save the drawing as DWG in AutoCAD and upload it again.',
} as const;
export type CadRefusalCode = keyof typeof CAD_REFUSALS;

/** The code of a stored refusal sentence, so a page can say it in the reader's language. */
export function cadRefusalCodeOf(sentence: string | null | undefined): CadRefusalCode | null {
  const codes = Object.keys(CAD_REFUSALS) as CadRefusalCode[];
  return codes.find((code) => CAD_REFUSALS[code] === sentence) ?? null;
}

/** What every attempt to render, version or time a drawing is told. */
export const CAD_RENDER_UNSUPPORTED =
  'AutoCAD drawings cannot be rendered yet. Forge can only read them.';

/**
 * Which drawing format the bytes are, or null. Never by name: a DWG opens with its release
 * (`AC1032`, `AC1.50`), a binary DXF with its sentinel, and an ASCII DXF with group 0 `SECTION`,
 * after any number of 999 comments.
 */
export function cadDrawingFormat(bytes: Uint8Array): 'dwg' | 'dxf' | null {
  // latin1, byte for byte: a comment in any code page must not stop the read.
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 64 * 1024));
  if (/^AC1[0.]/.test(head)) return 'dwg';
  if (head.startsWith('AutoCAD Binary DXF')) return 'dxf';
  const lines = head.replace(/^\u00ef\u00bb\u00bf/, '').split(/\r\n|\r|\n/);
  let at = 0;
  while (lines[at]?.trim() === '999') at += 2;
  return lines[at]?.trim() === '0' && lines[at + 1]?.trim() === 'SECTION' ? 'dxf' : null;
}

/** Where a value sits: a block attribute (`<BLOCK>#<HANDLE>` + tag), a text, or a layer. */
export const cadTargetSchema = z.object({
  file: z.string().nullable(),
  node: z.string(),
  property: z.string(),
});

export const cadFieldSchema = z.object({
  key: z.string().min(1),
  /** A text's first line, so it can be empty. */
  name: z.string(),
  kind: z.enum(['text', 'image', 'color', 'number', 'boolean', 'vector3']),
  target: cadTargetSchema,
  default: z.union([z.string(), z.number(), z.boolean(), z.array(coordinate)]).nullable(),
  /** Always false today: nothing renders a changed drawing. */
  exposed: z.boolean(),
  /** `marked`: a block attribute its author tagged. `discovered`: a loose text or a layer. */
  origin: z.enum(['marked', 'discovered']),
  unit: z.string().nullable().default(null),
});
export type CadField = z.infer<typeof cadFieldSchema>;

/** The model, or one sheet. A drawing has no pixels, so width and height are null. */
export const cadOutputSchema = z.object({
  id: z.string(),
  label: z.string(),
  file: z.string().nullable(),
  node: z.string(),
  path: z.string().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  ratio: z.string().nullable(),
  mediaType: z.enum(['geometry', 'image']),
  frameStart: z.number().nullable(),
  frameEnd: z.number().nullable(),
  fps: z.number().nullable(),
  engine: z.string().nullable(),
});
export type CadOutput = z.infer<typeof cadOutputSchema>;

/** What the drawing points at and does not hold: another drawing, a picture, a font. */
export const cadExternalSchema = z.object({
  kind: z.enum(['missing', 'file', 'reference', 'binary']),
  node: z.string().nullable(),
  path: z.string(),
});
export type CadExternal = z.infer<typeof cadExternalSchema>;

export const cadLayoutSchema = z.object({
  name: z.string(),
  /** The model tab; every other layout is a sheet. */
  model: z.boolean(),
  paper: z.string().nullable(),
  paperMillimetres: z.array(coordinate).nullable(),
  viewports: count,
});
export type CadLayout = z.infer<typeof cadLayoutSchema>;

/** What the file is and how much of it was read. Lists are cut; the counts beside them are not. */
export const cadDrawingSchema = z.object({
  /** The DWG release code, `AC1032`. */
  release: z.string(),
  objects: count,
  objectsRead: count,
  /** Objects the reader left, by type. */
  objectsUnread: z.record(z.string(), count).default({}),
  entities: count,
  types: z.record(z.string(), count).default({}),
  layerCount: count,
  layers: z.array(z.string()),
  blockCount: count,
  insertCount: count,
  layouts: z.array(cadLayoutSchema),
  /** What one drawing unit is, when the drawing says. */
  units: z.string().nullable().default(null),
  extents: z
    .object({ min: z.array(coordinate), max: z.array(coordinate) })
    .nullable()
    .default(null),
  created: z.string().nullable().default(null),
  updated: z.string().nullable().default(null),
  /** Why the header could not be read; units, extents and dates are then unknown. */
  headerRefused: z.string().optional(),
});
export type CadDrawing = z.infer<typeof cadDrawingSchema>;

/** The forge's parse of an AutoCAD drawing. */
export const cadParseSchema = templateParseSchema.extend({
  sourceFamily: z.literal('autocad'),
  fields: z.array(cadFieldSchema),
  outputs: z.array(cadOutputSchema),
  externals: z.array(cadExternalSchema).default([]),
  drawing: cadDrawingSchema,
});
export type CadParse = z.infer<typeof cadParseSchema>;

/**
 * `GET /templates/:assetId/scene` for a drawing. No `templateKey`: a key is what a render is asked
 * for by, and a drawing has no renderer.
 */
export const cadTemplateViewSchema = z.object({
  family: z.literal('autocad'),
  assetId: z.string().uuid(),
  versionId: z.string().uuid(),
  parseState: z.string(),
  renderable: z.literal(false),
  drawing: cadDrawingSchema,
  fields: z.array(cadFieldSchema),
  outputs: z.array(cadOutputSchema),
  externals: z.array(cadExternalSchema),
});
export type CadTemplateView = z.infer<typeof cadTemplateViewSchema>;
