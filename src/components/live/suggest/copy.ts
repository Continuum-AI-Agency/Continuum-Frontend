// The words the suggest surfaces say, in the two languages Live ships in. Everything the Backend
// writes (summary lines, questions, reasons) arrives in both languages and is picked here by
// locale; these are only the frame around it.

import type {
  LiveConnectionStatus,
  LiveSuggestionCase,
  LiveSummaryLineKind,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type SuggestLocale = 'es' | 'en';

export function suggestLocaleOf(locale: string | null | undefined): SuggestLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useSuggestLocale(): SuggestLocale {
  return suggestLocaleOf(useLocale());
}

type SuggestCopy = {
  summaryTitle: string;
  summaryFirstVisit: string;
  summarySince: (since: string) => string;
  summaryLoading: string;
  summaryFailed: string;
  summaryNotEnabled: string;
  retry: string;
  open: string;
  kind: Record<LiveSummaryLineKind, string>;
  unread: (sources: string[]) => string;
  unreadSource: Record<string, string>;
  questionsTitle: string;
  questionsLoading: string;
  ask: string;
  suggestionLabel: string;
  suggestionCase: Record<LiveSuggestionCase, string>;
  apply: string;
  dismiss: string;
  lightsTitle: string;
  lightsAria: (connected: number, attention: number) => string;
  lightsAllGood: string;
  lightsAttention: (n: number) => string;
  lightsLoading: string;
  lightsFailed: string;
  status: Record<LiveConnectionStatus, string>;
  reconnect: string;
  connect: string;
  noticeExpired: (platform: string) => string;
  noticeDisconnected: (platform: string) => string;
  /** The one line a card shows; the sentences above are its tooltip. */
  noticeExpiredShort: (platform: string) => string;
  noticeDisconnectedShort: (platform: string) => string;
};

const ES: SuggestCopy = {
  summaryTitle: 'Desde tu última visita',
  summaryFirstVisit: 'Primera visita: lo de los últimos días',
  summarySince: (since) => `Desde ${since}`,
  summaryLoading: 'Leyendo lo que pasó…',
  summaryFailed: 'No pude leer el resumen.',
  summaryNotEnabled: 'Live todavía no está activo para esta marca.',
  retry: 'Reintentar',
  open: 'Abrir',
  kind: {
    connection: 'Conexión',
    alert: 'Watchman',
    pending: 'Por aprobar',
    executed: 'Ejecutado',
    moved: 'Se movió',
    no_change: 'Sin cambios',
  },
  unread: (sources) => `No pude leer: ${sources.join(', ')}.`,
  unreadSource: {
    action_outcomes: 'las acciones del Optimizer',
    decisions: 'las decisiones pendientes',
    cost_moves: 'los costos por resultado',
    watchman_alerts: 'las alertas de Watchman',
    integrations: 'las conexiones',
    opportunities: 'las oportunidades',
    account_metrics: 'las métricas de la cuenta',
    visits: 'cuándo fue tu última visita',
  },
  questionsTitle: 'Para preguntar ahora',
  questionsLoading: 'Buscando qué preguntar…',
  ask: 'Preguntar',
  suggestionLabel: 'Sugerencia',
  suggestionCase: {
    context_gap: 'Falta contexto',
    ambiguous_term: 'Término ambiguo',
    distorted_range: 'Rango distorsionado',
    small_sample: 'Muestra chica',
    missing_connection: 'Falta una conexión',
  },
  apply: 'Aplicar',
  dismiss: 'Descartar',
  lightsTitle: 'Conexiones',
  lightsAria: (connected, attention) =>
    `Conexiones: ${connected} conectadas, ${attention} que necesitan atención. Abrir el detalle.`,
  lightsAllGood: 'Todo conectado',
  lightsAttention: (n) => (n === 1 ? '1 por revisar' : `${n} por revisar`),
  lightsLoading: 'Leyendo conexiones…',
  lightsFailed: 'No pude leer las conexiones.',
  status: {
    connected: 'Conectada',
    token_expired: 'Token vencido',
    disconnected: 'Sin conectar',
  },
  reconnect: 'Reconectar',
  connect: 'Conectar',
  noticeExpired: (platform) => `La conexión con ${platform} venció: estas cifras no se actualizan.`,
  noticeDisconnected: (platform) =>
    `${platform} no está conectada: este módulo no puede leer datos.`,
  noticeExpiredShort: (platform) => `${platform}: conexión vencida`,
  noticeDisconnectedShort: (platform) => `${platform}: sin conectar`,
};

const EN: SuggestCopy = {
  summaryTitle: 'Since your last visit',
  summaryFirstVisit: 'First visit: the last few days',
  summarySince: (since) => `Since ${since}`,
  summaryLoading: 'Reading what happened…',
  summaryFailed: "I couldn't read the summary.",
  summaryNotEnabled: 'Live is not enabled for this brand yet.',
  retry: 'Retry',
  open: 'Open',
  kind: {
    connection: 'Connection',
    alert: 'Watchman',
    pending: 'To approve',
    executed: 'Executed',
    moved: 'Moved',
    no_change: 'No changes',
  },
  unread: (sources) => `Could not read: ${sources.join(', ')}.`,
  unreadSource: {
    action_outcomes: 'the Optimizer actions',
    decisions: 'the pending decisions',
    cost_moves: 'cost per result',
    watchman_alerts: 'Watchman alerts',
    integrations: 'the connections',
    opportunities: 'the opportunities',
    account_metrics: 'the account metrics',
    visits: 'when you were last here',
  },
  questionsTitle: 'Worth asking now',
  questionsLoading: 'Finding what to ask…',
  ask: 'Ask',
  suggestionLabel: 'Suggestion',
  suggestionCase: {
    context_gap: 'Missing context',
    ambiguous_term: 'Ambiguous term',
    distorted_range: 'Distorted range',
    small_sample: 'Small sample',
    missing_connection: 'Missing connection',
  },
  apply: 'Apply',
  dismiss: 'Dismiss',
  lightsTitle: 'Connections',
  lightsAria: (connected, attention) =>
    `Connections: ${connected} connected, ${attention} needing attention. Open the detail.`,
  lightsAllGood: 'All connected',
  lightsAttention: (n) => `${n} to check`,
  lightsLoading: 'Reading connections…',
  lightsFailed: "I couldn't read the connections.",
  status: {
    connected: 'Connected',
    token_expired: 'Token expired',
    disconnected: 'Not connected',
  },
  reconnect: 'Reconnect',
  connect: 'Connect',
  noticeExpired: (platform) =>
    `The ${platform} connection expired: these figures are not updating.`,
  noticeDisconnected: (platform) => `${platform} is not connected: this module cannot read data.`,
  noticeExpiredShort: (platform) => `${platform}: connection expired`,
  noticeDisconnectedShort: (platform) => `${platform}: not connected`,
};

export function suggestCopy(locale: SuggestLocale): SuggestCopy {
  return locale === 'es' ? ES : EN;
}

export function useSuggestCopy(): SuggestCopy {
  return suggestCopy(useSuggestLocale());
}
