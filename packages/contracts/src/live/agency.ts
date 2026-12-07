// Continuum Live — the agency view (V2: F41 brand portfolio, F44 handoff in five canvases, F43
// spoken rules → diagram → automation).
//
// PortfolioCard is one brand on the agency's portfolio: health, a few real figures, what is
// waiting. HandoffPlan hands a brand to another person as five canvases. SpokenRule is a rule a
// person says out loud ("si el CPL pasa de 20 en Prospecting, avísame y baja 10%"), structured as
// conditions and actions, drawn as a diagram, then turned into Watchman paid rules
// (spokenRuleToWatchInputs) — nothing is armed until a person confirms it through the inbox.
// SpokenRule and its parse request are what a model fills: flat, union-free (Gemini-safe).

import { z } from 'zod';
import { liveFigureSchema, liveToneSchema } from './archetypes';
import {
  type PaidWatchRuleInput,
  paidWatchActionSchema,
  paidWatchChannelSchema,
  paidWatchLevelSchema,
  paidWatchMetricSchema,
  paidWatchOpSchema,
  paidWatchWindowSchema,
} from './watchman-paid';

// --- F41 portfolio -----------------------------------------------------------------------------

export const portfolioCardSchema = z.object({
  brandId: z.string().uuid(),
  brandName: z.string().min(1),
  logoUrl: z.string().optional(),
  /** Whether the brand is on the Live beta (others open the classic Home). */
  liveEnabled: z.boolean(),
  health: liveToneSchema,
  /** One sentence: why the health reads as it does. */
  healthReason: z.string().optional(),
  /** At most four real figures (spend, results, cost per result against the goal…). */
  figures: z.array(liveFigureSchema).max(4),
  /** Watchman alerts fired in the last 7 days. */
  alerts: z.number().int().nonnegative(),
  /** Inbox actions waiting for a decision. */
  pendingActions: z.number().int().nonnegative(),
  /** Connections that answer / connections the brand has. */
  connections: z.object({
    healthy: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  }),
  lastActivityAt: z.string().optional(),
});
export type PortfolioCard = z.infer<typeof portfolioCardSchema>;

/** GET LIVE_HTTP_PATHS.agencyPortfolio (every brand the caller belongs to). */
export const portfolioResponseSchema = z.object({ cards: z.array(portfolioCardSchema) });
export type PortfolioResponse = z.infer<typeof portfolioResponseSchema>;

// --- F44 handoff --------------------------------------------------------------------------------

/** The five canvases of a handoff, in reading order. */
export const handoffCanvasKeySchema = z.enum(['state', 'running', 'risks', 'pending', 'context']);
export type HandoffCanvasKey = z.infer<typeof handoffCanvasKeySchema>;
export const HANDOFF_CANVAS_KEYS: readonly HandoffCanvasKey[] = handoffCanvasKeySchema.options;

export const handoffCanvasSchema = z.object({
  key: handoffCanvasKeySchema,
  name: z.string().min(1).max(120),
  /** One sentence: what the new owner learns from this canvas. */
  purpose: z.string().min(1),
  /** Catalog types placed on it. */
  moduleTypes: z.array(z.string().min(1)).max(12),
  /** The saved canvas once created. */
  canvasId: z.string().uuid().optional(),
});
export type HandoffCanvas = z.infer<typeof handoffCanvasSchema>;

export const handoffPlanSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  title: z.string().min(1).max(200),
  /** Who hands over and who receives, as names. */
  from: z.string().optional(),
  to: z.string().optional(),
  /** Exactly the five canvases, one per key, in HANDOFF_CANVAS_KEYS order. */
  canvases: z
    .array(handoffCanvasSchema)
    .length(5)
    .refine(
      (canvases) => canvases.every((canvas, index) => canvas.key === HANDOFF_CANVAS_KEYS[index]),
      'canvases must be state, running, risks, pending, context — once each, in that order',
    ),
  notes: z.string().max(4000).optional(),
  createdAt: z.string(),
});
export type HandoffPlan = z.infer<typeof handoffPlanSchema>;

/** POST LIVE_HTTP_PATHS.agencyHandoff */
export const handoffCreateRequestSchema = z.object({
  brandId: z.string().uuid(),
  from: z.string().max(120).optional(),
  to: z.string().max(120).optional(),
  notes: z.string().max(4000).optional(),
});
export type HandoffCreateRequest = z.infer<typeof handoffCreateRequestSchema>;

export const handoffResponseSchema = z.object({ plan: handoffPlanSchema });
export type HandoffResponse = z.infer<typeof handoffResponseSchema>;

// --- F43 spoken rules ---------------------------------------------------------------------------

export const spokenRuleConditionSchema = z.object({
  metric: paidWatchMetricSchema,
  op: paidWatchOpSchema,
  threshold: z.number(),
  window: paidWatchWindowSchema,
  scopeLevel: paidWatchLevelSchema,
  scopeId: z.string().min(1),
  scopeName: z.string().min(1),
});
export type SpokenRuleCondition = z.infer<typeof spokenRuleConditionSchema>;

/** What happens when the conditions hold. Watchman's own actions arm a rule; `pause` and
 *  `budget_change` become an inbox proposal each time (never a direct write). */
export const spokenRuleActionKindSchema = z.enum([
  'notify',
  'recommend',
  'run_cycle',
  'report',
  'pause',
  'budget_change',
]);
export type SpokenRuleActionKind = z.infer<typeof spokenRuleActionKindSchema>;

export const spokenRuleActionSchema = z.object({
  kind: spokenRuleActionKindSchema,
  /** For budget_change: the change as said ("-10%", "+500 MXN"). Empty otherwise. */
  value: z.string().max(60).optional(),
  channels: z.array(paidWatchChannelSchema).max(4),
});
export type SpokenRuleAction = z.infer<typeof spokenRuleActionSchema>;

export const spokenRuleSchema = z.object({
  /** The sentence as said. */
  spoken: z.string().min(1).max(1000),
  /** `all`: every condition must hold; `any`: one is enough. */
  match: z.enum(['all', 'any']),
  conditions: z.array(spokenRuleConditionSchema).min(1).max(5),
  actions: z.array(spokenRuleActionSchema).min(1).max(4),
  /** What the model could not place (an unknown campaign name, an unsupported metric). */
  unresolved: z.array(z.string()).max(10),
});
export type SpokenRule = z.infer<typeof spokenRuleSchema>;

/** POST LIVE_HTTP_PATHS.agencyRules — turn a sentence into a SpokenRule (preview only). */
export const spokenRuleParseRequestSchema = z.object({
  brandId: z.string().uuid(),
  text: z.string().trim().min(1).max(1000),
  locale: z.enum(['es', 'en']),
});
export type SpokenRuleParseRequest = z.infer<typeof spokenRuleParseRequestSchema>;

export const spokenRuleParseResponseSchema = z.object({
  rule: spokenRuleSchema,
  /** The Watchman inputs confirming would arm (see spokenRuleToWatchInputs). */
  watchInputs: z.array(
    z.object({
      metric: paidWatchMetricSchema,
      scopeLevel: paidWatchLevelSchema,
      scopeId: z.string().min(1),
      scopeName: z.string().min(1),
      op: paidWatchOpSchema,
      threshold: z.number(),
      window: paidWatchWindowSchema,
      action: paidWatchActionSchema,
      channels: z.array(paidWatchChannelSchema).min(1),
    }),
  ),
});
export type SpokenRuleParseResponse = z.infer<typeof spokenRuleParseResponseSchema>;

const WATCH_ACTION: Partial<Record<SpokenRuleActionKind, PaidWatchRuleInput['action']>> = {
  notify: 'notify',
  recommend: 'recommend',
  run_cycle: 'run_cycle',
  report: 'report',
  // A write is never armed: it is proposed through the inbox, so Watchman recommends it.
  pause: 'recommend',
  budget_change: 'recommend',
};

/**
 * One Watchman paid rule per condition × action. Watchman rules are single-condition, so an `all`
 * rule with several conditions cannot be armed as-is: it returns no inputs and the caller says so.
 */
export function spokenRuleToWatchInputs(rule: SpokenRule): PaidWatchRuleInput[] {
  if (rule.match === 'all' && rule.conditions.length > 1) return [];
  const inputs: PaidWatchRuleInput[] = [];
  const seen = new Set<string>();
  for (const condition of rule.conditions) {
    for (const action of rule.actions) {
      const watchAction = WATCH_ACTION[action.kind];
      if (!watchAction) continue;
      const channels = action.channels.length > 0 ? action.channels : (['live', 'bell'] as const);
      const key = `${condition.metric}|${condition.scopeId}|${condition.op}|${condition.threshold}|${watchAction}`;
      if (seen.has(key)) continue;
      seen.add(key);
      inputs.push({ ...condition, action: watchAction, channels: [...channels] });
    }
  }
  return inputs;
}
