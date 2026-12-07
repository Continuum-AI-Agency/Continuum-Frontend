// Shape fixtures for the funnel to the sale: invented counts, no client data (this repo is public).

import type { LiveModule } from '@continuum/contracts';

export const FUNNEL_BRAND_ID = '00000000-0000-4000-8000-00000000f00d';

const base = (
  stages: Array<{ key: string; label: string; value: number; fromPrevious: number | null }>,
  reason?: string,
): LiveModule => ({
  id: '00000000-0000-4000-8000-0000000000a1',
  brandId: FUNNEL_BRAND_ID,
  canvasId: '00000000-0000-4000-8000-0000000000a2',
  type: 'funnel-to-sale',
  archetype: 'funnel',
  title: 'Del anuncio a la venta',
  reason: '',
  sessionRef: null,
  params: { range: 'last_30d' },
  spec: { tool: 'live', args: {} },
  envelope: {
    status: 'ready',
    source: { surface: 'http', endpoint: '/api/live/offline-sales' },
    asOf: '2026-12-02',
    data: {
      stages: stages.map((s) => ({
        key: s.key,
        label: s.label,
        fromPrevious: s.fromPrevious,
        figure: { label: s.label, value: s.value, unit: 'count' },
      })),
      ...(stages.length > 3 ? { leakKey: 'sales' } : {}),
    },
    ...(reason ? { reason } : {}),
  },
  origin: 'user',
  zone: 'focus',
  size: 'L',
  pinned: false,
  locked: false,
  state: 'active',
  turn: 1,
  seq: 1,
  createdAt: '2026-12-03T00:00:00Z',
  updatedAt: '2026-12-03T00:00:00Z',
});

export const FUNNEL_WITH_SALES = base([
  { key: 'impressions', label: 'Impresiones', value: 100000, fromPrevious: null },
  { key: 'clicks', label: 'Clics', value: 2000, fromPrevious: 0.02 },
  { key: 'conversations', label: 'Conversaciones de WhatsApp', value: 300, fromPrevious: 0.15 },
  { key: 'appointments', label: 'Citas o visitas', value: 60, fromPrevious: 0.2 },
  { key: 'sales', label: 'Altas o ventas', value: 12, fromPrevious: 0.2 },
]);

export const FUNNEL_WITHOUT_SALES = base(
  [
    { key: 'impressions', label: 'Impresiones', value: 100000, fromPrevious: null },
    { key: 'clicks', label: 'Clics', value: 2000, fromPrevious: 0.02 },
    { key: 'leads', label: 'Leads de Meta', value: 80, fromPrevious: 0.04 },
  ],
  'No hay ventas cargadas entre 2026-11-03 y 2026-12-02: el embudo termina en «Leads de Meta». Carga tus ventas (CSV) para verlo hasta la venta.',
);
