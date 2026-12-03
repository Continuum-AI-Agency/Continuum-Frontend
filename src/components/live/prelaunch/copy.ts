// The words the pre-launch checklist says on its own, in the two languages Live ships in. Every
// reason, and the label of every figure behind it, arrives from the Backend already in both
// languages: this file holds only the frame around them.

import type { PrelaunchCheckKey, PrelaunchStatus } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type PrelaunchLocale = 'es' | 'en';

export function prelaunchLocaleOf(locale: string | null | undefined): PrelaunchLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function usePrelaunchLocale(): PrelaunchLocale {
  return prelaunchLocaleOf(useLocale());
}

export type PrelaunchCopy = {
  title: string;
  running: string;
  rerun: string;
  failed: string;
  retry: string;
  noTarget: string;
  checkLabel: Record<PrelaunchCheckKey, string>;
  statusLabel: Record<PrelaunchStatus, string>;
  summary: (counts: { green: number; yellow: number; red: number; skipped: number }) => string;
  showData: string;
  hideData: string;
  exceptionTitle: string;
  exceptionHelp: (reds: number, min: number) => string;
  exceptionPlaceholder: string;
  exceptionShort: (min: number) => string;
  exceptionAccepted: string;
  exceptionCarried: (reds: string) => string;
  exceptionCarriedNew: (reds: string) => string;
  blockedBanner: string;
  clearBanner: string;
  notEnabled: string;
};

const ES: PrelaunchCopy = {
  title: 'Revisión antes de lanzar',
  running: 'Revisando voz, nombre, presupuesto y formato…',
  rerun: 'Revisar de nuevo',
  failed: 'No se pudo hacer la revisión.',
  retry: 'Reintentar',
  noTarget: 'Completa el borrador para poder revisarlo.',
  checkLabel: {
    voice: 'Voz de marca',
    naming: 'Nombre de la cuenta',
    pacing: 'Presupuesto y ritmo del mes',
    format: 'Formato y medidas',
    accessibility: 'Accesibilidad',
    hashtags: 'Hashtags',
  },
  statusLabel: { green: 'Bien', yellow: 'Revisar', red: 'Bloquea', skipped: 'Sin revisar' },
  summary: ({ green, yellow, red, skipped }) =>
    [
      red ? `${red} en rojo` : null,
      yellow ? `${yellow} en amarillo` : null,
      green ? `${green} en verde` : null,
      skipped ? `${skipped} sin revisar` : null,
    ]
      .filter(Boolean)
      .join(' · '),
  showData: 'Ver datos',
  hideData: 'Ocultar datos',
  exceptionTitle: 'Nota de excepción',
  exceptionHelp: (reds, min) =>
    `${reds === 1 ? 'Hay un chequeo en rojo' : `Hay ${reds} chequeos en rojo`}. Resuélvelo y vuelve a revisar, o deja una nota (mínimo ${min} caracteres) para poder aprobar igual.`,
  exceptionPlaceholder: 'Por qué se aprueba con esto en rojo…',
  exceptionShort: (min) => `La nota necesita al menos ${min} caracteres.`,
  exceptionAccepted: 'Nota registrada: los rojos ya no bloquean la aprobación.',
  exceptionCarried: (reds) => `Nota de excepción que llegó con el envío (cubre: ${reds})`,
  exceptionCarriedNew: (reds) =>
    `La revisión ahora marca rojos que esa nota no cubría (${reds}): escribe una nota nueva.`,
  blockedBanner: 'Aprobar está bloqueado hasta resolver los rojos o dejar una nota.',
  clearBanner: 'Sin bloqueos: se puede aprobar.',
  notEnabled: 'Live todavía no está activo para esta marca.',
};

const EN: PrelaunchCopy = {
  title: 'Pre-launch review',
  running: 'Checking voice, naming, budget and format…',
  rerun: 'Check again',
  failed: 'The review could not run.',
  retry: 'Retry',
  noTarget: 'Complete the draft to review it.',
  checkLabel: {
    voice: 'Brand voice',
    naming: 'Account naming',
    pacing: 'Budget and month pace',
    format: 'Format and size',
    accessibility: 'Accessibility',
    hashtags: 'Hashtags',
  },
  statusLabel: { green: 'OK', yellow: 'Review', red: 'Blocks', skipped: 'Not checked' },
  summary: ({ green, yellow, red, skipped }) =>
    [
      red ? `${red} red` : null,
      yellow ? `${yellow} yellow` : null,
      green ? `${green} green` : null,
      skipped ? `${skipped} not checked` : null,
    ]
      .filter(Boolean)
      .join(' · '),
  showData: 'Show data',
  hideData: 'Hide data',
  exceptionTitle: 'Exception note',
  exceptionHelp: (reds, min) =>
    `${reds === 1 ? 'One check is red' : `${reds} checks are red`}. Fix ${reds === 1 ? 'it' : 'them'} and check again, or leave a note (at least ${min} characters) to approve anyway.`,
  exceptionPlaceholder: 'Why this is being approved with a red…',
  exceptionShort: (min) => `The note needs at least ${min} characters.`,
  exceptionAccepted: 'Note recorded: the reds no longer block the approval.',
  exceptionCarried: (reds) => `Exception note that came with the proposal (covers: ${reds})`,
  exceptionCarriedNew: (reds) =>
    `The review now shows reds that note did not cover (${reds}): write a new note.`,
  blockedBanner: 'Approve is blocked until the reds are fixed or a note is left.',
  clearBanner: 'Nothing blocks: this can be approved.',
  notEnabled: 'Live is not enabled for this brand yet.',
};

export const PRELAUNCH_COPY: Record<PrelaunchLocale, PrelaunchCopy> = { es: ES, en: EN };

export function usePrelaunchCopy(): PrelaunchCopy {
  return PRELAUNCH_COPY[usePrelaunchLocale()];
}
