// Continuum Live V2 — lane O (organic): the calendar with real previews (F20) and the week in one
// click (F21). Mappers: Continuum-Backend/App/live/organic/mappers.ts. Components:
// Continuum-Frontend/src/components/live/organic/.
//
// The week board is a `board` module: one column per day of the week (plus a "no day" column when a
// draft has none), one card per piece. A card carries what the planner holds (the caption excerpt,
// the media thumbnail, the platform and format, the scheduled time) and the publish verdict
// organic_draft_list reads from the shared publish evaluator, so a green card and a successful
// publish cannot disagree. The card's own fields say what it is (see LIVE_ORGANIC_CARD_LEVEL):
// the contracts archetype schema strips unknown keys, so nothing here rides in a side field.
//
// Writes never happen from the board. Dragging a card files a proposed reschedule Action in the
// inbox (planner_manage reschedule_many runs only when a person approves it, and never publishes);
// "plan the week" runs the Organic agent's week proposal and files ONE bulk Action with every
// placement (planner_manage approve_week, on approval). Both go through the V1 inbox.

import { z } from 'zod';
import { liveInboxActionSchema } from '../actions';
import type { LiveCatalogEntry } from '../catalog';

const ORGANIC_PLAN = 'organic_agent';
const GET_WEEK = { surface: 'mcp', tool: 'planner_manage', action: 'get_week' } as const;
const PLANNER = { plan: ORGANIC_PLAN } as const;

export const LIVE_ORGANIC_V2_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: 'organic-week-board',
    product: 'organic',
    archetype: 'board',
    title: { es: 'Semana orgánica con las piezas', en: 'Organic week with the pieces' },
    question: {
      es: '¿Qué piezas hay cada día de la semana, cuáles están listas para publicarse y qué día está vacío?',
      en: 'Which pieces sit on each day this week, which are ready to publish, and which day is empty?',
    },
    size: 'XL',
    kind: 'read',
    source: GET_WEEK,
    params: ['weekStart', 'timeZone'],
    requires: PLANNER,
  },
  {
    type: 'organic-week-readiness',
    product: 'organic',
    archetype: 'kpi_strip',
    title: { es: 'Piezas listas de la semana', en: 'Pieces ready this week' },
    question: {
      es: '¿Cuántas piezas de la semana están listas para publicarse y cuántas no?',
      en: 'How many pieces this week are ready to publish, and how many are not?',
    },
    size: 'M',
    kind: 'read',
    source: GET_WEEK,
    params: ['weekStart', 'timeZone'],
    requires: PLANNER,
  },
];

// --- what a board card is ------------------------------------------------------------------

/**
 * `entity.level` of a board card. Only a `draft` card can be dragged: its status is one
 * planner_manage reschedule accepts (draft, placeholder, approved, scheduled).
 */
export const LIVE_ORGANIC_CARD_LEVEL = {
  /** A draft the planner can move. */
  draft: 'draft',
  /** A draft that cannot move: its publish failed. */
  failed: 'draft_failed',
  /** A post that already went out (the Home organic-week read). Never moves. */
  published: 'post',
  /** An idea for an empty day, from the brand's real pillars and opportunities. Never moves. */
  suggestion: 'suggestion',
} as const;
export type LiveOrganicCardLevel =
  (typeof LIVE_ORGANIC_CARD_LEVEL)[keyof typeof LIVE_ORGANIC_CARD_LEVEL];

/** The key of the column that holds drafts with no day. */
export const LIVE_ORGANIC_UNSCHEDULED_COLUMN = 'unscheduled';

/** Statuses planner_manage reschedule accepts (organic/planner/plannerMutations.ts). */
export const LIVE_ORGANIC_MOVABLE_STATUSES = [
  'draft',
  'placeholder',
  'approved',
  'scheduled',
] as const;

// --- HTTP ----------------------------------------------------------------------------------

export const LIVE_ORGANIC_V2_HTTP_PATHS = {
  /** POST LiveOrganicRescheduleRequest → LiveOrganicRescheduleResponse. Files a proposed Action. */
  reschedule: '/api/live/organic/reschedule',
  /** POST LiveOrganicPlanWeekRequest → LiveOrganicPlanWeekResponse. Plans the week, files one Action. */
  planWeek: '/api/live/organic/plan-week',
} as const;

const dayId = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'not a calendar day');
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const uuid = z.string().uuid();
/** An IANA zone this runtime can read ("America/Mexico_City"); anything else is a 400, not a 500. */
const ianaZone = z
  .string()
  .min(1)
  .max(64)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'not an IANA time zone');

export const liveOrganicMoveSchema = z.object({
  /** The planner draft's id. A post that already went out has none: it is not a draft. */
  draftId: uuid,
  /** The day it moves to (YYYY-MM-DD, in the brand's time zone). */
  day: dayId,
  /** Omitted: the draft keeps its time of day. */
  timeOfDay: timeOfDay.optional(),
});
export type LiveOrganicMove = z.infer<typeof liveOrganicMoveSchema>;

export const liveOrganicRescheduleRequestSchema = z.object({
  brandId: uuid,
  moves: z.array(liveOrganicMoveSchema).min(1).max(50),
  /** IANA zone the days are read in; omitted: the brand's. */
  timeZone: ianaZone.optional(),
});
export type LiveOrganicRescheduleRequest = z.infer<typeof liveOrganicRescheduleRequestSchema>;

export const liveOrganicRescheduleResponseSchema = z.object({ action: liveInboxActionSchema });
export type LiveOrganicRescheduleResponse = z.infer<typeof liveOrganicRescheduleResponseSchema>;

export const liveOrganicPlanWeekRequestSchema = z.object({
  brandId: uuid,
  /** Any day inside the week to plan; omitted: the week after this one (the planner's own default). */
  weekStart: dayId.optional(),
  timeZone: ianaZone.optional(),
  /** The `planning` answer's module: asking again with it waits on the same plan, never starts a second. */
  moduleId: uuid.optional(),
});
export type LiveOrganicPlanWeekRequest = z.infer<typeof liveOrganicPlanWeekRequestSchema>;

/** One proposed piece: the day it lands on and what goes out that day. */
export const liveOrganicPlacementSchema = z.object({
  /** The day in the brand's time zone (YYYY-MM-DD) when the plan named an instant; else as the plan wrote it. */
  day: z.string().min(1),
  /** The instant the plan names (ISO), when it names one. */
  at: z.string().optional(),
  summary: z.string().min(1),
});
export type LiveOrganicPlacement = z.infer<typeof liveOrganicPlacementSchema>;

export const liveOrganicPlanWeekResponseSchema = z.discriminatedUnion('status', [
  /** The Organic agent is still planning: ask again with `moduleId`. */
  z.object({
    status: z.literal('planning'),
    moduleId: uuid,
    retryAfterSeconds: z.number().int().positive(),
  }),
  /** The week is planned and waits in the inbox as ONE Action. */
  z.object({
    status: z.literal('proposed'),
    moduleId: uuid,
    action: liveInboxActionSchema,
    placements: z.array(liveOrganicPlacementSchema).min(1),
  }),
]);
export type LiveOrganicPlanWeekResponse = z.infer<typeof liveOrganicPlanWeekResponseSchema>;
