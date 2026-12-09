// Continuum Live — what the events lane adds on top of events.ts (V2: F12 marks you can touch,
// F33 the brand's own country, F13 replay of a session).
//
//   detail   a mark's full story and its source, read when the person taps the mark.
//   country  the market a brand's local dates come from (MX, CO, AR); explicit when the team chose
//            one, else read from the brand's timezone.
//   replay   how a conversation built the canvas: its module ops, Recipe changes and inbox actions,
//            in the order they happened.
//
// A brand's own dates are LiveEvents (events.ts): POST/GET/DELETE LIVE_HTTP_PATHS.events.

import { z } from 'zod';
import { liveEventTypeSchema } from './archetypes';
import { liveCountrySchema, liveEventsResponseSchema, liveLocalDatesQuerySchema } from './events';

const brandIdSchema = z.string().uuid();

export const LIVE_EVENT_PATHS = {
  /** GET ?brandId=&ref=&date= → LiveEventDetailResponse. */
  detail: '/api/live/events/detail',
  /** GET ?brandId= → LiveBrandCountryResponse; PUT LiveBrandCountryRequest → LiveBrandCountryResponse. */
  country: '/api/live/events/country',
  /** GET ?brandId=&sessionId= → LiveSessionReplayResponse (every agent that answered in the session). */
  replay: '/api/live/events/replay',
} as const;
export type LiveEventPathName = keyof typeof LIVE_EVENT_PATHS;

// --- reading the events, with where each source stood ----------------------------------------

/** Where marks come from. `stored` is live_events (decisions, brand dates); the rest are read live. */
export const liveEventOriginSchema = z.enum([
  'stored',
  'optimizer',
  'inbox',
  'watchman',
  'calendar',
]);
export type LiveEventOrigin = z.infer<typeof liveEventOriginSchema>;

/** What one origin answered for the window: events, nothing, or why it could not be read. */
export const liveEventSourceStateSchema = z.object({
  origin: liveEventOriginSchema,
  status: z.enum(['ok', 'empty', 'unavailable']),
  count: z.number().int().nonnegative(),
  reason: z.string().optional(),
});
export type LiveEventSourceState = z.infer<typeof liveEventSourceStateSchema>;

/** GET LIVE_HTTP_PATHS.events: the base answer plus how each origin stood. */
export const liveEventsReadResponseSchema = liveEventsResponseSchema.extend({
  sources: z.array(liveEventSourceStateSchema),
});
export type LiveEventsReadResponse = z.infer<typeof liveEventsReadResponseSchema>;

/** GET LIVE_HTTP_PATHS.localDates: the shared reference table has no brand of its own, so the
 *  caller names the brand it is asking for; that brand carries the membership and beta gate. */
export const liveLocalDatesGatedQuerySchema = liveLocalDatesQuerySchema.extend({
  brandId: brandIdSchema,
});
export type LiveLocalDatesGatedQuery = z.infer<typeof liveLocalDatesGatedQuerySchema>;

// --- a mark's detail ---------------------------------------------------------------------------

/** GET LIVE_EVENT_PATHS.detail. `ref` is the mark's own ref; `date` is the mark's date (it bounds
 *  the read for a ref that names a day, such as an Optimizer change). */
export const liveEventDetailQuerySchema = z.object({
  brandId: brandIdSchema,
  ref: z.string().min(1).max(300),
  date: z.string().min(1).max(40).optional(),
});
export type LiveEventDetailQuery = z.infer<typeof liveEventDetailQuerySchema>;

export const liveEventDetailLineSchema = z.object({
  label: z.string().min(1),
  value: z.string().min(1),
});
export type LiveEventDetailLine = z.infer<typeof liveEventDetailLineSchema>;

export const liveEventDetailSchema = z.object({
  ref: z.string().min(1),
  type: liveEventTypeSchema,
  /** ISO date or datetime. */
  at: z.string().min(1),
  /** What happened, in the reader's language. */
  title: z.string().min(1),
  /** Who or what recorded it, in words ("Optimizer", "Bandeja", "Calendario MX"). */
  source: z.string().min(1),
  /** The row the detail was read from: `live_events`, `live_actions`, `watchman_paid_alerts`, … */
  sourceTable: z.string().min(1),
  lines: z.array(liveEventDetailLineSchema).max(40),
  /** Lines beyond the ones listed, when the source held more. */
  more: z.number().int().nonnegative().optional(),
  note: z.string().optional(),
});
export type LiveEventDetail = z.infer<typeof liveEventDetailSchema>;

export const liveEventDetailResponseSchema = z.object({ detail: liveEventDetailSchema });
export type LiveEventDetailResponse = z.infer<typeof liveEventDetailResponseSchema>;

// --- the brand's country -----------------------------------------------------------------------

export const liveBrandCountrySourceSchema = z.enum(['setting', 'timezone', 'none']);
export type LiveBrandCountrySource = z.infer<typeof liveBrandCountrySourceSchema>;

/** `country` is what local dates read for; `source` says whether someone chose it (`setting`) or it
 *  was read from the brand's timezone (`timezone`); `none` means neither names a supported market. */
export const liveBrandCountryResponseSchema = z.object({
  country: liveCountrySchema.nullable(),
  source: liveBrandCountrySourceSchema,
  timezone: z.string().nullable(),
});
export type LiveBrandCountryResponse = z.infer<typeof liveBrandCountryResponseSchema>;

export const liveBrandCountryRequestSchema = z.object({
  brandId: brandIdSchema,
  country: liveCountrySchema,
});
export type LiveBrandCountryRequest = z.infer<typeof liveBrandCountryRequestSchema>;

// --- session replay ----------------------------------------------------------------------------

export const liveReplayStepKindSchema = z.enum([
  'module_placed',
  'module_updated',
  'module_removed',
  'recipe_changed',
  'recipe_undone',
  'action_proposed',
  'action_decided',
]);
export type LiveReplayStepKind = z.infer<typeof liveReplayStepKindSchema>;

export const liveReplayStepSchema = z.object({
  /** 0-based position in the replay. */
  index: z.number().int().nonnegative(),
  at: z.string().min(1),
  kind: liveReplayStepKindSchema,
  /** One line, in the reader's language ("Colocó «Costo por lead»"). */
  title: z.string().min(1),
  /** The module the step is about, when it is about one. */
  moduleId: z.string().uuid().optional(),
  /** The module's archetype, so a scrubber can draw what the canvas held at this step. */
  archetype: z.string().min(1).optional(),
  moduleTitle: z.string().min(1).optional(),
  /** The Action the step is about (inbox), when it is about one. */
  actionId: z.string().uuid().optional(),
  /** The Recipe change or the Action's own words, when there are some. */
  detail: z.string().optional(),
});
export type LiveReplayStep = z.infer<typeof liveReplayStepSchema>;

export const liveSessionReplayQuerySchema = z.object({
  brandId: brandIdSchema,
  sessionId: z.string().min(1).max(200),
});
export type LiveSessionReplayQuery = z.infer<typeof liveSessionReplayQuerySchema>;

export const liveSessionReplaySchema = z.object({
  sessionId: z.string().min(1),
  steps: z.array(liveReplayStepSchema),
  /** First and last step times; null when the session left nothing on a canvas. */
  from: z.string().nullable(),
  to: z.string().nullable(),
  /** Modules the session placed that still exist or were removed, by id. */
  moduleCount: z.number().int().nonnegative(),
});
export type LiveSessionReplay = z.infer<typeof liveSessionReplaySchema>;

export const liveSessionReplayResponseSchema = z.object({ replay: liveSessionReplaySchema });
export type LiveSessionReplayResponse = z.infer<typeof liveSessionReplayResponseSchema>;

/** One module on the canvas at a point of the replay. */
export type LiveReplayCanvasModule = { moduleId: string; title: string; archetype: string };

/**
 * What the canvas held right after step `index`: the modules placed so far that were not removed
 * yet, in the order they were placed. A scrubber draws this for the step the person stopped on.
 */
export function liveReplayCanvasAt(
  steps: readonly LiveReplayStep[],
  index: number,
): LiveReplayCanvasModule[] {
  const held = new Map<string, LiveReplayCanvasModule>();
  for (const step of steps.slice(0, index + 1)) {
    if (!step.moduleId) continue;
    if (step.kind === 'module_placed' && step.moduleTitle && step.archetype)
      held.set(step.moduleId, {
        moduleId: step.moduleId,
        title: step.moduleTitle,
        archetype: step.archetype,
      });
    if (step.kind === 'module_removed') held.delete(step.moduleId);
  }
  return [...held.values()];
}
