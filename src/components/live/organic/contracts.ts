// Continuum Live V2 organic — the lane's contract, imported through ONE file.
//
// packages/contracts/src/live/catalog/organic-v2.ts, re-exported by the `@continuum/contracts`
// root entry.

export {
  LIVE_ORGANIC_CARD_LEVEL,
  LIVE_ORGANIC_MOVABLE_STATUSES,
  LIVE_ORGANIC_UNSCHEDULED_COLUMN,
  LIVE_ORGANIC_V2_HTTP_PATHS,
  type LiveOrganicMove,
  type LiveOrganicPlacement,
  type LiveOrganicPlanWeekResponse,
  type LiveOrganicRescheduleResponse,
  liveOrganicPlanWeekResponseSchema,
  liveOrganicRescheduleResponseSchema,
} from '@continuum/contracts';

/** The catalog type of the week board module the calendar draws. */
export const LIVE_ORGANIC_WEEK_BOARD_TYPE = 'organic-week-board';
