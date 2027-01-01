// Continuum Live — "ask about this" (F05). The part of a module the user pointed at, sent to the
// chat as structured context. Shared by the web app and the Live panel inside Claude (MCP App), so
// both surfaces hand the agent the same shape. Byte-identical in both contracts copies.
import { z } from 'zod';
import { formatLiveSelectionValue } from './format';

export const liveSelectionElementKindSchema = z.enum([
  'bar',
  'point',
  'row',
  'card',
  'segment',
  'stage',
  'cell',
  'module',
]);
export type LiveSelectionElementKind = z.infer<typeof liveSelectionElementKindSchema>;

/** One pointed-at element: what it is called on screen and the value it shows. */
export const liveSelectionElementSchema = z.object({
  kind: liveSelectionElementKindSchema,
  /** The words the user sees on the element ("TikTok", "Nov 14", "Ad 'Promo 2x1'"). */
  label: z.string().min(1),
  /** Stable key of the element inside the module's data (series key, row id, entity id). */
  key: z.string().optional(),
  /** The series the element belongs to, when the module draws several. */
  series: z.string().optional(),
  /** The metric the figure measures ("Spend", "CPC"), so the agent never guesses it from the label. */
  metric: z.string().optional(),
  /** The figure shown on the element, as drawn. */
  value: z.number().optional(),
  unit: z.string().optional(),
  /** ISO date or date range the element covers, when the module is over time. */
  from: z.string().optional(),
  to: z.string().optional(),
});
export type LiveSelectionElement = z.infer<typeof liveSelectionElementSchema>;

export const liveSelectionSchema = z.object({
  brandId: z.string().uuid(),
  moduleId: z.string().min(1),
  /** Catalog type of the module (kebab id). */
  type: z.string().min(1),
  title: z.string().min(1),
  /** The module's params at the moment of selection (its recipe ingredients). */
  params: z.record(z.string(), z.unknown()),
  elements: z.array(liveSelectionElementSchema).min(1).max(20),
  /** What the user typed in the floating field, if anything yet. */
  question: z.string().max(2000).optional(),
  surface: z.enum(['web', 'claude_panel']),
});
export type LiveSelection = z.infer<typeof liveSelectionSchema>;

/**
 * The one-line context the agent receives, in the brand's language. Each value is spelled as the
 * module drew it (formatLiveSelectionValue). Shipped as source in the Claude card, with
 * LIVE_FORMAT_FUNCTIONS beside it.
 */
export function describeLiveSelection(selection: LiveSelection, locale: 'es' | 'en'): string {
  const parts = selection.elements.map((element) => {
    const measured =
      element.metric && !element.label.includes(element.metric) ? ` · ${element.metric}` : '';
    const figure =
      element.value === undefined
        ? ''
        : ` = ${formatLiveSelectionValue(element.value, element.unit, locale)}`;
    const span = element.from
      ? ` (${element.from}${element.to && element.to !== element.from ? ` → ${element.to}` : ''})`
      : '';
    return `${element.label}${measured}${figure}${span}`;
  });
  const lead = locale === 'es' ? 'Sobre' : 'About';
  return `${lead} "${selection.title}": ${parts.join('; ')}`;
}

// ── Over HTTP: the scope route ───────────────────────────────────────────────────────────────

/** POST LiveAskScopeRequest → LiveAskScopeResponse. */
export const LIVE_ASK_SCOPE_PATH = '/api/live/ask/scope';

export const LIVE_ASK_HTTP_PATHS = {
  scope: LIVE_ASK_SCOPE_PATH,
} as const;

export const liveAskScopeRequestSchema = z.object({
  selection: liveSelectionSchema,
  locale: z.enum(['es', 'en']).optional(),
});
export type LiveAskScopeRequest = z.infer<typeof liveAskScopeRequestSchema>;

/** What the part the person pointed at narrows a question to, ready to place or to hand an agent. */
export const liveAskScopeResponseSchema = z.object({
  /** Params for `suggestedType`, narrowed to the selected element and range. Catalog keys only. */
  scopedParams: z.record(z.string(), z.string()),
  /** The one-line context the agent receives (describeLiveSelection, in the brand's language). */
  contextText: z.string(),
  /** The catalog type that answers inside the selected scope (the module's own when it can). */
  suggestedType: z.string().min(1),
  /** True when `suggestedType` is the selected module's own type (it narrows in place). */
  sameType: z.boolean(),
  /** Which parts of the selection became params: platform, entity, dates. */
  narrowed: z.array(z.enum(['platform', 'entity', 'dates'])),
  /** Parts of the selection no catalog read can filter by, said so rather than guessed. */
  notNarrowed: z.array(z.enum(['platform', 'entity', 'dates', 'element'])),
});
export type LiveAskScopeResponse = z.infer<typeof liveAskScopeResponseSchema>;
