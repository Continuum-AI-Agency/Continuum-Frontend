// A SYNTHETIC organic week (shape fixture): invented names, a placeholder host, no brand and no real
// figure. The Frontend repo is public, so nothing recorded from a client belongs here; the Backend
// bench (live:v2:organic:bench) proves the real reads, this proves what the calendar does with the
// shape they return.

import type { BoardData, LiveModule } from '@continuum/contracts';

export const SYNTHETIC_BRAND_ID = '00000000-0000-4000-8000-0000000000a1';
export const SYNTHETIC_MODULE_ID = '00000000-0000-4000-8000-0000000000b1';

const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const LABELS_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

/** Ids a test names. Draft ids are uuids, as the planner's are. */
export const PIECE = {
  ready: '00000000-0000-4000-8000-00000000d001',
  blocked: '00000000-0000-4000-8000-00000000d002',
  scheduled: '00000000-0000-4000-8000-00000000d003',
  failed: '00000000-0000-4000-8000-00000000d004',
  unscheduled: '00000000-0000-4000-8000-00000000d005',
} as const;

/** A week starting Monday `start` (all of it in the future for 2099, all of it past for 2020). */
export function syntheticWeek(start = '2099-01-05', opts: { withTray?: boolean } = {}): BoardData {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const columns: BoardData['columns'] = days.map((day, i) => ({
    key: day,
    label: `${LABELS_ES[i]} ${day.slice(8)}`,
    cards: [],
  }));
  const at = (index: number) => columns[index] as BoardData['columns'][number];

  at(0).cards.push({
    id: PIECE.ready,
    title: 'Pieza de ejemplo: lanzamiento de la colección',
    body: 'Aprobada · 09:00',
    owner: 'Instagram · post',
    due: `${days[0]}T15:00:00.000Z`,
    badge: { label: 'Lista', tone: 'good' },
    tone: 'good',
    figures: [{ label: 'Medios', value: 1, unit: 'count', note: 'de 1 necesarios' }],
    entity: { level: 'draft', id: PIECE.ready, name: 'Pieza de ejemplo', platform: 'instagram' },
    thumbnailUrl: 'https://cdn.example.test/piece-1.jpg',
  });
  at(1).cards.push({
    id: PIECE.blocked,
    title: 'Pieza de ejemplo: detrás de cámaras',
    body: 'Borrador · 18:30 · Falta una imagen antes de publicar · El pie está vacío',
    owner: 'Instagram · reel',
    due: `${days[1]}T00:30:00.000Z`,
    badge: { label: 'Con bloqueos', tone: 'warning' },
    tone: 'warning',
    figures: [
      { label: 'Medios', value: 0, unit: 'count', note: 'de 1 necesarios' },
      { label: 'Bloqueos', value: 2, unit: 'count' },
    ],
    entity: { level: 'draft', id: PIECE.blocked, name: 'Pieza de ejemplo', platform: 'instagram' },
  });
  at(2).cards.push({
    id: PIECE.scheduled,
    title: 'Pieza de ejemplo: historia de cliente',
    body: 'Programada · 12:00',
    owner: 'TikTok · video',
    badge: { label: 'Lista', tone: 'good' },
    tone: 'good',
    entity: { level: 'draft', id: PIECE.scheduled, name: 'Pieza de ejemplo', platform: 'tiktok' },
    thumbnailUrl: 'https://cdn.example.test/piece-3.jpg',
  });
  at(3).cards.push({
    id: PIECE.failed,
    title: 'Pieza de ejemplo: publicación que falló',
    body: 'Falló al publicar',
    owner: 'Facebook · post',
    badge: { label: 'Falló', tone: 'bad' },
    tone: 'bad',
    entity: {
      level: 'draft_failed',
      id: PIECE.failed,
      name: 'Pieza de ejemplo',
      platform: 'facebook',
    },
  });
  at(4).cards.push({
    id: 'post-synthetic-1',
    title: 'Instagram · REEL',
    body: '10:00 · Publicada desde Continuum',
    owner: 'Instagram',
    badge: { label: 'Publicada', tone: 'good' },
    tone: 'good',
    figures: [{ label: 'Alcance', value: 1200, unit: 'count' }],
    entity: {
      level: 'post',
      id: 'post-synthetic-1',
      name: 'Instagram · REEL',
      platform: 'instagram',
    },
    action: { label: '↗', kind: 'href', value: 'https://example.test/p/1' },
  });
  at(5).cards.push({
    id: `suggest:${days[5]}`,
    title: 'Pilar: Calidad de ejemplo',
    body: 'El ángulo que mejor rinde: Prueba social',
    badge: { label: 'Sugerencia', tone: 'info' },
    tone: 'info',
    entity: { level: 'suggestion', id: days[5] as string, name: 'Pilar: Calidad de ejemplo' },
    action: { label: 'Pedir esta pieza', kind: 'ask', value: 'Armá una pieza para el sábado' },
  });
  if (opts.withTray) {
    columns.push({
      key: 'unscheduled',
      label: 'Sin día',
      tone: 'warning',
      cards: [
        {
          id: PIECE.unscheduled,
          title: 'Pieza de ejemplo: sin fecha',
          body: 'Borrador',
          owner: 'Instagram · post',
          badge: { label: 'Lista', tone: 'good' },
          tone: 'good',
          entity: {
            level: 'draft',
            id: PIECE.unscheduled,
            name: 'Pieza de ejemplo',
            platform: 'instagram',
          },
        },
      ],
    });
  }
  return { columns };
}

export function syntheticModule(data: BoardData, overrides: Partial<LiveModule> = {}): LiveModule {
  return {
    id: SYNTHETIC_MODULE_ID,
    brandId: SYNTHETIC_BRAND_ID,
    canvasId: null,
    type: 'organic-week-board',
    archetype: 'board',
    title: 'Semana orgánica con las piezas',
    reason: 'Synthetic shape fixture',
    origin: 'user',
    sessionRef: null,
    params: {},
    spec: { tool: 'planner_manage', args: {} },
    envelope: {
      status: 'ready',
      source: { surface: 'mcp', tool: 'planner_manage', action: 'get_week' },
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
