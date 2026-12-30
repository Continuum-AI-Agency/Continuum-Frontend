// The words the creative canvas says (wall, piece sheet, life bar, upsell card), in the two
// languages Live ships in. Figures, ad names and the Backend's own reasons are never translated
// here: they arrive in the brand's language from the read.

import { useLocale } from 'next-intl';

export type CreativesLocale = 'es' | 'en';

export const creativesLocaleOf = (locale: string | null | undefined): CreativesLocale =>
  locale?.toLowerCase().startsWith('es') ? 'es' : 'en';

export function useCreativesLocale(): CreativesLocale {
  return creativesLocaleOf(useLocale());
}

export type CreativesCopy = {
  colorBy: string;
  colorByCpa: string;
  colorByHook: string;
  loadingMore: (shown: number, total: number) => string;
  shown: (shown: number, total: number) => string;
  window: (since: string, until: string) => string;
  sizeLegend: string;
  colorLegend: string;
  fatiguedLegend: string;
  better: string;
  worse: string;
  aboutAverage: string;
  noMeasure: string;
  vsAverage: (ratio: string) => string;
  openPiece: (name: string) => string;
  askAbout: string;
  askJaina: string;
  viewOnPlatform: string;
  metrics: string;
  performance: string;
  life: string;
  retention: string;
  retentionLoading: string;
  lifeZone: Record<'green' | 'yellow' | 'red' | 'unknown', string>;
  lifeScore: (score: string) => string;
  lifeFrom: string;
  lostToFrequency: (points: string) => string;
  lostToDrop: (points: string) => string;
  suggestion: Record<'creative_refresh' | 'audience_expand', string>;
  sendToInbox: string;
  sending: string;
  sentToInbox: string;
  alreadyInInbox: string;
  openTask: string;
  optimizerSays: string;
  noBacking: string;
  renewalFailed: string;
  lifeListEmpty: string;
  lockedTitle: string;
  /** The client's card: locked, with nothing to buy and no plan named (billing is the agency's). */
  lockedForClientTitle: string;
  lockedPreview: string;
  activatePlan: (plan: string) => string;
  perMonth: (price: string) => string;
  buyCredits: string;
  contactUs: string;
  ownerOnly: string;
  checkoutFailed: string;
  readFailed: string;
  retry: string;
  videoMuted: string;
};

const ES: CreativesCopy = {
  colorBy: 'Color del borde',
  colorByCpa: 'Costo por resultado',
  colorByHook: 'Tasa de gancho',
  loadingMore: (shown, total) => `Cargando piezas… ${shown} de ${total}`,
  shown: (shown, total) => `${shown} de ${total} piezas activas`,
  window: (since, until) => `Últimos 7 días (${since} – ${until})`,
  sizeLegend: 'Tamaño: gasto',
  colorLegend: 'Borde: contra el promedio del muro',
  fatiguedLegend: 'Gris: fatigada',
  better: 'Mejor que el promedio',
  worse: 'Peor que el promedio',
  aboutAverage: 'En el promedio',
  noMeasure: 'Sin medida',
  vsAverage: (ratio) => `${ratio} el promedio`,
  openPiece: (name) => `Abrir la ficha de ${name}`,
  askAbout: 'Preguntar sobre esto',
  askJaina: 'Preguntar a Jaina',
  viewOnPlatform: 'Ver la publicación',
  metrics: 'Métricas (7 días)',
  performance: 'Contra el promedio',
  life: 'Vida del anuncio',
  retention: 'Retención del video',
  retentionLoading: 'Leyendo los cuartiles del video…',
  lifeZone: { green: 'Verde', yellow: 'Amarilla', red: 'Roja', unknown: 'Sin lectura' },
  lifeScore: (score) => `${score} de 100`,
  lifeFrom: 'Baja con la frecuencia y con la caída del CTR o de la tasa de gancho.',
  lostToFrequency: (points) => `−${points} por frecuencia`,
  lostToDrop: (points) => `−${points} por la caída`,
  suggestion: {
    creative_refresh: 'Acción sugerida: renovar el creativo',
    audience_expand: 'Acción sugerida: ampliar la audiencia',
  },
  sendToInbox: 'Enviar a la bandeja',
  sending: 'Enviando…',
  sentToInbox: 'En la bandeja: espera aprobación.',
  alreadyInInbox: 'Ya estaba en la bandeja.',
  openTask: 'Ya se aprobó: la tarea de renovación está abierta.',
  optimizerSays: 'El Optimizer dice',
  noBacking: 'Nada que enviar a la bandeja',
  renewalFailed: 'No se pudo enviar a la bandeja.',
  lifeListEmpty: 'Ningún anuncio activo tiene entrega para leer su vida.',
  lockedTitle: 'Tu plan no incluye esto',
  lockedForClientTitle: 'Todavía no está activo',
  lockedPreview: 'Vista previa genérica: no es el resultado real.',
  activatePlan: (plan) => `Activar ${plan}`,
  perMonth: (price) => `${price} USD al mes`,
  buyCredits: 'Comprar créditos',
  contactUs: 'Escríbenos',
  ownerOnly: 'Solo el dueño de la marca puede activar planes.',
  checkoutFailed: 'No se pudo abrir el pago. Inténtalo de nuevo.',
  readFailed: 'No se pudo leer.',
  retry: 'Reintentar',
  videoMuted: 'Video sin sonido',
};

const EN: CreativesCopy = {
  colorBy: 'Border colour',
  colorByCpa: 'Cost per result',
  colorByHook: 'Hook rate',
  loadingMore: (shown, total) => `Loading pieces… ${shown} of ${total}`,
  shown: (shown, total) => `${shown} of ${total} active pieces`,
  window: (since, until) => `Last 7 days (${since} – ${until})`,
  sizeLegend: 'Size: spend',
  colorLegend: 'Border: against the wall average',
  fatiguedLegend: 'Grey: fatigued',
  better: 'Better than average',
  worse: 'Worse than average',
  aboutAverage: 'About average',
  noMeasure: 'Not measured',
  vsAverage: (ratio) => `${ratio} the average`,
  openPiece: (name) => `Open ${name}`,
  askAbout: 'Ask about this',
  askJaina: 'Ask Jaina',
  viewOnPlatform: 'View the post',
  metrics: 'Metrics (7 days)',
  performance: 'Against the average',
  life: 'Ad life',
  retention: 'Video retention',
  retentionLoading: 'Reading the video quartiles…',
  lifeZone: { green: 'Green', yellow: 'Yellow', red: 'Red', unknown: 'No reading' },
  lifeScore: (score) => `${score} of 100`,
  lifeFrom: 'Falls with frequency and with the drop of CTR or hook rate.',
  lostToFrequency: (points) => `−${points} to frequency`,
  lostToDrop: (points) => `−${points} to the drop`,
  suggestion: {
    creative_refresh: 'Suggested Action: renew the creative',
    audience_expand: 'Suggested Action: widen the audience',
  },
  sendToInbox: 'Send to inbox',
  sending: 'Sending…',
  sentToInbox: 'In the inbox: waiting for approval.',
  alreadyInInbox: 'It was already in the inbox.',
  openTask: 'Already approved: the renewal task is open.',
  optimizerSays: 'The Optimizer says',
  noBacking: 'Nothing to send to the inbox',
  renewalFailed: 'Could not send it to the inbox.',
  lifeListEmpty: 'No active ad has delivery to read its life from.',
  lockedTitle: "Your plan doesn't include this",
  lockedForClientTitle: 'Not on yet',
  lockedPreview: 'Generic preview: not the real result.',
  activatePlan: (plan) => `Turn on ${plan}`,
  perMonth: (price) => `${price} USD a month`,
  buyCredits: 'Buy credits',
  contactUs: 'Contact us',
  ownerOnly: 'Only the brand owner can turn plans on.',
  checkoutFailed: 'The checkout could not open. Try again.',
  readFailed: 'Could not read it.',
  retry: 'Retry',
  videoMuted: 'Muted video',
};

export const creativesCopyFor = (locale: CreativesLocale): CreativesCopy =>
  locale === 'es' ? ES : EN;

export function useCreativesCopy(): CreativesCopy {
  return creativesCopyFor(useCreativesLocale());
}
