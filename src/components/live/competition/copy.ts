// The words the competition wall says, in the two languages Live ships in. Names, counts and
// labels of tags arrive from the Backend already in the reader's language; nothing here carries a
// number.

import { useLocale } from 'next-intl';

export type CompetitionLocale = 'es' | 'en';

export function competitionLocaleOf(locale: string | null | undefined): CompetitionLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useCompetitionLocale(): CompetitionLocale {
  return competitionLocaleOf(useLocale());
}

type Copy = {
  button: string;
  buttonAria: (fresh: number) => string;
  title: string;
  description: string;
  competitorsColumn: string;
  competitorsColumnHint: (winnerDays: number) => string;
  ownColumn: string;
  ownColumnHint: string;
  filterCompetitor: string;
  filterFormat: string;
  filterAngle: string;
  all: string;
  clearFilters: string;
  showing: (shown: number, matching: number, total: number) => string;
  days: (days: number) => string;
  daysObserved: string;
  probableWinner: string;
  probableWinnerHint: (winnerDays: number) => string;
  isNew: string;
  openAdLibrary: string;
  /** Sends the ad to the Live chat as a reference (the keyboard path of dragging it there). */
  askJaina: string;
  askJainaHint: string;
  open: string;
  noPreview: string;
  noCopy: string;
  newBanner: (count: number, competitors: number, windowDays: number) => string;
  newBannerBy: string;
  quietWeek: (windowDays: number) => string;
  partial: (pending: number) => string;
  emptyTitle: string;
  emptyBody: string;
  track: string;
  notTaggedTitle: string;
  notTaggedBody: string;
  noMatchTitle: string;
  noMatchBody: string;
  noOwn: string;
  spendOrder: string;
  loading: string;
  failed: string;
  notEnabled: string;
  retry: string;
};

const ES: Copy = {
  button: 'Competencia',
  buttonAria: (fresh) =>
    fresh > 0
      ? `Abrir la pared de la competencia, ${fresh} anuncios nuevos`
      : 'Abrir la pared de la competencia',
  title: 'Pared de la competencia',
  description:
    'Los anuncios que la competencia tiene activos, del que lleva más tiempo al más nuevo, junto a los tuyos.',
  competitorsColumn: 'Competencia',
  competitorsColumnHint: (winnerDays) =>
    `Por días activos desde el inicio de entrega que reporta Meta. ${winnerDays}+ días: probable ganador.`,
  ownColumn: 'Tu marca',
  ownColumnHint: 'Tus anuncios activos, por gasto de los últimos 30 días.',
  filterCompetitor: 'Competidor',
  filterFormat: 'Formato',
  filterAngle: 'Ángulo',
  all: 'Todos',
  clearFilters: 'Quitar filtros',
  showing: (shown, matching, total) =>
    shown < matching
      ? `${shown} de ${matching} anuncios activos (${total} en total)`
      : `${matching} de ${total} anuncios activos`,
  days: (days) => `${days} ${days === 1 ? 'día' : 'días'}`,
  daysObserved: 'visto por Continuum',
  probableWinner: 'Probable ganador',
  probableWinnerHint: (winnerDays) =>
    `Lleva ${winnerDays}+ días activo: un anunciante sigue pagando por lo que funciona.`,
  isNew: 'Nuevo',
  openAdLibrary: 'Ver en la Biblioteca de anuncios',
  askJaina: 'Preguntar a Jaina',
  askJainaHint: 'Arrastrá el anuncio al chat, o usá este botón, para preguntar sobre él',
  open: 'Abrir',
  noPreview: 'Sin vista previa',
  noCopy: 'Sin texto',
  newBanner: (count, competitors, windowDays) =>
    `${count} anuncios nuevos de ${competitors} ${competitors === 1 ? 'competidor' : 'competidores'} en los últimos ${windowDays} días`,
  newBannerBy: 'Lanzamientos',
  quietWeek: (windowDays) => `Ningún competidor lanzó anuncios en los últimos ${windowDays} días.`,
  partial: (pending) => `Parcial: ${pending} anuncios siguen en análisis.`,
  emptyTitle: 'Todavía no sigues a ningún competidor',
  emptyBody:
    'Cuando sigas a uno, aquí verás qué anuncios mantiene activos y cuáles lleva más tiempo pagando.',
  track: 'Seguir un competidor',
  notTaggedTitle: 'Sin anuncios activos para mostrar',
  notTaggedBody:
    'Los competidores que sigues todavía no tienen anuncios activos guardados, o se están analizando.',
  noMatchTitle: 'Ningún anuncio cumple el filtro',
  noMatchBody: 'Prueba con otro competidor, formato o ángulo.',
  noOwn: 'Ningún anuncio tuyo activo con gasto en los últimos 30 días cumple el filtro.',
  spendOrder: 'por gasto',
  loading: 'Leyendo la competencia…',
  failed: 'No se pudo leer la competencia.',
  notEnabled: 'Live todavía no está activo para esta marca.',
  retry: 'Reintentar',
};

const EN: Copy = {
  button: 'Competition',
  buttonAria: (fresh) =>
    fresh > 0 ? `Open the competitor wall, ${fresh} new ads` : 'Open the competitor wall',
  title: 'Competitor wall',
  description: 'The ads your competitors have live, longest-running first, next to your own.',
  competitorsColumn: 'Competition',
  competitorsColumnHint: (winnerDays) =>
    `By days running since the delivery start Meta reports. ${winnerDays}+ days: probable winner.`,
  ownColumn: 'Your brand',
  ownColumnHint: 'Your active ads, by spend over the last 30 days.',
  filterCompetitor: 'Competitor',
  filterFormat: 'Format',
  filterAngle: 'Angle',
  all: 'All',
  clearFilters: 'Clear filters',
  showing: (shown, matching, total) =>
    shown < matching
      ? `${shown} of ${matching} active ads (${total} in all)`
      : `${matching} of ${total} active ads`,
  days: (days) => `${days} ${days === 1 ? 'day' : 'days'}`,
  daysObserved: 'seen by Continuum',
  probableWinner: 'Probable winner',
  probableWinnerHint: (winnerDays) =>
    `Running ${winnerDays}+ days: an advertiser keeps paying for what works.`,
  isNew: 'New',
  openAdLibrary: 'Open in Ad Library',
  askJaina: 'Ask Jaina',
  askJainaHint: 'Drag the ad into the chat, or use this button, to ask about it',
  open: 'Open',
  noPreview: 'No preview',
  noCopy: 'No copy',
  newBanner: (count, competitors, windowDays) =>
    `${count} new ads from ${competitors} ${competitors === 1 ? 'competitor' : 'competitors'} in the last ${windowDays} days`,
  newBannerBy: 'Launches',
  quietWeek: (windowDays) => `No competitor launched ads in the last ${windowDays} days.`,
  partial: (pending) => `Partial: ${pending} ads are still being analysed.`,
  emptyTitle: 'You are not tracking a competitor yet',
  emptyBody:
    'Once you track one, you will see which ads it keeps live and which it has paid for the longest.',
  track: 'Track a competitor',
  notTaggedTitle: 'No active ads to show',
  notTaggedBody:
    'The competitors you track have no active ads stored yet, or they are still being analysed.',
  noMatchTitle: 'No ad matches the filter',
  noMatchBody: 'Try another competitor, format or angle.',
  noOwn: 'None of your active ads with spend in the last 30 days matches the filter.',
  spendOrder: 'by spend',
  loading: 'Reading the competition…',
  failed: 'The competition could not be read.',
  notEnabled: 'Live is not enabled for this brand yet.',
  retry: 'Retry',
};

export const COMPETITION_COPY: Record<CompetitionLocale, Copy> = { es: ES, en: EN };

export function useCompetitionCopy(): Copy {
  return COMPETITION_COPY[useCompetitionLocale()];
}
