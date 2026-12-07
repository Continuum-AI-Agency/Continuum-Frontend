// The words the knowledge map says, in the two languages Live ships in. Card titles, item labels,
// sources and confirmation questions arrive from the Backend already in both languages.

import type { LiveKnowledgeStatus } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type KnowledgeLocale = 'es' | 'en';

export function knowledgeLocaleOf(locale: string | null | undefined): KnowledgeLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useKnowledgeLocale(): KnowledgeLocale {
  return knowledgeLocaleOf(useLocale());
}

type KnowledgeCopy = {
  title: string;
  /** The Context drawer's tab that holds the map. */
  tab: string;
  description: string;
  status: Record<LiveKnowledgeStatus, string>;
  source: string;
  asOf: (date: string) => string;
  expires: (date: string) => string;
  unknown: string;
  edit: string;
  editAria: (label: string) => string;
  save: string;
  saving: string;
  cancel: string;
  confirmYes: string;
  confirmChange: string;
  confirming: string;
  confirmTitle: string;
  automatic: string;
  recomputed: (count: number) => string;
  nothingRecomputed: string;
  unread: (sources: string) => string;
  reading: (sources: string) => string;
  loading: string;
  failed: string;
  retry: string;
  notEnabled: string;
  saveFailed: string;
  emptyCard: string;
};

const ES: KnowledgeCopy = {
  title: 'Lo que sabe Continuum',
  tab: 'Lo que sabe',
  description:
    'Cada dato con su fuente y su fecha. Corrige lo que no esté bien: los módulos que lo usan se recalculan.',
  status: { fresh: 'Al día', expiring: 'Por vencer', stale: 'Por confirmar', missing: 'Falta' },
  source: 'Fuente',
  asOf: (date) => `al ${date}`,
  expires: (date) => `vence el ${date}`,
  unknown: 'Continuum todavía no lo sabe.',
  edit: 'Editar',
  editAria: (label) => `Editar ${label}`,
  save: 'Guardar',
  saving: 'Guardando…',
  cancel: 'Cancelar',
  confirmYes: 'Sí, sigue así',
  confirmChange: 'Cambió',
  confirming: 'Confirmando…',
  confirmTitle: 'Este dato es viejo',
  automatic: 'Se lee solo de las plataformas',
  recomputed: (count) =>
    count === 1
      ? 'Guardado. 1 módulo se recalculó.'
      : `Guardado. ${count} módulos se recalcularon.`,
  nothingRecomputed: 'Guardado. Ningún módulo en pantalla usa este dato.',
  unread: (sources) => `No se pudo leer: ${sources}.`,
  reading: (sources) => `Todavía leyendo: ${sources}…`,
  loading: 'Leyendo lo que sabe Continuum…',
  failed: 'No se pudo leer el mapa de conocimiento.',
  retry: 'Reintentar',
  notEnabled: 'Live todavía no está activo para esta marca.',
  saveFailed: 'No se pudo guardar. Inténtalo de nuevo.',
  emptyCard: 'Nada todavía.',
};

const EN: KnowledgeCopy = {
  title: 'What Continuum knows',
  tab: 'What it knows',
  description:
    'Every fact with its source and date. Correct what is wrong: the modules that use it recompute.',
  status: { fresh: 'Up to date', expiring: 'Expiring', stale: 'To confirm', missing: 'Missing' },
  source: 'Source',
  asOf: (date) => `as of ${date}`,
  expires: (date) => `expires ${date}`,
  unknown: 'Continuum does not know this yet.',
  edit: 'Edit',
  editAria: (label) => `Edit ${label}`,
  save: 'Save',
  saving: 'Saving…',
  cancel: 'Cancel',
  confirmYes: 'Yes, still true',
  confirmChange: 'It changed',
  confirming: 'Confirming…',
  confirmTitle: 'This is old',
  automatic: 'Read from the platforms automatically',
  recomputed: (count) =>
    count === 1 ? 'Saved. 1 module recomputed.' : `Saved. ${count} modules recomputed.`,
  nothingRecomputed: 'Saved. No module on screen uses this.',
  unread: (sources) => `Could not read: ${sources}.`,
  reading: (sources) => `Still reading: ${sources}…`,
  loading: 'Reading what Continuum knows…',
  failed: 'The knowledge map could not be read.',
  retry: 'Retry',
  notEnabled: 'Live is not enabled for this brand yet.',
  saveFailed: 'Could not save. Try again.',
  emptyCard: 'Nothing yet.',
};

export function knowledgeCopy(locale: KnowledgeLocale): KnowledgeCopy {
  return locale === 'es' ? ES : EN;
}

export function useKnowledgeCopy(): KnowledgeCopy {
  return knowledgeCopy(useKnowledgeLocale());
}

/** The names the V2 suggestion cases go by (the integrator adds them to suggest/copy.ts). */
export const CONTEXT_SUGGESTION_CASE_LABEL = {
  es: {
    distorted_range: 'Rango distorsionado',
    small_sample: 'Muestra chica',
    missing_connection: 'Falta una conexión',
  },
  en: {
    distorted_range: 'Distorted range',
    small_sample: 'Small sample',
    missing_connection: 'Missing connection',
  },
} as const;
