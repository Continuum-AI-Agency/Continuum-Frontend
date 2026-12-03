// What the events surfaces compute without asking anyone: the window the brand's dates are read
// for, and which stored events a person can remove. Pure, so the tests spell them one way.

import type {
  LiveCountry,
  LiveEvent,
  LiveEventsReadResponse,
  LocalDate,
} from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';
import type { EventsLocale } from './copy';

const DAY_MS = 86_400_000;

export const COUNTRIES: readonly LiveCountry[] = ['MX', 'CO', 'AR'];

/** The last 30 days and the next 60: 92 days, the most one read covers. */
export function datesWindow(now: Date): { from: string; to: string } {
  const day = (offset: number) =>
    new Date(now.getTime() + offset * DAY_MS).toISOString().slice(0, 10);
  return { from: day(-30), to: day(61) };
}

/** The dates a person of this brand added themselves (the only events that can be removed). */
export function ownDates(read: LiveEventsReadResponse | undefined): LiveEvent[] {
  return (read?.events ?? [])
    .filter((event) => event.type === 'external_date' && event.source === 'user')
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
}

/** The country's reference dates worth listing: the ones that move spend, nearest first. */
export function upcomingDates(
  read: LiveEventsReadResponse | undefined,
  today: string,
  limit: number,
): LocalDate[] {
  return (read?.localDates ?? [])
    .filter((date) => date.date >= today && date.kind !== 'quincena')
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit);
}

/** The line to show for a failed write: the Backend's code when we have words for it. */
export function errorLine(error: unknown, words: Record<string, string>, fallback: string): string {
  if (error instanceof ApiError) {
    const code =
      error.payload && typeof error.payload.error === 'string' ? error.payload.error : error.code;
    if (code && words[code]) return words[code];
  }
  return fallback;
}

export const labelOf = (event: LiveEvent, locale: EventsLocale): string => event.label[locale];
