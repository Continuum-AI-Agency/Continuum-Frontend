// The words the Granola call picker says (Continuum staff only), in the two languages Live ships
// in. Titles, attendees and brands arrive from the Backend.

import { useLocale } from 'next-intl';

export type GranolaLocale = 'es' | 'en';

export function granolaLocaleOf(locale: string | null | undefined): GranolaLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export type GranolaCopy = {
  title: string;
  description: string;
  notDeployed: string;
  staffOnly: string;
  loadFailed: string;
  connectTitle: string;
  connectHint: string;
  label: string;
  apiKey: string;
  apiKeyHint: string;
  ownDomains: string;
  ownDomainsHint: string;
  consent: string;
  connect: string;
  connecting: string;
  connectFailed: string;
  connection: (label: string, last4: string) => string;
  syncedAt: (when: string) => string;
  neverSynced: string;
  syncNow: string;
  syncing: string;
  synced: (n: number) => string;
  matchesTitle: (n: number) => string;
  search: string;
  searchPlaceholder: string;
  domain: string;
  from: string;
  to: string;
  status: { held: string; assigned: string; ignored: string; all: string };
  empty: string;
  attendees: (n: number) => string;
  openInGranola: string;
  suggested: (brand: string) => string;
  ambiguous: string;
  noSuggestion: string;
  assignTo: (brand: string) => string;
  pickBrand: string;
  brandSearchPlaceholder: string;
  confirmAssign: (brand: string) => string;
  cancel: string;
  assigning: string;
  assigned: (brand: string) => string;
  assignedResult: (proposals: number, canvas: boolean) => string;
  hold: string;
  prospectPlaceholder: string;
  saveHold: string;
  heldFor: (prospect: string) => string;
  ignore: string;
  ignored: string;
  actionFailed: string;
};

const ES: GranolaCopy = {
  title: 'Llamadas de Granola',
  description:
    'Las llamadas que el equipo graba en Granola. Elige a qué marca alimenta cada una; su contexto le llega al dueño de la marca para aprobarlo.',
  notDeployed: 'La integración con Granola todavía no está activada en este entorno.',
  staffOnly: 'Solo el equipo de Continuum asigna llamadas de Granola.',
  loadFailed: 'No pudimos leer las llamadas de Granola.',
  connectTitle: 'Conectar Granola',
  connectHint:
    'Pega una API key de Granola (plan Business o Enterprise). Solo se leen las notas que esa key ve; nada se escribe en Granola.',
  label: 'Nombre de la conexión',
  apiKey: 'API key de Granola',
  apiKeyHint: 'Se guarda cifrada; después solo se ven sus últimos 4 caracteres.',
  ownDomains: 'Dominios propios',
  ownDomainsHint: 'Separados por comas. Sus participantes no cuentan para sugerir una marca.',
  consent:
    'Confirmo que el equipo avisa a los participantes que la llamada se graba y que su contenido se usa para preparar su cuenta en Continuum.',
  connect: 'Conectar',
  connecting: 'Conectando…',
  connectFailed: 'Granola no aceptó la key, o no pudimos guardarla.',
  connection: (label, last4) => `${label} · key ···${last4}`,
  syncedAt: (when) => `Sincronizada hasta ${when}`,
  neverSynced: 'Todavía sin sincronizar (se sincroniza cada 15 minutos).',
  syncNow: 'Sincronizar ahora',
  syncing: 'Sincronizando…',
  synced: (n) => (n === 1 ? '1 llamada actualizada.' : `${n} llamadas actualizadas.`),
  matchesTitle: (n) =>
    n === 1
      ? '1 llamada guardada parece de esta marca'
      : `${n} llamadas guardadas parecen de esta marca`,
  search: 'Buscar',
  searchPlaceholder: 'Título, persona, empresa o dominio',
  domain: 'Dominio',
  from: 'Desde',
  to: 'Hasta',
  status: { held: 'Sin asignar', assigned: 'Asignadas', ignored: 'Ignoradas', all: 'Todas' },
  empty: 'No hay llamadas con estos filtros.',
  attendees: (n) => (n === 1 ? '1 participante' : `${n} participantes`),
  openInGranola: 'Abrir en Granola',
  suggested: (brand) => `Sugerida: ${brand}`,
  ambiguous: 'Varias marcas posibles',
  noSuggestion: 'Ninguna marca coincide (¿marca nueva?)',
  assignTo: (brand) => `Asignar a ${brand}`,
  pickBrand: 'Elegir marca',
  brandSearchPlaceholder: 'Buscar marca por nombre o dominio',
  confirmAssign: (brand) => `Confirmar: asignar a ${brand}`,
  cancel: 'Cancelar',
  assigning: 'Importando la llamada…',
  assigned: (brand) => `Asignada a ${brand}`,
  assignedResult: (proposals, canvas) =>
    `${proposals === 1 ? '1 propuesta de contexto' : `${proposals} propuestas de contexto`} en la Bandeja de la marca para su dueño. ${canvas ? 'El lienzo de la llamada ya está armado.' : 'Un operador de la marca arma el lienzo de la llamada.'}`,
  hold: 'Guardar para una marca nueva',
  prospectPlaceholder: 'Nombre de la empresa (opcional)',
  saveHold: 'Guardar',
  heldFor: (prospect) => `Guardada para: ${prospect}`,
  ignore: 'Ignorar',
  ignored: 'Ignorada',
  actionFailed: 'No pudimos hacerlo. Vuelve a intentarlo.',
};

const EN: GranolaCopy = {
  title: 'Granola calls',
  description:
    "Calls the team records in Granola. Choose which brand each one feeds; its context reaches the brand's owner for approval.",
  notDeployed: 'The Granola integration is not switched on in this environment yet.',
  staffOnly: 'Only the Continuum team assigns Granola calls.',
  loadFailed: 'We could not read the Granola calls.',
  connectTitle: 'Connect Granola',
  connectHint:
    'Paste a Granola API key (Business or Enterprise plan). Only the notes that key can see are read; nothing is written to Granola.',
  label: 'Connection name',
  apiKey: 'Granola API key',
  apiKeyHint: 'Stored encrypted; afterwards only its last 4 characters show.',
  ownDomains: 'Our own domains',
  ownDomainsHint: 'Comma-separated. Their participants never suggest a brand.',
  consent:
    'I confirm the team tells participants the call is recorded and that its content is used to set up their Continuum account.',
  connect: 'Connect',
  connecting: 'Connecting…',
  connectFailed: 'Granola did not accept the key, or we could not store it.',
  connection: (label, last4) => `${label} · key ···${last4}`,
  syncedAt: (when) => `Synced through ${when}`,
  neverSynced: 'Not synced yet (it syncs every 15 minutes).',
  syncNow: 'Sync now',
  syncing: 'Syncing…',
  synced: (n) => (n === 1 ? '1 call updated.' : `${n} calls updated.`),
  matchesTitle: (n) =>
    n === 1 ? '1 held call looks like this brand' : `${n} held calls look like this brand`,
  search: 'Search',
  searchPlaceholder: 'Title, person, company or domain',
  domain: 'Domain',
  from: 'From',
  to: 'To',
  status: { held: 'Unassigned', assigned: 'Assigned', ignored: 'Ignored', all: 'All' },
  empty: 'No calls match these filters.',
  attendees: (n) => (n === 1 ? '1 participant' : `${n} participants`),
  openInGranola: 'Open in Granola',
  suggested: (brand) => `Suggested: ${brand}`,
  ambiguous: 'Several possible brands',
  noSuggestion: 'No brand matches (a new brand?)',
  assignTo: (brand) => `Assign to ${brand}`,
  pickBrand: 'Choose brand',
  brandSearchPlaceholder: 'Search a brand by name or domain',
  confirmAssign: (brand) => `Confirm: assign to ${brand}`,
  cancel: 'Cancel',
  assigning: 'Importing the call…',
  assigned: (brand) => `Assigned to ${brand}`,
  assignedResult: (proposals, canvas) =>
    `${proposals === 1 ? '1 context proposal' : `${proposals} context proposals`} in the brand's Inbox for its owner. ${canvas ? "The call's canvas is ready." : "A brand operator builds the call's canvas."}`,
  hold: 'Hold for a new brand',
  prospectPlaceholder: 'Company name (optional)',
  saveHold: 'Save',
  heldFor: (prospect) => `Held for: ${prospect}`,
  ignore: 'Ignore',
  ignored: 'Ignored',
  actionFailed: 'That did not work. Try again.',
};

export function granolaCopy(locale: GranolaLocale): GranolaCopy {
  return locale === 'es' ? ES : EN;
}

export function useGranolaLocale(): GranolaLocale {
  return granolaLocaleOf(useLocale());
}
