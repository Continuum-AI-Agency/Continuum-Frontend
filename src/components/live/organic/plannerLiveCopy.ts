// The words Live's planner modules say on their own («Publicaciones que no salieron», «Esta semana
// en el planner»), in the two languages Live ships in. The rows' titles, sentences and buttons are
// the planner's own, written by the Backend in the module's language (contracts
// `planner-failure.ts`); only the reschedule window and the links are said here, with the
// planner's words (messages/organic `reschedule*`).

import { useLocale } from 'next-intl';
import { type OrganicLocale, organicLocaleOf } from './copy';

export type PlannerLiveCopy = {
  openPlanner: string;
  rescheduleTitle: (title: string) => string;
  pickMoment: string;
  tiktokLimit: string;
  platformLimit: (platform: string) => string;
  tomorrow: (day: string) => string;
  suggestedFirst: string;
  suggestedLimit: (platform: string) => string;
  otherMoment: string;
  day: string;
  time: string;
  cancel: string;
  confirm: (day: string) => string;
  rescheduling: string;
  rescheduled: string;
  goesOut: (when: string) => string;
  confirmedOnReread: (time: string) => string;
  notRescheduled: string;
  refusal: Record<string, string>;
  legend: string;
};

const COPY: Record<OrganicLocale, PlannerLiveCopy> = {
  es: {
    openPlanner: 'Abrir el planner',
    rescheduleTitle: (title) => `Reprogramar «${title}»`,
    pickMoment: 'Elige cuándo sale.',
    tiktokLimit: 'TikTok deja que esta cuenta publique otra vez cuando pasan 24 horas.',
    platformLimit: (platform) => `${platform} limitó las publicaciones de esta cuenta por un rato.`,
    tomorrow: (day) => `Mañana, ${day}`,
    suggestedFirst: 'Sugerido: el primer día disponible',
    suggestedLimit: (platform) => `Sugerido: ya pasó el límite de ${platform}`,
    otherMoment: 'Otro día y hora',
    day: 'Día',
    time: 'Hora',
    cancel: 'Cancelar',
    confirm: (day) => `Reprogramar para el ${day}`,
    rescheduling: 'Reprogramando…',
    rescheduled: 'Reprogramada',
    goesOut: (when) => `Sale el ${when}.`,
    confirmedOnReread: (time) => `Confirmada al releer · ${time}`,
    notRescheduled: 'No se reprogramó.',
    refusal: {
      unconfirmed: 'No sabemos si salió: revísala en el planner antes de darle otra fecha.',
      stale_state: 'La publicación cambió mientras la mirabas. Ábrela en el planner.',
      invalid_state: 'Esta publicación ya no está en «No salió». Ábrela en el planner.',
      approval_chain_required:
        'Esta marca pide una aprobación antes de programar. Ábrela en el planner.',
      not_applied: 'No pudimos confirmar que quedó programada. Revisa la tarjeta en el planner.',
      write_failed: 'No se pudo programar. Ábrela en el planner.',
      day_in_past: 'Ese día y hora ya pasaron; elige otro.',
    },
    legend: 'Estados',
  },
  en: {
    openPlanner: 'Open the planner',
    rescheduleTitle: (title) => `Reschedule “${title}”`,
    pickMoment: 'Choose when it goes out.',
    tiktokLimit: 'TikTok lets this account post again once 24 hours have passed.',
    platformLimit: (platform) => `${platform} limited this account’s posts for a while.`,
    tomorrow: (day) => `Tomorrow, ${day}`,
    suggestedFirst: 'Suggested: the first day available',
    suggestedLimit: (platform) => `Suggested: ${platform}’s limit has passed`,
    otherMoment: 'Another day and time',
    day: 'Day',
    time: 'Time',
    cancel: 'Cancel',
    confirm: (day) => `Reschedule for ${day}`,
    rescheduling: 'Rescheduling…',
    rescheduled: 'Rescheduled',
    goesOut: (when) => `Goes out ${when}.`,
    confirmedOnReread: (time) => `Confirmed on re-read · ${time}`,
    notRescheduled: 'Not rescheduled.',
    refusal: {
      unconfirmed:
        'We don’t know if it went out: check it in the planner before giving it a new date.',
      stale_state: 'The post changed while you were looking. Open it in the planner.',
      invalid_state: 'This post is no longer failed. Open it in the planner.',
      approval_chain_required:
        'This brand asks for an approval before scheduling. Open it in the planner.',
      not_applied: 'We couldn’t confirm it’s scheduled. Check the card in the planner.',
      write_failed: 'It couldn’t be scheduled. Open it in the planner.',
      day_in_past: 'That day and time have passed; pick another.',
    },
    legend: 'States',
  },
};

export function plannerLiveCopyFor(locale: string | null | undefined): PlannerLiveCopy {
  return COPY[organicLocaleOf(locale)];
}

export function usePlannerLiveCopy(): PlannerLiveCopy {
  return plannerLiveCopyFor(useLocale());
}
