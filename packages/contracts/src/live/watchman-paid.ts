// Continuum Live — Watchman for paid media: rules any chat can set, alerts they fire, pins.
//
// A rule is flat on purpose: an agent sets one from "let me know if CPL goes over 20" with a
// single tool call (see paidWatchRuleInputSchema, union-free). Tables live in lane H's migration
// (20261202191000_watchman_paid_rules.sql).

import { z } from 'zod';

export const paidWatchMetricSchema = z.enum([
  'cpa',
  'cpl',
  'cpc',
  'ctr',
  'cpm',
  'frequency',
  'spend',
  'pace_pct',
  'roas',
  'results',
  'reach_ratio',
  'cost_per_result',
]);
export type PaidWatchMetric = z.infer<typeof paidWatchMetricSchema>;

export const paidWatchLevelSchema = z.enum(['account', 'portfolio', 'campaign', 'adset']);
export type PaidWatchLevel = z.infer<typeof paidWatchLevelSchema>;

export const paidWatchOpSchema = z.enum(['above', 'below', 'change_up_pct', 'change_down_pct']);
export type PaidWatchOp = z.infer<typeof paidWatchOpSchema>;

export const paidWatchWindowSchema = z.enum(['d1', 'd3', 'd7', 'd14']);
export type PaidWatchWindow = z.infer<typeof paidWatchWindowSchema>;

export const paidWatchActionSchema = z.enum(['notify', 'recommend', 'run_cycle', 'report']);
export type PaidWatchAction = z.infer<typeof paidWatchActionSchema>;

export const paidWatchChannelSchema = z.enum(['live', 'bell', 'slack', 'email']);
export type PaidWatchChannel = z.infer<typeof paidWatchChannelSchema>;

export const paidWatchOriginSchema = z.enum(['user', 'jaina', 'optimizer']);
export type PaidWatchOrigin = z.infer<typeof paidWatchOriginSchema>;

export const paidWatchScopeSchema = z.object({
  level: paidWatchLevelSchema,
  id: z.string().min(1),
  name: z.string().min(1),
});
export type PaidWatchScope = z.infer<typeof paidWatchScopeSchema>;

export const paidWatchRuleSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  metric: paidWatchMetricSchema,
  scope: paidWatchScopeSchema,
  op: paidWatchOpSchema,
  threshold: z.number(),
  window: paidWatchWindowSchema,
  action: paidWatchActionSchema,
  channels: z.array(paidWatchChannelSchema).min(1),
  origin: paidWatchOriginSchema,
  enabled: z.boolean(),
  createdAt: z.string(),
});
export type PaidWatchRule = z.infer<typeof paidWatchRuleSchema>;

/** The flat input an agent tool takes to create a rule (no nested objects, no unions). */
export const paidWatchRuleInputSchema = z.object({
  metric: paidWatchMetricSchema,
  scopeLevel: paidWatchLevelSchema,
  scopeId: z.string().min(1),
  scopeName: z.string().min(1),
  op: paidWatchOpSchema,
  threshold: z.number(),
  window: paidWatchWindowSchema,
  action: paidWatchActionSchema,
  channels: z.array(paidWatchChannelSchema).min(1),
});
export type PaidWatchRuleInput = z.infer<typeof paidWatchRuleInputSchema>;

export const paidWatchAlertSchema = z.object({
  id: z.string().uuid(),
  ruleId: z.string().uuid(),
  brandId: z.string().uuid(),
  observed: z.number(),
  threshold: z.number(),
  window: paidWatchWindowSchema,
  entity: paidWatchScopeSchema,
  firedAt: z.string(),
  delivered: z.array(paidWatchChannelSchema),
});
export type PaidWatchAlert = z.infer<typeof paidWatchAlertSchema>;

/** Something pinned for Watchman to keep an eye on: a module, an entity, or an alert. */
export const watchPinSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  /** `module` pins a Live module id; `entity` a platform entity; `alert` an alert id. */
  kind: z.enum(['module', 'entity', 'alert']),
  ref: z.string().min(1),
  label: z.string().min(1),
  origin: z.enum(['user', 'jaina', 'optimizer']),
  createdBy: z.string().uuid().nullable(),
  createdAt: z.string(),
});
export type WatchPin = z.infer<typeof watchPinSchema>;
