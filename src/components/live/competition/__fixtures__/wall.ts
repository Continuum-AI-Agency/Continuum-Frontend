// Shape fixtures for the wall: invented competitors and ads, no client data (the Frontend repo is
// public). The real wall is proven on the Backend bench against a real beta brand; these only fix
// the shapes the renderer draws, validated by the same contract schema the Backend answers with.

import { type CompetitionWallResponse, competitionWallResponseSchema } from '../contract';

export const SYNTHETIC_BRAND_ID = '00000000-0000-4000-8000-000000000001';

const ad = (
  id: string,
  competitor: string,
  days: number,
  patch: Partial<CompetitionWallResponse['ads'][number]> = {},
): CompetitionWallResponse['ads'][number] => ({
  id,
  competitorId: `competitor-${competitor.toLowerCase().replace(/\s+/g, '-')}`,
  competitor,
  daysActive: days,
  daysBasis: 'delivery_start',
  deliveryStart: '2026-01-01T08:00:00.000Z',
  probableWinner: days >= 30,
  isNew: days <= 7,
  body: `Copy of ${id}`,
  cta: 'Learn more',
  hook: `Hook of ${id}`,
  format: { id: 'static_image', label: 'Imagen' },
  angle: { id: 'offer_discount', label: 'Oferta con descuento' },
  creativeUrl: null,
  mediaType: null,
  adLibraryUrl: `https://www.facebook.com/ads/library/?id=${id}`,
  ...patch,
});

export const SYNTHETIC_WALL: CompetitionWallResponse = competitionWallResponseSchema.parse({
  brandId: SYNTHETIC_BRAND_ID,
  generatedAt: '2026-01-10T12:00:00.000Z',
  trackedCompetitors: 2,
  totalAds: 6,
  matching: 4,
  winnerMinDays: 30,
  ads: [
    ad('ad-1', 'Alpha Gym', 120, { format: { id: 'video', label: 'Video' }, mediaType: 'video' }),
    ad('ad-2', 'Beta Fit', 31),
    ad('ad-3', 'Alpha Gym', 12, { daysBasis: 'observed' }),
    ad('ad-4', 'Beta Fit', 2),
  ],
  own: [
    {
      id: 'own-1',
      name: 'Anuncio propio uno',
      thumbnailUrl: null,
      permalinkUrl: 'https://example.com/own-1',
      spend: { label: 'Gasto 30 días', value: 1500, unit: 'currency', currency: 'MXN' },
      verdict: 'keep',
      format: { id: 'video', label: 'Video' },
      angle: { id: 'offer_discount', label: 'Oferta con descuento' },
    },
  ],
  filters: {
    competitors: [
      { id: 'competitor-alpha-gym', label: 'Alpha Gym', ads: 3 },
      { id: 'competitor-beta-fit', label: 'Beta Fit', ads: 3 },
    ],
    formats: [
      { id: 'static_image', label: 'Imagen', ads: 4 },
      { id: 'video', label: 'Video', ads: 2 },
    ],
    angles: [{ id: 'offer_discount', label: 'Oferta con descuento', ads: 6 }],
  },
  fresh: {
    windowDays: 7,
    count: 3,
    byCompetitor: [
      {
        id: 'competitor-beta-fit',
        name: 'Beta Fit',
        ads: 2,
        latestStart: '2026-01-08T08:00:00.000Z',
      },
      {
        id: 'competitor-alpha-gym',
        name: 'Alpha Gym',
        ads: 1,
        latestStart: '2026-01-05T08:00:00.000Z',
      },
    ],
  },
  stillProcessing: 0,
});

export const EMPTY_WALL: CompetitionWallResponse = {
  ...SYNTHETIC_WALL,
  trackedCompetitors: 0,
  totalAds: 0,
  matching: 0,
  ads: [],
  own: [],
  filters: { competitors: [], formats: [], angles: [] },
  fresh: { windowDays: 7, count: 0, byCompetitor: [] },
};
