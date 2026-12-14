// Continuum Live — a short forward projection on a daily trend (Live 1.0 stage 6.7, "bandas de
// proyección").
//
// The Backend reads a ready daily timeseries as it lands (App/live/anomaly/annotate.ts) and, when
// its history is long, dense, recent and steady enough, projects its headline series a week ahead
// with an honest band (App/live/projection/forecast.ts: a damped trend, the band from the quantiles
// of its own one-step errors, widened with the horizon). When it cannot project honestly it says
// why instead (`status: 'skipped'`). The renderer draws a ready projection as a soft band and a
// dashed line labelled "Proyección ±N%", after the last actual day, never as an actual.
//
// It rides on the timeseries payload as `data.projection`. Read it from the raw envelope data with
// `projectionOf` (a payload parsed with timeseriesDataSchema alone drops keys it does not declare).

import { z } from 'zod';

/** Days projected after the last day of the series. */
export const LIVE_PROJECTION_HORIZON_DAYS = 7;
/** The share of outcomes the band is meant to hold (its quantiles are 10% and 90%). */
export const LIVE_PROJECTION_LEVEL = 0.8;

export const liveProjectionPointSchema = z.object({
  /** ISO day (YYYY-MM-DD) after the series' last day. */
  t: z.string().min(1),
  value: z.number(),
  low: z.number(),
  high: z.number(),
});
export type LiveProjectionPoint = z.infer<typeof liveProjectionPointSchema>;

/** Why a trend carries no projection. */
export const liveProjectionSkipReasonSchema = z.enum([
  /** Fewer measured days than the model needs. */
  'short_history',
  /** Too many unmeasured days inside the history. */
  'sparse_history',
  /** The last measured day is too far behind the series' end. */
  'stale',
  /** The band would be wider than the figure it brackets says anything about. */
  'too_noisy',
  /** Nothing moves: the history is flat at zero. */
  'no_signal',
]);
export type LiveProjectionSkipReason = z.infer<typeof liveProjectionSkipReasonSchema>;

const bilingualSchema = z.object({ es: z.string().min(1), en: z.string().min(1) });

export const liveProjectionReadySchema = z.object({
  status: z.literal('ready'),
  /** The series key projected (absent when the chart has one series). */
  series: z.string().min(1).optional(),
  method: z.literal('damped_trend'),
  horizon: z.number().int().min(1).max(31),
  /** The band's intended coverage (LIVE_PROJECTION_LEVEL). */
  level: z.number().gt(0).lt(1),
  /** Measured days the fit read. */
  basis: z.number().int().positive(),
  /** Whether each weekday's habit was kept in the projection. */
  weekly: z.boolean(),
  points: z.array(liveProjectionPointSchema).min(1).max(31),
  /** Half the band's width at the last projected day: in the chart's unit and relative to the
   *  projected value (null when that value is 0). What the label says ("±12%"). */
  margin: z.object({
    absolute: z.number().nonnegative(),
    percent: z.number().nonnegative().nullable(),
  }),
});
export type LiveProjectionReady = z.infer<typeof liveProjectionReadySchema>;

export const liveProjectionSkippedSchema = z.object({
  status: z.literal('skipped'),
  series: z.string().min(1).optional(),
  reason: liveProjectionSkipReasonSchema,
  /** Why, in both languages, with the numbers that decided it. */
  detail: bilingualSchema,
});
export type LiveProjectionSkipped = z.infer<typeof liveProjectionSkippedSchema>;

export const liveProjectionSchema = z.discriminatedUnion('status', [
  liveProjectionReadySchema,
  liveProjectionSkippedSchema,
]);
export type LiveProjection = z.infer<typeof liveProjectionSchema>;

/** The projection a timeseries payload carries, read from its raw data; null when none or invalid. */
export function projectionOf(data: unknown): LiveProjection | null {
  if (typeof data !== 'object' || data === null || !('projection' in data)) return null;
  const parsed = liveProjectionSchema.safeParse((data as { projection: unknown }).projection);
  return parsed.success ? parsed.data : null;
}
