// Continuum Live — the catalog entry: one typed statement a module can make.
//
// The catalog is pure data so the Frontend, the Backend and the MCP all read the same list. An
// entry names WHAT the module answers (`question`), WHICH archetype draws it, and WHERE its real
// read comes from (`source`: an MCP tool/action, an HTTP endpoint or an RPC). The Backend mapper
// registered under the same `type` performs that read and returns a LiveEnvelope whose data
// matches the archetype's schema. An entry without a mapper is not placed.
//
// Executable entries also carry `executable`: the tool's preview and confirm actions and the
// fields the user may edit before confirming. Writes to Meta/Google are created PAUSED; budget
// raises above the brand's own guardrail (`max_increase_pct`) and activations need an admin
// (enforced by the Backend, stated here).

import { z } from 'zod';
import { liveArchetypeSchema, liveExecFieldKindSchema } from './archetypes';
import { liveSourceSchema } from './envelope';

export const liveLocalizedSchema = z.object({ es: z.string().min(1), en: z.string().min(1) });
export type LiveLocalized = z.infer<typeof liveLocalizedSchema>;

export const liveLocaleSchema = z.enum(['es', 'en']);
export type LiveLocale = z.infer<typeof liveLocaleSchema>;

export const liveProductSchema = z.enum([
  'performance',
  'organic',
  'creative',
  'account',
  'context',
  'watchman',
  'live',
]);
export type LiveProduct = z.infer<typeof liveProductSchema>;

/** S = 3 cols, M = 4 cols (rail width), L = 8 cols (focus width), XL = 12 cols. */
export const liveSizeSchema = z.enum(['S', 'M', 'L', 'XL']);
export type LiveSize = z.infer<typeof liveSizeSchema>;

export const liveEntryKindSchema = z.enum(['read', 'executable', 'alert', 'context']);
export type LiveEntryKind = z.infer<typeof liveEntryKindSchema>;

/** A field the user may edit on an executable module before the preview runs. */
export const liveExecFieldSchema = z.object({
  /** The argument name the tool's preview action takes. */
  key: z.string().min(1),
  label: liveLocalizedSchema,
  kind: liveExecFieldKindSchema,
  required: z.boolean(),
  options: z.array(z.object({ value: z.string(), label: liveLocalizedSchema })).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  help: liveLocalizedSchema.optional(),
});
export type LiveExecField = z.infer<typeof liveExecFieldSchema>;

export const liveExecutableSpecSchema = z.object({
  tool: z.string().min(1),
  previewAction: z.string().min(1),
  confirmAction: z.string().min(1),
  /** True when confirming reaches Meta/Google/TikTok (created PAUSED, admin gates apply). */
  writesPlatform: z.boolean(),
  fields: z.array(liveExecFieldSchema),
});
export type LiveExecutableSpec = z.infer<typeof liveExecutableSpecSchema>;

/**
 * The windows a person can switch a module to (the chips the canvas draws): N complete days ending
 * yesterday. The window is never part of a module's identity: switching it re-reads the same module.
 */
export const LIVE_SWITCHABLE_RANGES = ['last_3d', 'last_7d', 'last_14d', 'last_30d'] as const;
export const liveSwitchableRangeSchema = z.enum(LIVE_SWITCHABLE_RANGES);
export type LiveSwitchableRange = z.infer<typeof liveSwitchableRangeSchema>;

/** The windows an entry that takes `range` offers when it names none: the platforms' own presets
 *  (most paid reads go through tools that read only 7, 14 or 30 days). */
export const LIVE_DEFAULT_WINDOWS: readonly LiveSwitchableRange[] = [
  'last_7d',
  'last_14d',
  'last_30d',
];

export const liveCatalogEntrySchema = z.object({
  /** Kebab-case id, unique across the whole catalog, e.g. `perf-cpa-trend`. */
  type: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  product: liveProductSchema,
  archetype: liveArchetypeSchema,
  title: liveLocalizedSchema,
  /** The question the module answers, as the user would ask it. */
  question: liveLocalizedSchema,
  size: liveSizeSchema,
  kind: liveEntryKindSchema,
  source: liveSourceSchema,
  /** Param keys the module accepts (e.g. `adAccountId`, `range`, `portfolioId`). */
  params: z.array(z.string().min(1)),
  requires: z
    .object({
      /** Billing plan key, e.g. `performance_plus`, `organic_plus`. */
      plan: z.string().optional(),
      /** Integration key, e.g. `meta_ads`, `google_ads`, `instagram`. */
      integration: z.string().optional(),
    })
    .optional(),
  executable: liveExecutableSpecSchema.optional(),
  /** V3.1: catalog types this entry transforms in place when the same conversation asks for it
   *  next (a platform module becomes the platform comparison instead of a second module). */
  morphsFrom: z.array(z.string().min(1)).optional(),
  /** Words people use for what the entry answers that its title and question do not say (in this
   *  account an ad set is an "audiencia"), es or en; catalog_search matches them too. */
  keywords: z.array(z.string().min(1)).optional(),
  /** The windows a person can switch this entry to, when its read takes any span of days (an
   *  explicit since/until): `last_3d` is only honest where the read really covers 3 days. Absent =
   *  LIVE_DEFAULT_WINDOWS. Only meaningful when `params` includes `range`. */
  windows: z.array(liveSwitchableRangeSchema).optional(),
});
export type LiveCatalogEntry = z.infer<typeof liveCatalogEntrySchema>;

/** Whether a person can switch this entry's window: the entry takes `range`. */
export function liveEntrySwitchesWindow(entry: Pick<LiveCatalogEntry, 'params'>): boolean {
  return entry.params.includes('range');
}

/** The window chips this entry offers, in order; none when it is not read over a window. */
export function liveEntryWindows(
  entry: Pick<LiveCatalogEntry, 'params' | 'windows'>,
): readonly LiveSwitchableRange[] {
  if (!liveEntrySwitchesWindow(entry)) return [];
  return entry.windows ?? LIVE_DEFAULT_WINDOWS;
}

/** Picks the string for a locale. */
export function liveText(text: LiveLocalized, locale: LiveLocale): string {
  return text[locale];
}
