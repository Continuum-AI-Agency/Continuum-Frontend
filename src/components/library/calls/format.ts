// How «Llamadas» writes a date, a time, a minute and a length, in the person's own time zone:
// «lun 28 dic», «12:15», «28 mar», «08:12», «34 min». No trailing dots on the short names (the
// approved screens write «dic», never «dic.»).

import type { CallPageLine, CallParticipant } from '@continuum/contracts';

export type CallsLang = 'es' | 'en';

const tag = (lang: CallsLang) => (lang === 'es' ? 'es-MX' : 'en-US');
const clean = (part: string) => part.replace(/\.$/, '').toLowerCase();

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function parts(iso: string, lang: CallsLang, options: Intl.DateTimeFormatOptions) {
  const out: Record<string, string> = {};
  // A task's day («2027-01-01») is a calendar day, not an instant: read in the person's zone it
  // would land on the day before west of UTC, so it is read as that day itself.
  const dateOnly = DATE_ONLY.test(iso);
  const at = dateOnly ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  const format = new Intl.DateTimeFormat(
    tag(lang),
    dateOnly ? { ...options, timeZone: 'UTC' } : options,
  );
  for (const part of format.formatToParts(at)) {
    out[part.type] = part.value;
  }
  return out;
}

/** «lun 28 dic» · «Mon Dec 28». */
export function dayLabel(iso: string, lang: CallsLang): string {
  const p = parts(iso, lang, { weekday: 'short', day: 'numeric', month: 'short' });
  const weekday = clean(p.weekday ?? '');
  const month = clean(p.month ?? '');
  return lang === 'es'
    ? `${weekday} ${p.day} ${month}`
    : `${p.weekday} ${p.month} ${p.day}`.replace(/\./g, '');
}

/** «28 mar» · «Mar 28». */
export function shortDate(iso: string, lang: CallsLang): string {
  const p = parts(iso, lang, { day: 'numeric', month: 'short' });
  return lang === 'es'
    ? `${p.day} ${clean(p.month ?? '')}`
    : `${p.month} ${p.day}`.replace(/\./g, '');
}

/** «12:15», 24 hours. */
export function clockTime(iso: string): string {
  const p = parts(iso, 'es', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${p.hour}:${p.minute}`;
}

/** A second into the call as «08:12» (or «1:02:03» past an hour). */
export function minuteClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const h = Math.floor(whole / 3600);
  const m = String(Math.floor((whole % 3600) / 60)).padStart(2, '0');
  const s = String(whole % 60).padStart(2, '0');
  return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
}

/** «34 min»; null when the call carries no times. */
export function durationLabel(seconds: number | null): string | null {
  if (seconds === null) return null;
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

/** «AL» for «Ana López», «D» for «Diego». */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');
}

const AGENCY_COLORS = ['#7c5cff', '#0f7a83', '#2563eb', '#7c3aed', '#0891b2'];
const CLIENT_COLORS = ['#e0365e', '#d97706', '#db2777', '#ea580c', '#b45309'];

/**
 * One color per person for a view: the agency in cool colors, the client in warm ones, each side
 * in the order its people first appear (newest call first), so a person keeps one color on a page.
 */
export function personColors(people: readonly CallParticipant[]): Map<string, string> {
  const colors = new Map<string, string>();
  const used = { agency: 0, client: 0 };
  for (const person of people) {
    const key = personKey(person);
    if (colors.has(key)) continue;
    const palette = person.side === 'client' ? CLIENT_COLORS : AGENCY_COLORS;
    const side = person.side === 'client' ? 'client' : 'agency';
    colors.set(key, palette[used[side] % palette.length] as string);
    used[side] += 1;
  }
  return colors;
}

export const personKey = (person: Pick<CallParticipant, 'name' | 'side'>) =>
  `${person.side ?? ''}:${person.name.toLowerCase()}`;

/** The line a second falls on: the last one that starts at or before it (the first, before any). */
export function lineAt(lines: readonly CallPageLine[], atSeconds: number | null): number | null {
  if (atSeconds === null) return null;
  let found: number | null = null;
  for (const line of lines) {
    if (line.atSeconds === null) continue;
    if (line.atSeconds <= atSeconds) found = line.idx;
    else break;
  }
  return found ?? lines.find((line) => line.atSeconds !== null)?.idx ?? null;
}

/** Hands the person a text file (the transcript's .txt). */
export function saveText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
