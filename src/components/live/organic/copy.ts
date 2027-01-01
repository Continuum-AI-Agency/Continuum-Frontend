// The words the organic calendar says on its own, in the two languages Live ships in. Everything the
// Backend wrote (captions, blocker sentences, day labels, ideas) arrives in the module's language
// and is drawn as it came.

import { useLocale } from 'next-intl';
import type { Readiness } from './model';

export type OrganicLocale = 'es' | 'en';

export function organicLocaleOf(locale: string | null | undefined): OrganicLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export type OrganicCopy = {
  weekAria: string;
  dayEmpty: string;
  dayPast: string;
  trayHint: string;
  readiness: Record<Readiness, string>;
  readyCount: (count: number) => string;
  blockedCount: (count: number) => string;
  dragHandle: (title: string) => string;
  moveTo: string;
  moveToDay: (label: string) => string;
  pendingMove: string;
  pendingMoveAria: (day: string) => string;
  moveFiled: string;
  moveFiledBody: (count: number) => string;
  moveFailed: string;
  planWeek: string;
  planWeekAria: string;
  planning: string;
  planningBody: string;
  planFailed: string;
  proposedTitle: (count: number) => string;
  proposedBody: string;
  proposedPiece: string;
  openInbox: string;
  dismiss: string;
  retry: string;
  errors: Record<string, string>;
  fallbackError: string;
};

const ES: OrganicCopy = {
  weekAria: 'Semana orgánica',
  dayEmpty: 'Sin piezas',
  dayPast: 'Ya pasó',
  trayHint: 'Arrastra la pieza a un día para darle fecha.',
  readiness: {
    ready: 'Lista para publicar',
    blocked: 'Con bloqueos: no se publicaría',
    unchecked: 'Sin revisar',
    failed: 'Falló al publicar',
    published: 'Ya publicada',
  },
  readyCount: (count) => `${count} ${count === 1 ? 'lista' : 'listas'}`,
  blockedCount: (count) => `${count} con bloqueos`,
  dragHandle: (title) => `Mover «${title}» a otro día`,
  moveTo: 'Mover a…',
  moveToDay: (label) => `Mover al ${label}`,
  pendingMove: 'Propuesto',
  pendingMoveAria: (day) => `Movimiento propuesto al ${day}, espera tu aprobación en la Bandeja`,
  moveFiled: 'Movimiento enviado a la Bandeja',
  moveFiledBody: (count) =>
    count === 1
      ? 'La pieza cambia de día cuando lo apruebes.'
      : `${count} piezas cambian de día cuando lo apruebes.`,
  moveFailed: 'No se pudo proponer el movimiento',
  planWeek: 'Planear la semana',
  planWeekAria: 'Planear la semana con el agente orgánico',
  planning: 'Planeando la semana…',
  planningBody: 'El agente orgánico está armando las piezas. Tarda un minuto.',
  planFailed: 'No se pudo planear la semana',
  proposedTitle: (count) =>
    `${count} ${count === 1 ? 'pieza propuesta' : 'piezas propuestas'} para la semana`,
  proposedBody:
    'Quedaron juntas en la Bandeja: aprobalas en bloque y se crean como borradores. Nada se publica.',
  proposedPiece: 'Propuesta',
  openInbox: 'Ver en la Bandeja',
  dismiss: 'Cerrar',
  retry: 'Reintentar',
  errors: {
    day_in_past: 'Ese día ya pasó.',
    nothing_to_move: 'La pieza ya está en ese día.',
    cannot_move: 'Esa pieza no se puede mover.',
    read_only: 'Tu rol solo lee el calendario: un operador o admin mueve piezas.',
    live_not_enabled: 'Live todavía no está activo para esta marca.',
    preview_pending: 'La semana todavía se está planeando.',
    proposal_failed: 'El agente orgánico no pudo armar la semana. Prueba de nuevo.',
    proposal_incomplete: 'El agente orgánico no devolvió piezas para aprobar.',
  },
  fallbackError: 'Prueba de nuevo en un momento.',
};

const EN: OrganicCopy = {
  weekAria: 'Organic week',
  dayEmpty: 'No pieces',
  dayPast: 'Passed',
  trayHint: 'Drag the piece onto a day to give it a date.',
  readiness: {
    ready: 'Ready to publish',
    blocked: 'Blocked: it would not publish',
    unchecked: 'Not checked',
    failed: 'Failed to publish',
    published: 'Already published',
  },
  readyCount: (count) => `${count} ready`,
  blockedCount: (count) => `${count} blocked`,
  dragHandle: (title) => `Move "${title}" to another day`,
  moveTo: 'Move to…',
  moveToDay: (label) => `Move to ${label}`,
  pendingMove: 'Proposed',
  pendingMoveAria: (day) => `Move to ${day} proposed, waiting for your approval in the Inbox`,
  moveFiled: 'Move sent to the Inbox',
  moveFiledBody: (count) =>
    count === 1
      ? 'The piece changes day once you approve it.'
      : `${count} pieces change day once you approve it.`,
  moveFailed: 'The move could not be proposed',
  planWeek: 'Plan the week',
  planWeekAria: 'Plan the week with the Organic agent',
  planning: 'Planning the week…',
  planningBody: 'The Organic agent is putting the pieces together. It takes about a minute.',
  planFailed: 'The week could not be planned',
  proposedTitle: (count) => `${count} ${count === 1 ? 'piece' : 'pieces'} proposed for the week`,
  proposedBody:
    'They wait together in the Inbox: approve them as one and they become drafts. Nothing is published.',
  proposedPiece: 'Proposal',
  openInbox: 'Open the Inbox',
  dismiss: 'Close',
  retry: 'Try again',
  errors: {
    day_in_past: 'That day has passed.',
    nothing_to_move: 'The piece is already on that day.',
    cannot_move: 'That piece cannot be moved.',
    read_only: 'Your role reads the calendar: an operator or admin moves pieces.',
    live_not_enabled: 'Live is not enabled for this brand yet.',
    preview_pending: 'The week is still being planned.',
    proposal_failed: 'The Organic agent could not put the week together. Try again.',
    proposal_incomplete: 'The Organic agent returned no pieces to approve.',
  },
  fallbackError: 'Try again in a moment.',
};

export const ORGANIC_COPY: Record<OrganicLocale, OrganicCopy> = { es: ES, en: EN };

export function useOrganicLocale(): OrganicLocale {
  return organicLocaleOf(useLocale());
}

export function useOrganicCopy(): OrganicCopy {
  return ORGANIC_COPY[useOrganicLocale()];
}
