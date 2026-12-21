// Continuum Live catalog — views Jaina composes (stage 6, "Composición validada").
// Byte-identical in both contracts copies.
//
//   composed-view   a grid of approved pieces (KPI, chart form, table, comparison, text,
//                   annotation) Jaina composes for one question. It has NO read of its own: its
//                   data is the validated view (view/composed.ts), placed by Jaina's `compose_view`
//                   tool through `App/live/view/place.ts` with its envelope already built. The view
//                   rides in `spec.args.composedView`; the envelope is its narrative rendering, so
//                   the archetype is `narrative` until the composed renderer lands. A refresh finds
//                   no mapper and keeps the last good envelope.

import type { LiveCatalogEntry } from '../catalog';
import { LIVE_COMPOSED_VIEW_PARAM, LIVE_COMPOSED_VIEW_TYPE } from '../view/composed';

export const LIVE_COMPOSED_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: LIVE_COMPOSED_VIEW_TYPE,
    product: 'live',
    archetype: 'narrative',
    title: { es: 'Vista compuesta', en: 'Composed view' },
    question: {
      es: '¿Qué responde Jaina, con las piezas que eligió?',
      en: 'What does Jaina answer, with the pieces it picked?',
    },
    size: 'L',
    kind: 'read',
    source: { surface: 'rpc', endpoint: 'jaina.compose_view' },
    params: [LIVE_COMPOSED_VIEW_PARAM],
    keywords: ['vista', 'composición', 'view', 'composition'],
  },
];
