// Continuum Live V2 — organic (lane O): the calendar with real previews (F20) and the week in one
// click (F21).
//
//   <WeekCalendar module />  the body of the `organic-week-board` module (LIVE_ORGANIC_WEEK_BOARD_TYPE):
//                            weeks with drag-to-reschedule proposals, readiness on every piece, an idea
//                            on each empty day and "Plan the week". Mount it where the module's body is
//                            drawn (LiveModuleFrame) for that type; every other module keeps ArchetypeBody.
//   LIVE_OPEN_INBOX_EVENT    the window event the calendar fires to open the inbox; the Live shell listens.
export {
  LIVE_OPEN_INBOX_EVENT,
  openInbox,
  organicApi,
  refusalCodeOf,
  usePlanWeek,
  useProposeMove,
} from './api';
export { LIVE_ORGANIC_WEEK_BOARD_TYPE } from './contracts';
export { layoutWeek, localToday, pieceKindOf, readinessOf, refusalOfDrop } from './model';
export { PieceCard } from './PieceCard';
export { WeekCalendar, type WeekCalendarProps } from './WeekCalendar';
