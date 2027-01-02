// The plan card's words. The card speaks the brand's language (Execution.language, from
// brand_profiles.content_language), whoever reads it: the owner decided it (2026-12-28) so a team
// working in two languages sees one card. The state names come from the contracts
// (executionCardLabel); these are the buttons and lines around them. The strings the card shares
// with the tab (credits, checks, the exception note) come from executeCopyFor(language).

import type { ExecutionTeamRole } from '@continuum/contracts';

export type CardLanguage = 'es' | 'en';

const ROLE_ES: Record<ExecutionTeamRole, string> = {
  owner: 'propietario',
  admin: 'administrador',
  operator: 'operador',
  viewer: 'lector',
  client: 'cliente',
};
const ROLE_EN: Record<ExecutionTeamRole, string> = {
  owner: 'owner',
  admin: 'admin',
  operator: 'operator',
  viewer: 'viewer',
  client: 'client',
};

const ES = {
  eyebrow: 'Cambio propuesto',
  eyebrowOn: (platform: string) => `Cambio en ${platform}`,
  taskEyebrow: 'Tarea',
  apply: (platform: string) => `Aplicar en ${platform}`,
  applyAgain: 'Aplicar con el valor nuevo',
  confirmIrreversible: 'Sí, aplicar',
  irreversibleWarning: (platform: string) =>
    `Esto no se puede deshacer en ${platform}. ¿Lo aplico igual?`,
  googleCreateWarning:
    'Google Ads no deja borrar lo que se crea: después solo se puede pausar. ¿Lo aplico igual?',
  createTask: 'Crear tarea',
  adjust: 'Ajustar',
  discard: 'Descartar',
  applying: (platform: string) => `Aplicando en ${platform} y releyendo el valor…`,
  // The three steps of "Aplicando…" (approved card, row 2): checked, writing, reading it back.
  stepPreview: 'Vista previa revisada',
  stepApply: (platform: string) => `Aplicando en ${platform}`,
  stepReread: (platform: string) => `Releyendo ${platform} para confirmar`,
  reversible: 'Se puede deshacer',
  irreversible: 'No se puede deshacer',
  seeInExecute: 'Ver en Ejecutar',
  // «Espera a un administrador» (approve-card mockup): why, nothing changed, who approved it.
  adminWaits: (platform: string | null) =>
    platform
      ? `Nada cambió en ${platform}: lo aprueba un administrador de la marca.`
      : 'No se aplicó nada: lo aprueba un administrador de la marca.',
  adminNothingChanged: (platform: string | null) =>
    platform ? `Nada cambió en ${platform}.` : 'No se aplicó nada.',
  // The role in Settings → Miembros' words, lowercase inside the line: «Lo aprobó Ana (operador)».
  approvedBy: (name: string, time: string | null, role: ExecutionTeamRole | null = null) => {
    const who = role ? `${name} (${ROLE_ES[role]})` : name;
    return time ? `Lo aprobó ${who} · ${time}` : `Lo aprobó ${who}`;
  },
  approveAsAdmin: 'Aprobar como administrador',
  // A null time is a card drawn on the server, which cannot say the reader's clock (readerClock.ts).
  readBack: (time: string | null) =>
    time ? `Confirmado al releer · ${time}` : 'Confirmado al releer',
  readBackOn: (platform: string, time: string | null) =>
    time ? `Confirmado al releer ${platform} · ${time}` : `Confirmado al releer ${platform}`,
  sentUnconfirmed: (platform: string) =>
    `${platform} recibió el cambio, pero al releerlo no se pudo confirmar. Revísalo en ${platform} o deshazlo.`,
  undoUnconfirmed: (platform: string) =>
    `Se pidió volver al valor anterior; al releerlo no se pudo confirmar. Revísalo en ${platform}.`,
  undo: 'Deshacer',
  pause: 'Pausar',
  undone: 'Volvió al valor anterior.',
  undoneTo: (value: string) => `Volvió a ${value}.`,
  paused: 'Quedó en pausa.',
  retry: 'Reintentar',
  giveBack: 'Deshacer lo que sí se aplicó',
  notAppliedFallback: 'La plataforma no tomó el cambio. No se cobró nada.',
  undoNotApplied: 'No se pudo deshacer: el cambio sigue aplicado. Inténtalo de nuevo en un momento.',
  due: (date: string) => `Para el ${date}`,
  discarded: 'Descartado: no se aplica.',
  /** A person's «Descartar», when the server names them. */
  discardedBy: (name: string) => `Descartado por ${name}`,
  applyGeneric: 'Aprobar y ejecutar',
};

const EN: typeof ES = {
  eyebrow: 'Proposed change',
  eyebrowOn: (platform) => `Change in ${platform}`,
  taskEyebrow: 'Task',
  apply: (platform) => `Apply in ${platform}`,
  applyAgain: 'Apply with the new value',
  confirmIrreversible: 'Yes, apply',
  irreversibleWarning: (platform) => `This cannot be undone in ${platform}. Apply it anyway?`,
  googleCreateWarning:
    'Google Ads does not let what is created be deleted: afterwards it can only be paused. Apply it anyway?',
  createTask: 'Create task',
  adjust: 'Adjust',
  discard: 'Discard',
  applying: (platform) => `Applying in ${platform} and reading the value back…`,
  stepPreview: 'Preview checked',
  stepApply: (platform) => `Applying in ${platform}`,
  stepReread: (platform) => `Reading ${platform} back to confirm`,
  reversible: 'Can be undone',
  irreversible: 'Cannot be undone',
  seeInExecute: 'See in Execute',
  adminWaits: (platform) =>
    platform
      ? `Nothing changed in ${platform}: a brand admin approves it.`
      : 'Nothing was applied: a brand admin approves it.',
  adminNothingChanged: (platform) =>
    platform ? `Nothing changed in ${platform}.` : 'Nothing was applied.',
  approvedBy: (name, time, role = null) => {
    const who = role ? `${name} (${ROLE_EN[role]})` : name;
    return time ? `Approved by ${who} · ${time}` : `Approved by ${who}`;
  },
  approveAsAdmin: 'Approve as admin',
  readBack: (time) => (time ? `Confirmed on read-back · ${time}` : 'Confirmed on read-back'),
  readBackOn: (platform, time) =>
    time
      ? `Confirmed on reading ${platform} back · ${time}`
      : `Confirmed on reading ${platform} back`,
  sentUnconfirmed: (platform) =>
    `${platform} took the change, but reading it back could not confirm it. Check it in ${platform} or undo it.`,
  undoUnconfirmed: (platform) =>
    `The earlier value was asked for; reading it back could not confirm it. Check it in ${platform}.`,
  undo: 'Undo',
  pause: 'Pause',
  undone: 'Back to the earlier value.',
  undoneTo: (value) => `Back to ${value}.`,
  paused: 'It is paused.',
  retry: 'Retry',
  giveBack: 'Undo what did apply',
  notAppliedFallback: 'The platform did not take the change. Nothing was charged.',
  undoNotApplied: 'It could not be undone: the change still stands. Try again in a moment.',
  due: (date) => `Due ${date}`,
  discarded: 'Discarded: it will not be applied.',
  discardedBy: (name) => `Discarded by ${name}`,
  applyGeneric: 'Approve and run',
};

export type CardCopy = typeof ES;

export const cardCopyFor = (language: CardLanguage): CardCopy => (language === 'en' ? EN : ES);

/** A time as the card shows it ("14:05"), in the reader's clock. */
export const cardTimeOf = (iso: string, language: CardLanguage): string =>
  new Date(iso).toLocaleTimeString(language === 'en' ? 'en-US' : 'es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: language === 'en' ? 'h12' : 'h23',
  });

export const cardDateOf = (iso: string, language: CardLanguage): string =>
  new Date(iso).toLocaleDateString(language === 'en' ? 'en-US' : 'es-MX', {
    day: 'numeric',
    month: 'short',
  });
