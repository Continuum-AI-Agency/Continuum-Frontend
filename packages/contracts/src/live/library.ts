// Continuum Live — the Module library: the catalog shown as a gallery a person browses before
// adding a module, and the configuration a module offers before it is placed.
//
// The library lists only what can really run: an entry with a Backend mapper (a route behind it)
// that the catalog still offers (not LIVE_RETIRED_TYPES). Each entry says what it answers, which
// use case it belongs to, which platforms it reads and whether the brand has one of them linked.
// The full catalog never reaches the browser: the Backend answers this slim list.
//
// Configuring reuses the Recipe (recipe.ts): the same ingredients a placed module's chips offer
// (metric, dimension, range, comparison, account / platform), derived for a type not placed yet.
// "Add to canvas" is the ordinary `place` op with the chosen type, params and size: there is no
// parallel write path.
//
// Origin tags: every module already records who placed it (`origin`, module.ts). The library and
// the canvas group those origins into the four a person recognises (Jaina, MCP, a person, Setup)
// with `liveOriginTag`.

import { z } from 'zod';
import { liveArchetypeSchema } from './archetypes';
import {
  type LiveLocalized,
  liveEntryKindSchema,
  liveLocalizedSchema,
  liveSizeSchema,
} from './catalog';
import type { LiveOrigin } from './module';
import { liveRecipeIngredientSchema } from './recipe';

export const LIVE_LIBRARY_HTTP_PATHS = {
  /** GET ?brandId=&locale= → LiveLibraryResponse. */
  list: '/api/live/library',
  /** GET ?brandId=&locale= → LiveLibraryConfigResponse. `:type` is the catalog type. */
  config: '/api/live/library/:type/config',
} as const;
export type LiveLibraryHttpPathName = keyof typeof LIVE_LIBRARY_HTTP_PATHS;

/** Fills `:type` in a library path. */
export function liveLibraryHttpPath(name: LiveLibraryHttpPathName, type?: string): string {
  const path: string = LIVE_LIBRARY_HTTP_PATHS[name];
  return type === undefined ? path : path.replace(':type', encodeURIComponent(type));
}

/** The use cases the gallery groups by, in the order it shows them. */
export const LIVE_LIBRARY_USE_CASES = [
  'summary',
  'paid',
  'organic',
  'creative',
  'competitors',
  'market',
  'account_health',
  'context',
  'actions',
] as const;
export const liveLibraryUseCaseSchema = z.enum(LIVE_LIBRARY_USE_CASES);
export type LiveLibraryUseCase = z.infer<typeof liveLibraryUseCaseSchema>;

export const LIVE_LIBRARY_USE_CASE_LABELS: Readonly<Record<LiveLibraryUseCase, LiveLocalized>> = {
  summary: { es: 'Resumen', en: 'Summary' },
  paid: { es: 'Pauta', en: 'Paid' },
  organic: { es: 'Orgánico', en: 'Organic' },
  creative: { es: 'Creativos', en: 'Creative' },
  competitors: { es: 'Competencia', en: 'Competitors' },
  market: { es: 'Mercado y tendencias', en: 'Market and trends' },
  account_health: { es: 'Salud de la cuenta', en: 'Account health' },
  context: { es: 'Contexto del negocio', en: 'Business context' },
  actions: { es: 'Acciones', en: 'Actions' },
};

export const liveLibraryEntrySchema = z.object({
  type: z.string().min(1),
  useCase: liveLibraryUseCaseSchema,
  archetype: liveArchetypeSchema,
  kind: liveEntryKindSchema,
  size: liveSizeSchema,
  title: liveLocalizedSchema,
  /** What it answers, in one line. */
  question: liveLocalizedSchema,
  /** Platforms it reads, any one of which is enough (integration keys: meta_ads, instagram…).
   *  Empty when it reads Continuum's own data. */
  needs: z.array(z.string().min(1)),
  /** The brand has one of `needs` linked (always true when `needs` is empty). */
  connected: z.boolean(),
  /** Whether it offers anything to configure before adding (window, account, metric…). */
  configurable: z.boolean(),
});
export type LiveLibraryEntry = z.infer<typeof liveLibraryEntrySchema>;

export const liveLibraryResponseSchema = z.object({
  entries: z.array(liveLibraryEntrySchema),
  /** The integration keys the brand has linked. */
  connected: z.array(z.string()),
});
export type LiveLibraryResponse = z.infer<typeof liveLibraryResponseSchema>;

export const liveLibraryConfigResponseSchema = z.object({
  type: z.string().min(1),
  /** The question with the defaults it would run with. */
  question: liveLocalizedSchema,
  /** The Recipe ingredients for this type, unplaced: every option is a complete statement
   *  (type + params) the place op takes as it is. */
  ingredients: z.array(liveRecipeIngredientSchema),
  sizes: z.array(liveSizeSchema).min(1),
  defaultSize: liveSizeSchema,
});
export type LiveLibraryConfigResponse = z.infer<typeof liveLibraryConfigResponseSchema>;

// --- origin tags ---------------------------------------------------------------------------

/** The four origins a person recognises, and `agent` for the other automatic writers. */
export const LIVE_ORIGIN_TAGS = ['jaina', 'mcp', 'person', 'setup', 'agent'] as const;
export type LiveOriginTag = (typeof LIVE_ORIGIN_TAGS)[number];

const ORIGIN_TAG: Readonly<Record<LiveOrigin, LiveOriginTag>> = {
  jaina: 'jaina',
  mcp: 'mcp',
  user: 'person',
  system: 'setup',
  organic: 'agent',
  watchman: 'agent',
  context: 'agent',
};

/** Which of the tags a module's origin reads as. */
export const liveOriginTag = (origin: LiveOrigin): LiveOriginTag => ORIGIN_TAG[origin];

export const LIVE_ORIGIN_TAG_LABELS: Readonly<Record<LiveOriginTag, LiveLocalized>> = {
  jaina: { es: 'Jaina', en: 'Jaina' },
  mcp: { es: 'MCP', en: 'MCP' },
  person: { es: 'Persona', en: 'Person' },
  setup: { es: 'Setup', en: 'Setup' },
  agent: { es: 'Agente', en: 'Agent' },
};
