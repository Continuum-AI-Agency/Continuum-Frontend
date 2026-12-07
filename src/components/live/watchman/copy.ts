// The words the Watchman button and overlay say, in the two languages Live ships in. Figures and
// names arrive from the Backend (rules, alerts, scopes); nothing here carries a number.

import type {
  PaidWatchAction,
  PaidWatchChannel,
  PaidWatchLevel,
  PaidWatchMetric,
  PaidWatchOp,
  PaidWatchOrigin,
  PaidWatchWindow,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type WatchmanLocale = 'es' | 'en';

export function watchmanLocaleOf(locale: string | null | undefined): WatchmanLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useWatchmanLocale(): WatchmanLocale {
  return watchmanLocaleOf(useLocale());
}

type Copy = {
  button: string;
  buttonAria: (rules: number, alerts: number) => string;
  title: string;
  description: string;
  tabRules: string;
  tabAlerts: string;
  tabPins: string;
  newRule: string;
  editRule: string;
  emptyRules: string;
  emptyRulesHint: string;
  emptyAlerts: string;
  emptyPins: string;
  emptyPinsHint: string;
  loading: string;
  failed: string;
  notEnabled: string;
  retry: string;
  enabled: string;
  paused: string;
  edit: string;
  remove: string;
  confirmRemove: string;
  cancel: string;
  save: string;
  saving: string;
  create: string;
  origin: Record<PaidWatchOrigin, string>;
  metric: Record<PaidWatchMetric, string>;
  level: Record<PaidWatchLevel, string>;
  op: Record<PaidWatchOp, string>;
  opShort: Record<PaidWatchOp, string>;
  window: Record<PaidWatchWindow, string>;
  action: Record<PaidWatchAction, string>;
  actionDetail: Record<PaidWatchAction, string>;
  channel: Record<PaidWatchChannel, string>;
  /** "When CPL on Brand A goes over 20 MXN yesterday" */
  sentence: (parts: {
    metric: string;
    scope: string;
    op: string;
    threshold: string;
    window: string;
  }) => string;
  thenLabel: string;
  viaLabel: string;
  aloneTitle: string;
  aloneItems: string[];
  aloneNever: string;
  fieldMetric: string;
  fieldScope: string;
  fieldScopePlaceholder: string;
  fieldOp: string;
  fieldThreshold: string;
  fieldThresholdPct: string;
  fieldThresholdHint: string;
  fieldThresholdPctHint: string;
  fieldWindow: string;
  fieldAction: string;
  fieldChannels: string;
  fieldChannelsHint: string;
  scopesLoading: string;
  firedAt: (when: string) => string;
  observedVs: (observed: string, threshold: string) => string;
  deliveredTo: string;
  pinKind: Record<'module' | 'entity' | 'alert', string>;
  unpin: string;
  pinAlert: string;
  fromChat: string;
};

const ES: Copy = {
  button: 'Watchman',
  buttonAria: (rules, alerts) => `Watchman: ${rules} reglas activas, ${alerts} alertas recientes`,
  title: 'Watchman',
  description: 'Vigila tus métricas de pago y te avisa cuando cruzan la línea que tú fijas.',
  tabRules: 'Reglas',
  tabAlerts: 'Alertas',
  tabPins: 'Fijados',
  newRule: 'Nueva regla',
  editRule: 'Editar regla',
  emptyRules: 'Todavía no hay reglas.',
  emptyRulesHint: 'Crea una aquí o pídela en cualquier chat: «avísame si el CPL pasa de 20».',
  emptyAlerts: 'Ninguna regla se ha disparado todavía.',
  emptyPins: 'Nada fijado.',
  emptyPinsHint:
    'Jaina, el Optimizer o tú pueden fijar métricas, módulos o alertas para tenerlos a la vista.',
  loading: 'Cargando…',
  failed: 'No se pudo leer Watchman.',
  notEnabled: 'Watchman en Live aún no está activo para esta marca.',
  retry: 'Reintentar',
  enabled: 'Activa',
  paused: 'Pausada',
  edit: 'Editar',
  remove: 'Eliminar',
  confirmRemove: 'Eliminar regla y sus alertas',
  cancel: 'Cancelar',
  save: 'Guardar',
  saving: 'Guardando…',
  create: 'Crear regla',
  origin: { user: 'Tu chat', jaina: 'Jaina', optimizer: 'Optimizer' },
  metric: {
    cpa: 'CPA (costo por compra)',
    cpl: 'CPL (costo por lead)',
    cpc: 'CPC',
    ctr: 'CTR',
    cpm: 'CPM',
    frequency: 'Frecuencia',
    spend: 'Gasto',
    pace_pct: 'Ritmo de gasto',
    roas: 'ROAS',
    results: 'Resultados',
    reach_ratio: 'Alcance nuevo',
    cost_per_result: 'Costo por resultado',
  },
  level: { account: 'Cuenta', portfolio: 'Portafolio', campaign: 'Campaña', adset: 'Conjunto' },
  op: {
    above: 'Pasa de (techo)',
    below: 'Baja de (piso)',
    change_up_pct: 'Sube más de %',
    change_down_pct: 'Cae más de %',
  },
  opShort: {
    above: 'pasa de',
    below: 'baja de',
    change_up_pct: 'sube más de',
    change_down_pct: 'cae más de',
  },
  window: { d1: 'ayer', d3: 'últimos 3 días', d7: 'últimos 7 días', d14: 'últimos 14 días' },
  action: {
    notify: 'Avisar',
    recommend: 'Avisar y preparar recomendación',
    run_cycle: 'Avisar y preparar ciclo',
    report: 'Avisar con reporte',
  },
  actionDetail: {
    notify: 'Te avisa con la cifra y la ventana.',
    recommend:
      'Te avisa y pide al Optimizer una sugerencia para ese portafolio; queda pendiente en su cola hasta que la adoptes. No aplica nada.',
    run_cycle:
      'Te avisa con la vista previa del último ciclo del Optimizer: los movimientos de presupuesto que propone. No aplica nada.',
    report: 'Te avisa con la evidencia completa.',
  },
  channel: { live: 'Live', bell: 'Campana', slack: 'Slack', email: 'Correo' },
  sentence: ({ metric, scope, op, threshold, window }) =>
    `Si ${metric} de ${scope} ${op} ${threshold} (${window})`,
  thenLabel: 'Entonces',
  viaLabel: 'Por',
  aloneTitle: 'Lo que Watchman hace solo',
  aloneItems: [
    'Lee tus métricas reales cada hora (días completos, hasta ayer).',
    'Te avisa una sola vez por ventana y respeta una pausa de 12 h tras cada aviso.',
    'Pone la alerta en Live, en la campana y, si lo pides, en Slack o correo.',
    'Si la regla lo pide, pide una sugerencia al Optimizer o te muestra la vista previa de su ciclo.',
  ],
  aloneNever:
    'Nunca cambia una campaña, un presupuesto ni un anuncio. Lo que propone lo confirmas tú.',
  fieldMetric: 'Métrica',
  fieldScope: 'Qué vigilar',
  fieldScopePlaceholder: 'Elige cuenta, portafolio, campaña o conjunto',
  fieldOp: 'Condición',
  fieldThreshold: 'Umbral',
  fieldThresholdPct: 'Cambio (%)',
  fieldThresholdHint: 'En la unidad de la métrica (moneda de la cuenta, % para CTR).',
  fieldThresholdPctHint: 'Contra la ventana anterior del mismo tamaño.',
  fieldWindow: 'Ventana',
  fieldAction: 'Cuando se dispare',
  fieldChannels: 'Avisar por',
  fieldChannelsHint: 'Al menos uno.',
  scopesLoading: 'Leyendo tus cuentas…',
  firedAt: (when) => `Disparada ${when}`,
  observedVs: (observed, threshold) => `${observed} vs umbral ${threshold}`,
  deliveredTo: 'Entregada en',
  pinKind: { module: 'Módulo', entity: 'Entidad', alert: 'Alerta' },
  unpin: 'Quitar',
  pinAlert: 'Fijar',
  fromChat: 'También puedes pedirlo en el chat: «avísame si el CPA sube más de 20 %».',
};

const EN: Copy = {
  button: 'Watchman',
  buttonAria: (rules, alerts) => `Watchman: ${rules} active rules, ${alerts} recent alerts`,
  title: 'Watchman',
  description: 'Watches your paid metrics and tells you when they cross the line you set.',
  tabRules: 'Rules',
  tabAlerts: 'Alerts',
  tabPins: 'Pinned',
  newRule: 'New rule',
  editRule: 'Edit rule',
  emptyRules: 'No rules yet.',
  emptyRulesHint: 'Create one here or ask in any chat: “let me know if CPL goes over 20”.',
  emptyAlerts: 'No rule has fired yet.',
  emptyPins: 'Nothing pinned.',
  emptyPinsHint:
    'Jaina, the Optimizer or you can pin metrics, modules or alerts to keep them in view.',
  loading: 'Loading…',
  failed: 'Watchman could not be read.',
  notEnabled: 'Watchman in Live is not enabled for this brand yet.',
  retry: 'Retry',
  enabled: 'Active',
  paused: 'Paused',
  edit: 'Edit',
  remove: 'Remove',
  confirmRemove: 'Remove the rule and its alerts',
  cancel: 'Cancel',
  save: 'Save',
  saving: 'Saving…',
  create: 'Create rule',
  origin: { user: 'Your chat', jaina: 'Jaina', optimizer: 'Optimizer' },
  metric: {
    cpa: 'CPA (cost per purchase)',
    cpl: 'CPL (cost per lead)',
    cpc: 'CPC',
    ctr: 'CTR',
    cpm: 'CPM',
    frequency: 'Frequency',
    spend: 'Spend',
    pace_pct: 'Pacing',
    roas: 'ROAS',
    results: 'Results',
    reach_ratio: 'Reach ratio',
    cost_per_result: 'Cost per result',
  },
  level: { account: 'Account', portfolio: 'Portfolio', campaign: 'Campaign', adset: 'Ad set' },
  op: {
    above: 'Goes over (ceiling)',
    below: 'Goes under (floor)',
    change_up_pct: 'Rises more than %',
    change_down_pct: 'Falls more than %',
  },
  opShort: {
    above: 'goes over',
    below: 'goes under',
    change_up_pct: 'rises more than',
    change_down_pct: 'falls more than',
  },
  window: { d1: 'yesterday', d3: 'last 3 days', d7: 'last 7 days', d14: 'last 14 days' },
  action: {
    notify: 'Notify',
    recommend: 'Notify and prepare a recommendation',
    run_cycle: 'Notify and prepare a cycle',
    report: 'Notify with a report',
  },
  actionDetail: {
    notify: 'Tells you, with the figure and the window.',
    recommend:
      'Tells you and asks the Optimizer for a suggestion on that portfolio; it waits in its queue until you adopt it. Applies nothing.',
    run_cycle:
      'Tells you with a preview of the latest Optimizer cycle: the budget moves it proposes. Applies nothing.',
    report: 'Tells you with the full evidence.',
  },
  channel: { live: 'Live', bell: 'Bell', slack: 'Slack', email: 'Email' },
  sentence: ({ metric, scope, op, threshold, window }) =>
    `If ${metric} on ${scope} ${op} ${threshold} (${window})`,
  thenLabel: 'Then',
  viaLabel: 'Via',
  aloneTitle: 'What Watchman does on its own',
  aloneItems: [
    'Reads your real metrics every hour (complete days, through yesterday).',
    'Tells you once per window and waits 12 h after each alert.',
    'Puts the alert on Live and in the bell, and in Slack or email when you ask.',
    'When the rule says so, asks the Optimizer for a suggestion or shows its cycle preview.',
  ],
  aloneNever: 'It never changes a campaign, a budget or an ad. Anything it proposes, you confirm.',
  fieldMetric: 'Metric',
  fieldScope: 'What to watch',
  fieldScopePlaceholder: 'Pick an account, portfolio, campaign or ad set',
  fieldOp: 'Condition',
  fieldThreshold: 'Threshold',
  fieldThresholdPct: 'Change (%)',
  fieldThresholdHint: 'In the metric’s unit (the account currency, % for CTR).',
  fieldThresholdPctHint: 'Against the previous window of the same length.',
  fieldWindow: 'Window',
  fieldAction: 'When it fires',
  fieldChannels: 'Tell me via',
  fieldChannelsHint: 'At least one.',
  scopesLoading: 'Reading your accounts…',
  firedAt: (when) => `Fired ${when}`,
  observedVs: (observed, threshold) => `${observed} vs threshold ${threshold}`,
  deliveredTo: 'Delivered to',
  pinKind: { module: 'Module', entity: 'Entity', alert: 'Alert' },
  unpin: 'Remove',
  pinAlert: 'Pin',
  fromChat: 'You can also ask in chat: “warn me if CPA rises more than 20%”.',
};

export const WATCHMAN_COPY: Record<WatchmanLocale, Copy> = { es: ES, en: EN };

export function useWatchmanCopy(): Copy {
  return WATCHMAN_COPY[useWatchmanLocale()];
}

/** Metrics a rule can watch today (the rest have no read behind them yet). */
export const WATCHABLE_METRICS: readonly PaidWatchMetric[] = [
  'cpl',
  'cpa',
  'cost_per_result',
  'cpc',
  'ctr',
  'cpm',
  'spend',
  'roas',
  'results',
];
