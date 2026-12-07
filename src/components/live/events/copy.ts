// The words the events surfaces say, in the two languages Live ships in. Everything the Backend
// writes (a mark's title, the lines of its detail, the replay's step titles) arrives already in the
// reader's language, because the request carries it; these are only the frame around it.

import type { LiveCountry, LiveReplayStepKind } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type EventsLocale = 'es' | 'en';

export function eventsLocaleOf(locale: string | null | undefined): EventsLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useEventsLocale(): EventsLocale {
  return eventsLocaleOf(useLocale());
}

type EventsCopy = {
  // The mark's detail
  detailAria: (label: string) => string;
  detailLoading: string;
  detailFailed: string;
  detailGone: string;
  retry: string;
  source: string;
  readFrom: string;
  noDetail: string;
  // The brand's dates
  datesTitle: string;
  countryLabel: string;
  countryNames: Record<LiveCountry, string>;
  countryNone: string;
  countryChoose: string;
  countryFromSetting: string;
  countryFromTimezone: (timezone: string) => string;
  countryUnset: string;
  countryLoading: string;
  countryFailed: string;
  countrySaved: (country: string) => string;
  ownDatesTitle: string;
  ownDatesWindow: string;
  ownDatesEmpty: string;
  addTitle: string;
  addDate: string;
  addName: string;
  addNamePlaceholder: string;
  addSubmit: string;
  adding: string;
  removeAria: (label: string) => string;
  upcomingTitle: (country: string) => string;
  upcomingEmpty: string;
  readOnly: string;
  errors: Record<string, string>;
  errorFallback: string;
  kind: Record<'quincena' | 'holiday' | 'commercial' | 'season' | 'custom', string>;
  // Session replay
  replayTitle: string;
  replayLoading: string;
  replayFailed: string;
  replayEmpty: string;
  replayStep: (n: number, total: number) => string;
  replayCanvas: string;
  replayCanvasEmpty: string;
  replayPlay: string;
  replayPause: string;
  replayPrevious: string;
  replayNext: string;
  replayScrubber: string;
  replaySteps: string;
  replayOpen: string;
  stepKind: Record<LiveReplayStepKind, string>;
};

const ES: EventsCopy = {
  detailAria: (label) => `Ver detalle: ${label}`,
  detailLoading: 'Leyendo el detalle…',
  detailFailed: 'No pude leer el detalle de esta marca.',
  detailGone: 'La fuente ya no tiene esta marca.',
  retry: 'Reintentar',
  source: 'Fuente',
  readFrom: 'Leído de',
  noDetail: 'Esta marca no trae más que su fecha y su fuente.',
  datesTitle: 'Fechas en los gráficos',
  countryLabel: 'País de la marca',
  countryNames: { MX: 'México', CO: 'Colombia', AR: 'Argentina' },
  countryNone: 'Sin país',
  countryChoose: 'Elige un país',
  countryFromSetting: 'Elegido por el equipo.',
  countryFromTimezone: (timezone) => `Tomado de la zona horaria de la marca (${timezone}).`,
  countryUnset:
    'La zona horaria de la marca no dice un país: elige uno para ver quincenas y feriados en los gráficos.',
  countryLoading: 'Leyendo el país…',
  countryFailed: 'No pude leer el país de la marca.',
  countrySaved: (country) => `Las fechas de ${country} se dibujan en los gráficos.`,
  ownDatesTitle: 'Fechas propias',
  ownDatesWindow: 'Los últimos 30 días y los próximos 60.',
  ownDatesEmpty: 'Aún no hay fechas propias en estos días.',
  addTitle: 'Agregar una fecha',
  addDate: 'Fecha',
  addName: 'Nombre',
  addNamePlaceholder: 'Ej. Venta de aniversario',
  addSubmit: 'Agregar fecha',
  adding: 'Agregando…',
  removeAria: (label) => `Quitar la fecha ${label}`,
  upcomingTitle: (country) => `Fechas de ${country} en estos días`,
  upcomingEmpty: 'Sin fechas del país en estos días.',
  readOnly: 'Tu rol puede ver estas fechas pero no cambiarlas.',
  errors: {
    event_exists: 'Esa fecha ya está marcada.',
    role_cannot_write: 'Tu rol no puede cambiar las fechas de la marca.',
    settings_not_deployed: 'Todavía no se puede guardar el país de la marca.',
    live_not_enabled: 'Live todavía no está activo para esta marca.',
    invalid_date: 'Esa no es una fecha válida.',
  },
  errorFallback: 'No pude guardar el cambio.',
  kind: {
    quincena: 'Quincena',
    holiday: 'Feriado',
    commercial: 'Comercial',
    season: 'Temporada',
    custom: 'Propia',
  },
  replayTitle: 'Repasar la sesión',
  replayLoading: 'Armando el repaso…',
  replayFailed: 'No pude leer el repaso de esta sesión.',
  replayEmpty: 'Esta sesión no dejó nada en el Canvas.',
  replayStep: (n, total) => `Paso ${n} de ${total}`,
  replayCanvas: 'Así estaba el Canvas',
  replayCanvasEmpty: 'Sin módulos todavía.',
  replayPlay: 'Reproducir',
  replayPause: 'Pausar',
  replayPrevious: 'Paso anterior',
  replayNext: 'Paso siguiente',
  replayScrubber: 'Moverse en la sesión',
  replaySteps: 'Todos los pasos',
  replayOpen: 'Abrir',
  stepKind: {
    module_placed: 'Módulo nuevo',
    module_updated: 'Módulo actualizado',
    module_removed: 'Módulo quitado',
    recipe_changed: 'Cambio de receta',
    recipe_undone: 'Cambio deshecho',
    action_proposed: 'Propuesta',
    action_decided: 'Decisión',
  },
};

const EN: EventsCopy = {
  detailAria: (label) => `See detail: ${label}`,
  detailLoading: 'Reading the detail…',
  detailFailed: 'Could not read this mark’s detail.',
  detailGone: 'The source no longer has this mark.',
  retry: 'Retry',
  source: 'Source',
  readFrom: 'Read from',
  noDetail: 'This mark carries only its date and its source.',
  datesTitle: 'Dates on the charts',
  countryLabel: 'Brand country',
  countryNames: { MX: 'Mexico', CO: 'Colombia', AR: 'Argentina' },
  countryNone: 'No country',
  countryChoose: 'Choose a country',
  countryFromSetting: 'Chosen by the team.',
  countryFromTimezone: (timezone) => `Read from the brand’s timezone (${timezone}).`,
  countryUnset:
    'The brand’s timezone does not name a country: choose one to see paydays and holidays on the charts.',
  countryLoading: 'Reading the country…',
  countryFailed: 'Could not read the brand’s country.',
  countrySaved: (country) => `${country}’s dates are drawn on the charts.`,
  ownDatesTitle: 'Own dates',
  ownDatesWindow: 'The last 30 days and the next 60.',
  ownDatesEmpty: 'No own dates in these days yet.',
  addTitle: 'Add a date',
  addDate: 'Date',
  addName: 'Name',
  addNamePlaceholder: 'E.g. Anniversary sale',
  addSubmit: 'Add date',
  adding: 'Adding…',
  removeAria: (label) => `Remove the date ${label}`,
  upcomingTitle: (country) => `${country} dates in these days`,
  upcomingEmpty: 'No country dates in these days.',
  readOnly: 'Your role can see these dates but not change them.',
  errors: {
    event_exists: 'That date is already marked.',
    role_cannot_write: 'Your role cannot change the brand’s dates.',
    settings_not_deployed: 'The brand’s country cannot be saved yet.',
    live_not_enabled: 'Live is not enabled for this brand yet.',
    invalid_date: 'That is not a valid date.',
  },
  errorFallback: 'Could not save the change.',
  kind: {
    quincena: 'Payday',
    holiday: 'Holiday',
    commercial: 'Commercial',
    season: 'Season',
    custom: 'Own',
  },
  replayTitle: 'Replay the session',
  replayLoading: 'Building the replay…',
  replayFailed: 'Could not read this session’s replay.',
  replayEmpty: 'This session left nothing on the Canvas.',
  replayStep: (n, total) => `Step ${n} of ${total}`,
  replayCanvas: 'The Canvas at this point',
  replayCanvasEmpty: 'No modules yet.',
  replayPlay: 'Play',
  replayPause: 'Pause',
  replayPrevious: 'Previous step',
  replayNext: 'Next step',
  replayScrubber: 'Move through the session',
  replaySteps: 'All steps',
  replayOpen: 'Open',
  stepKind: {
    module_placed: 'New module',
    module_updated: 'Module updated',
    module_removed: 'Module removed',
    recipe_changed: 'Recipe change',
    recipe_undone: 'Change undone',
    action_proposed: 'Proposal',
    action_decided: 'Decision',
  },
};

export const EVENTS_COPY: Record<EventsLocale, EventsCopy> = { es: ES, en: EN };

export function useEventsCopy(): EventsCopy {
  return EVENTS_COPY[useEventsLocale()];
}
