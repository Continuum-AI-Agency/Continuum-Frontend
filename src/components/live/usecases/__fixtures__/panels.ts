// Invented use-case panels for the dev harness (/live-usecases) and its screenshots: each panel as
// the Backend would make it for a brand linking Meta Ads, Google Ads and Instagram (the order of
// App/live/usecases/plan.ts), every module's data taken from the Live gallery's invented fixtures
// by archetype. No real brand, id or figure.

import {
  getLiveCatalogEntry,
  LIVE_USECASE_TITLES,
  type LiveCanvas,
  type LiveFatigueSignal,
  type LiveModule,
  type LiveNowResponse,
  type LiveUseCaseKey,
  type LiveUseCaseStatus,
  liveReady,
} from '@continuum/contracts';
import {
  GALLERY_BRAND_ID,
  GALLERY_NOW,
  type GalleryLocale,
  galleryFixtures,
} from '../../__gallery__/fixtures';
import { starterRead } from './starterData';

export const USECASE_HARNESS_BRAND_ID = GALLERY_BRAND_ID;

export const USECASE_PANEL_TYPES: Record<LiveUseCaseKey, readonly string[]> = {
  promo: [
    'paid-winning-angles',
    'paid-creative-standing',
    'paid-google-search-terms',
    'paid-top-ads',
    'opt-meta-headroom',
    'paid-account-guard',
  ],
  weekly: [
    'home-brief',
    'paid-meta-account-kpis',
    'paid-google-account-kpis',
    'paid-top-ads',
    'paid-google-top-campaigns',
    'home-organic-week',
  ],
  fatigue: [
    'paid-fatigue-watch',
    'paid-frequency-saturation',
    'paid-creative-decay',
    'paid-low-ctr-ads',
    'paid-creative-verdicts',
    'paid-top-ads',
  ],
  cost: [
    'paid-meta-account-kpis',
    'paid-metric-trend',
    'paid-costly-campaigns',
    'paid-google-account-kpis',
    'paid-google-costly-campaigns',
    'paid-adsets-by-campaign',
  ],
};

/** The proposed default panels (owner review, 2026-12-17): same modules, same order, every brand. */
export type StarterPanelKey = 'paid' | 'creative' | 'organic';
export const STARTER_PANEL_KEYS: readonly StarterPanelKey[] = ['paid', 'creative', 'organic'];
export const STARTER_PANEL_TYPES: Record<StarterPanelKey, readonly string[]> = {
  // Performance Plus's dashboard: the accounts, the cost over time, the campaigns, the ads, pacing.
  paid: [
    'paid-channels-glance',
    'paid-metric-trend',
    'paid-top-campaigns',
    'paid-top-ads',
    'paid-budget-pacing',
  ],
  // Performance Plus's creative insights and Organic Plus's "what's working": every creative named
  // is shown as its picture.
  creative: [
    'creative-scale-pause',
    'creative-life',
    'creative-angle-winners',
    'organic-hook-leaderboard',
    'organic-reels-retention',
  ],
  // Organic Plus's metrics tab: the account's KPIs, its trend, the period, the posts, formats, audience.
  organic: [
    'organic-kpi-strip',
    'organic-daily-trend',
    'organic-period-compare',
    'organic-top-posts',
    'organic-format-mix',
    'organic-audience-age',
  ],
};
const STARTER_NAMES_OF: Record<StarterPanelKey, Record<GalleryLocale, string>> = {
  paid: { es: 'Canales pagos', en: 'Paid channels' },
  creative: { es: 'Creativos', en: 'Creatives' },
  organic: { es: 'Orgánico', en: 'Organic' },
};
const STARTER_IDS: Record<StarterPanelKey, string> = {
  paid: '00000000-0000-4000-8000-00000000b001',
  organic: '00000000-0000-4000-8000-00000000b002',
  creative: '00000000-0000-4000-8000-00000000b003',
};
export const starterPanelId = (key: StarterPanelKey) => STARTER_IDS[key];

const PANEL_IDS: Record<LiveUseCaseKey, string> = {
  promo: '00000000-0000-4000-8000-00000000c001',
  weekly: '00000000-0000-4000-8000-00000000c002',
  fatigue: '00000000-0000-4000-8000-00000000c003',
  cost: '00000000-0000-4000-8000-00000000c004',
};

export const usecasePanelId = (key: LiveUseCaseKey) => PANEL_IDS[key];

const moduleId = (key: LiveUseCaseKey, index: number) =>
  `${PANEL_IDS[key].slice(0, -4)}${String(index + 1).padStart(2, '0')}${PANEL_IDS[key].slice(-2)}`;

/** An invented fatigue warning naming an invented creative. */
function fatigueAlert(locale: GalleryLocale) {
  const es = locale === 'es';
  return {
    severity: 'warning' as const,
    headline: es
      ? 'Un video lleva 64% del gasto y su CTR cayó 38% en 7 días'
      : 'One video carries 64% of spend and its CTR fell 38% in 7 days',
    body: es
      ? 'La frecuencia subió de 2,1 a 3,9 en el mismo conjunto.'
      : 'Frequency rose from 2.1 to 3.9 in the same ad set.',
    entity: { id: 'ad-demo-1', name: es ? 'Video verano' : 'Summer video', level: 'ad' },
    observed: { label: es ? 'Caída del CTR' : 'CTR drop', value: -38, unit: 'percent' as const },
  };
}

export function usecasePanel(key: LiveUseCaseKey, locale: GalleryLocale): LiveNowResponse {
  return panelOf(
    PANEL_IDS[key],
    LIVE_USECASE_TITLES[key][locale],
    USECASE_PANEL_TYPES[key],
    locale,
    (type) =>
      key === 'fatigue' && type === 'paid-fatigue-watch' ? fatigueAlert(locale) : undefined,
  );
}

export function starterPanel(key: StarterPanelKey, locale: GalleryLocale): LiveNowResponse {
  return panelOf(
    STARTER_IDS[key],
    STARTER_NAMES_OF[key][locale],
    STARTER_PANEL_TYPES[key],
    locale,
    (type) => starterRead(type, locale),
  );
}

function panelOf(
  canvasId: string,
  name: string,
  types: readonly string[],
  locale: GalleryLocale,
  override: (type: string) => unknown,
): LiveNowResponse {
  const fixtures = galleryFixtures(locale);
  const moduleId = (index: number) =>
    `${canvasId.slice(0, -4)}${String(index + 1).padStart(2, '0')}${canvasId.slice(-2)}`;
  const modules: LiveModule[] = types.flatMap((type, index) => {
    const entry = getLiveCatalogEntry(type);
    if (!entry) return [];
    const fixture =
      fixtures.find((f) => f.key === entry.archetype) ??
      fixtures.find((f) => f.archetype === entry.archetype);
    if (!fixture) return [];
    const data = override(type) ?? fixture.data;
    return [
      {
        id: moduleId(index),
        brandId: GALLERY_BRAND_ID,
        canvasId,
        type,
        archetype: entry.archetype,
        title: entry.title[locale],
        reason: entry.question[locale],
        origin: 'system',
        sessionRef: null,
        params: entry.params.includes('range') ? { range: 'last_30d' } : {},
        spec: { tool: type, args: {} },
        envelope: liveReady(entry.source, data, GALLERY_NOW),
        zone: 'focus',
        size: entry.size,
        pinned: false,
        locked: false,
        state: 'active',
        turn: 0,
        createdAt: GALLERY_NOW,
        updatedAt: GALLERY_NOW,
        seq: 1,
      } as LiveModule,
    ];
  });
  const canvas: LiveCanvas = {
    id: canvasId,
    brandId: GALLERY_BRAND_ID,
    name,
    kind: 'saved',
    locked: true,
    moduleIds: modules.map((module) => module.id),
    turn: 0,
    createdBy: null,
    createdAt: GALLERY_NOW,
    updatedAt: GALLERY_NOW,
    boardVisibility: 'account',
  };
  return { canvas, modules };
}

/** The picker's list: one made, one in the Archivo, one new, one the brand cannot have. */
export function usecaseStatuses(): LiveUseCaseStatus[] {
  return [
    { key: 'promo', canvasId: null, archived: false, available: true, reason: null },
    { key: 'weekly', canvasId: PANEL_IDS.weekly, archived: false, available: true, reason: null },
    { key: 'fatigue', canvasId: PANEL_IDS.fatigue, archived: false, available: true, reason: null },
    {
      key: 'cost',
      canvasId: null,
      archived: false,
      available: false,
      reason: { es: 'Conectá una cuenta de anuncios.', en: 'Connect an ad account.' },
    },
  ];
}

export function usecaseSignals(locale: GalleryLocale): LiveFatigueSignal[] {
  const alert = fatigueAlert(locale);
  return [
    {
      moduleId: moduleId('fatigue', 0),
      type: 'paid-fatigue-watch',
      name: alert.entity.name,
      entityId: alert.entity.id,
      level: 'ad',
      headline: alert.headline,
      severity: 'warning',
    },
  ];
}
