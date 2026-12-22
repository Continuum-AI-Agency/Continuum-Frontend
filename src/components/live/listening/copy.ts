// The words the live-listening feed says, in the two languages Live ships in. Authors, texts,
// keywords and the reasons a source has nothing arrive from the Backend as they are; nothing here
// carries a number.

import { useLocale } from 'next-intl';

export type ListeningLocale = 'es' | 'en';

export function listeningLocaleOf(locale: string | null | undefined): ListeningLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useListeningLocale(): ListeningLocale {
  return listeningLocaleOf(useLocale());
}

type Copy = {
  button: string;
  buttonAria: (negative: number) => string;
  title: string;
  description: string;
  all: string;
  positive: string;
  neutral: string;
  negative: string;
  unscored: string;
  sentimentFilter: string;
  scopeFilter: string;
  scopeAll: string;
  scopeBrand: string;
  scopeCompetitor: string;
  scopeCustom: string;
  someone: string;
  showing: (shown: number, matching: number) => string;
  updated: string;
  open: string;
  reply: string;
  replyLabel: string;
  replyPlaceholder: string;
  replyHint: string;
  propose: string;
  proposing: string;
  cancel: string;
  proposed: string;
  proposedBody: string;
  replyFailed: string;
  sourceListening: string;
  sourceInbox: string;
  sourceUnavailable: string;
  sourceEmpty: string;
  emptyTitle: string;
  emptyBody: string;
  noMatchTitle: string;
  noMatchBody: string;
  clearFilters: string;
  loading: string;
  failed: string;
  notEnabled: string;
  retry: string;
  platforms: Record<string, string>;
};

const PLATFORMS: Record<string, string> = {
  web: 'Web',
  news: 'News',
  reddit: 'Reddit',
  hackernews: 'Hacker News',
  youtube: 'YouTube',
  instagram: 'Instagram',
  bluesky: 'Bluesky',
  x: 'X',
};

const ES: Copy = {
  button: 'Escucha',
  buttonAria: (negative) =>
    negative > 0
      ? `Abrir la escucha en vivo, ${negative} menciones negativas`
      : 'Abrir la escucha en vivo',
  title: 'Escucha en vivo',
  description:
    'Lo que se dice de tu marca y de la competencia, lo más nuevo primero, con el color de su sentimiento. Una respuesta se propone y la apruebas en la bandeja.',
  all: 'Todo',
  positive: 'Positivo',
  neutral: 'Neutral',
  negative: 'Negativo',
  unscored: 'Sin puntuar',
  sentimentFilter: 'Filtrar por sentimiento',
  scopeFilter: 'De quién se habla',
  scopeAll: 'Marca y competencia',
  scopeBrand: 'Marca',
  scopeCompetitor: 'Competencia',
  scopeCustom: 'Palabras clave',
  someone: 'Alguien',
  showing: (shown, matching) =>
    shown < matching ? `${shown} de ${matching} menciones` : `${matching} menciones`,
  updated: 'Actualizado',
  open: 'Abrir',
  reply: 'Responder',
  replyLabel: 'Tu respuesta',
  replyPlaceholder: 'Escribe la respuesta que propones…',
  replyHint: 'No se envía: queda en la bandeja hasta que alguien la apruebe.',
  propose: 'Proponer respuesta',
  proposing: 'Proponiendo…',
  cancel: 'Cancelar',
  proposed: 'Respuesta propuesta',
  proposedBody: 'Está en la bandeja de cambios pendientes. Se envía a Instagram al aprobarla.',
  replyFailed: 'No se pudo proponer la respuesta.',
  sourceListening: 'Menciones guardadas',
  sourceInbox: 'Bandeja de Instagram',
  sourceUnavailable: 'No disponible',
  sourceEmpty: 'Sin elementos',
  emptyTitle: 'Todavía no hay nada que escuchar',
  emptyBody: 'Cuando haya menciones o comentarios aparecerán aquí. Estas son las fuentes:',
  noMatchTitle: 'Nada coincide con esos filtros',
  noMatchBody: 'Cambia el sentimiento o a quién se escucha para ver más.',
  clearFilters: 'Quitar filtros',
  loading: 'Cargando la escucha',
  failed: 'No se pudo leer la escucha.',
  notEnabled: 'Live todavía no está activo para esta marca.',
  retry: 'Reintentar',
  platforms: { ...PLATFORMS, news: 'Noticias' },
};

const EN: Copy = {
  button: 'Listening',
  buttonAria: (negative) =>
    negative > 0 ? `Open live listening, ${negative} negative mentions` : 'Open live listening',
  title: 'Live listening',
  description:
    'What is being said about your brand and the competition, newest first, coloured by sentiment. A reply is proposed and you approve it in the inbox.',
  all: 'All',
  positive: 'Positive',
  neutral: 'Neutral',
  negative: 'Negative',
  unscored: 'Unscored',
  sentimentFilter: 'Filter by sentiment',
  scopeFilter: 'Who is being talked about',
  scopeAll: 'Brand and competition',
  scopeBrand: 'Brand',
  scopeCompetitor: 'Competition',
  scopeCustom: 'Keywords',
  someone: 'Someone',
  showing: (shown, matching) =>
    shown < matching ? `${shown} of ${matching} mentions` : `${matching} mentions`,
  updated: 'Updated',
  open: 'Open',
  reply: 'Reply',
  replyLabel: 'Your reply',
  replyPlaceholder: 'Write the reply you propose…',
  replyHint: 'It is not sent: it waits in the inbox until someone approves it.',
  propose: 'Propose reply',
  proposing: 'Proposing…',
  cancel: 'Cancel',
  proposed: 'Reply proposed',
  proposedBody: 'It is in the pending changes inbox. It goes out on Instagram when approved.',
  replyFailed: 'The reply could not be proposed.',
  sourceListening: 'Stored mentions',
  sourceInbox: 'Instagram inbox',
  sourceUnavailable: 'Unavailable',
  sourceEmpty: 'No items',
  emptyTitle: 'Nothing to listen to yet',
  emptyBody: 'Mentions and comments will show up here. These are the sources:',
  noMatchTitle: 'Nothing matches those filters',
  noMatchBody: 'Change the sentiment or whom you listen to see more.',
  clearFilters: 'Clear filters',
  loading: 'Loading the listening feed',
  failed: 'The listening feed could not be read.',
  notEnabled: 'Live is not enabled for this brand yet.',
  retry: 'Retry',
  platforms: PLATFORMS,
};

export const LISTENING_COPY: Record<ListeningLocale, Copy> = { es: ES, en: EN };

export function useListeningCopy(): Copy {
  return LISTENING_COPY[useListeningLocale()];
}
