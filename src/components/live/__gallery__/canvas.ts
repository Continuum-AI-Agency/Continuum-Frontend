// A whole invented canvas for the Live gallery (`?kind=canvas`): the brief, its key figures, the
// latest answer, and detail across every section, built from the gallery's fixtures under real
// catalog types (so each module lands in the section its type belongs to). Nothing here is real:
// the figures are the fixtures' round numbers, the ids are derived from seeds.

import type { LiveModule, LiveOrigin, LiveSize } from '@continuum/contracts';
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
        'Leads reached [1] this month, ahead of the pace the goal needs.',
        'Los leads llegaron a [1] este mes, por delante del ritmo que pide la meta.',
      ),
      s(
        'Each lead cost [2], with Campaign A carrying most of the growth.',
        'Cada lead costó [2], con Campaña A llevando la mayor parte del crecimiento.',
      ),
      s('Spend held at [3] across the accounts.', 'La inversión se mantuvo en [3] en las cuentas.'),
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
        delta: { value: 7, kind: 'percent', direction: 'down', good: true, versus },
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
