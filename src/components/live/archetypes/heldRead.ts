// Good figures are never traded for a spinner or an error (Wave 1.2).
//
//   - A window switch or a re-ask writes the module pending while the new read runs. The last read
//     that drew stays on the card, dimmed and named by its own window ("Mostrando últimos 30 días ·
//     actualizando…"), until the new one lands; it cannot be pointed at or asked about meanwhile.
//   - A refresh that failed keeps the last good read on the server, its own `asOf` intact, with the
//     failure's reasonCode on the ready envelope: the card says "No se pudo actualizar · datos del …".

import type { LiveEnvelope, LiveModule, LiveReasonCode } from '@continuum/contracts';
import { ARCHETYPE_COPY, type ArchetypeLocale } from './copy';

/**
 * The read to keep drawing while this module is pending: the last ready read this same card drew
 * (`last`, held per card, so a gallery or a shared page drawing a pending copy never borrows it).
 */
export function heldReadFor(module: LiveModule, last: LiveModule | null): LiveModule | null {
  if (module.envelope.status !== 'pending' || !last) return null;
  if (last.envelope.status !== 'ready') return null;
  return last.id === module.id && last.type === module.type ? last : null;
}

/** Codes that mean "the newest read did not come", as opposed to an answer about the data. */
const NOT_UPDATED: ReadonlySet<LiveReasonCode> = new Set([
  'platform_error',
  'read_failed',
  'permission_denied',
  'not_deployed',
  'needs_plan',
  'needs_integration',
]);

/** True when a ready envelope is the last good read kept over a refresh that failed. */
export function notUpdated(envelope: LiveEnvelope<unknown>): boolean {
  return (
    envelope.status === 'ready' &&
    envelope.reasonCode !== undefined &&
    NOT_UPDATED.has(envelope.reasonCode)
  );
}

function dateFormat(locale: ArchetypeLocale, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(locale === 'es' ? 'es' : 'en', options);
}

/** "12 dic, 14:05" for an ISO instant; null when there is none. */
export function whenWords(asOf: string | undefined, locale: ArchetypeLocale): string | null {
  if (!asOf) return null;
  const at = new Date(asOf);
  if (Number.isNaN(at.getTime())) return null;
  return dateFormat(locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);
}

const DAYS_OF_RANGE = /^last_(\d+)d$/;

/** The words for the window a module's params read ("últimos 30 días", "1 nov – 30 nov"). */
export function windowWords(
  params: LiveModule['params'],
  spec: Partial<Pick<LiveModule['spec'], 'range'>> | undefined,
  locale: ArchetypeLocale,
): string | null {
  const copy = ARCHETYPE_COPY[locale];
  const range = params.range ?? spec?.range;
  const days = typeof range === 'string' ? DAYS_OF_RANGE.exec(range)?.[1] : undefined;
  if (days) return copy.lastDays(Number(days));
  if (range === 'this_month') return copy.thisMonth;
  if (range === 'last_month') return copy.lastMonth;
  const { since, until } = params;
  if (typeof since === 'string' && typeof until === 'string') {
    const day = (iso: string) => {
      const at = new Date(`${iso.slice(0, 10)}T12:00:00`);
      return Number.isNaN(at.getTime())
        ? iso
        : dateFormat(locale, { day: 'numeric', month: 'short' }).format(at);
    };
    return `${day(since)} – ${day(until)}`;
  }
  return null;
}

/** The line over a held read: its own window when it has one. */
export function heldLabel(held: LiveModule, locale: ArchetypeLocale): string {
  const copy = ARCHETYPE_COPY[locale];
  const window = windowWords(held.params, held.spec, locale);
  return window ? copy.heldWindow(window) : copy.heldPrevious;
}

/**
 * The line over a read kept through a failed refresh. `when` is the read's time on the reader's
 * clock; a card drawn on the server passes null (readerClock.ts) and says it without the time.
 */
export function notUpdatedLabel(
  envelope: LiveEnvelope<unknown>,
  locale: ArchetypeLocale,
  when: string | null = whenWords(envelope.asOf, locale),
): string {
  const copy = ARCHETYPE_COPY[locale];
  return when ? copy.notUpdated(when) : copy.notUpdatedShort;
}
