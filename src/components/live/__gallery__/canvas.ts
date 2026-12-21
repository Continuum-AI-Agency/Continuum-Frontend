// A whole invented canvas for the Live gallery (`?kind=canvas`): the brief, its key figures, the
// latest answer, and detail across every section, built from the gallery's fixtures under real
// catalog types (so each module lands in the section its type belongs to). Nothing here is real:
// the figures are the fixtures' round numbers, the ids are derived from seeds.

import type {
  LiveCanvasSuggestionsResponse,
  LiveModule,
  LiveOrigin,
  LiveSize,
} from '@continuum/contracts';
import type { LiveFilterState } from '@/lib/live/filters';
import { GALLERY_NOW, type GalleryLocale, galleryFixtures, galleryModule } from './fixtures';

/** The canvas's latest turn: what it placed is the latest answer. */
export const GALLERY_CANVAS_TURN = 3;

type Placed = {
  fixture: string;
  type: string;
  size?: LiveSize;
  origin?: LiveOrigin;
  turn?: number;
  minutesAgo?: number;
  reason?: { en: string; es: string };
};

const FROM_JAINA = {
  en: 'From your conversation with Jaina',
  es: 'Por tu conversación con Jaina',
};

const PLACED: readonly Placed[] = [
  { fixture: 'metric_hero', type: 'home-goal', size: 'M' },
  { fixture: 'metric_hero-count', type: 'organic-new-followers-hero', size: 'S' },
  { fixture: 'gauge', type: 'home-pacing', size: 'M' },
  { fixture: 'kpi_strip', type: 'home-organic-week', size: 'L' },
  {
    fixture: 'timeseries-spend',
    type: 'paid-account-read',
    origin: 'jaina',
    turn: GALLERY_CANVAS_TURN,
    minutesAgo: 2,
    reason: FROM_JAINA,
  },
  {
    fixture: 'comparison-single',
    type: 'opt-google-mix',
    origin: 'jaina',
    turn: GALLERY_CANVAS_TURN,
    minutesAgo: 2,
    reason: FROM_JAINA,
  },
  { fixture: 'timeseries', type: 'funnel-to-sale', size: 'L' },
  { fixture: 'table', type: 'opt-portfolios', size: 'L' },
  { fixture: 'breakdown', type: 'opt-meta-headroom', size: 'M' },
  { fixture: 'funnel', type: 'paid-account-guard', size: 'M' },
  // Not `creative-life`/`creative-wall`: those draw the creatives lane's own body, which reads the
  // ad wall from the network the gallery never answers (it would stay a skeleton).
  { fixture: 'media_grid', type: 'organic-top-posts', size: 'L' },
  { fixture: 'ranked_list-creatives', type: 'creative-dna', size: 'L', origin: 'jaina', turn: 2 },
  { fixture: 'retention', type: 'asset-ad-analysis', size: 'M' },
  { fixture: 'bubble_map', type: 'competitor-moves', size: 'L' },
  { fixture: 'feed', type: 'competitor-organic-feed', size: 'M' },
  { fixture: 'alert', type: 'watchman-paid-alert', size: 'M', origin: 'watchman' },
  { fixture: 'calendar', type: 'home-checklist', size: 'L' },
];

function at(minutesAgo: number): string {
  return new Date(Date.parse(GALLERY_NOW) - minutesAgo * 60_000).toISOString();
}

function briefOf(locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const narrative = galleryFixtures(locale).find((fixture) => fixture.key === 'narrative');
  if (!narrative) throw new Error('the gallery has no narrative fixture');
  const versus = s('vs previous 28 days', 'vs 28 días anteriores');
  const data = {
    headline: s('Leads +12% while cost per lead fell 7%', 'Leads +12% y el costo por lead bajó 7%'),
    paragraphs: [
      s(
        'Leads reached 1,240[1] this month, ahead of the pace the goal needs.',
        'Los leads llegaron a 1240[1] este mes, por delante del ritmo que pide la meta.',
      ),
      s(
        'Each lead cost $20.50 USD[2], with Campaign A carrying most of the growth.',
        'Cada lead costó $20,50 USD[2], con Campaña A llevando la mayor parte del crecimiento.',
      ),
      s(
        'Spend held at $25,400 USD[3] across the accounts.',
        'La inversión se mantuvo en $25.400 USD[3] en las cuentas.',
      ),
    ],
    figures: [
      {
        label: 'Leads',
        value: 1240,
        unit: 'count',
        delta: { value: 12, kind: 'percent', direction: 'up', good: true, versus },
      },
      {
        label: s('Cost per lead', 'Costo por lead'),
        value: 20.5,
        unit: 'currency',
        currency: 'USD',
        delta: { value: -7, kind: 'percent', direction: 'down', good: true, versus },
      },
      {
        label: s('Spend', 'Inversión'),
        value: 25_400,
        unit: 'currency',
        currency: 'USD',
        delta: { value: 4, kind: 'percent', direction: 'up', good: null, versus },
      },
    ],
    attribution: 'Jaina',
  };
  const envelope = {
    status: 'ready',
    data,
    asOf: GALLERY_NOW,
    source: { surface: 'http', endpoint: '/gallery' },
  } as const;
  return {
    ...galleryModule({ ...narrative, title: s('Brief', 'Resumen') }, envelope, 'canvas-brief'),
    type: 'home-brief',
    size: 'L',
  };
}

/** The canvas's modules (the brief first) and its order. */
export function galleryCanvas(locale: GalleryLocale): {
  modules: LiveModule[];
  order: string[];
} {
  const fixtures = new Map(galleryFixtures(locale).map((fixture) => [fixture.key, fixture]));
  const brief = briefOf(locale);
  const placed = PLACED.map((entry, index) => {
    const fixture = fixtures.get(entry.fixture);
    if (!fixture) throw new Error(`the gallery has no ${entry.fixture} fixture`);
    const envelope = {
      status: 'ready',
      data: fixture.data,
      asOf: GALLERY_NOW,
      source: { surface: 'http', endpoint: '/gallery' },
    } as const;
    const when = at(entry.minutesAgo ?? 60 * 24 + index);
    return {
      ...galleryModule(fixture, envelope, `canvas-${entry.type}`),
      type: entry.type,
      size: entry.size ?? fixture.size,
      origin: entry.origin ?? 'system',
      turn: entry.turn ?? 0,
      reason: entry.reason?.[locale] ?? '',
      createdAt: when,
      updatedAt: when,
    } satisfies LiveModule;
  });
  const modules = [brief, ...placed];
  return { modules, order: modules.map((module) => module.id) };
}

/** The id the gallery's canvas is drawn under (its board filter is seeded against it). */
export const galleryCanvasId = (locale: GalleryLocale): string =>
  locale === 'es' ? '00000000-0000-4000-8000-0000000000e2' : '00000000-0000-4000-8000-0000000000e1';

/** The canvas's lede, invented: a filter applied (with one module it could not reach) and two of
 *  Jaina's suggestions, one on a module of the canvas. */
export function galleryLede(
  locale: GalleryLocale,
  modules: readonly LiveModule[],
): { filter: LiveFilterState; suggestions: LiveCanvasSuggestionsResponse } {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const idOf = (type: string) => modules.find((module) => module.type === type)?.id ?? type;
  const canvasId = galleryCanvasId(locale);
  const filter: LiveFilterState = {
    filter: {
      platforms: ['meta'],
      chips: [
        { id: 'platforms', label: { en: 'Meta', es: 'Meta' } },
        { id: 'window', label: { en: 'Last 30 days', es: 'Últimos 30 días' } },
      ],
    },
    undoToken: 'gallery-undo',
    appliedAt: GALLERY_NOW,
    skipped: [
      {
        moduleId: idOf('competitor-moves'),
        type: 'competitor-moves',
        reason: s(
          'Competitor moves cannot be filtered by platform.',
          'Los movimientos de la competencia no se pueden filtrar por plataforma.',
        ),
        partial: false,
      },
    ],
  };
  const suggestion = (
    n: number,
    type: string,
    reason: string,
    figure: string,
    value: number,
    against: number,
  ) => ({
    id: `00000000-0000-4000-8000-0000000000f${n}`,
    canvasId,
    kind: 'change_window' as const,
    status: 'suggested' as const,
    signal: 'anomaly' as const,
    moduleId: idOf(type),
    type,
    reason,
    range: 'last_14d' as const,
    evidence: [{ moduleId: idOf(type), type, figure, value, against }],
    createdAt: at(30 + n),
    decidedAt: null,
  });
  return {
    filter,
    suggestions: {
      suggestions: [
        suggestion(
          1,
          'funnel-to-sale',
          s(
            'Leads to sale dropped 18% since Tuesday on Campaign A',
            'Leads a venta bajó 18% desde el martes en Campaña A',
          ),
          s('Close rate', 'Tasa de cierre'),
          8.2,
          10,
        ),
        suggestion(
          2,
          'opt-meta-headroom',
          s(
            'Meta headroom widened: Portfolio B can take more budget',
            'El margen en Meta creció: Portafolio B admite más presupuesto',
          ),
          s('Headroom', 'Margen'),
          2795,
          1900,
        ),
      ],
    },
  };
}
