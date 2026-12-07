// What the agent is told when someone asks about a pointed-at part of a module: the selection as
// one line, the question, and — when the Backend could scope it — the statement that answers
// inside exactly that part, so the person never types the filter. Pure: the composer fetches the
// scope (askApi.scope) and passes it in; without one the line and the question go alone.

import type { LiveAskScope } from './api';
import type { AskLocale } from './copy';
import type { LiveAskEventDetail } from './selection';

const PARTS: Record<AskLocale, Record<'platform' | 'entity' | 'dates' | 'element', string>> = {
  es: {
    platform: 'la plataforma',
    entity: 'el elemento',
    dates: 'las fechas',
    element: 'el elemento señalado',
  },
  en: {
    platform: 'the platform',
    entity: 'the item',
    dates: 'the dates',
    element: 'the pointed-at element',
  },
};

/**
 * The scope lines alone (what Live already narrowed, where to place the answer, what no read can
 * filter by), for a composer that sends the question and the selection line itself.
 */
export function askScopeLines(
  selection: LiveAskEventDetail['selection'],
  scope: LiveAskScope,
  locale: AskLocale,
): string[] {
  const params = JSON.stringify(scope.scopedParams);
  const parts = PARTS[locale];
  const limits = scope.notNarrowed.map((part) => parts[part]).join(', ');
  const lines =
    locale === 'es'
      ? [
          `Alcance ya aplicado por Live (no lo pidas de nuevo): responde solo sobre lo señalado. Lectura: ${scope.suggestedType} ${params}.`,
          `Si la respuesta merece un módulo, colócalo junto al original (módulo ${selection.moduleId}) con esa misma lectura.`,
          limits ? `Ninguna lectura puede filtrar por ${limits}: dilo en vez de suponerlo.` : null,
        ]
      : [
          `Scope already applied by Live (do not ask for it again): answer only about what was pointed at. Read: ${scope.suggestedType} ${params}.`,
          `If the answer deserves a module, place it beside the original (module ${selection.moduleId}) with that same read.`,
          limits ? `No read can filter by ${limits}: say so instead of assuming it.` : null,
        ];
  return lines.filter((line): line is string => line !== null);
}

export function askPromptFor(
  detail: LiveAskEventDetail,
  scope: LiveAskScope | null,
  locale: AskLocale,
): string {
  if (!scope) return detail.text;
  return [detail.text, ...askScopeLines(detail.selection, scope, locale)].join('\n');
}
