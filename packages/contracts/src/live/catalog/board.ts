// Continuum Live V3 — lane board (F22 Campaña como tablero): its module catalog entries.
// Mapper: Continuum-Backend/App/live/board/mappers.ts. Component: Continuum-Frontend/src/components/live/board/.
//
// One `board` module for one campaign goal. The goal is the `goalId` param; without it the board
// shows the brand's most recently updated goal that is still open, and says so when the brand has
// none. The read is goals_manage `get`: the goal's plan, its documents and its open requests.

import type { LiveCatalogEntry } from '../catalog';

export const LIVE_BOARD_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: 'campaign-board',
    product: 'creative',
    archetype: 'board',
    title: { es: 'Campaña como tablero', en: 'Campaign as a board' },
    question: {
      es: '¿En qué estado está cada documento de la campaña: brief, piezas, aprobaciones y lanzamiento?',
      en: 'What state is each part of the campaign in: brief, pieces, approvals and launch?',
    },
    size: 'XL',
    kind: 'read',
    source: { surface: 'mcp', tool: 'goals_manage', action: 'get' },
    params: ['goalId'],
  },
];
