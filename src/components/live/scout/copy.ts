// The words Scout says on the Now canvas and on a module, Spanish first. Figures, names and the
// "why it matters" sentence arrive from the Backend in the reader's language; nothing here carries
// a number. Metric, window and level names come from the Scout overlay's own copy.

import type { ScoutWatchChannel } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type ScoutLocale = 'es' | 'en';

export const scoutLocaleOf = (locale: string | null | undefined): ScoutLocale =>
  locale?.toLowerCase().startsWith('es') ? 'es' : 'en';

export type ScoutCopy = {
  overnightTitle: string;
  overnightSince: (when: string) => string;
  overnightEmpty: string;
  overnightUnread: string;
  before: string;
  after: string;
  change: string;
  threshold: string;
  why: string;
  window: string;
  watchItem: string;
  watchTitle: string;
  watchHint: string;
  watching: string;
  watchingDetail: (sentence: string) => string;
  stopWatching: string;
  stopping: string;
  fieldScope: string;
  fieldScopeNone: string;
  fieldWhen: string;
  whenUp: string;
  whenDown: string;
  whenAbove: string;
  whenBelow: string;
  fieldThresholdPct: string;
  fieldThreshold: string;
  fieldChannels: string;
  channel: Record<ScoutWatchChannel, string>;
  cancel: string;
  create: string;
  creating: string;
  failed: string;
};

const ES: ScoutCopy = {
  overnightTitle: 'Qué cambió anoche',
  overnightSince: (when) => `Lo que Scout encontró desde ${when}`,
  overnightEmpty: 'Scout no encontró cambios importantes anoche.',
  overnightUnread: 'No se pudo leer lo que Scout encontró. Vuelve a intentarlo en un rato.',
  before: 'Antes',
  after: 'Ahora',
  change: 'Cambio',
  threshold: 'Umbral',
  why: 'Por qué importa',
  window: 'Ventana',
  watchItem: 'Avisame si esto cambia',
  watchTitle: 'Avisame si esto cambia',
  watchHint: 'Scout vigila la métrica y te avisa. No cambia nada por su cuenta.',
  watching: 'Scout vigila esto',
  watchingDetail: (sentence) => `Scout vigila: ${sentence}`,
  stopWatching: 'Dejar de vigilar',
  stopping: 'Quitando…',
  fieldScope: 'Qué vigila',
  fieldScopeNone: 'Elige una cuenta o campaña',
  fieldWhen: 'Avisame cuando',
  whenUp: 'suba más de',
  whenDown: 'baje más de',
  whenAbove: 'supere',
  whenBelow: 'baje de',
  fieldThresholdPct: 'Umbral (%)',
  fieldThreshold: 'Umbral',
  fieldChannels: 'Por dónde',
  channel: { live: 'Live', email: 'Email', slack: 'Slack' },
  cancel: 'Cancelar',
  create: 'Crear aviso',
  creating: 'Creando…',
  failed: 'No se pudo crear el aviso.',
};

const EN: ScoutCopy = {
  overnightTitle: 'What changed overnight',
  overnightSince: (when) => `What Scout found since ${when}`,
  overnightEmpty: 'Scout found no important changes overnight.',
  overnightUnread: 'Could not read what Scout found. Try again in a moment.',
  before: 'Before',
  after: 'Now',
  change: 'Change',
  threshold: 'Threshold',
  why: 'Why it matters',
  window: 'Window',
  watchItem: 'Alert me if this changes',
  watchTitle: 'Alert me if this changes',
  watchHint: 'Scout watches the metric and tells you. It never changes anything on its own.',
  watching: 'Scout is watching this',
  watchingDetail: (sentence) => `Scout watches: ${sentence}`,
  stopWatching: 'Stop watching',
  stopping: 'Removing…',
  fieldScope: 'What it watches',
  fieldScopeNone: 'Pick an account or campaign',
  fieldWhen: 'Alert me when it',
  whenUp: 'rises more than',
  whenDown: 'falls more than',
  whenAbove: 'goes over',
  whenBelow: 'goes under',
  fieldThresholdPct: 'Threshold (%)',
  fieldThreshold: 'Threshold',
  fieldChannels: 'Where',
  channel: { live: 'Live', email: 'Email', slack: 'Slack' },
  cancel: 'Cancel',
  create: 'Create alert',
  creating: 'Creating…',
  failed: 'Could not create the alert.',
};

export const scoutCopyFor = (locale: ScoutLocale): ScoutCopy => (locale === 'es' ? ES : EN);

export function useScoutLocale(): ScoutLocale {
  return scoutLocaleOf(useLocale());
}

export function useScoutCopy(): ScoutCopy {
  return scoutCopyFor(useScoutLocale());
}
