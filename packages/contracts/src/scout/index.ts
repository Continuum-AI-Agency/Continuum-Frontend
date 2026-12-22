// Scout (the background agent formerly called Watchman) inside Continuum Live — two reads on top
// of the paid watch rules and alerts (live/watchman-paid.ts). Nothing here changes how Scout runs,
// schedules or decides: the overnight read only READS its alerts, and a module watch is an
// ordinary paid rule created through the same service path the overlay uses.
//
//   GET  /api/live/scout/overnight?brandId=&locale=   → ScoutOvernightResponse
//        "Qué cambió anoche": the alerts Scout fired since the person's last visit, each with its
//        before / after, and a link into the recommended actions when there is something to decide.
//   GET  /api/live/scout/watches?brandId=             → ScoutWatchesResponse
//   POST /api/live/scout/watches  ScoutWatchCreateRequest → ScoutWatchResponse
//        "Avisame si esto cambia": a paid rule tied to the Live module it was made from. Removing
//        one is the paid rule's own DELETE (LIVE_HTTP_PATHS.watchmanRule).

import { z } from 'zod';
import {
  paidWatchMetricSchema,
  paidWatchRuleInputSchema,
  paidWatchRuleSchema,
  paidWatchScopeSchema,
  paidWatchWindowSchema,
} from '../live/watchman-paid';

export const SCOUT_HTTP_PATHS = {
  overnight: '/api/live/scout/overnight',
  watches: '/api/live/scout/watches',
} as const;

/** How a figure reads (the paid metric's unit). */
export const scoutFigureUnitSchema = z.enum([
  'currency',
  'percent',
  'count',
  'multiplier',
  'ratio',
]);
export type ScoutFigureUnit = z.infer<typeof scoutFigureUnitSchema>;

/**
 * What a person can do about a finding. `inbox`: the follow-up is waiting in the recommended
 * actions (an Optimizer suggestion or a cycle preview a person approves). `ask`: nothing was
 * prepared; the prompt asks Jaina for a recommendation. Scout never applies anything itself.
 */
export const scoutFindingActionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('inbox'), label: z.string().min(1) }),
  z.object({ kind: z.literal('ask'), label: z.string().min(1), prompt: z.string().min(1) }),
]);
export type ScoutFindingAction = z.infer<typeof scoutFindingActionSchema>;

/** One change Scout found: the metric, where, over which window, before → after, and why it matters. */
export const scoutFindingSchema = z.object({
  /** The alert's id. */
  id: z.string().uuid(),
  ruleId: z.string().uuid(),
  firedAt: z.string(),
  metric: paidWatchMetricSchema,
  /** The metric as the reader says it (CPL, Gasto, Costo por resultado). */
  metricLabel: z.string().min(1),
  unit: scoutFigureUnitSchema,
  currency: z.string().nullable(),
  entity: paidWatchScopeSchema,
  window: paidWatchWindowSchema,
  windowSince: z.string(),
  windowUntil: z.string(),
  /** The previous equal window's value; null when the rule read no previous window. */
  before: z.number().nullable(),
  /** The value that fired the rule. */
  after: z.number(),
  /** The rule's threshold when it is a ceiling or floor; null for a % change rule. */
  threshold: z.number().nullable(),
  changePct: z.number().nullable(),
  direction: z.enum(['up', 'down', 'flat']),
  /** Whether the move is good for the brand; null when flat. */
  good: z.boolean().nullable(),
  /** One sentence: what changed. */
  headline: z.string().min(1),
  /** One sentence: why it matters. */
  why: z.string().min(1),
  action: scoutFindingActionSchema.nullable(),
  /** The Live module the alert placed, when it placed one. */
  moduleId: z.string().uuid().nullable(),
});
export type ScoutFinding = z.infer<typeof scoutFindingSchema>;

export const scoutOvernightResponseSchema = z.object({
  /** Where "since your last visit" starts. */
  since: z.string(),
  firstVisit: z.boolean(),
  /** Newest first. */
  findings: z.array(scoutFindingSchema),
  /** True when the alerts could not be read: an empty list then is not "nothing changed". */
  unread: z.boolean(),
});
export type ScoutOvernightResponse = z.infer<typeof scoutOvernightResponseSchema>;

/** A paid rule made from a Live module ("Scout vigila esto"). */
export const scoutModuleWatchSchema = z.object({
  moduleId: z.string().uuid(),
  rule: paidWatchRuleSchema,
});
export type ScoutModuleWatch = z.infer<typeof scoutModuleWatchSchema>;

export const scoutWatchesResponseSchema = z.object({ watches: z.array(scoutModuleWatchSchema) });
export type ScoutWatchesResponse = z.infer<typeof scoutWatchesResponseSchema>;

/** The channels a module watch offers (the in-app bell rides along with Live). */
export const scoutWatchChannelSchema = z.enum(['live', 'email', 'slack']);
export type ScoutWatchChannel = z.infer<typeof scoutWatchChannelSchema>;

export const scoutWatchCreateRequestSchema = paidWatchRuleInputSchema
  .omit({ action: true, channels: true })
  .extend({
    brandId: z.string().uuid(),
    moduleId: z.string().uuid(),
    channels: z.array(scoutWatchChannelSchema).min(1),
    /** The ad account a campaign / ad set reads through, when the scope list does not have it yet. */
    adAccountId: z.string().min(1).optional(),
  });
export type ScoutWatchCreateRequest = z.infer<typeof scoutWatchCreateRequestSchema>;

export const scoutWatchResponseSchema = z.object({ watch: scoutModuleWatchSchema });
export type ScoutWatchResponse = z.infer<typeof scoutWatchResponseSchema>;
