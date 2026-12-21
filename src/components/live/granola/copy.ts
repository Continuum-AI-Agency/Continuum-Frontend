// The words the Granola call picker (the team's, for Continuum staff, and each person's own) and
// the personal Granola card say, in the two languages Live ships in. Titles, attendees and brands
// arrive from the Backend.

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
  /** The picker's two scopes (Continuum staff see both). */
  scope: { team: string; mine: string };
  mineDescription: string;
  mine: GranolaMineCopy;
};

/** The personal Granola card: connect a key, its state, disconnect. */
export type GranolaMineCopy = {
  title: string;
  description: string;
  notDeployed: string;
  loadFailed: string;
  apiKey: string;
  apiKeyHint: string;
  apiKeyPlaceholder: string;
  folder: string;
  folderHint: string;
  consent: string;
  connect: string;
  connecting: string;
  replaceKey: string;
  status: { ok: string; broken: string };
  connected: (last4: string) => string;
  syncedAt: (when: string) => string;
  neverSynced: string;
  folderOnly: string;
  broken: { key_invalid: string; no_api_access: string };
  errors: {
    keyFormat: string;
    keyInvalid: string;
    noApiAccess: string;
    consentOutdated: string;
    folderNotFound: string;
    unavailable: string;
    generic: string;
  };
  disconnect: string;
  confirmDisconnect: string;
  disconnecting: string;
  disconnectHint: string;
  cancel: string;
  connectFirst: string;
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
  scope: { team: 'Equipo', mine: 'Mías' },
  mineDescription:
    'Tus llamadas de Granola. Elige a qué marca alimenta cada una (solo las que administras); su contexto le llega al dueño de la marca para aprobarlo.',
  mine: {
    title: 'Granola',
    description:
      'Conecta tu propia cuenta de Granola para enviar tus llamadas grabadas a las marcas que administras.',
    notDeployed: 'Conectar tu Granola todavía no está disponible en este entorno.',
    loadFailed: 'No pudimos leer tu conexión con Granola.',
    apiKey: 'Tu API key personal de Granola',
    apiKeyHint:
      'Empieza con grn_. La creas en la configuración de Granola (requiere plan Business o Enterprise). Se guarda cifrada; después solo se ven sus últimos 4 caracteres.',
    apiKeyPlaceholder: 'Pega tu key grn_…',
    folder: 'Carpeta de Granola (opcional)',
    folderHint: 'El ID de una carpeta, para leer solo las notas de esa carpeta.',
    consent:
      'Confirmo que aviso a los participantes que mis llamadas se graban y que su contenido puede usarse para preparar las marcas que administro en Continuum.',
    connect: 'Conectar',
    connecting: 'Comprobando la key…',
    replaceKey: 'Cambiar key',
    status: { ok: 'Conectada', broken: 'Requiere atención' },
    connected: (last4) => `Key ···${last4}`,
    syncedAt: (when) => `Sincronizada hasta ${when}`,
    neverSynced: 'Todavía sin sincronizar (se sincroniza cada 15 minutos).',
    folderOnly: 'Solo una carpeta',
    broken: {
      key_invalid:
        'Granola ya no acepta tu key (quizá la revocaste). Pega una nueva para seguir sincronizando.',
      no_api_access:
        'Tu plan de Granola ya no tiene acceso a la API (requiere Business o Enterprise). Pega una key de un plan con acceso.',
    },
    errors: {
      keyFormat: 'Eso no parece una API key de Granola: empieza con grn_.',
      keyInvalid:
        'Granola no aceptó esta key. Revisa que la copiaste completa y que no está revocada.',
      noApiAccess:
        'La key es válida, pero tu plan de Granola no incluye la API. Necesitas Business o Enterprise.',
      consentOutdated: 'El texto de consentimiento cambió. Recarga la página y vuelve a aceptarlo.',
      folderNotFound: 'Granola no tiene esa carpeta. Revisa el ID o déjalo vacío.',
      unavailable: 'Granola no respondió. Vuelve a intentarlo en un momento.',
      generic: 'No pudimos conectar tu Granola. Vuelve a intentarlo.',
    },
    disconnect: 'Desconectar',
    confirmDisconnect: 'Confirmar: desconectar',
    disconnecting: 'Desconectando…',
    disconnectHint:
      'Se borran tu key y la lista de llamadas sincronizadas. Las llamadas ya enviadas a una marca se quedan en esa marca.',
    cancel: 'Cancelar',
    connectFirst: 'Conecta tu Granola para ver aquí tus llamadas.',
  },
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
  scope: { team: 'Team', mine: 'Mine' },
  mineDescription:
    "Your Granola calls. Choose which brand each one feeds (only brands you administer); its context reaches the brand's owner for approval.",
  mine: {
    title: 'Granola',
    description:
      'Connect your own Granola account to send your recorded calls to the brands you administer.',
    notDeployed: 'Connecting your Granola is not available in this environment yet.',
    loadFailed: 'We could not read your Granola connection.',
    apiKey: 'Your personal Granola API key',
    apiKeyHint:
      'It starts with grn_. Create it in Granola settings (Business or Enterprise plan). Stored encrypted; afterwards only its last 4 characters show.',
    apiKeyPlaceholder: 'Paste your grn_… key',
    folder: 'Granola folder (optional)',
    folderHint: "A folder's ID, to read only the notes in that folder.",
    consent:
      'I confirm I tell participants my calls are recorded and that their content may be used to set up the brands I administer in Continuum.',
    connect: 'Connect',
    connecting: 'Checking the key…',
    replaceKey: 'Change key',
    status: { ok: 'Connected', broken: 'Needs attention' },
    connected: (last4) => `Key ···${last4}`,
    syncedAt: (when) => `Synced through ${when}`,
    neverSynced: 'Not synced yet (it syncs every 15 minutes).',
    folderOnly: 'One folder only',
    broken: {
      key_invalid:
        'Granola no longer accepts your key (it may have been revoked). Paste a new one to keep syncing.',
      no_api_access:
        'Your Granola plan no longer has API access (Business or Enterprise needed). Paste a key from a plan with access.',
    },
    errors: {
      keyFormat: 'That does not look like a Granola API key: it starts with grn_.',
      keyInvalid:
        'Granola did not accept this key. Check you copied all of it and it is not revoked.',
      noApiAccess:
        'The key is valid, but your Granola plan does not include the API. Business or Enterprise is needed.',
      consentOutdated: 'The consent text changed. Reload the page and accept it again.',
      folderNotFound: 'Granola has no such folder. Check the ID or leave it empty.',
      unavailable: 'Granola did not answer. Try again in a moment.',
      generic: 'We could not connect your Granola. Try again.',
    },
    disconnect: 'Disconnect',
    confirmDisconnect: 'Confirm: disconnect',
    disconnecting: 'Disconnecting…',
    disconnectHint:
      'Your key and the list of synced calls are deleted. Calls already sent to a brand stay with that brand.',
    cancel: 'Cancel',
    connectFirst: 'Connect your Granola to see your calls here.',
  },
};

export function granolaCopy(locale: GranolaLocale): GranolaCopy {
  return locale === 'es' ? ES : EN;
}

export function useGranolaLocale(): GranolaLocale {
  return granolaLocaleOf(useLocale());
}
