// The words lane S's surfaces say — compare, explanation level, visibility, presentation, share
// links and the email report — in the two languages Live ships in. What a module says (titles,
// figures, the reading sentence) arrives from the Backend or from the contracts' client copy.

import type { LiveLocalized } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type ShareLocale = 'es' | 'en';

export function shareLocaleOf(locale: string | null | undefined): ShareLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useShareLocale(): ShareLocale {
  return shareLocaleOf(useLocale());
}

export const say = (text: LiveLocalized, locale: ShareLocale): string => text[locale];

export type ShareCopy = {
  // F10
  compare: string;
  compareRange: string;
  compareFilter: string;
  compareNothing: string;
  compareFailed: string;
  compareVersus: (from: string, to: string) => string;
  sharedScale: string;
  ownScales: string;
  showModules: string;
  hideModules: string;
  notMeasured: string;
  // F11
  explainLabel: string;
  expert: string;
  client: string;
  technicalHidden: string;
  hiddenFigures: (labels: string) => string;
  // F40
  visibleToClient: string;
  agencyOnly: string;
  canvasVisibleToClient: string;
  clientView: string;
  agencyView: string;
  clientViewEmptyTitle: string;
  /** The Now canvas's name as a person reads it (the row's own name is a system name). */
  nowCanvas: string;
  clientViewEmptyBody: string;
  visibilityFailed: string;
  // F39 presentation
  present: string;
  presentTitle: string;
  presentNext: string;
  presentPrevious: string;
  presentClose: string;
  presentCounter: (index: number, total: number) => string;
  presentEmpty: string;
  // F39 share link
  share: string;
  shareTitle: string;
  shareDescription: string;
  shareWho: string;
  shareWhoClient: string;
  shareWhoAgency: string;
  shareLevel: string;
  shareLevelForced: string;
  shareExpiry: string;
  shareExpiryNever: string;
  shareExpiryDays: (days: number) => string;
  shareCreate: string;
  shareCreated: string;
  shareCopy: string;
  shareCopied: string;
  shareRevoke: string;
  shareRevoked: string;
  shareExpired: string;
  shareExisting: string;
  shareNone: string;
  shareFailed: string;
  shareNothing: string;
  frozenAt: (when: string) => string;
  // F39 pulse
  pulse: string;
  pulseTitle: string;
  pulseDescription: string;
  pulseNotFixed: string;
  pulseCadence: string;
  pulseWeekly: string;
  pulseBiweekly: string;
  pulseMonthly: string;
  pulseDay: string;
  pulseDayOfMonth: string;
  pulseHour: string;
  pulseTimezone: string;
  pulseExternal: string;
  pulseExternalHint: string;
  pulseIncludeMe: string;
  pulseSave: string;
  pulseCancel: string;
  pulseCurrent: (when: string) => string;
  pulseNone: string;
  pulseForbidden: string;
  pulseFailed: string;
  pulseSaved: string;
  weekdays: readonly string[];
  // public page
  readOnly: string;
  sharedBy: (brand: string) => string;
  linkGone: string;
  linkExpired: string;
  linkRevoked: string;
  linkMissing: string;
  linkBusy: string;
  linkUnavailable: string;
};

const ES: ShareCopy = {
  compare: 'Comparar',
  compareRange: 'Otro rango',
  compareFilter: 'Otra cuenta o plataforma',
  compareNothing: 'Este módulo no tiene rango, cuenta ni plataforma que cambiar.',
  compareFailed: 'No se pudo crear la comparación.',
  compareVersus: (from, to) => `${from} vs ${to}`,
  sharedScale: 'Misma escala',
  ownScales: 'Cada uno en su escala: miden cosas distintas',
  showModules: 'Ver cada módulo',
  hideModules: 'Ocultar módulos',
  notMeasured: 'sin medir',
  explainLabel: 'Nivel de explicación',
  expert: 'Experto',
  client: 'Cliente',
  technicalHidden: 'Este módulo muestra una métrica técnica; la vista cliente no lo muestra.',
  hiddenFigures: (labels) => `Oculto en la vista cliente: ${labels}`,
  visibleToClient: 'Visible para el cliente',
  agencyOnly: 'Solo agencia',
  canvasVisibleToClient: 'Canvas visible para el cliente',
  clientView: 'Vista cliente',
  agencyView: 'Vista agencia',
  clientViewEmptyTitle: 'El cliente todavía no ve ningún módulo',
  nowCanvas: 'Ahora',
  clientViewEmptyBody:
    'Marca «Visible para el cliente» en los módulos que quieras mostrarle; los demás se quedan en la vista agencia.',
  visibilityFailed: 'No se pudo cambiar la visibilidad.',
  present: 'Presentar',
  presentTitle: 'Modo presentación',
  presentNext: 'Siguiente',
  presentPrevious: 'Anterior',
  presentClose: 'Salir',
  presentCounter: (index, total) => `${index} de ${total}`,
  presentEmpty: 'No hay módulos para presentar en este nivel.',
  share: 'Compartir',
  shareTitle: 'Compartir como link de solo lectura',
  shareDescription:
    'El link congela los datos de este canvas con fecha y hora. Quien lo abra no necesita cuenta y no ve nada más.',
  shareWho: 'Para quién',
  shareWhoClient: 'Cliente: solo los módulos marcados para el cliente',
  shareWhoAgency: 'Equipo: los módulos marcados para el cliente, con la explicación que elijas',
  shareLevel: 'Explicación',
  shareLevelForced: 'Un link para el cliente siempre usa la explicación para cliente.',
  shareExpiry: 'Vence',
  shareExpiryNever: 'Hasta que lo desactives',
  shareExpiryDays: (days) => `En ${days} días`,
  shareCreate: 'Crear link',
  shareCreated: 'Link creado',
  shareCopy: 'Copiar link',
  shareCopied: 'Copiado',
  shareRevoke: 'Desactivar',
  shareRevoked: 'Desactivado',
  shareExpired: 'Vencido',
  shareExisting: 'Links de este canvas',
  shareNone: 'Todavía no hay links.',
  shareFailed: 'No se pudo crear el link.',
  shareNothing: 'Ningún módulo de este canvas está marcado para el cliente.',
  frozenAt: (when) => `Datos al ${when}`,
  pulse: 'Reporte por email',
  pulseTitle: 'Convertir en reporte periódico por email',
  pulseDescription:
    'El email muestra este canvas: en cada envío se congela su vista cliente y se mandan sus frases de lectura con el link de solo lectura.',
  pulseNotFixed: 'Solo un canvas guardado y bloqueado puede convertirse en el reporte periódico.',
  pulseCadence: 'Frecuencia',
  pulseWeekly: 'Semanal',
  pulseBiweekly: 'Cada dos semanas',
  pulseMonthly: 'Mensual',
  pulseDay: 'Día',
  pulseDayOfMonth: 'Día del mes',
  pulseHour: 'Hora',
  pulseTimezone: 'Zona horaria',
  pulseExternal: 'Otros correos',
  pulseExternalHint: 'Separados por coma.',
  pulseIncludeMe: 'Enviármelo a mí',
  pulseSave: 'Guardar reporte',
  pulseCancel: 'Desactivar reporte',
  pulseCurrent: (when) => `Próximo envío: ${when}`,
  pulseNone: 'Este canvas no tiene un envío programado.',
  pulseForbidden: 'Solo un operador, admin o dueño de la marca puede programar el envío.',
  pulseFailed: 'No se pudo guardar el reporte.',
  pulseSaved: 'Reporte guardado',
  weekdays: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
  readOnly: 'Solo lectura',
  sharedBy: (brand) => `Compartido por ${brand}`,
  linkGone: 'Este link ya no está disponible',
  linkExpired: 'El link venció.',
  linkRevoked: 'Quien lo compartió lo desactivó.',
  linkMissing: 'Este link no existe.',
  linkBusy: 'Demasiadas visitas seguidas. Intenta de nuevo en un minuto.',
  linkUnavailable: 'No pudimos abrir el link en este momento. Intenta de nuevo en un rato.',
};

const EN: ShareCopy = {
  compare: 'Compare',
  compareRange: 'Another range',
  compareFilter: 'Another account or platform',
  compareNothing: 'This module has no range, account or platform to change.',
  compareFailed: 'The comparison could not be created.',
  compareVersus: (from, to) => `${from} vs ${to}`,
  sharedScale: 'Same scale',
  ownScales: 'Each on its own scale: they measure different things',
  showModules: 'Show each module',
  hideModules: 'Hide modules',
  notMeasured: 'not measured',
  explainLabel: 'Explanation level',
  expert: 'Expert',
  client: 'Client',
  technicalHidden: 'This module shows a technical metric; the client view leaves it out.',
  hiddenFigures: (labels) => `Hidden in the client view: ${labels}`,
  visibleToClient: 'Visible to the client',
  agencyOnly: 'Agency only',
  canvasVisibleToClient: 'Canvas visible to the client',
  clientView: 'Client view',
  agencyView: 'Agency view',
  clientViewEmptyTitle: 'The client sees no module yet',
  nowCanvas: 'Now',
  clientViewEmptyBody:
    'Turn on “Visible to the client” on the modules you want to show; the rest stay in the agency view.',
  visibilityFailed: 'The visibility could not be changed.',
  present: 'Present',
  presentTitle: 'Presentation mode',
  presentNext: 'Next',
  presentPrevious: 'Previous',
  presentClose: 'Exit',
  presentCounter: (index, total) => `${index} of ${total}`,
  presentEmpty: 'There are no modules to present at this level.',
  share: 'Share',
  shareTitle: 'Share as a read-only link',
  shareDescription:
    'The link freezes this canvas’s data with a date and time. Whoever opens it needs no account and sees nothing else.',
  shareWho: 'Who it is for',
  shareWhoClient: 'Client: only the modules marked for the client',
  shareWhoAgency: 'Team: the modules marked for the client, at the level you choose',
  shareLevel: 'Explanation',
  shareLevelForced: 'A client link always uses the client explanation.',
  shareExpiry: 'Expires',
  shareExpiryNever: 'When you turn it off',
  shareExpiryDays: (days) => `In ${days} days`,
  shareCreate: 'Create link',
  shareCreated: 'Link created',
  shareCopy: 'Copy link',
  shareCopied: 'Copied',
  shareRevoke: 'Turn off',
  shareRevoked: 'Turned off',
  shareExpired: 'Expired',
  shareExisting: 'Links to this canvas',
  shareNone: 'No links yet.',
  shareFailed: 'The link could not be created.',
  shareNothing: 'No module on this canvas is marked for the client.',
  frozenAt: (when) => `Data as of ${when}`,
  pulse: 'Email report',
  pulseTitle: 'Turn into the periodic email report',
  pulseDescription:
    'The email shows this canvas: each send freezes its client view and mails its reading sentences with the read-only link.',
  pulseNotFixed: 'Only a saved, locked canvas can become the periodic report.',
  pulseCadence: 'Cadence',
  pulseWeekly: 'Weekly',
  pulseBiweekly: 'Every two weeks',
  pulseMonthly: 'Monthly',
  pulseDay: 'Day',
  pulseDayOfMonth: 'Day of the month',
  pulseHour: 'Hour',
  pulseTimezone: 'Time zone',
  pulseExternal: 'Other emails',
  pulseExternalHint: 'Comma separated.',
  pulseIncludeMe: 'Send it to me',
  pulseSave: 'Save report',
  pulseCancel: 'Turn off report',
  pulseCurrent: (when) => `Next send: ${when}`,
  pulseNone: 'This canvas has no scheduled send.',
  pulseForbidden: 'Only a brand operator, admin or owner can schedule the send.',
  pulseFailed: 'The report could not be saved.',
  pulseSaved: 'Report saved',
  weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  readOnly: 'Read only',
  sharedBy: (brand) => `Shared by ${brand}`,
  linkGone: 'This link is no longer available',
  linkExpired: 'The link has expired.',
  linkRevoked: 'Whoever shared it turned it off.',
  linkMissing: 'This link does not exist.',
  linkBusy: 'Too many visits in a row. Try again in a minute.',
  linkUnavailable: 'The link could not be opened right now. Try again in a while.',
};

export const SHARE_COPY: Record<ShareLocale, ShareCopy> = { es: ES, en: EN };

export function useShareCopy(): ShareCopy {
  return SHARE_COPY[useShareLocale()];
}

export function formatWhen(iso: string, locale: ShareLocale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}
