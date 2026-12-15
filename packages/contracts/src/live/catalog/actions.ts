// Continuum Live — the approval queue on the canvas (owner decision 2026-12-14).
//
// "Recommended actions" lists every change an AI proposes for the brand (an Optimizer
// recommendation, a Scout rule, an organic post ready to publish, a change a chat or a Live form
// previewed): the inbox's pending Actions (public.live_actions), read through the same service the
// inbox and the MCP read. Nothing in it touches an account until a person approves it; an approved
// change leaves its receipt, with Undo, under the list. It sits on Now's shared base by default.

import { LIVE_ACTIONS_HTTP_PATHS } from '../actions';
import type { LiveCatalogEntry } from '../catalog';

export const LIVE_RECOMMENDED_ACTIONS_TYPE = 'actions-recommended';

export const LIVE_ACTIONS_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: LIVE_RECOMMENDED_ACTIONS_TYPE,
    product: 'live',
    archetype: 'feed',
    title: { es: 'Acciones recomendadas', en: 'Recommended actions' },
    question: {
      es: '¿Qué cambios recomienda la IA y cuáles apruebo?',
      en: 'Which changes does the AI recommend, and which do I approve?',
    },
    size: 'L',
    kind: 'read',
    source: { surface: 'http', endpoint: LIVE_ACTIONS_HTTP_PATHS.list },
    params: [],
  },
];
