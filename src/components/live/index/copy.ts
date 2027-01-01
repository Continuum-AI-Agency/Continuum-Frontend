// The words a tab's index says around the parts' own names, in the two languages Live ships in.
// The parts and sections are named by the page itself (module titles, the section titles the
// canvas drew, Ejecutar's own headings); these are only the index's chrome.

import { useLocale } from 'next-intl';

export type IndexLocale = 'es' | 'en';

export const indexLocaleOf = (locale: string | null | undefined): IndexLocale =>
  locale?.toLowerCase().startsWith('es') ? 'es' : 'en';

const ES = {
  parts: (n: number) => (n === 1 ? '1 parte' : `${n} partes`),
  questions: (n: number) => (n === 1 ? '1 pregunta' : `${n} preguntas`),
  here: 'aquí',
  loading: 'leyendo',
  failed: 'no pude leer',
  empty: 'faltan datos',
  decide: (n: number) => `${n} por decidir`,
  more: (n: number) => `Ver las ${n} preguntas`,
  move: 'moverte',
  go: 'ir',
  goOrOpen: 'ir o abrir',
  close: 'cerrar',
  readingTab: 'Leyendo esta pestaña…',
  emptyTab: 'Esta pestaña todavía no tiene partes.',
  menuLabel: (tab: string) => `Partes de ${tab}`,
  tabs: 'Pestañas',
  inTab: (tab: string) => `En ${tab}`,
  goToSection: (section: string) => `Ir a ${section}`,
  executeHero: 'La semana en una frase',
  executeEmpty: {
    acciones: 'nada aún',
    plan: 'nada esta semana',
    falta: 'nada pendiente',
    lanzamientos: 'nada listo',
    funciono: 'nada medido',
  },
};

export type IndexCopy = typeof ES;

const EN: IndexCopy = {
  parts: (n) => (n === 1 ? '1 part' : `${n} parts`),
  questions: (n) => (n === 1 ? '1 question' : `${n} questions`),
  here: 'here',
  loading: 'reading',
  failed: "couldn't read",
  empty: 'missing data',
  decide: (n) => `${n} to decide`,
  more: (n) => `See all ${n} questions`,
  move: 'move',
  go: 'go',
  goOrOpen: 'go or open',
  close: 'close',
  readingTab: 'Reading this tab…',
  emptyTab: 'This tab has no parts yet.',
  menuLabel: (tab) => `Parts of ${tab}`,
  tabs: 'Tabs',
  inTab: (tab) => `In ${tab}`,
  goToSection: (section) => `Go to ${section}`,
  executeHero: 'The week in one sentence',
  executeEmpty: {
    acciones: 'nothing yet',
    plan: 'nothing this week',
    falta: 'nothing pending',
    lanzamientos: 'nothing ready',
    funciono: 'nothing measured',
  },
};

export const indexCopyFor = (locale: IndexLocale): IndexCopy => (locale === 'es' ? ES : EN);

export function useIndexCopy(): IndexCopy {
  return indexCopyFor(indexLocaleOf(useLocale()));
}

/**
 * The opening row's name, in the opening's own language (it is written in the brand's): the
 * conclusion, and "qué haría" when it carries a decision, as the opening itself reads.
 */
export function openingLabel(locale: IndexLocale, withDecision: boolean): string {
  if (locale === 'es') return withDecision ? 'Conclusión y qué haría' : 'Conclusión';
  return withDecision ? 'Conclusion and what I would do' : 'Conclusion';
}
