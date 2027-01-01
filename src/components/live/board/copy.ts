// The words the campaign board says on its own, in the two languages Live ships in. Everything the
// Backend wrote (document titles, requests, states) arrives in the module's language and is drawn
// as it came.

import { useLocale } from 'next-intl';

export type BoardLocale = 'es' | 'en';

export function boardLocaleOf(locale: string | null | undefined): BoardLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export type BoardCopy = {
  boardAria: string;
  columnEmpty: string;
  approve: string;
  approveAria: (title: string) => string;
  launch: string;
  launchAria: string;
  proposed: string;
  filed: string;
  filedApprove: string;
  filedLaunch: string;
  openInbox: string;
  failed: string;
  errors: Record<string, string>;
  fallbackError: string;
};

const ES: BoardCopy = {
  boardAria: 'Tablero de la campaña',
  columnEmpty: 'Sin tarjetas',
  approve: 'Aprobar',
  approveAria: (title) => `Proponer aprobar «${title}»`,
  launch: 'Lanzar',
  launchAria: 'Proponer el lanzamiento de la campaña',
  proposed: 'Propuesto',
  filed: 'Propuesta enviada a la bandeja',
  filedApprove: 'El documento se acepta cuando alguien apruebe la propuesta.',
  filedLaunch: 'La campaña se activa cuando alguien apruebe la propuesta.',
  openInbox: 'Abrir la bandeja',
  failed: 'No se pudo proponer',
  errors: {
    read_only: 'Tu rol lee el tablero; un operador o administrador lo mueve.',
    goal_not_found: 'Ese objetivo no existe o no es de esta marca.',
    card_not_found: 'Esa tarjeta ya no está en el objetivo.',
    not_in_review: 'Solo se aprueba un documento que está en revisión.',
    already_launched: 'La campaña ya está lanzada o cerrada.',
    no_version: 'El documento no tiene una versión que aceptar todavía.',
    live_not_enabled: 'Live no está activo para esta marca.',
  },
  fallbackError: 'Prueba de nuevo en un momento.',
};

const EN: BoardCopy = {
  boardAria: 'Campaign board',
  columnEmpty: 'No cards',
  approve: 'Approve',
  approveAria: (title) => `Propose approving “${title}”`,
  launch: 'Launch',
  launchAria: 'Propose launching the campaign',
  proposed: 'Proposed',
  filed: 'Proposal sent to the inbox',
  filedApprove: 'The document is accepted when someone approves the proposal.',
  filedLaunch: 'The campaign is activated when someone approves the proposal.',
  openInbox: 'Open the inbox',
  failed: 'Could not propose it',
  errors: {
    read_only: 'Your role reads the board; an operator or admin moves cards.',
    goal_not_found: 'That goal does not exist or is not this brand’s.',
    card_not_found: 'That card is no longer on the goal.',
    not_in_review: 'Only a document that is in review can be approved.',
    already_launched: 'The campaign is already launched or closed.',
    no_version: 'The document has no version to accept yet.',
    live_not_enabled: 'Live is not enabled for this brand.',
  },
  fallbackError: 'Try again in a moment.',
};

export const BOARD_COPY: Record<BoardLocale, BoardCopy> = { es: ES, en: EN };

export function useBoardCopy(): BoardCopy {
  return BOARD_COPY[boardLocaleOf(useLocale())];
}
