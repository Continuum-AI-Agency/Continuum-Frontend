// The words the archetype renderers say on their own: envelope states, sort controls,
// "not measured yet". Everything else a renderer prints (labels, titles, reasons) arrives in the
// module's payload, already in the brand's language. Live ships in es and en; any other UI locale
// reads the English copy.

import type { LiveEventType, LiveReasonCode } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type ArchetypeLocale = 'es' | 'en';

export function archetypeLocaleOf(locale: string | null | undefined): ArchetypeLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useArchetypeLocale(): ArchetypeLocale {
  return archetypeLocaleOf(useLocale());
}

type Copy = {
  notMeasured: string;
  notMeasuredShort: string;
  reading: string;
  readingAria: string;
  missingTitle: string;
  unavailableTitle: string;
  retry: string;
  /** A read that did not land (the calls' board words, approved 2026-12-28). */
  notRead: string;
  readAgain: string;
  /** «Volver a conectar Meta»; «Volver a conectar» when the fix names no platform. */
  reconnect: (platform: string | null) => string;
  /** Why, when a broken connection came with no words of its own. */
  reconnectReason: (platform: string | null) => string;
  /** Any other figure past its time: the date it is from (fresh-data rule, QE-24). */
  aged: (when: string) => string;
  /** A locked module's figure past its time: frozen, with the date it was read. */
  frozen: (when: string) => string;
  invalidTitle: string;
  invalidBody: string;
  reasons: Record<LiveReasonCode, string>;
  target: string;
  moreItems: (count: number) => string;
  showAll: string;
  showLess: string;
  sortBy: (label: string) => string;
  ascending: string;
  descending: string;
  noRows: string;
  noItems: string;
  noEvents: string;
  noPoints: string;
  winner: string;
  biggestDrop: string;
  fromPrevious: string;
  share: string;
  total: string;
  observed: string;
  threshold: string;
  severity: Record<'info' | 'warning' | 'critical', string>;
  week: string;
  month: string;
  today: string;
  answered: string;
  change: string;
  yourAnswer: string;
  otherAnswer: string;
  send: string;
  contextScore: string;
  citedFigures: string;
  readMore: string;
  readLess: string;
  noThumbnail: string;
  openOriginal: string;
  /** The header of a table's action column, read by screen readers only. */
  actions: string;
  rank: string;
  dataTable: string;
  details: string;
  executableTitle: string;
  executableBody: string;
  min: string;
  max: string;
  gallery: string;
  gallerySize: string;
  galleryState: string;
  states: Record<'ready' | 'pending' | 'missing' | 'unavailable', string>;
  // V2 archetypes and the event_marks overlay.
  marks: string;
  eventTypes: Record<LiveEventType, string>;
  pastThreshold: string;
  flows: string;
  noFlows: string;
  why: string;
  reset: string;
  projected: string;
  range: string;
  atTheseSettings: string;
  resultsPerDay: string;
  costPerResult: string;
  cannotProject: string;
  hook: string;
  hold: string;
  retentionCurve: string;
  noQuartiles: string;
  plays: string;
  own: string;
  competitor: string;
  bubbleSize: (label: string) => string;
  notPlaced: string;
  emptyColumn: string;
  due: string;
  /** A refresh that failed: the figures shown are the last good read's, from `when`. */
  notUpdated: (when: string) => string;
  notUpdatedShort: string;
  /** A window switch or re-ask still reading: the chart shown is the old window's. */
  heldWindow: (window: string) => string;
  heldPrevious: string;
  lastDays: (days: number) => string;
  thisMonth: string;
  lastMonth: string;
};

const EN: Copy = {
  notMeasured: 'Not measured yet',
  notMeasuredShort: 'not measured',
  reading: 'Reading…',
  readingAria: 'Reading the figures for this module',
  missingTitle: 'Nothing to show yet',
  unavailableTitle: 'Not available right now',
  retry: 'Retry',
  notRead: 'Could not read',
  readAgain: 'Read again',
  reconnect: (platform) => (platform ? `Reconnect ${platform}` : 'Reconnect'),
  reconnectReason: (platform) =>
    platform
      ? `The ${platform} connection expired. Reconnect it to read its figures.`
      : 'A connection of this brand expired. Reconnect it to read its figures.',
  aged: (when) => `Figures from ${when}`,
  frozen: (when) => `Frozen · figures from ${when}`,
  invalidTitle: 'This module could not be drawn',
  invalidBody:
    'The read answered in a shape this view does not draw. Refresh it, or ask Jaina again.',
  reasons: {
    no_ad_account: 'No ad account is connected.',
    no_organic_account: 'No social account is connected.',
    no_portfolio: 'The Optimizer has no portfolio for this brand yet.',
    no_data: 'No data in this window.',
    no_goal_target: 'No goal is set.',
    not_deployed: 'This read is not live yet.',
    needs_plan: 'Your plan does not include this.',
    // The fallback when a paused card carries no reason of its own; the reason names the payment.
    payment_required: 'This read is paused.',
    needs_integration: 'This needs an integration that is not connected.',
    needs_input: 'This needs an answer from you first.',
    platform_error: 'The platform did not answer. Try again in a moment.',
    permission_denied: 'You do not have access to this.',
    job_running: 'A job is preparing this data.',
    read_failed: 'The read did not finish. Try again in a moment.',
  },
  target: 'Target',
  moreItems: (count) => (count === 1 ? '1 more' : `${count} more`),
  showAll: 'Show all',
  showLess: 'Show less',
  sortBy: (label) => `Sort by ${label}`,
  ascending: 'ascending',
  descending: 'descending',
  noRows: 'No rows in this read.',
  noItems: 'Nothing in this read.',
  noEvents: 'Nothing scheduled in this window.',
  noPoints: 'No point in this window was measured.',
  winner: 'Ahead',
  biggestDrop: 'Biggest drop',
  fromPrevious: 'from previous step',
  share: 'Share',
  total: 'Total',
  observed: 'Observed',
  threshold: 'Threshold',
  severity: { info: 'Info', warning: 'Warning', critical: 'Critical' },
  week: 'Week',
  month: 'Month',
  today: 'Today',
  answered: 'Answered',
  change: 'Change',
  yourAnswer: 'Your answer',
  otherAnswer: 'Something else',
  send: 'Save answer',
  contextScore: 'Context',
  citedFigures: 'Figures cited',
  readMore: 'Read more',
  readLess: 'Read less',
  noThumbnail: 'No preview from the platform',
  openOriginal: 'Open original',
  actions: 'Actions',
  rank: 'Rank',
  dataTable: 'Data table',
  details: 'Details',
  executableTitle: 'Prepared change',
  executableBody: 'This change opens in its own form.',
  min: 'Min',
  max: 'Max',
  gallery: 'Archetype gallery',
  gallerySize: 'Size',
  galleryState: 'State',
  states: { ready: 'Ready', pending: 'Pending', missing: 'Missing', unavailable: 'Unavailable' },
  marks: 'Marked on the chart',
  eventTypes: {
    budget_change: 'Budget change',
    creative_launch: 'Creative launch',
    alert_fired: 'Alert',
    external_date: 'Date',
    decision: 'Decision',
    receipt: 'Applied change',
  },
  pastThreshold: 'Past the threshold',
  flows: 'Where the money went',
  noFlows: 'No money moved in this window.',
  why: 'Why',
  reset: 'Reset',
  projected: 'Projected',
  range: 'Range',
  atTheseSettings: 'At these settings',
  resultsPerDay: 'Results per day',
  costPerResult: 'Cost per result',
  cannotProject: 'The model cannot project this setting.',
  hook: 'Hook',
  hold: 'Hold',
  retentionCurve: 'Viewers still watching across the video',
  noQuartiles: 'The account returned no quartiles for this video: hook and hold only.',
  plays: 'Plays',
  own: 'Yours',
  competitor: 'Competitor',
  bubbleSize: (label) => `Size: ${label}`,
  notPlaced: 'Not placed: a figure was not measured',
  emptyColumn: 'Nothing here',
  notUpdated: (when) => `Couldn't update · figures from ${when}`,
  notUpdatedShort: "Couldn't update",
  heldWindow: (window) => `Showing ${window} · updating…`,
  heldPrevious: 'Showing the previous read · updating…',
  lastDays: (days) => `last ${days} days`,
  thisMonth: 'this month',
  lastMonth: 'last month',
  due: 'Due',
};

const ES: Copy = {
  notMeasured: 'Aún sin medir',
  notMeasuredShort: 'sin medir',
  reading: 'Leyendo…',
  readingAria: 'Leyendo las cifras de este módulo',
  missingTitle: 'Todavía no hay nada que mostrar',
  unavailableTitle: 'No disponible por ahora',
  retry: 'Reintentar',
  notRead: 'No se pudo leer',
  readAgain: 'Volver a leer',
  reconnect: (platform) => (platform ? `Volver a conectar ${platform}` : 'Volver a conectar'),
  reconnectReason: (platform) =>
    platform
      ? `Se venció la conexión con ${platform}. Vuelve a conectarla para leer sus cifras.`
      : 'Se venció una conexión de esta marca. Vuelve a conectarla para leer sus cifras.',
  aged: (when) => `Cifras del ${when}`,
  frozen: (when) => `Congelado · cifras del ${when}`,
  invalidTitle: 'No se pudo dibujar este módulo',
  invalidBody:
    'La lectura respondió con una forma que esta vista no dibuja. Actualízala o pregúntale de nuevo a Jaina.',
  reasons: {
    no_ad_account: 'No hay una cuenta publicitaria conectada.',
    no_organic_account: 'No hay una cuenta social conectada.',
    no_portfolio: 'El Optimizador aún no tiene un portafolio para esta marca.',
    no_data: 'No hay datos en esta ventana.',
    no_goal_target: 'No hay una meta definida.',
    not_deployed: 'Esta lectura aún no está activa.',
    needs_plan: 'Tu plan no incluye esto.',
    // Sin palabras de cobro: también lo lee la vista del cliente.
    payment_required: 'Esta lectura está en pausa.',
    needs_integration: 'Hace falta una integración que no está conectada.',
    needs_input: 'Primero necesita una respuesta tuya.',
    platform_error: 'La plataforma no respondió. Prueba de nuevo en un momento.',
    permission_denied: 'No tienes acceso a esto.',
    job_running: 'Un proceso está preparando estos datos.',
    read_failed: 'La lectura no terminó. Prueba de nuevo en un momento.',
  },
  target: 'Objetivo',
  moreItems: (count) => (count === 1 ? '1 más' : `${count} más`),
  showAll: 'Ver todo',
  showLess: 'Ver menos',
  sortBy: (label) => `Ordenar por ${label}`,
  ascending: 'ascendente',
  descending: 'descendente',
  noRows: 'Esta lectura no trae filas.',
  noItems: 'Esta lectura no trae elementos.',
  noEvents: 'No hay nada programado en esta ventana.',
  noPoints: 'Ningún punto de esta ventana fue medido.',
  winner: 'Adelante',
  biggestDrop: 'Mayor caída',
  fromPrevious: 'desde el paso anterior',
  share: 'Participación',
  total: 'Total',
  observed: 'Observado',
  threshold: 'Umbral',
  severity: { info: 'Aviso', warning: 'Atención', critical: 'Crítico' },
  week: 'Semana',
  month: 'Mes',
  today: 'Hoy',
  answered: 'Respondida',
  change: 'Cambiar',
  yourAnswer: 'Tu respuesta',
  otherAnswer: 'Otra cosa',
  send: 'Guardar respuesta',
  contextScore: 'Contexto',
  citedFigures: 'Cifras citadas',
  readMore: 'Leer más',
  readLess: 'Leer menos',
  noThumbnail: 'La plataforma no dio vista previa',
  openOriginal: 'Abrir original',
  actions: 'Acciones',
  rank: 'Posición',
  dataTable: 'Tabla de datos',
  details: 'Detalles',
  executableTitle: 'Cambio preparado',
  executableBody: 'Este cambio se abre en su propio formulario.',
  min: 'Mín',
  max: 'Máx',
  gallery: 'Galería de arquetipos',
  gallerySize: 'Tamaño',
  galleryState: 'Estado',
  states: { ready: 'Listo', pending: 'Pendiente', missing: 'Falta', unavailable: 'No disponible' },
  marks: 'Marcado en el gráfico',
  eventTypes: {
    budget_change: 'Cambio de presupuesto',
    creative_launch: 'Lanzamiento de creativo',
    alert_fired: 'Alerta',
    external_date: 'Fecha',
    decision: 'Decisión',
    receipt: 'Cambio aplicado',
  },
  pastThreshold: 'Pasó el umbral',
  flows: 'A dónde fue el dinero',
  noFlows: 'No se movió dinero en esta ventana.',
  why: 'Por qué',
  reset: 'Restablecer',
  projected: 'Proyectado',
  range: 'Rango',
  atTheseSettings: 'Con estos ajustes',
  resultsPerDay: 'Resultados por día',
  costPerResult: 'Costo por resultado',
  cannotProject: 'El modelo no puede proyectar este ajuste.',
  hook: 'Gancho',
  hold: 'Retención',
  retentionCurve: 'Personas que siguen viendo a lo largo del video',
  noQuartiles: 'La cuenta no devolvió cuartiles para este video: solo gancho y retención.',
  plays: 'Reproducciones',
  own: 'Tuyo',
  competitor: 'Competencia',
  bubbleSize: (label) => `Tamaño: ${label}`,
  notPlaced: 'Sin ubicar: una cifra no fue medida',
  emptyColumn: 'Nada aquí',
  notUpdated: (when) => `No se pudo actualizar · datos del ${when}`,
  notUpdatedShort: 'No se pudo actualizar',
  heldWindow: (window) => `Mostrando ${window} · actualizando…`,
  heldPrevious: 'Mostrando la lectura anterior · actualizando…',
  lastDays: (days) => `últimos ${days} días`,
  thisMonth: 'este mes',
  lastMonth: 'el mes pasado',
  due: 'Fecha',
};

export const ARCHETYPE_COPY: Record<ArchetypeLocale, Copy> = { en: EN, es: ES };

export function useArchetypeCopy(): Copy {
  return ARCHETYPE_COPY[useArchetypeLocale()];
}
