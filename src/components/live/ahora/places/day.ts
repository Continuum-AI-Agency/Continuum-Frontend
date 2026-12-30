// The brand's day on Ahora: the plan's clock read in the brand's time zone («hoy», «mañana»).

/** The brand's day: its date (YYYY-MM-DD) at the plan's clock, and its time zone. */
export type AhoraDay = { today: string | null; timeZone: string };

/** A moment's date (YYYY-MM-DD) in the brand's time zone. */
export function ahoraDayOf(at: string, timeZone: string): string | null {
  return ahoraToday({ at, timeZone });
}

/** The brand's day (YYYY-MM-DD) at the plan's clock. */
export function ahoraToday(plan: { at: string; timeZone: string }): string | null {
  const at = Date.parse(plan.at);
  if (Number.isNaN(at)) return null;
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: plan.timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(at);
  } catch {
    return null;
  }
}
