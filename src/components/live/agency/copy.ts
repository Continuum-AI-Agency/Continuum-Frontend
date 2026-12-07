// The words the agency views say (portfolio, handoff, spoken rules), in the two languages Live ships
// in. Figures, names, conditions and counts arrive from the Backend; nothing here carries a number.

import type {
  HandoffCanvasKey,
  LiveTone,
  PaidWatchMetric,
  PaidWatchOp,
  PaidWatchWindow,
  SpokenRuleActionKind,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type AgencyLocale = 'es' | 'en';

export function agencyLocaleOf(locale: string | null | undefined): AgencyLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useAgencyLocale(): AgencyLocale {
  return agencyLocaleOf(useLocale());
}

export type AgencyCopy = {
  portfolioTitle: string;
  portfolioDescription: string;
  loading: string;
  failed: string;
  retry: string;
  notEnabled: string;
  empty: string;
  health: Record<LiveTone, string>;
  alerts: (n: number) => string;
  pending: (n: number) => string;
  connections: (healthy: number, total: number) => string;
  openLive: string;
  liveOff: string;
  openClassic: string;
  handoffTitle: string;
  handoffDescription: string;
  handoffFrom: string;
  handoffTo: string;
  handoffNotes: string;
  handoffBuild: string;
  handoffBuilding: string;
  handoffOpen: string;
  handoffStop: (index: number) => string;
  handoffModules: (n: number) => string;
  handoffKey: Record<HandoffCanvasKey, string>;
  rulesTitle: string;
  rulesDescription: string;
  rulesPlaceholder: string;
  rulesParse: string;
  rulesParsing: string;
  rulesWhen: string;
  rulesAll: string;
  rulesAny: string;
  rulesThen: string;
  rulesOn: string;
  rulesUnresolved: string;
  rulesBacktest: string;
  rulesBacktesting: string;
  rulesFires: (n: number, days: number) => string;
  rulesFired: string;
  rulesNotFired: string;
  rulesNotMeasured: string;
  rulesArm: string;
  rulesArmApprove: string;
  rulesArming: string;
  rulesArmed: (n: number) => string;
  rulesWillWatch: string;
  rulesWritesNote: string;
  rulesGateNote: string;
  rulesRemoveCondition: string;
  rulesRemoveAction: string;
  metric: Record<PaidWatchMetric, string>;
  op: Record<PaidWatchOp, string>;
  thresholdAria: (metric: string) => string;
  window: Record<PaidWatchWindow, string>;
  action: Record<SpokenRuleActionKind, string>;
};

const ES: AgencyCopy = {
  portfolioTitle: 'Tus marcas',
  portfolioDescription: 'Una tarjeta por marca, la más urgente primero.',
  loading: 'Leyendo tus marcas…',
  failed: 'No pudimos leer tus marcas.',
  retry: 'Reintentar',
  notEnabled: 'Live todavía no está activo para tus marcas.',
  empty: 'No perteneces a ninguna marca todavía.',
  health: {
    bad: 'Atención',
    warning: 'Revisar',
    info: 'Aviso',
    good: 'En orden',
    neutral: 'Sin datos',
  },
  alerts: (n) => (n === 1 ? '1 alerta' : `${n} alertas`),
  pending: (n) => (n === 1 ? '1 pendiente' : `${n} pendientes`),
  connections: (healthy, total) => `${healthy}/${total} conexiones`,
  openLive: 'Abrir Live',
  liveOff: 'Live no está activo para esta marca',
  openClassic: 'Abrir Inicio',
  handoffTitle: 'Traspaso de la cuenta',
  handoffDescription:
    'Arma un recorrido en 5 lienzos para quien cubre la cuenta: qué vende, qué funciona, qué está en prueba, qué vigila Watchman y qué no tocar.',
  handoffFrom: 'Quién entrega',
  handoffTo: 'Quién recibe',
  handoffNotes: 'Notas para quien recibe',
  handoffBuild: 'Armar el recorrido',
  handoffBuilding: 'Armando los 5 lienzos…',
  handoffOpen: 'Abrir',
  handoffStop: (index) => `Parada ${index} de 5`,
  handoffModules: (n) => (n === 1 ? '1 módulo' : `${n} módulos`),
  handoffKey: {
    state: 'Qué vende la marca y a quién',
    running: 'Qué está funcionando',
    risks: 'Qué está en prueba',
    pending: 'Qué vigila Watchman',
    context: 'Qué no tocar',
  },
  rulesTitle: 'Regla hablada',
  rulesDescription:
    'Dila como la dirías en voz alta. Antes de activarla verás cuántas veces se habría disparado en los últimos 30 días.',
  rulesPlaceholder: 'Si el CPL pasa de 20 y la frecuencia de 3, pausá y lanzá una variante',
  rulesParse: 'Armar el diagrama',
  rulesParsing: 'Leyendo la regla…',
  rulesWhen: 'Cuando',
  rulesAll: 'se cumplen todas',
  rulesAny: 'se cumple alguna',
  rulesThen: 'Entonces',
  rulesOn: 'en',
  rulesUnresolved: 'No pude ubicar:',
  rulesBacktest: 'Probar en los últimos 30 días',
  rulesBacktesting: 'Leyendo 30 días de datos reales…',
  rulesFires: (n, days) =>
    n === 1
      ? `Se habría disparado 1 vez en ${days} días`
      : `Se habría disparado ${n} veces en ${days} días`,
  rulesFired: 'Se habría disparado',
  rulesNotFired: 'No se disparó',
  rulesNotMeasured: 'Sin lectura',
  rulesArm: 'Enviar a la Bandeja',
  rulesArmApprove: 'Activar ahora (aprobar en la Bandeja)',
  rulesArming: 'Enviando…',
  rulesArmed: (n) =>
    n === 1 ? '1 regla de Watchman en la Bandeja' : `${n} reglas de Watchman en la Bandeja`,
  rulesWillWatch: 'Watchman vigilará',
  rulesWritesNote:
    'Pausar o cambiar presupuesto llegan como propuesta a la Bandeja cada vez; nada se escribe solo.',
  rulesGateNote:
    'Watchman vigila una condición por regla: se arma con la primera que puede leer y la regla completa se midió en la prueba.',
  rulesRemoveCondition: 'Quitar condición',
  rulesRemoveAction: 'Quitar acción',
  metric: {
    cpa: 'CPA',
    cpl: 'CPL',
    cpc: 'CPC',
    ctr: 'CTR',
    cpm: 'CPM',
    frequency: 'Frecuencia',
    spend: 'Gasto',
    pace_pct: 'Ritmo',
    roas: 'ROAS',
    results: 'Resultados',
    reach_ratio: 'Alcance',
    cost_per_result: 'Costo por resultado',
  },
  op: { above: 'pasa de', below: 'baja de', change_up_pct: 'sube %', change_down_pct: 'baja %' },
  thresholdAria: (metric) => `Umbral de ${metric}`,
  window: { d1: '1 día', d3: '3 días', d7: '7 días', d14: '14 días' },
  action: {
    notify: 'Avisar',
    recommend: 'Proponer una variante',
    run_cycle: 'Correr un ciclo',
    report: 'Enviar un reporte',
    pause: 'Proponer pausar',
    budget_change: 'Proponer cambio de presupuesto',
  },
};

const EN: AgencyCopy = {
  portfolioTitle: 'Your brands',
  portfolioDescription: 'One card per brand, the most urgent first.',
  loading: 'Reading your brands…',
  failed: 'We could not read your brands.',
  retry: 'Retry',
  notEnabled: 'Live is not enabled for your brands yet.',
  empty: 'You do not belong to any brand yet.',
  health: {
    bad: 'Attention',
    warning: 'Review',
    info: 'Notice',
    good: 'In order',
    neutral: 'No data',
  },
  alerts: (n) => (n === 1 ? '1 alert' : `${n} alerts`),
  pending: (n) => (n === 1 ? '1 pending' : `${n} pending`),
  connections: (healthy, total) => `${healthy}/${total} connections`,
  openLive: 'Open Live',
  liveOff: 'Live is not enabled for this brand',
  openClassic: 'Open Home',
  handoffTitle: 'Account handoff',
  handoffDescription:
    'Builds a 5-canvas tour for whoever covers the account: what it sells, what works, what is being tested, what Watchman watches and what not to touch.',
  handoffFrom: 'Handing over',
  handoffTo: 'Receiving',
  handoffNotes: 'Notes for the receiver',
  handoffBuild: 'Build the tour',
  handoffBuilding: 'Building the 5 canvases…',
  handoffOpen: 'Open',
  handoffStop: (index) => `Stop ${index} of 5`,
  handoffModules: (n) => (n === 1 ? '1 module' : `${n} modules`),
  handoffKey: {
    state: 'What the brand sells and to whom',
    running: 'What is working',
    risks: 'What is being tested',
    pending: 'What Watchman watches',
    context: 'What not to touch',
  },
  rulesTitle: 'Spoken rule',
  rulesDescription:
    'Say it the way you would out loud. Before arming it you will see how many times it would have fired in the last 30 days.',
  rulesPlaceholder: 'If CPL goes over 20 and frequency over 3, pause and launch a variant',
  rulesParse: 'Draw the diagram',
  rulesParsing: 'Reading the rule…',
  rulesWhen: 'When',
  rulesAll: 'all hold',
  rulesAny: 'any holds',
  rulesThen: 'Then',
  rulesOn: 'on',
  rulesUnresolved: 'Could not place:',
  rulesBacktest: 'Test on the last 30 days',
  rulesBacktesting: 'Reading 30 days of real data…',
  rulesFires: (n, days) =>
    n === 1
      ? `Would have fired once in ${days} days`
      : `Would have fired ${n} times in ${days} days`,
  rulesFired: 'Would have fired',
  rulesNotFired: 'Did not fire',
  rulesNotMeasured: 'No read',
  rulesArm: 'Send to the Inbox',
  rulesArmApprove: 'Arm now (approve in the Inbox)',
  rulesArming: 'Sending…',
  rulesArmed: (n) =>
    n === 1 ? '1 Watchman rule in the Inbox' : `${n} Watchman rules in the Inbox`,
  rulesWillWatch: 'Watchman will watch',
  rulesWritesNote:
    'Pausing or changing budget arrives as a proposal in the Inbox every time; nothing is written on its own.',
  rulesGateNote:
    'Watchman watches one condition per rule: it is armed on the first one it can read, and the whole rule was measured in the test.',
  rulesRemoveCondition: 'Remove condition',
  rulesRemoveAction: 'Remove action',
  metric: {
    cpa: 'CPA',
    cpl: 'CPL',
    cpc: 'CPC',
    ctr: 'CTR',
    cpm: 'CPM',
    frequency: 'Frequency',
    spend: 'Spend',
    pace_pct: 'Pace',
    roas: 'ROAS',
    results: 'Results',
    reach_ratio: 'Reach ratio',
    cost_per_result: 'Cost per result',
  },
  op: {
    above: 'goes over',
    below: 'drops below',
    change_up_pct: 'rises %',
    change_down_pct: 'falls %',
  },
  thresholdAria: (metric) => `${metric} threshold`,

  window: { d1: '1 day', d3: '3 days', d7: '7 days', d14: '14 days' },
  action: {
    notify: 'Notify',
    recommend: 'Propose a variant',
    run_cycle: 'Run a cycle',
    report: 'Send a report',
    pause: 'Propose a pause',
    budget_change: 'Propose a budget change',
  },
};

export function agencyCopy(locale: AgencyLocale): AgencyCopy {
  return locale === 'es' ? ES : EN;
}

export function useAgencyCopy(): AgencyCopy {
  return agencyCopy(useAgencyLocale());
}
