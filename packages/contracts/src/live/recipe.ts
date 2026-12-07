// Continuum Live — the Recipe of a module (F03), its undo history (F07) and "use as template"
// (F06). Owned by wave-2 lane R; byte-identical in both contracts copies.
//
// A Recipe is what a module is made of, said in the business's words: the question it answers
// (rendered from its catalog entry, with the params it runs with) and its ingredients — metric,
// dimension, range, comparison and filter (account or platform). Each ingredient names its current
// value and at most LIVE_RECIPE_MAX_ALTERNATIVES alternatives. Every alternative is a complete
// statement (catalog type + params) the Backend can re-run through a real mapper, so a chip change
// is instant and deterministic: no model in the loop. A free-text rewrite of the question is
// matched against the catalog; when nothing matches it goes to the agent (`needsAgent`).
//
// Every change writes a history entry holding the exact statement before and after (type, params,
// spec, title, reason). Undo restores the `before` statement exactly and re-runs it.
//
// Using a canvas as a template duplicates it into another brand the person can access: each
// module keeps its Recipe, account/platform params are mapped to the target's equivalents, and a
// module whose params cannot be mapped is placed with a `missing / needs_input` envelope whose
// reason says what the person has to choose.

import { z } from 'zod';
import { liveCanvasSchema } from './canvas';
import { liveLocalizedSchema } from './catalog';
import { liveModuleSchema, liveModuleSpecSchema, liveParamsSchema } from './module';

/** No chip ever offers more alternatives than this. */
export const LIVE_RECIPE_MAX_ALTERNATIVES = 4;

/** How long the "Changed X · Undo" notice stays, and how long the module glows. */
export const LIVE_RECIPE_UNDO_WINDOW_MS = 10_000;
export const LIVE_RECIPE_HIGHLIGHT_MS = 1_500;

export const LIVE_RECIPE_HTTP_PATHS = {
  /** GET ?brandId= → LiveRecipeResponse. `:id` is the module id. */
  recipe: '/api/live/modules/:id/recipe',
  /** POST LiveRecipeChangeRequest → LiveRecipeChangeResponse. */
  change: '/api/live/modules/:id/recipe/change',
  /** POST LiveRecipeQuestionRequest → LiveRecipeQuestionResponse. */
  question: '/api/live/modules/:id/recipe/question',
  /** POST LiveRecipeUndoRequest → LiveRecipeChangeResponse. */
  undo: '/api/live/modules/:id/recipe/undo',
  /** GET ?brandId= → LiveRecipeHistoryResponse (newest first). */
  history: '/api/live/modules/:id/recipe/history',
  /** GET ?brandId= → LiveTemplateTargetsResponse: brands this canvas can be duplicated into. */
  templateTargets: '/api/live/template/targets',
  /** POST LiveTemplateRequest → LiveTemplateResponse. `:id` is the source canvas id. */
  template: '/api/live/canvases/:id/template',
} as const;
export type LiveRecipeHttpPathName = keyof typeof LIVE_RECIPE_HTTP_PATHS;

/** Fills `:id` in a Recipe path. */
export function liveRecipeHttpPath(name: LiveRecipeHttpPathName, id?: string): string {
  const path: string = LIVE_RECIPE_HTTP_PATHS[name];
  return id === undefined ? path : path.replace(':id', encodeURIComponent(id));
}

export const liveRecipeIngredientKindSchema = z.enum([
  'metric',
  'dimension',
  'range',
  'comparison',
  'filter',
]);
export type LiveRecipeIngredientKind = z.infer<typeof liveRecipeIngredientKindSchema>;

/** One value a chip can take: the complete statement the module becomes when it is picked. */
export const liveRecipeOptionSchema = z.object({
  /** Stable id of the choice inside its ingredient (a param value or a catalog type). */
  value: z.string().min(1),
  label: liveLocalizedSchema,
  type: z.string().min(1),
  params: liveParamsSchema,
});
export type LiveRecipeOption = z.infer<typeof liveRecipeOptionSchema>;

export const liveRecipeIngredientSchema = z.object({
  kind: liveRecipeIngredientKindSchema,
  /** The chip's name ("Métrica", "Rango", "Cuenta", "Plataforma"…). */
  label: liveLocalizedSchema,
  /** The param this chip sets, when it sets one (a metric chip may switch catalog type instead). */
  param: z.string().optional(),
  current: liveRecipeOptionSchema,
  alternatives: z.array(liveRecipeOptionSchema).max(LIVE_RECIPE_MAX_ALTERNATIVES),
});
export type LiveRecipeIngredient = z.infer<typeof liveRecipeIngredientSchema>;

/** The exact statement behind a module: what undo restores. */
export const liveRecipeStatementSchema = z.object({
  type: z.string().min(1),
  params: liveParamsSchema,
  spec: liveModuleSpecSchema,
  title: z.string().min(1),
  reason: z.string(),
});
export type LiveRecipeStatement = z.infer<typeof liveRecipeStatementSchema>;

export const liveRecipeSchema = z.object({
  moduleId: z.string().uuid(),
  brandId: z.string().uuid(),
  canvasId: z.string().uuid().nullable(),
  statement: liveRecipeStatementSchema,
  /** The question in business words, always matching what the module shows. */
  question: liveLocalizedSchema,
  ingredients: z.array(liveRecipeIngredientSchema),
  /**
   * False on a module whose type has no recipe to change (no readable catalog entry): the Recipe is
   * shown, not changed. A locked canvas stays editable by the person; only agents are kept out.
   */
  editable: z.boolean(),
  /** Whether undo has a change to take back. */
  canUndo: z.boolean(),
});
export type LiveRecipe = z.infer<typeof liveRecipeSchema>;

/** What a history entry records: a chip, a rewritten question, or an undo. */
export const liveRecipeChangeKindSchema = z.enum([
  'metric',
  'dimension',
  'range',
  'comparison',
  'filter',
  'question',
  'undo',
]);
export type LiveRecipeChangeKind = z.infer<typeof liveRecipeChangeKindSchema>;

export const liveRecipeHistoryEntrySchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  canvasId: z.string().uuid().nullable(),
  moduleId: z.string().uuid(),
  kind: liveRecipeChangeKindSchema,
  before: liveRecipeStatementSchema,
  after: liveRecipeStatementSchema,
  /** The line the chat shows for this change. */
  chatNote: liveLocalizedSchema,
  createdBy: z.string().uuid(),
  createdAt: z.string(),
  /** Set when an undo took this change back (an undone change is not undone twice). */
  undoneAt: z.string().nullable(),
});
export type LiveRecipeHistoryEntry = z.infer<typeof liveRecipeHistoryEntrySchema>;

const brandIdSchema = z.string().uuid();

export const liveRecipeResponseSchema = z.object({ recipe: liveRecipeSchema });
export type LiveRecipeResponse = z.infer<typeof liveRecipeResponseSchema>;

export const liveRecipeChangeRequestSchema = z.object({
  brandId: brandIdSchema,
  ingredient: liveRecipeIngredientKindSchema,
  /** The picked option's `value`. */
  value: z.string().min(1).max(200),
});
export type LiveRecipeChangeRequest = z.infer<typeof liveRecipeChangeRequestSchema>;

export const liveRecipeChangeResponseSchema = z.object({
  module: liveModuleSchema,
  recipe: liveRecipeSchema,
  /** The statement before the change: the FE holds it for the undo notice. */
  previous: liveRecipeStatementSchema,
  /** "Cambió X": what changed, short, for the notice. */
  changed: liveLocalizedSchema,
  chatNote: liveLocalizedSchema,
  historyEntryId: z.string().uuid(),
});
export type LiveRecipeChangeResponse = z.infer<typeof liveRecipeChangeResponseSchema>;

export const liveRecipeQuestionRequestSchema = z.object({
  brandId: brandIdSchema,
  text: z.string().trim().min(1).max(500),
  locale: z.enum(['es', 'en']),
});
export type LiveRecipeQuestionRequest = z.infer<typeof liveRecipeQuestionRequestSchema>;

/** A rewritten question either matched a catalog statement (`change`) or goes to the agent. */
export const liveRecipeQuestionResponseSchema = z.object({
  needsAgent: z.boolean(),
  /** The text as the person wrote it (what the chat sends when `needsAgent`). */
  text: z.string(),
  change: liveRecipeChangeResponseSchema.optional(),
});
export type LiveRecipeQuestionResponse = z.infer<typeof liveRecipeQuestionResponseSchema>;

export const liveRecipeUndoRequestSchema = z.object({ brandId: brandIdSchema });
export type LiveRecipeUndoRequest = z.infer<typeof liveRecipeUndoRequestSchema>;

export const liveRecipeHistoryResponseSchema = z.object({
  history: z.array(liveRecipeHistoryEntrySchema),
});
export type LiveRecipeHistoryResponse = z.infer<typeof liveRecipeHistoryResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Use as template (F06)

export const liveTemplateTargetSchema = z.object({
  brandId: z.string().uuid(),
  name: z.string().min(1),
});
export type LiveTemplateTarget = z.infer<typeof liveTemplateTargetSchema>;

export const liveTemplateTargetsResponseSchema = z.object({
  targets: z.array(liveTemplateTargetSchema),
});
export type LiveTemplateTargetsResponse = z.infer<typeof liveTemplateTargetsResponseSchema>;

export const liveTemplateRequestSchema = z.object({
  /** The source canvas's brand. */
  brandId: brandIdSchema,
  targetBrandId: brandIdSchema,
  /** The new canvas's name in the target brand; defaults to the source canvas's name. */
  name: z.string().trim().min(1).max(120).optional(),
});
export type LiveTemplateRequest = z.infer<typeof liveTemplateRequestSchema>;

export const liveTemplateParamMappingSchema = z.object({
  param: z.string().min(1),
  from: z.string().nullable(),
  /** Null when the param was dropped or could not be mapped. */
  to: z.string().nullable(),
  status: z.enum(['kept', 'mapped', 'dropped', 'unmappable']),
  note: liveLocalizedSchema,
});
export type LiveTemplateParamMapping = z.infer<typeof liveTemplateParamMappingSchema>;

export const liveTemplateModuleMappingSchema = z.object({
  sourceModuleId: z.string().uuid(),
  moduleId: z.string().uuid(),
  type: z.string().min(1),
  /** `needs_input`: placed with a missing envelope naming what the person must choose. */
  status: z.enum(['mapped', 'needs_input']),
  params: z.array(liveTemplateParamMappingSchema),
});
export type LiveTemplateModuleMapping = z.infer<typeof liveTemplateModuleMappingSchema>;

export const liveTemplateResponseSchema = z.object({
  canvas: liveCanvasSchema,
  modules: z.array(liveModuleSchema),
  mapping: z.array(liveTemplateModuleMappingSchema),
});
export type LiveTemplateResponse = z.infer<typeof liveTemplateResponseSchema>;
