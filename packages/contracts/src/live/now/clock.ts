// Continuum Live — the brand's local clock for Ahora's order (design ahora-adaptativo.md §3.2).
//
// Every rule of the order reads the time where the brand is: «Anoche» shows from 06:00 to 12:00,
// the planner weighs more from Monday to Wednesday, «Ritmo del mes» rises in the month's last
// three days. A timezone the runtime does not know reads as UTC, never as an error.
//
// Pure. Byte-identical in both contracts copies.

export type LiveAhoraClock = {
  /** The instant, in milliseconds since the epoch. */
  nowMs: number;
  timeZone: string;
  /** The local day, YYYY-MM-DD. */
  date: string;
  /** 0–23, local. */
  hour: number;
  minute: number;
  /** 1 = Monday … 7 = Sunday, local. */
  weekday: number;
  /** Days after today until the month ends (0 on its last day). */
  daysLeftInMonth: number;
};

const WEEKDAYS: Readonly<Record<string, number>> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const held = formatters.get(timeZone);
  if (held) return held;
  const made = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  formatters.set(timeZone, made);
  return made;
}

/** A timezone the runtime can format in; anything else is UTC. */
export function liveAhoraTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return 'UTC';
  try {
    formatterFor(timeZone);
    return timeZone;
  } catch {
    return 'UTC';
  }
}

type LocalParts = { date: string; hour: number; minute: number; weekday: number };

function localParts(ms: number, timeZone: string): LocalParts {
  const parts = formatterFor(timeZone).formatToParts(new Date(ms));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    hour: Number(part('hour')) % 24,
    minute: Number(part('minute')),
    weekday: WEEKDAYS[part('weekday')] ?? 1,
  };
}

/** The brand's clock at `now`. */
export function liveAhoraClock(now: Date | number, timeZone?: string | null): LiveAhoraClock {
  const zone = liveAhoraTimeZone(timeZone);
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const local = localParts(nowMs, zone);
  const [year, month, day] = local.date.split('-').map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { nowMs, timeZone: zone, ...local, daysLeftInMonth: lastDay - day };
}

/** The local day (YYYY-MM-DD) of an ISO instant in the brand's zone; null when it is no date. */
export function liveAhoraLocalDate(iso: string | undefined, clock: LiveAhoraClock): string | null {
  const ms = iso ? Date.parse(iso) : Number.NaN;
  return Number.isFinite(ms) ? localParts(ms, clock.timeZone).date : null;
}

/** Whole local days from `from` to `to` (both YYYY-MM-DD); positive when `to` is later. */
export function liveAhoraDaysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T12:00:00Z`);
  const b = Date.parse(`${to}T12:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** The local day `days` after `date` (YYYY-MM-DD). */
export function liveAhoraAddDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The instant a local day and time stand for, in the brand's zone (the planner stores a post's day
 * and HH:mm). Resolved by correcting a UTC guess with the zone's offset at that instant.
 */
export function liveAhoraLocalInstant(
  date: string,
  time: string | undefined,
  clock: LiveAhoraClock,
): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const hm = time && /^\d{2}:\d{2}$/.test(time) ? time : '12:00';
  const guess = Date.parse(`${date}T${hm}:00Z`);
  if (!Number.isFinite(guess)) return null;
  const seen = localParts(guess, clock.timeZone);
  const seenMs = Date.parse(
    `${seen.date}T${String(seen.hour).padStart(2, '0')}:${String(seen.minute).padStart(2, '0')}:00Z`,
  );
  return guess - (seenMs - guess);
}
