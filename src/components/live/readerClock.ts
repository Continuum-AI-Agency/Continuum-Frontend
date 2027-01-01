'use client';

// The reader's clock, drawn only once the page has hydrated. The server does not know the
// reader's time zone (it draws in UTC) and its "now" is a moment earlier, so an hour, a day or a
// "today" it prints differs from the browser's and React throws the server's tree away (minified
// error #418 on /dashboard). Until hydration settles these hooks give what the server drew; the
// render right after it gives the reader's (useHydrated flips in one commit).

import { useHydrated } from '@/hooks/useHydrated';
import type { ArchetypeLocale } from './archetypes/copy';
import { whenWords } from './archetypes/heldRead';

const pad = (value: number) => String(value).padStart(2, '0');

/** A moment's calendar day on the reader's clock, as an ISO date («2026-12-30»). */
export const readerDayOf = (at: Date): string =>
  `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

/** Today on the reader's clock once hydrated; before, the UTC day, which is what the server drew. */
export function useReaderToday(): string {
  const hydrated = useHydrated();
  const now = new Date();
  return hydrated ? readerDayOf(now) : now.toISOString().slice(0, 10);
}

/** «30 dic, 09:05» on the reader's clock once hydrated; null before, as the server cannot say it. */
export function useReaderWhen(asOf: string | undefined, locale: ArchetypeLocale): string | null {
  const hydrated = useHydrated();
  return hydrated ? whenWords(asOf, locale) : null;
}
