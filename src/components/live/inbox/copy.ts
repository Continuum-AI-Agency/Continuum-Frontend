// The words the inbox says, in the two languages Live ships in. Figures, names, titles and the
// before/after values arrive from the Backend (each from its source); nothing here carries a number.

import type { LiveActionKind, LiveActionOrigin, LiveActionStatus } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type InboxLocale = 'es' | 'en';

export function inboxLocaleOf(locale: string | null | undefined): InboxLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useInboxLocale(): InboxLocale {
  return inboxLocaleOf(useLocale());
}

export type InboxCopy = {
  button: string;
  buttonAria: (pending: number) => string;
  title: string;
  description: string;
  tabPending: string;
  tabReceipts: string;
  readOnly: string;
  loading: string;
  failed: string;
  notEnabled: string;
  retry: string;
  emptyPending: string;
  emptyReceipts: string;
  sourceEmpty: string;
  sourceUnavailable: string;
  approve: string;
  approving: string;
  reject: string;
  rejecting: string;
  rejectNotePlaceholder: string;
  rejectConfirm: string;
  cancel: string;
  selectAll: string;
  clearSelection: string;
  approveSelected: (n: number) => string;
  rejectSelected: (n: number) => string;
  bulkSummary: (ok: number, failed: number) => string;
  needsAdmin: string;
  needsAdminHint: string;
  writesPlatform: (platform: string) => string;
  internalOnly: string;
  before: string;
  after: string;
  impact: string;
  noImpact: string;
  proposedBy: string;
  approvedBy: (name: string) => string;
  rejectedBy: (name: string) => string;
  someone: string;
  you: string;
  note: string;
  error: string;
  openSession: string;
  revert: string;
  reverting: string;
  revertFiled: string;
  revertUnavailable: string;
  revertOf: string;
  platformRef: string;
  expires: (when: string) => string;
  perDay: string;
  origin: Record<LiveActionOrigin, string>;
  originHint: Record<LiveActionOrigin, string>;
  kind: Record<LiveActionKind, string>;
  status: Record<LiveActionStatus, string>;
  /** An executed change that only scheduled a draft, read back on the planner (RR2). */
  scheduled: string;
  agent: Record<'jaina' | 'organic' | 'mcp' | 'optimizer' | 'watchman' | 'user', string>;
  platform: (platform: string) => string;
  level: (level: string) => string;
};

const PLATFORMS: Record<string, string> = {
  meta: 'Meta',
  google: 'Google',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  continuum: 'Continuum',
};

const capitalized = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const ES: InboxCopy = {
  button: 'Bandeja',
  buttonAria: (n) => (n === 1 ? 'Bandeja: 1 cambio pendiente' : `Bandeja: ${n} cambios pendientes`),
  title: 'Cambios pendientes',
  description:
    'Todo lo que se propuso cambiar en tus cuentas, venga de donde venga. Nada se escribe sin pasar por aquí.',
  tabPending: 'Pendientes',
  tabReceipts: 'Recibos',
  readOnly: 'Tu rol puede ver la bandeja, pero solo un operador o un admin aprueba o rechaza.',
  loading: 'Leyendo las propuestas…',
  failed: 'No se pudo leer la bandeja.',
  notEnabled: 'Live todavía no está activo para esta marca.',
  retry: 'Reintentar',
  emptyPending: 'No hay cambios esperando aprobación.',
  emptyReceipts: 'Todavía no hay recibos.',
  sourceEmpty: 'Sin pendientes',
  sourceUnavailable: 'No se pudo leer',
  approve: 'Aprobar',
  approving: 'Aprobando…',
  reject: 'Rechazar',
  rejecting: 'Rechazando…',
  rejectNotePlaceholder: 'Nota opcional para el agente: por qué no',
  rejectConfirm: 'Rechazar con esta nota',
  cancel: 'Cancelar',
  selectAll: 'Seleccionar todo',
  clearSelection: 'Quitar selección',
  approveSelected: (n) => `Aprobar ${n}`,
  rejectSelected: (n) => `Rechazar ${n}`,
  bulkSummary: (ok, failed) =>
    failed === 0
      ? `${ok} ${ok === 1 ? 'decidida' : 'decididas'}.`
      : `${ok} ${ok === 1 ? 'decidida' : 'decididas'}, ${failed} ${failed === 1 ? 'falló' : 'fallaron'}:`,
  needsAdmin: 'Requiere admin',
  needsAdminHint: 'Solo un admin puede aprobar este cambio.',
  writesPlatform: (platform) => `Escribe en ${platform}`,
  internalOnly: 'Solo Continuum',
  before: 'Antes',
  after: 'Después',
  impact: 'Impacto proyectado',
  noImpact: 'La fuente no proyecta un impacto.',
  proposedBy: 'Propuesto por',
  approvedBy: (name) => `Aprobado por ${name}`,
  rejectedBy: (name) => `Rechazado por ${name}`,
  someone: 'un miembro',
  you: 'ti',
  note: 'Nota',
  error: 'Qué falló',
  openSession: 'Ver la sesión',
  revert: 'Revertir',
  reverting: 'Preparando la reversa…',
  revertFiled: 'La reversa quedó en la bandeja para aprobarse.',
  revertUnavailable: 'Sin reversa',
  revertOf: 'Revierte un cambio anterior',
  platformRef: 'Referencia',
  expires: (when) => `Vence ${when}`,
  perDay: '/día',
  origin: {
    chat: 'Chat',
    optimizer: 'Optimizer',
    watchman: 'Scout',
    organic: 'Borradores orgánicos',
    live_executable: 'Formularios de Live',
  },
  originHint: {
    chat: 'Propuesto en una conversación (Jaina, agente orgánico o Claude).',
    optimizer: 'Recomendaciones pendientes del Optimizer.',
    watchman: 'Propuestas de Scout.',
    organic: 'Borradores listos para publicar.',
    live_executable: 'Cambios preparados desde un módulo de Live.',
  },
  kind: {
    budget: 'Presupuesto',
    pause: 'Pausa',
    enable: 'Activación',
    create_campaign: 'Nueva campaña',
    create_adset: 'Nuevo conjunto de anuncios',
    create_ad: 'Nuevo anuncio',
    audience: 'Audiencia',
    publish: 'Publicación',
    schedule: 'Programación',
    optimizer_rec: 'Recomendación',
    automation: 'Automatización',
    watch_rule: 'Regla de Scout',
    settings: 'Ajuste',
    other: 'Cambio',
  },
  status: {
    proposed: 'Pendiente',
    approved: 'Aprobado',
    rejected: 'Rechazado',
    executed: 'Ejecutado',
    failed: 'Falló',
    reverted: 'Revertido',
  },
  scheduled: 'Programado',
  agent: {
    jaina: 'Jaina',
    organic: 'Jaina',
    mcp: 'Claude',
    optimizer: 'Optimizer',
    watchman: 'Scout',
    user: 'Una persona',
  },
  platform: (p) => PLATFORMS[p] ?? (p === 'organic' ? 'Orgánico' : capitalized(p)),
  level: (l) =>
    ({
      account: 'cuenta',
      campaign: 'campaña',
      adset: 'conjunto de anuncios',
      ad: 'anuncio',
      post: 'publicación',
      portfolio: 'portafolio',
      audience: 'audiencia',
      rule: 'regla',
      watchman: 'Scout',
    })[l] ?? l,
};

const EN: InboxCopy = {
  button: 'Inbox',
  buttonAria: (n) => (n === 1 ? 'Inbox: 1 pending change' : `Inbox: ${n} pending changes`),
  title: 'Pending changes',
  description:
    'Everything proposed for your accounts, wherever it came from. Nothing is written without passing through here.',
  tabPending: 'Pending',
  tabReceipts: 'Receipts',
  readOnly: 'Your role can read the inbox; an operator or admin approves or rejects.',
  loading: 'Reading the proposals…',
  failed: 'The inbox could not be read.',
  notEnabled: 'Live is not enabled for this brand yet.',
  retry: 'Retry',
  emptyPending: 'Nothing is waiting for approval.',
  emptyReceipts: 'No receipts yet.',
  sourceEmpty: 'Nothing pending',
  sourceUnavailable: 'Could not be read',
  approve: 'Approve',
  approving: 'Approving…',
  reject: 'Reject',
  rejecting: 'Rejecting…',
  rejectNotePlaceholder: 'Optional note for the agent: why not',
  rejectConfirm: 'Reject with this note',
  cancel: 'Cancel',
  selectAll: 'Select all',
  clearSelection: 'Clear selection',
  approveSelected: (n) => `Approve ${n}`,
  rejectSelected: (n) => `Reject ${n}`,
  bulkSummary: (ok, failed) =>
    failed === 0 ? `${ok} decided.` : `${ok} decided, ${failed} failed:`,
  needsAdmin: 'Needs an admin',
  needsAdminHint: 'Only an admin can approve this change.',
  writesPlatform: (platform) => `Writes to ${platform}`,
  internalOnly: 'Continuum only',
  before: 'Before',
  after: 'After',
  impact: 'Projected impact',
  noImpact: 'The source projects no impact.',
  proposedBy: 'Proposed by',
  approvedBy: (name) => `Approved by ${name}`,
  rejectedBy: (name) => `Rejected by ${name}`,
  someone: 'a member',
  you: 'you',
  note: 'Note',
  error: 'What failed',
  openSession: 'Open the session',
  revert: 'Revert',
  reverting: 'Preparing the reversal…',
  revertFiled: 'The reversal is in the inbox, waiting for approval.',
  revertUnavailable: 'No reversal',
  revertOf: 'Reverts an earlier change',
  platformRef: 'Reference',
  expires: (when) => `Expires ${when}`,
  perDay: '/day',
  origin: {
    chat: 'Chat',
    optimizer: 'Optimizer',
    watchman: 'Scout',
    organic: 'Organic drafts',
    live_executable: 'Live forms',
  },
  originHint: {
    chat: 'Proposed in a conversation (Jaina, the Organic agent or Claude).',
    optimizer: "The Optimizer's pending recommendations.",
    watchman: "Scout's proposals.",
    organic: 'Drafts ready to publish.',
    live_executable: 'Changes prepared from a Live module.',
  },
  kind: {
    budget: 'Budget',
    pause: 'Pause',
    enable: 'Activation',
    create_campaign: 'New campaign',
    create_adset: 'New ad set',
    create_ad: 'New ad',
    audience: 'Audience',
    publish: 'Publish',
    schedule: 'Schedule',
    optimizer_rec: 'Recommendation',
    automation: 'Automation',
    watch_rule: 'Scout rule',
    settings: 'Setting',
    other: 'Change',
  },
  status: {
    proposed: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    executed: 'Executed',
    failed: 'Failed',
    reverted: 'Reverted',
  },
  scheduled: 'Scheduled',
  agent: {
    jaina: 'Jaina',
    organic: 'Jaina',
    mcp: 'Claude',
    optimizer: 'Optimizer',
    watchman: 'Scout',
    user: 'A person',
  },
  platform: (p) => PLATFORMS[p] ?? (p === 'organic' ? 'Organic' : capitalized(p)),
  level: (l) => l,
};

export function inboxCopyFor(locale: InboxLocale): InboxCopy {
  return locale === 'es' ? ES : EN;
}

export function useInboxCopy(): InboxCopy {
  return inboxCopyFor(useInboxLocale());
}
