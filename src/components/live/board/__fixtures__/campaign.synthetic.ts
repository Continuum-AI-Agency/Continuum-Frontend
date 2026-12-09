// A SYNTHETIC campaign board (shape fixture): invented names, no brand and no real figure. The
// Frontend repo is public, so nothing recorded from a client belongs here; the Backend bench
// (live:v3:board:bench) proves the real reads, this proves what the board does with the shape they
// return.

import type { BoardData, LiveModule } from '@continuum/contracts';

export const SYNTHETIC_BRAND_ID = '00000000-0000-4000-8000-0000000000a1';
export const SYNTHETIC_MODULE_ID = '00000000-0000-4000-8000-0000000000b1';
export const SYNTHETIC_GOAL_ID = 'goal-synthetic-1';

export const CARD = {
  charter: 'artifact-charter',
  strategy: 'artifact-strategy',
  inReview: 'artifact-in-review',
  budget: 'artifact-budget',
  request: 'request-1',
  launch: `launch:${SYNTHETIC_GOAL_ID}`,
} as const;

export function syntheticBoard(): BoardData {
  return {
    columns: [
      {
        key: 'brief',
        label: 'Brief',
        cards: [
          {
            id: CARD.charter,
            title: 'Documento de ejemplo: carta de la campaña',
            badge: { label: 'Aceptado', tone: 'good' },
            tone: 'good',
            owner: 'Persona A',
            figures: [{ label: 'Secciones', value: 4, unit: 'count' }],
            entity: { level: 'goal_artifact', id: CARD.charter, name: 'Carta' },
          },
          {
            id: CARD.strategy,
            title: 'Documento de ejemplo: estrategia',
            badge: { label: 'En redacción', tone: 'info' },
            tone: 'info',
            figures: [{ label: 'Secciones', value: 1, unit: 'count' }],
            entity: { level: 'goal_artifact', id: CARD.strategy, name: 'Estrategia' },
          },
        ],
      },
      { key: 'pieces', label: 'Piezas', cards: [] },
      {
        key: 'approvals',
        label: 'Aprobaciones',
        tone: 'warning',
        cards: [
          {
            id: CARD.inReview,
            title: 'Documento de ejemplo: plan creativo',
            badge: { label: 'En revisión', tone: 'warning' },
            tone: 'warning',
            entity: { level: 'goal_artifact', id: CARD.inReview, name: 'Plan creativo' },
          },
          {
            id: CARD.request,
            title: '¿Qué oferta encabeza el lanzamiento?',
            badge: { label: 'Aprobación', tone: 'warning' },
            tone: 'warning',
            owner: 'Persona A',
            due: '2099-01-10T00:00:00.000Z',
            entity: { level: 'goal_request', id: CARD.request, name: 'Solicitud' },
          },
        ],
      },
      {
        key: 'launch',
        label: 'Lanzamiento',
        cards: [
          {
            id: CARD.budget,
            title: 'Documento de ejemplo: presupuesto',
            badge: { label: 'En redacción', tone: 'info' },
            tone: 'info',
            entity: { level: 'goal_artifact', id: CARD.budget, name: 'Presupuesto' },
          },
          {
            id: CARD.launch,
            title: 'Lanzar la campaña',
            body: '1 de 4 documentos centrales aceptados.',
            badge: { label: 'En planificación', tone: 'info' },
            tone: 'info',
            figures: [{ label: 'Centrales pendientes', value: 3, unit: 'count' }],
            entity: { level: 'goal_launch', id: CARD.launch, name: 'Campaña de ejemplo' },
          },
        ],
      },
    ],
  };
}

export function syntheticModule(
  data: BoardData = syntheticBoard(),
  overrides: Partial<LiveModule> = {},
): LiveModule {
  return {
    id: SYNTHETIC_MODULE_ID,
    brandId: SYNTHETIC_BRAND_ID,
    canvasId: null,
    type: 'campaign-board',
    archetype: 'board',
    title: 'Campaña como tablero',
    reason: 'Synthetic shape fixture',
    origin: 'user',
    sessionRef: null,
    params: {},
    spec: { tool: 'goals_manage', args: {} },
    envelope: {
      status: 'ready',
      source: { surface: 'mcp', tool: 'goals_manage', action: 'get' },
      data,
    },
    zone: 'focus',
    size: 'XL',
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: '2099-01-01T00:00:00.000Z',
    updatedAt: '2099-01-01T00:00:00.000Z',
    seq: 1,
    ...overrides,
  } as LiveModule;
}
