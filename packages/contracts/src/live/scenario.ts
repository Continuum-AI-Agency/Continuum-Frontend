// Continuum Live — scenario knobs (V2, F18): "what if I move this budget?" over a model a person
// can explain in one sentence.
//
// The decision (do not relitigate): per entity, cost per result is a straight line in daily spend,
// fitted by least squares over the optimizer's own cpa_series for the last 28 days, with a floor
// at the current CPA — "proyección lineal sobre 28 días". No black box: the coefficients travel
// with the payload (LiveLinearResponse, archetypes.ts), and the Backend (lane M) and the scenario
// renderer both project with projectLinearScenario below, so a slider moved in the browser shows
// exactly what the Backend would answer.

import { z } from 'zod';
import {
  type LiveLinearResponse,
  liveLinearResponseSchema,
  scenarioDataSchema,
} from './archetypes';

export const LIVE_SCENARIO_WINDOW_DAYS = 28;

export const LIVE_SCENARIO_METHOD = {
  es: 'Proyección lineal sobre 28 días',
  en: 'Linear projection over 28 days',
} as const;

/** One day of an entity's history: what it spent and what each result cost. */
export const scenarioSampleSchema = z.object({
  date: z.string().min(1),
  spend: z.number().nonnegative(),
  costPerResult: z.number().positive(),
});
export type ScenarioSample = z.infer<typeof scenarioSampleSchema>;

/** POST LIVE_HTTP_PATHS.scenario — flat on purpose (an agent can call it). */
export const scenarioInputSchema = z.object({
  brandId: z.string().uuid(),
  /** What the knobs move: campaigns, ad sets, or the Optimizer's portfolios. */
  level: z.enum(['campaign', 'adset', 'portfolio']),
  /** Entity ids to model; omit for the brand's top spenders on that level. */
  entityIds: z.array(z.string().min(1)).max(6).optional(),
  windowDays: z.number().int().min(7).max(90).optional(),
  /** Daily spend to project per entity; omit to project today's settings. */
  settings: z
    .array(z.object({ entityKey: z.string().min(1), dailySpend: z.number().nonnegative() }))
    .max(6)
    .optional(),
  metric: z.enum(['results', 'cost_per_result']).optional(),
  locale: z.enum(['es', 'en']).optional(),
});
export type ScenarioInput = z.infer<typeof scenarioInputSchema>;

export const scenarioEntityProjectionSchema = z.object({
  entityKey: z.string().min(1),
  spend: z.number().nonnegative(),
  /** Null when the model cannot say (a non-positive cost per result). */
  costPerResult: z.number().nullable(),
  results: z.number().nullable(),
  low: z.number().nullable(),
  high: z.number().nullable(),
});
export type ScenarioEntityProjection = z.infer<typeof scenarioEntityProjectionSchema>;

export const scenarioProjectionSchema = z.object({
  spend: z.number().nonnegative(),
  results: z.number().nullable(),
  low: z.number().nullable(),
  high: z.number().nullable(),
  /** Blended: total spend over total results. */
  costPerResult: z.number().nullable(),
  entities: z.array(scenarioEntityProjectionSchema),
});
export type ScenarioProjection = z.infer<typeof scenarioProjectionSchema>;

export const scenarioResultSchema = z.object({
  method: z.string().min(1),
  models: z.array(liveLinearResponseSchema),
  /** At today's spend. */
  current: scenarioProjectionSchema,
  /** At the requested settings (equal to `current` when none were sent). */
  projected: scenarioProjectionSchema,
  /** The scenario archetype payload a module draws. */
  data: scenarioDataSchema,
});
export type ScenarioResult = z.infer<typeof scenarioResultSchema>;

// --- the model -------------------------------------------------------------------------------

/** Least squares of cost per result on daily spend, with the floor at the current CPA. */
export function fitLinearResponse(
  samples: readonly ScenarioSample[],
  meta: Pick<
    LiveLinearResponse,
    'entityKey' | 'entityLabel' | 'currency' | 'floor' | 'currentSpend' | 'entity'
  > & { windowDays?: number },
): LiveLinearResponse {
  const usable = samples.filter(
    (sample) => Number.isFinite(sample.spend) && Number.isFinite(sample.costPerResult),
  );
  const n = usable.length;
  const meanX = n ? usable.reduce((sum, s) => sum + s.spend, 0) / n : 0;
  const meanY = n ? usable.reduce((sum, s) => sum + s.costPerResult, 0) / n : meta.floor;
  let sxx = 0;
  let sxy = 0;
  for (const sample of usable) {
    sxx += (sample.spend - meanX) ** 2;
    sxy += (sample.spend - meanX) * (sample.costPerResult - meanY);
  }
  const slope = n >= 2 && sxx > 0 ? sxy / sxx : 0;
  const intercept = meanY - slope * meanX;
  let sse = 0;
  for (const sample of usable)
    sse += (sample.costPerResult - (intercept + slope * sample.spend)) ** 2;
  const residual = n > 2 ? Math.sqrt(sse / (n - 2)) : 0;
  return {
    entityKey: meta.entityKey,
    entityLabel: meta.entityLabel,
    ...(meta.entity ? { entity: meta.entity } : {}),
    currency: meta.currency,
    windowDays: meta.windowDays ?? LIVE_SCENARIO_WINDOW_DAYS,
    samples: n,
    intercept,
    slope,
    floor: meta.floor,
    residual,
    currentSpend: meta.currentSpend,
  };
}

/** Cost per result at a daily spend: the line, never below the floor. Null when it cannot say. */
export function costPerResultAt(model: LiveLinearResponse, dailySpend: number): number | null {
  const line = model.intercept + model.slope * dailySpend;
  const cost = Math.max(model.floor, line);
  return Number.isFinite(cost) && cost > 0 ? cost : null;
}

function entityProjection(model: LiveLinearResponse, spend: number): ScenarioEntityProjection {
  const cost = costPerResultAt(model, spend);
  if (spend === 0) {
    return { entityKey: model.entityKey, spend, costPerResult: cost, results: 0, low: 0, high: 0 };
  }
  if (cost === null) {
    return {
      entityKey: model.entityKey,
      spend,
      costPerResult: null,
      results: null,
      low: null,
      high: null,
    };
  }
  const worse = cost + model.residual;
  const better = Math.max(model.floor, cost - model.residual);
  return {
    entityKey: model.entityKey,
    spend,
    costPerResult: cost,
    results: spend / cost,
    low: spend / worse,
    high: better > 0 ? spend / better : null,
  };
}

/** Results per day (with band) at the given daily spend per entity; missing entities keep today's. */
export function projectLinearScenario(
  models: readonly LiveLinearResponse[],
  spendByEntity: Readonly<Record<string, number>> = {},
): ScenarioProjection {
  const entities = models.map((model) =>
    entityProjection(model, Math.max(0, spendByEntity[model.entityKey] ?? model.currentSpend)),
  );
  const spend = entities.reduce((sum, entity) => sum + entity.spend, 0);
  const total = (key: 'results' | 'low' | 'high'): number | null =>
    entities.some((entity) => entity[key] === null)
      ? null
      : entities.reduce((sum, entity) => sum + (entity[key] as number), 0);
  const results = total('results');
  return {
    spend,
    results,
    low: total('low'),
    high: total('high'),
    costPerResult: results !== null && results > 0 ? spend / results : null,
    entities,
  };
}
