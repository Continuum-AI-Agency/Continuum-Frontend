// The words an executable module says on its own, in the two languages Live ships in. Labels,
// options, summaries, diffs and receipts arrive from the Backend already in the request locale.

import { useLocale } from 'next-intl';

export type ExecutableLocale = 'es' | 'en';

export function executableLocaleOf(locale: string | null | undefined): ExecutableLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useExecutableLocale(): ExecutableLocale {
  return executableLocaleOf(useLocale());
}

export type ExecutableCopy = {
  /** The language the copy is in: a value's money is spelled in it (formatLiveMoney). */
  locale: ExecutableLocale;
  preview: string;
  previewing: string;
  previewAgain: string;
  confirm: string;
  confirming: string;
  sentTitle: string;
  sentWithNote: string;
  sentBody: string;
  edit: string;
  undo: string;
  undoing: string;
  required: string;
  optional: string;
  was: (value: string) => string;
  notSet: string;
  pausedBadge: string;
  platformBadge: string;
  internalBadge: string;
  adminBadge: string;
  adminNeeded: string;
  raiseNotice: (pct: number) => string;
  activationWarning: string;
  belowMin: (min: number) => string;
  aboveMax: (max: number) => string;
  notANumber: string;
  previewTitle: string;
  expiresIn: (minutes: number) => string;
  expired: string;
  editedSincePreview: string;
  yourChanges: string;
  noChanges: string;
  receiptTitle: string;
  doneAt: (time: string) => string;
  /** A platform write nothing read back yet (QE-03): never «Aplicado». */
  unconfirmedTitle: string;
  sentAt: (time: string) => string;
  operation: (id: string) => string;
  on: string;
  off: string;
  choose: string;
  failed: string;
};

const ES: ExecutableCopy = {
  locale: 'es',
  preview: 'Previsualizar',
  previewing: 'Preparando…',
  previewAgain: 'Previsualizar de nuevo',
  confirm: 'Enviar a la bandeja',
  confirming: 'Enviando…',
  sentTitle: 'Enviado a la bandeja',
  sentWithNote: 'Tu nota de excepción viaja con él y se ve ahí:',
  sentBody: 'espera la aprobación de quien puede decidirlo; al aprobarse, aquí verás el recibo.',
  edit: 'Editar',
  undo: 'Deshacer',
  undoing: 'Preparando deshacer…',
  required: 'Obligatorio',
  optional: 'Opcional',
  was: (value) => `antes: ${value}`,
  notSet: 'sin valor',
  pausedBadge: 'Se crea en PAUSA',
  platformBadge: 'Escribe en la plataforma',
  internalBadge: 'Solo en Continuum',
  adminBadge: 'Requiere admin',
  adminNeeded:
    'Un admin debe aprobar este cambio antes de confirmarlo (mcp_approval_grant con el token).',
  raiseNotice: (pct) =>
    `Sube ${pct}% sobre el valor actual: la vista previa lo compara con el límite de la marca.`,
  activationWarning: 'Activar inicia la entrega (y el gasto): necesita la aprobación de un admin.',
  belowMin: (min) => `Mínimo ${min}`,
  aboveMax: (max) => `Máximo ${max}`,
  notANumber: 'Escribe un número',
  previewTitle: 'Así quedará',
  expiresIn: (minutes) => `La vista previa vence en ${minutes} min`,
  expired: 'La vista previa venció: previsualiza de nuevo.',
  editedSincePreview:
    'Cambiaste valores después de previsualizar: previsualiza de nuevo para confirmar.',
  yourChanges: 'Tus cambios',
  noChanges: 'Sin cambios todavía',
  receiptTitle: 'Hecho',
  doneAt: (time) => `Aplicado ${time}`,
  unconfirmedTitle: 'Enviado · sin confirmar',
  sentAt: (time) => `Enviado ${time}`,
  operation: (id) => `Operación ${id}`,
  on: 'Sí',
  off: 'No',
  choose: 'Elige…',
  failed: 'No se pudo completar',
};

const EN: ExecutableCopy = {
  locale: 'en',
  preview: 'Preview',
  previewing: 'Preparing…',
  previewAgain: 'Preview again',
  confirm: 'Send to inbox',
  confirming: 'Sending…',
  sentTitle: 'Sent to the inbox',
  sentWithNote: 'Your exception note travels with it and shows there:',
  sentBody: 'waiting for someone who can decide it; once approved, the receipt shows here.',
  edit: 'Edit',
  undo: 'Undo',
  undoing: 'Preparing undo…',
  required: 'Required',
  optional: 'Optional',
  was: (value) => `was ${value}`,
  notSet: 'not set',
  pausedBadge: 'Created PAUSED',
  platformBadge: 'Writes to the platform',
  internalBadge: 'Continuum only',
  adminBadge: 'Needs an admin',
  adminNeeded:
    'An admin must approve this change before it can be confirmed (mcp_approval_grant with the token).',
  raiseNotice: (pct) =>
    `Raises ${pct}% over the current value: the preview checks it against the brand's limit.`,
  activationWarning: 'Activating starts delivery (and spend): it needs an admin’s approval.',
  belowMin: (min) => `At least ${min}`,
  aboveMax: (max) => `At most ${max}`,
  notANumber: 'Enter a number',
  previewTitle: 'What will change',
  expiresIn: (minutes) => `This preview expires in ${minutes} min`,
  expired: 'This preview expired: preview again.',
  editedSincePreview: 'You changed values after previewing: preview again to confirm.',
  yourChanges: 'Your changes',
  noChanges: 'No changes yet',
  receiptTitle: 'Done',
  doneAt: (time) => `Applied ${time}`,
  unconfirmedTitle: 'Sent · not confirmed',
  sentAt: (time) => `Sent ${time}`,
  operation: (id) => `Operation ${id}`,
  on: 'On',
  off: 'Off',
  choose: 'Choose…',
  failed: 'Could not complete',
};

export const EXECUTABLE_COPY: Record<ExecutableLocale, ExecutableCopy> = { es: ES, en: EN };

export function useExecutableCopy(): ExecutableCopy {
  return EXECUTABLE_COPY[useExecutableLocale()];
}
