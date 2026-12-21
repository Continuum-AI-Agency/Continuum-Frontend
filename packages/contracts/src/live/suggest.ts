// Continuum Live — suggestions, suggested questions, the since-last-visit summary and the
// connection lights (F04, F09, F08, F34). Rules over real data, no model: every line, question and
// suggestion names the source row or read it came from, so a figure can always be traced back.
// Byte-identical in both contracts copies.
//
//   GET  /api/live/suggest/summary?brandId=&locale=   → LiveSuggestSummaryResponse
//   POST /api/live/suggest/visit      {brandId}       → LiveSuggestVisitResponse
//   GET  /api/live/suggest/questions?brandId=         → LiveSuggestQuestionsResponse (+ the brief's
//                                                       three prompts, `prompts`)
//   GET  /api/live/suggest/modules?brandId=           → LiveSuggestModulesResponse
//   GET  /api/live/suggest/health?brandId=            → LiveSuggestHealthResponse

import { z } from 'zod';
import { type LiveLocalized, liveLocalizedSchema } from './catalog';
import { getLiveCatalogEntry } from './catalog/index';
import { liveParamsSchema } from './module';

export const LIVE_SUGGEST_PATHS = {
  summary: '/api/live/suggest/summary',
  visit: '/api/live/suggest/visit',
  questions: '/api/live/suggest/questions',
  modules: '/api/live/suggest/modules',
  health: '/api/live/suggest/health',
} as const;

/** The summary is 3 to 5 lines when there is that much to say, never padded. */
export const LIVE_SUMMARY_MAX_LINES = 5;
/** Suggested questions under the summary. */
export const LIVE_SUGGESTED_QUESTIONS_MAX = 3;

// ── where a figure came from ─────────────────────────────────────────────────────────────────

export const liveSuggestSourceKindSchema = z.enum([
  'action_outcome',
  'watchman_alert',
  'pending_decisions',
  'cost_move',
  'opportunity',
  'integration',
  'results_by_kind',
  'learned_fact',
  'sales_source',
  'no_changes',
  // V2 (lane X, F04 complete)
  'local_date',
  'live_event',
  'entity_age',
]);
export type LiveSuggestSourceKind = z.infer<typeof liveSuggestSourceKindSchema>;

/** The row or read behind a line: `from` names the table or RPC, `ref` the row id or field. */
export const liveSuggestSourceSchema = z.object({
  kind: liveSuggestSourceKindSchema,
  from: z.string().min(1),
  ref: z.string().min(1),
  asOf: z.string().optional(),
});
export type LiveSuggestSource = z.infer<typeof liveSuggestSourceSchema>;

/** What a line opens: a catalog module (type + params) or an inbox action (ref). */
export const liveSuggestOpenSchema = z
  .object({
    kind: z.enum(['module', 'action']),
    type: z.string().min(1).optional(),
    params: liveParamsSchema,
    ref: z.string().min(1).optional(),
  })
  .superRefine((open, ctx) => {
    if (open.kind === 'module' && !open.type) {
      ctx.addIssue({ code: 'custom', message: 'A module target names its catalog type.' });
    }
    if (open.kind === 'action' && !open.ref) {
      ctx.addIssue({ code: 'custom', message: 'An action target names its ref.' });
    }
  });
export type LiveSuggestOpen = z.infer<typeof liveSuggestOpenSchema>;

// ── F08: since the last visit ────────────────────────────────────────────────────────────────

export const liveSummaryLineKindSchema = z.enum([
  'connection',
  'alert',
  'pending',
  'executed',
  'moved',
  'no_change',
]);
export type LiveSummaryLineKind = z.infer<typeof liveSummaryLineKindSchema>;

export const liveSummaryLineSchema = z.object({
  id: z.string().min(1),
  kind: liveSummaryLineKindSchema,
  text: liveLocalizedSchema,
  /** How many source rows the line stands for (alerts fired, actions applied, decisions waiting). */
  count: z.number().int().nonnegative().nullable(),
  source: liveSuggestSourceSchema,
  open: liveSuggestOpenSchema.nullable(),
});
export type LiveSummaryLine = z.infer<typeof liveSummaryLineSchema>;

export const liveSinceLastVisitSchema = z.object({
  brandId: z.string().uuid(),
  /** The start of the period the lines cover: the previous visit, or the first-visit lookback. */
  since: z.string(),
  until: z.string(),
  firstVisit: z.boolean(),
  lines: z.array(liveSummaryLineSchema).min(1).max(LIVE_SUMMARY_MAX_LINES),
  /** Sources that could not be read; their absence is not a "no changes". */
  unread: z.array(z.string()),
});
export type LiveSinceLastVisit = z.infer<typeof liveSinceLastVisitSchema>;

export const liveSuggestSummaryResponseSchema = z.object({ summary: liveSinceLastVisitSchema });
export type LiveSuggestSummaryResponse = z.infer<typeof liveSuggestSummaryResponseSchema>;

export const liveSuggestVisitRequestSchema = z.object({ brandId: z.string().uuid() });
export type LiveSuggestVisitRequest = z.infer<typeof liveSuggestVisitRequestSchema>;

export const liveSuggestVisitResponseSchema = z.object({
  visit: z.object({ since: z.string(), lastSeenAt: z.string() }),
});
export type LiveSuggestVisitResponse = z.infer<typeof liveSuggestVisitResponseSchema>;

// ── F09: suggested questions ─────────────────────────────────────────────────────────────────

export const liveSuggestedQuestionSchema = z.object({
  id: z.string().min(1),
  question: liveLocalizedSchema,
  /** The real figure the question stands on, in a sentence. */
  because: liveLocalizedSchema,
  source: liveSuggestSourceSchema,
  /** The module the session arms when the question is asked. */
  module: z.object({ type: z.string().min(1), params: liveParamsSchema }).nullable(),
});
export type LiveSuggestedQuestion = z.infer<typeof liveSuggestedQuestionSchema>;

// ── the brief's three prompts ────────────────────────────────────────────────────────────────
//
// The "Resumen de Jaina" module (catalog `home-brief`) always ends in exactly three buttons. An
// action opens a surface where the owner decides (the decisions queue, a reconnect form): it never
// changes an ad by itself. A question is asked in a session. Actions waiting on the owner come
// first, then the questions standing on a figure, then the catalog's own questions for the
// modules on the brand's canvas, then the brief's standing questions — never an invented figure.

/** Buttons under the brief: always this many. */
export const LIVE_BRIEF_PROMPTS = 3;

export const liveBriefQuestionPromptSchema = z.object({
  kind: z.literal('question'),
  id: z.string().min(1),
  /** The question as asked, and the button's words. */
  text: liveLocalizedSchema,
  /** The figure the question stands on; null for a catalog question, which cites none. */
  because: liveLocalizedSchema.nullable(),
  /** The row behind the figure; null for a catalog question. */
  source: liveSuggestSourceSchema.nullable(),
  /** The module the session arms when the question is asked. */
  module: z.object({ type: z.string().min(1), params: liveParamsSchema }).nullable(),
});
export type LiveBriefQuestionPrompt = z.infer<typeof liveBriefQuestionPromptSchema>;

export const liveBriefActionPromptSchema = z.object({
  kind: z.literal('action'),
  id: z.string().min(1),
  text: liveLocalizedSchema,
  because: liveLocalizedSchema.nullable(),
  source: liveSuggestSourceSchema,
  /** The approval or fix surface it opens; the owner decides there. */
  open: liveSuggestOpenSchema,
});
export type LiveBriefActionPrompt = z.infer<typeof liveBriefActionPromptSchema>;

export const liveBriefPromptSchema = z.discriminatedUnion('kind', [
  liveBriefQuestionPromptSchema,
  liveBriefActionPromptSchema,
]);
export type LiveBriefPrompt = z.infer<typeof liveBriefPromptSchema>;

/** The brief's own question first, then standing questions any brand can ask without a figure. */
const BRIEF_STANDING_TYPES = ['home-brief', 'home-goal', 'home-pacing', 'home-opportunities'];

/** A question a suggested question carries, as a brief prompt. */
export function liveBriefPromptOfQuestion(
  question: LiveSuggestedQuestion,
): LiveBriefQuestionPrompt {
  return {
    kind: 'question',
    id: `q:${question.id}`,
    text: question.question,
    because: question.because,
    source: question.source,
    module: question.module,
  };
}

function catalogPrompt(type: string): LiveBriefQuestionPrompt | null {
  const entry = getLiveCatalogEntry(type);
  if (!entry) return null;
  return {
    kind: 'question',
    id: `catalog:${type}`,
    text: entry.question,
    because: null,
    source: null,
    module: null,
  };
}

/**
 * Exactly three prompts: the actions first, then the data questions (one an action already opens
 * is left out), then the catalog's questions for the canvas's modules, then the standing ones.
 * Pure, so the Backend composes it and the Frontend composes the same fallback when it has less.
 */
export function composeLiveBriefPrompts(input: {
  actions: readonly LiveBriefActionPrompt[];
  questions: readonly LiveSuggestedQuestion[];
  moduleTypes: readonly string[];
}): LiveBriefPrompt[] {
  const opened = new Set(input.actions.flatMap((a) => (a.open.type ? [a.open.type] : [])));
  const candidates: Array<LiveBriefPrompt | null> = [
    ...input.actions,
    ...input.questions
      .filter((q) => !q.module || !opened.has(q.module.type))
      .map(liveBriefPromptOfQuestion),
    ...input.moduleTypes.filter((type) => type !== 'home-brief').map(catalogPrompt),
    ...BRIEF_STANDING_TYPES.map(catalogPrompt),
  ];
  const seen = new Set<string>();
  const prompts: LiveBriefPrompt[] = [];
  for (const prompt of candidates) {
    if (!prompt || prompts.length === LIVE_BRIEF_PROMPTS) continue;
    const key = sameWords(prompt.text);
    if (seen.has(key) || seen.has(prompt.id)) continue;
    seen.add(key);
    seen.add(prompt.id);
    prompts.push(prompt);
  }
  return prompts;
}

const sameWords = (text: LiveLocalized) => text.es.trim().toLowerCase();

export const liveSuggestQuestionsResponseSchema = z.object({
  questions: z.array(liveSuggestedQuestionSchema).max(LIVE_SUGGESTED_QUESTIONS_MAX),
  unread: z.array(z.string()),
  /** The brief's three buttons. Optional: a Backend before them answers without. */
  prompts: z.array(liveBriefPromptSchema).length(LIVE_BRIEF_PROMPTS).optional(),
});
export type LiveSuggestQuestionsResponse = z.infer<typeof liveSuggestQuestionsResponseSchema>;

// ── F04: one suggestion per module ───────────────────────────────────────────────────────────

export const liveSuggestionCaseSchema = z.enum([
  'context_gap',
  'ambiguous_term',
  // V2 (lane X, F04 complete): catalog/knowledge.ts liveContextSuggestionCaseSchema
  'distorted_range',
  'small_sample',
  'missing_connection',
]);
export type LiveSuggestionCase = z.infer<typeof liveSuggestionCaseSchema>;

/**
 * What the button does: change the module's chips (`params`, only keys the target type accepts),
 * optionally switch it to another catalog type, and ask `question` in the session.
 */
export const liveSuggestionApplySchema = z.object({
  type: z.string().min(1).optional(),
  params: liveParamsSchema,
  question: liveLocalizedSchema,
});
export type LiveSuggestionApply = z.infer<typeof liveSuggestionApplySchema>;

export const liveModuleSuggestionSchema = z.object({
  moduleId: z.string().min(1),
  case: liveSuggestionCaseSchema,
  reason: liveLocalizedSchema,
  apply: liveSuggestionApplySchema,
  source: liveSuggestSourceSchema,
});
export type LiveModuleSuggestion = z.infer<typeof liveModuleSuggestionSchema>;

/** Only modules with a suggestion are listed; no list entry means no rule fired for the module. */
export const liveSuggestModulesResponseSchema = z.object({
  suggestions: z.array(liveModuleSuggestionSchema),
});
export type LiveSuggestModulesResponse = z.infer<typeof liveSuggestModulesResponseSchema>;

// ── F34: connection lights ───────────────────────────────────────────────────────────────────

export const liveConnectionStatusSchema = z.enum(['connected', 'token_expired', 'disconnected']);
export type LiveConnectionStatus = z.infer<typeof liveConnectionStatusSchema>;

export const liveConnectionColorSchema = z.enum(['green', 'yellow', 'red']);
export type LiveConnectionColor = z.infer<typeof liveConnectionColorSchema>;

/** connected → green; token_expired → yellow (linked, one click from working); disconnected → red. */
export function liveConnectionColor(status: LiveConnectionStatus): LiveConnectionColor {
  if (status === 'connected') return 'green';
  return status === 'token_expired' ? 'yellow' : 'red';
}

export const liveConnectionLightSchema = z.object({
  /** integration_health_check's platform id (`meta_ads`, `google_ads`, `instagram`, …). */
  platform: z.string().min(1),
  label: liveLocalizedSchema,
  status: liveConnectionStatusSchema,
  color: liveConnectionColorSchema,
  /** The module that reconnects it (catalog `connect-platform-link`); null when connected. */
  reconnect: z.object({ type: z.string().min(1), params: liveParamsSchema }).nullable(),
});
export type LiveConnectionLight = z.infer<typeof liveConnectionLightSchema>;

/** A module on Now whose source is not connected: it says so where the figure would be. */
export const liveAffectedModuleSchema = z.object({
  moduleId: z.string().min(1),
  type: z.string().min(1),
  platform: z.string().min(1),
  status: liveConnectionStatusSchema,
});
export type LiveAffectedModule = z.infer<typeof liveAffectedModuleSchema>;

export const liveSuggestHealthResponseSchema = z.object({
  lights: z.array(liveConnectionLightSchema),
  affectedModules: z.array(liveAffectedModuleSchema),
});
export type LiveSuggestHealthResponse = z.infer<typeof liveSuggestHealthResponseSchema>;
