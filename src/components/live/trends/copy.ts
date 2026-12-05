// The words the trend radar says, in the two languages Live ships in. Labels, descriptions and the
// cost sentence arrive from the Backend already in the reader's language; nothing here carries a
// number the Backend did not send.

import { useLocale } from 'next-intl';

export type TrendsLocale = 'es' | 'en';

export function trendsLocaleOf(locale: string | null | undefined): TrendsLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useTrendsLocale(): TrendsLocale {
  return trendsLocaleOf(useLocale());
}

type Copy = {
  button: string;
  buttonAria: string;
  title: string;
  description: string;
  growth: string;
  confidence: string;
  posts: (count: number) => string;
  growing: string;
  notMeasured: string;
  makeCreative: string;
  makeCreativeFor: (label: string) => string;
  open: string;
  signalsNote: string;
  reportNote: string;
  staleReport: (days: number) => string;
  more: (count: number) => string;
  dialogTitle: (label: string) => string;
  dialogDescription: string;
  platform: string;
  costHeading: string;
  costBlocked: string;
  send: string;
  sending: string;
  sentTitle: string;
  sentBody: string;
  openInbox: string;
  close: string;
  sendFailed: string;
  trendGone: string;
  readOnly: string;
  emptyTitle: string;
  loading: string;
  failed: string;
  notEnabled: string;
  retry: string;
  kinds: Record<'hashtag' | 'sound' | 'format' | 'search_keyword' | 'topic', string>;
};

const ES: Copy = {
  button: 'Tendencias',
  buttonAria: 'Abrir el radar de tendencias',
  title: 'Radar de tendencias',
  description:
    'Lo que crece en tu rubro: hashtags, sonidos y formatos con su crecimiento semanal, y los temas del informe semanal.',
  growth: 'Crecimiento semanal',
  confidence: 'Confianza',
  posts: (count) => `${count} publicaciones en la muestra`,
  growing: 'En crecimiento',
  notMeasured: 'Sin medir',
  makeCreative: 'Hazme un creativo de esto',
  makeCreativeFor: (label) => `Hazme un creativo de ${label}`,
  open: 'Abrir',
  signalsNote: 'Hashtags y sonidos',
  reportNote: 'Temas del informe semanal',
  staleReport: (days) => `El informe de temas tiene ${days} días.`,
  more: (count) => `${count} más fuera de esta lista`,
  dialogTitle: (label) => `Un creativo de ${label}`,
  dialogDescription:
    'Se prepara un borrador con un brief escrito desde esta tendencia. No se publica nada: queda en la bandeja hasta que alguien lo apruebe.',
  platform: 'Plataforma',
  costHeading: 'Costo',
  costBlocked: 'No se puede pedir todavía',
  send: 'Enviar a la bandeja',
  sending: 'Enviando…',
  sentTitle: 'Está en la bandeja',
  sentBody:
    'Espera tu aprobación. Hasta entonces no se crea el borrador ni se gasta ningún crédito.',
  openInbox: 'Abrir la bandeja',
  close: 'Cerrar',
  sendFailed: 'No se pudo enviar a la bandeja.',
  trendGone: 'Esa tendencia ya no está en el radar.',
  readOnly: 'Tu rol lee el radar; un operador o un admin pide el creativo.',
  emptyTitle: 'El radar está vacío',
  loading: 'Leyendo las tendencias…',
  failed: 'No se pudo leer el radar.',
  notEnabled: 'Live todavía no está habilitado para esta marca.',
  retry: 'Reintentar',
  kinds: {
    hashtag: 'Hashtag',
    sound: 'Sonido',
    format: 'Formato',
    search_keyword: 'Búsqueda',
    topic: 'Tema',
  },
};

const EN: Copy = {
  button: 'Trends',
  buttonAria: 'Open the trend radar',
  title: 'Trend radar',
  description:
    'What is growing in your niche: hashtags, sounds and formats with their weekly growth, and the topics of the weekly report.',
  growth: 'Weekly growth',
  confidence: 'Confidence',
  posts: (count) => `${count} posts in the sample`,
  growing: 'Growing',
  notMeasured: 'Not measured',
  makeCreative: 'Make me a creative of this',
  makeCreativeFor: (label) => `Make me a creative of ${label}`,
  open: 'Open',
  signalsNote: 'Hashtags and sounds',
  reportNote: 'Weekly report topics',
  staleReport: (days) => `The topics report is ${days} days old.`,
  more: (count) => `${count} more beyond this list`,
  dialogTitle: (label) => `A creative of ${label}`,
  dialogDescription:
    'A draft is prepared with a brief written from this trend. Nothing is published: it waits in the inbox until someone approves it.',
  platform: 'Platform',
  costHeading: 'Cost',
  costBlocked: 'It cannot be requested yet',
  send: 'Send to inbox',
  sending: 'Sending…',
  sentTitle: 'It is in the inbox',
  sentBody: 'It waits for your approval. Until then no draft is created and no credit is spent.',
  openInbox: 'Open the inbox',
  close: 'Close',
  sendFailed: 'It could not be sent to the inbox.',
  trendGone: 'That trend is no longer on the radar.',
  readOnly: 'Your role reads the radar; an operator or admin asks for the creative.',
  emptyTitle: 'The radar is empty',
  loading: 'Reading the trends…',
  failed: 'The radar could not be read.',
  notEnabled: 'Live is not enabled for this brand yet.',
  retry: 'Retry',
  kinds: {
    hashtag: 'Hashtag',
    sound: 'Sound',
    format: 'Format',
    search_keyword: 'Search',
    topic: 'Topic',
  },
};

export const TRENDS_COPY: Record<TrendsLocale, Copy> = { es: ES, en: EN };

export function useTrendsCopy(): Copy {
  return TRENDS_COPY[useTrendsLocale()];
}
