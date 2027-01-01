// The Live rollout switch (public.live_rollout, one row): until `classicHomeUntil` the menu keeps
// «Inicio anterior» beside Live and /dashboard/classic shows the old Inicio; after it both go
// away. The date is data the Backend operator sets with the 2027-01-08 flip (handoff
// language-home.md), not a flag in code. Pure, so the menu and the page decide the same way.

/** Whether the old Inicio is still offered at `now`. */
export function classicHomeOpen(until: string | null, now: Date): boolean {
  if (!until) return false;
  const end = Date.parse(until);
  return Number.isFinite(end) && now.getTime() < end;
}

/** The last day the old Inicio is offered, as people read dates: a stored end at midnight is the
 *  day before it ("until 7 Feb" for an end of 8 Feb 00:00). Mexico City's calendar, where the
 *  agency and most brands work. */
export function classicHomeLastDay(
  until: string,
  locale: string,
  style: 'short' | 'long' = 'short',
): string {
  const lastMoment = new Date(Date.parse(until) - 1);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: style === 'short' ? 'short' : 'long',
    timeZone: 'America/Mexico_City',
  }).format(lastMoment);
}
