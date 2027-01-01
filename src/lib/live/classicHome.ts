// «Inicio anterior» (owner decision M11 a, 2027-01-01): once Live is the home, the old Inicio is not
// in the left menu, but it stays one ⌘K entry away, at /dashboard/classic, through 7 February 2027
// inclusive. From the 8th the ⌘K entry is gone and the address opens Live.
//
// The day is read on Mexico City's calendar, where the agency and most brands work. A brand's own
// zone column defaults to UTC, so it cannot decide this yet. Pure, so the palette (in the browser)
// and the page (on the server) decide with the same function.

import { calendarDayIn } from '@/lib/paid-media/reportingWindow';

export const CLASSIC_HOME_HREF = '/dashboard/classic';

/** The last day the old Inicio is offered, inclusive, as a `YYYY-MM-DD` calendar day. */
export const CLASSIC_HOME_LAST_DAY = '2027-02-07';

export const CLASSIC_HOME_TIME_ZONE = 'America/Mexico_City';

/** Whether the old Inicio is still offered at `now`: through its last day in Mexico City. */
export function classicHomeOffered(now: Date): boolean {
  return calendarDayIn(now, CLASSIC_HOME_TIME_ZONE) <= CLASSIC_HOME_LAST_DAY;
}

/** The last day as people read it, in the reader's language: «7 feb», «Feb 7». */
export function classicHomeLastDayLabel(locale: string): string {
  const [year, month, day] = CLASSIC_HOME_LAST_DAY.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1)));
}
