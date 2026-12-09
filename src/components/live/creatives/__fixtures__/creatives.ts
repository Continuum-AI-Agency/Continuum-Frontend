// Shape fixtures for the creative canvas — INVENTED, never recorded: generic names ("Pieza 01"),
// a synthetic brand id, example.test URLs and round figures. This repo is public, so no client's
// ad, name, figure or link is ever written here; the real-data proof is the Backend's
// live:v2:creatives:bench, which reads a real beta brand live.

import type {
  CreativeLife,
  CreativePiece,
  CreativeUpsellResponse,
  CreativeWallResponse,
  LiveModule,
} from '@continuum/contracts';

export const SYNTHETIC_BRAND = '00000000-0000-4000-8000-00000000c023';
const AT = '2026-12-03T00:00:00.000Z';

const money = (label: string, value: number | null) => ({
  label,
  value,
  unit: 'currency' as const,
  currency: 'USD',
});
const ratio = (label: string, value: number | null) => ({ label, value, unit: 'ratio' as const });
const count = (label: string, value: number | null) => ({ label, value, unit: 'count' as const });

export function lifeOf(over: Partial<CreativeLife> = {}): CreativeLife {
  return {
    score: 100,
    zone: 'green',
    frequency: count('Frecuencia (7 días)', 1.2),
    signal: 'ctr',
    signalNow: ratio('CTR (últimos 7 días)', 0.02),
    signalBefore: ratio('CTR (7 días anteriores)', 0.02),
    drop: ratio('Caída del CTR', 0),
    penalties: { frequency: 0, drop: 0 },
    series: [
      { date: '2026-11-30', impressions: 1000, clicks: 20, threeSecondViews: 0, frequency: 1.1 },
      { date: '2026-12-01', impressions: 1000, clicks: 18, threeSecondViews: 0, frequency: 1.1 },
      { date: '2026-12-02', impressions: 1000, clicks: 16, threeSecondViews: 0, frequency: 1.2 },
    ],
    suggestion: null,
    ...over,
  };
}

export function pieceOf(index: number, over: Partial<CreativePiece> = {}): CreativePiece {
  const id = String(9000 + index);
  const name = `Pieza ${String(index).padStart(2, '0')}`;
  const spend = Math.max(10, 1000 - index * 40);
  return {
    adId: id,
    adAccountId: 'act_000',
    name,
    adsetId: 'set-1',
    adsetName: 'Conjunto genérico',
    campaignId: 'camp-1',
    campaignName: 'Campaña genérica',
    format: index % 2 === 0 ? 'video' : 'image',
    thumbnailUrl: `https://example.test/thumb/${id}.jpg`,
    videoId: index % 2 === 0 ? `v${id}` : null,
    permalinkUrl: `https://example.test/post/${id}`,
    spend: money('Gasto (7 días)', spend),
    spendShare: 0.05,
    impressions: count('Impresiones', 10000),
    results: count('Conversaciones', 10),
    costPerResult: money('Costo por conversación', spend / 10),
    ctr: ratio('CTR', 0.02),
    hookRate: ratio('Hook rate', index % 2 === 0 ? 0.3 : null),
    holdRate: ratio('Hold rate', index % 2 === 0 ? 0.2 : null),
    performance: {
      colorBy: 'cpa',
      value: money('Costo por conversación', spend / 10),
      average: money('Promedio del muro: Costo por conversación', 50),
      ratio: spend / 10 / 50,
      tone: spend / 10 / 50 <= 0.85 ? 'good' : spend / 10 / 50 >= 1.15 ? 'bad' : 'neutral',
    },
    life: lifeOf(),
    fatigued: false,
    entity: { level: 'ad', id, name, platform: 'meta' },
    ...over,
  };
}

export function wallPage(
  pieces: CreativePiece[],
  cursor: number,
  total: number,
  over: Partial<Extract<CreativeWallResponse, { status: 'ready' }>> = {},
): CreativeWallResponse {
  const next = cursor + pieces.length;
  return {
    status: 'ready',
    brandId: SYNTHETIC_BRAND,
    colorBy: 'cpa',
    currency: 'USD',
    asOf: AT,
    window: { since: '2026-11-26', until: '2026-12-02' },
    total,
    totalSpend: money('Gasto (7 días)', 5000),
    averages: {
      costPerResult: [money('Promedio del muro: Costo por conversación', 50)],
      hookRate: ratio('Promedio del muro: Hook rate', 0.25),
      ctr: ratio('Promedio del muro: CTR', 0.02),
    },
    pieces,
    nextCursor: next < total ? next : null,
    source: { surface: 'http', endpoint: '/api/live/creatives/wall' },
    ...over,
  };
}

export function moduleFor(type: string, over: Partial<LiveModule> = {}): LiveModule {
  return {
    id: '00000000-0000-4000-8000-0000000c0de1',
    brandId: SYNTHETIC_BRAND,
    canvasId: '00000000-0000-4000-8000-0000000ca1a5',
    type,
    archetype: type === 'creative-life' ? 'ranked_list' : 'media_grid',
    title: 'Muro de creativos',
    reason: 'Fixture',
    origin: 'user',
    sessionRef: null,
    params: {},
    spec: { tool: type, args: {} },
    envelope: {
      status: 'ready',
      data: { items: [] },
      source: { surface: 'http', endpoint: '/api/live/creatives/wall' },
    },
    zone: 'focus',
    size: 'XL',
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: AT,
    updatedAt: AT,
    seq: 1,
    ...over,
  };
}

export function upsellCard(over: Partial<CreativeUpsellResponse> = {}): CreativeUpsellResponse {
  return {
    type: 'listening-feed',
    archetype: 'feed',
    title: 'Escucha de marca',
    locked: true,
    kind: 'upgrade_plan',
    product: 'listening',
    productName: 'Brand listening (Trends+)',
    planCode: 'trends_plus',
    planName: 'Trends+',
    monthlyPriceUsd: 9.99,
    current: {
      billingLive: true,
      planCode: 'free',
      products: ['paid_media'],
      creditsAvailable: 100,
    },
    creditPack: { credits: 1000, priceUsd: 10 },
    message:
      'El plan de la marca no incluye Brand listening (Trends+). Trends+ lo agrega por 9.99 USD al mes.',
    ...over,
  };
}
