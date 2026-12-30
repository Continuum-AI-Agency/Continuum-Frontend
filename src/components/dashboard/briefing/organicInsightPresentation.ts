import type { OrganicComputedInsight } from '@/lib/organic/organic-insights.types';

export function isZeroDataInsightSet(insights: readonly OrganicComputedInsight[]): boolean {
  return (
    insights.length > 1 &&
    insights.every((insight) => (insight.value ?? 0) === 0 && (insight.delta ?? 0) === 0)
  );
}

/** What the list says before an account has published anything: in the page's language, which
 *  on the old Inicio is the brand's (2026-12-30: a Spanish brand read it in English). */
export function zeroDataInsightCopy(locale: string): { text: string; detail: string } {
  return locale.startsWith('es')
    ? {
        text: 'Publica tu primer contenido para ver qué funciona.',
        detail:
          'Continuum mostrará alcance, interacción y patrones de contenido conforme lleguen los datos.',
      }
    : {
        text: 'Publish your first posts to unlock performance insights.',
        detail: 'Continuum will surface reach, engagement, and content patterns as data arrives.',
      };
}
