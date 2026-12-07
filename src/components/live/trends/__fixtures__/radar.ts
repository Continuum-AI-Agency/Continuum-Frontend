// Shape fixtures for the radar: invented trends, no brand, no handle, no caption (the Frontend repo
// is public). The real radar is proven on the Backend bench against a real beta brand; these only
// fix the shapes the renderer draws, validated by the same contract schema the Backend answers with.

import { type LiveTrendsRadarResponse, liveTrendsRadarResponseSchema } from '../contract';

export const SYNTHETIC_BRAND_ID = '00000000-0000-4000-8000-000000000001';

const COST: LiveTrendsRadarResponse['cost'] = {
  billingLive: true,
  planCode: 'plan-a',
  unmetered: false,
  creditsAvailable: 500,
  creditsPerImage: 7,
  canDraft: true,
  canGenerateImages: true,
  blockedReason: null,
  summary:
    'El borrador lleva el texto y el brief; la imagen es un paso aparte que vuelve a pedir confirmación. Al generarla, una imagen cuesta unos 7 créditos. La marca tiene 500 créditos.',
};

export const SYNTHETIC_RADAR: LiveTrendsRadarResponse = liveTrendsRadarResponseSchema.parse({
  brandId: SYNTHETIC_BRAND_ID,
  status: 'ready',
  reason: null,
  asOf: '2099-01-05T08:00:00.000Z',
  items: [
    {
      key: 'signal:sig-fast',
      kind: 'hashtag',
      label: 'tagrapido',
      platform: 'instagram',
      growthPercent: 150,
      postCount: 40,
      confidence: null,
      description: null,
      relevance: null,
      sampleUrl: 'https://example.com/p/1',
      asOf: '2099-01-05T08:00:00.000Z',
    },
    {
      key: 'signal:sig-sound',
      kind: 'sound',
      label: 'Sonido de ejemplo',
      platform: 'tiktok',
      growthPercent: 80,
      postCount: 90,
      confidence: null,
      description: null,
      relevance: null,
      sampleUrl: null,
      asOf: '2099-01-05T08:00:00.000Z',
    },
    {
      key: 'topic:topic-high',
      kind: 'topic',
      label: 'Tema de ejemplo uno',
      platform: 'instagram',
      growthPercent: null,
      postCount: null,
      confidence: 0.85,
      description: 'Una descripción inventada del tema.',
      relevance: 'Por qué importa a la marca de ejemplo.',
      sampleUrl: null,
      asOf: '2099-01-03T06:00:00.000Z',
    },
    {
      key: 'signal:sig-flat',
      kind: 'hashtag',
      label: 'tagestable',
      platform: 'instagram',
      growthPercent: 0,
      postCount: 70,
      confidence: null,
      description: null,
      relevance: null,
      sampleUrl: null,
      asOf: '2099-01-05T08:00:00.000Z',
    },
  ],
  more: 2,
  sources: {
    signals: { count: 3, asOf: '2099-01-05T08:00:00.000Z', reason: null },
    report: {
      count: 1,
      asOf: '2099-01-03T06:00:00.000Z',
      reason: 'El informe de temas tiene 20 días; se muestra tal cual, no como lo de esta semana.',
      ageDays: 20,
      stale: true,
    },
  },
  cost: COST,
});

export const EMPTY_RADAR: LiveTrendsRadarResponse = liveTrendsRadarResponseSchema.parse({
  brandId: SYNTHETIC_BRAND_ID,
  status: 'empty',
  reason:
    'Todavía no se descubrió ningún hashtag, sonido ni formato para esta marca: el descubrimiento (intel_trend_discovery) no dejó filas vigentes. Esta marca todavía no tiene un informe semanal de tendencias; el primero se genera desde Tendencias.',
  asOf: null,
  items: [],
  more: 0,
  sources: {
    signals: { count: 0, asOf: null, reason: 'No hashtag, sound or format has been discovered.' },
    report: { count: 0, asOf: null, reason: 'No weekly report.', ageDays: null, stale: false },
  },
  cost: COST,
});

export const BLOCKED_RADAR: LiveTrendsRadarResponse = {
  ...SYNTHETIC_RADAR,
  cost: {
    ...COST,
    canDraft: false,
    canGenerateImages: false,
    blockedReason: 'El plan de la marca no incluye Organic Plus, que es lo que crea borradores.',
    summary: 'El plan de la marca no incluye Organic Plus, que es lo que crea borradores.',
  },
};

export const SYNTHETIC_ACTION = {
  id: '00000000-0000-4000-8000-0000000000a1',
  brandId: SYNTHETIC_BRAND_ID,
  origin: 'live_executable',
  sourceRef: { id: 'trend-creative:signal:sig-fast' },
  kind: 'other',
  title: 'Crear un borrador sobre «#tagrapido»',
  target: { platform: 'organic', level: 'draft', id: 'signal:sig-fast', name: '#tagrapido' },
  before: [{ label: 'Borrador', value: null }],
  after: [{ label: 'Tendencia', value: '#tagrapido' }],
  projectedImpact: null,
  status: 'proposed',
  confirm: {
    tool: 'content_create',
    action: 'draft',
    args: { prompt: 'x', platform: 'instagram' },
  },
  writesPlatform: false,
  requiresAdmin: false,
  adminReasons: [],
  sessionRef: null,
  proposedBy: { agent: 'user', userId: '00000000-0000-4000-8000-0000000000b1' },
  decidedBy: null,
  decidedAt: null,
  note: null,
  error: null,
  receipt: null,
  revertOf: null,
  revertedBy: null,
  expiresAt: null,
  createdAt: '2099-01-05T08:00:00.000Z',
  updatedAt: '2099-01-05T08:00:00.000Z',
  seq: 1,
};
