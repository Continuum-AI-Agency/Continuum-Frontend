// Continuum Live catalog — V2 lane A: agency (F38 a session from a call).
// Mapper: Continuum-Backend/App/live/calls/mapper.ts.
//
// `call-question` is the module a question from a call falls back to when no catalog read answers
// it: the question, the exact words of the transcript it came from (its grounded span), who said it
// and when. Its data is the stored call itself (public.live_calls), never a figure. Questions a read
// can answer are placed as that read instead (App/live/calls/session.ts).

import type { LiveCatalogEntry } from '../catalog';
import { LIVE_HTTP_PATHS } from '../http';

export const LIVE_AGENCY_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: 'call-question',
    product: 'live',
    archetype: 'narrative',
    title: { es: 'Pregunta de la llamada', en: 'Question from the call' },
    question: {
      es: '¿Qué preguntó el cliente en la llamada?',
      en: 'What did the client ask on the call?',
    },
    size: 'M',
    kind: 'read',
    source: { surface: 'http', endpoint: LIVE_HTTP_PATHS.call },
    params: ['callId', 'index'],
  },
];
