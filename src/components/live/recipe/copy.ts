// The words the Recipe bar, the undo notice and the template dialog say, in the two languages Live
// ships in. Everything the Backend writes (the question, chip labels, chat lines) arrives in both.

import type { LiveLocalized } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type RecipeLocale = 'es' | 'en';

export function recipeLocaleOf(locale: string | null | undefined): RecipeLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useRecipeLocale(): RecipeLocale {
  return recipeLocaleOf(useLocale());
}

export const say = (text: LiveLocalized, locale: RecipeLocale): string => text[locale];

type RecipeCopy = {
  recipe: string;
  editQuestion: string;
  questionLabel: string;
  questionSave: string;
  questionCancel: string;
  sentToAgent: string;
  chipAria: (label: string, current: string) => string;
  alternatives: string;
  current: string;
  undo: string;
  changed: (what: string) => string;
  failed: string;
  readOnly: string;
  lockedCanvas: string;
  templateOpen: string;
  templateTitle: string;
  templateDescription: string;
  templateTarget: string;
  templateNoTargets: string;
  templateName: string;
  templateSubmit: string;
  templateWorking: string;
  templateDone: (count: number, brand: string) => string;
  templateFlagged: string;
  templateMapped: string;
  templateClose: string;
  templateFailed: string;
};

export const RECIPE_COPY: Record<RecipeLocale, RecipeCopy> = {
  es: {
    recipe: 'Receta',
    editQuestion: 'Editar la pregunta',
    questionLabel: 'Pregunta del módulo',
    questionSave: 'Rehacer',
    questionCancel: 'Cancelar',
    sentToAgent: 'Se lo pedí al agente en el chat.',
    chipAria: (label, current) => `${label}: ${current}. Cambiar`,
    alternatives: 'Alternativas',
    current: 'Actual',
    undo: 'Deshacer',
    changed: (what) => what,
    failed: 'No se pudo cambiar el módulo.',
    readOnly: 'Este módulo no se puede cambiar desde la receta.',
    lockedCanvas: 'El lienzo está bloqueado: su receta no cambia.',
    templateOpen: 'Usar como plantilla',
    templateTitle: 'Usar como plantilla',
    templateDescription:
      'Duplica este lienzo en otra marca. Cada módulo conserva su receta; las cuentas se cambian por las equivalentes y lo que no se pueda mapear queda marcado para que lo resuelvas.',
    templateTarget: 'Marca destino',
    templateNoTargets: 'No tienes otra marca con Live activo.',
    templateName: 'Nombre del lienzo',
    templateSubmit: 'Duplicar',
    templateWorking: 'Duplicando…',
    templateDone: (count, brand) => `${count} módulos duplicados en ${brand}.`,
    templateFlagged: 'Por resolver',
    templateMapped: 'Listo',
    templateClose: 'Cerrar',
    templateFailed: 'No se pudo duplicar el lienzo.',
  },
  en: {
    recipe: 'Recipe',
    editQuestion: 'Edit the question',
    questionLabel: 'Module question',
    questionSave: 'Rebuild',
    questionCancel: 'Cancel',
    sentToAgent: 'I asked the agent in the chat.',
    chipAria: (label, current) => `${label}: ${current}. Change`,
    alternatives: 'Alternatives',
    current: 'Current',
    undo: 'Undo',
    changed: (what) => what,
    failed: 'The module could not be changed.',
    readOnly: 'This module cannot be changed from its recipe.',
    lockedCanvas: 'The canvas is locked: its recipe does not change.',
    templateOpen: 'Use as template',
    templateTitle: 'Use as template',
    templateDescription:
      'Duplicates this canvas into another brand. Every module keeps its recipe; accounts are swapped for the equivalent ones and anything that cannot be mapped is flagged for you to resolve.',
    templateTarget: 'Target brand',
    templateNoTargets: 'You have no other brand with Live enabled.',
    templateName: 'Canvas name',
    templateSubmit: 'Duplicate',
    templateWorking: 'Duplicating…',
    templateDone: (count, brand) => `${count} modules duplicated into ${brand}.`,
    templateFlagged: 'To resolve',
    templateMapped: 'Ready',
    templateClose: 'Close',
    templateFailed: 'The canvas could not be duplicated.',
  },
};

export function useRecipeCopy(): RecipeCopy {
  return RECIPE_COPY[useRecipeLocale()];
}
