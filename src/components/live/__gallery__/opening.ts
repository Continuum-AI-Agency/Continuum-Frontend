// Invented fixtures for two Live screens of the gallery: a base tab that opens with its conclusion
// (`?kind=opening`, owner pick 4B) and the two-beat wait, frame by frame (`?kind=wait&frame=N`,
// owner pick 5A). Nothing here is real: round figures, swatch thumbnails, ids from seeds.

import {
  type JainaProgressPart,
  type LiveFigure,
  type LiveModule,
  type LiveTabHeadline,
  type LiveTabKey,
  liveTabHeadline,
} from '@continuum/contracts';
import { GALLERY_NOW, type GalleryLocale, galleryFixtures, galleryModule } from './fixtures';

const say = (locale: GalleryLocale, en: string, es: string) => (locale === 'es' ? es : en);

/** A flat, text-free swatch: a thumbnail that needs no network and carries no real creative. */
function swatch(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="hsl(${hue} 55% 62%)"/><circle cx="84" cy="38" r="18" fill="hsl(${hue} 60% 82%)"/><rect x="14" y="78" width="92" height="28" rx="6" fill="hsl(${hue} 45% 42%)"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function module(
  locale: GalleryLocale,
  seed: string,
  type: string,
  archetype: LiveModule['archetype'],
  size: LiveModule['size'],
  title: string,
  data: unknown,
  extra: Partial<LiveModule> = {},
): LiveModule {
  const base = galleryModule(
    { key: `${locale}-${seed}`, archetype, size, title, data },
    { status: 'ready', data, asOf: GALLERY_NOW, source: { surface: 'rpc' } },
    'opening',
  );
  return { ...base, type, ...extra };
}

function figures(locale: GalleryLocale) {
  const currency = locale === 'es' ? 'MXN' : 'USD';
  const money = (label: string, value: number): LiveFigure => ({
    label,
    value,
    unit: 'currency',
    currency,
  });
  const count = (label: string, value: number, note?: string): LiveFigure => ({
    label,
    value,
    unit: 'count',
    ...(note ? { note } : {}),
  });
  return { money, count };
}

/** The tab's own modules, as a base tab serves them. */
export function galleryTabModules(locale: GalleryLocale, tab: LiveTabKey): LiveModule[] {
  const s = (en: string, es: string) => say(locale, en, es);
  const { money, count } = figures(locale);
  const lead = s('Leads', 'Contactos');
  const cost = s('Cost per lead', 'Costo por contacto');
  const spend = s('Spend', 'Inversión');
  if (tab === 'paid') {
    const row = (key: string, label: string, sp: number, results: number, cpr: number) => ({
      key,
      cells: {
        platform: { text: label },
        spend: { figure: money(spend, sp) },
        results: { figure: count(lead, results) },
        cpr: { figure: money(cost, cpr) },
      },
    });
    return [
      module(locale, 'channels', 'paid-channels-glance', 'table', 'L', s('Channels', 'Canales'), {
        columns: [
          { key: 'platform', label: s('Channel', 'Canal'), kind: 'text' },
          { key: 'spend', label: spend, kind: 'figure', align: 'end' },
          { key: 'results', label: lead, kind: 'figure', align: 'end' },
          { key: 'cpr', label: cost, kind: 'figure', align: 'end' },
        ],
        rows: [
          row('meta_ads', 'Meta', 30_000, 300, 100),
          row('google_ads', 'Google', 9_000, 100, 90),
        ],
      }),
    ];
  }
  if (tab === 'organic') {
    const posts = (n: number) => s(`${n} posts`, `${n} publicaciones`);
    const reach = s('Reach', 'Alcance');
    return [
      module(
        locale,
        'format-mix',
        'organic-format-mix',
        'breakdown',
        'M',
        s('Format mix', 'Mezcla de formatos'),
        {
          dimension: s('Format', 'Formato'),
          slices: [
            { key: 'reel', label: 'Reels', figure: count(reach, 60_000, posts(6)), share: 0.6 },
            {
              key: 'carousel',
              label: s('Carousel', 'Carrusel'),
              figure: count(reach, 25_000, posts(6)),
              share: 0.25,
            },
            {
              key: 'image',
              label: s('Image', 'Imagen'),
              figure: count(reach, 15_000, posts(8)),
              share: 0.15,
            },
          ],
        },
        { params: { window: 'last_30d' } },
      ),
    ];
  }
  const item = (
    id: string,
    name: string,
    group: string,
    c: number,
    sp: number,
    results: number,
    hue: number,
  ) => ({
    id,
    kind: 'video' as const,
    thumbnailUrl: swatch(hue),
    caption: name,
    group,
    figures: [money(cost, c), money(spend, sp), count(lead, results)],
    entity: { level: 'ad' as const, id, name, platform: 'meta' as const },
  });
  return [
    module(
      locale,
      'scale-pause',
      'creative-scale-pause',
      'media_grid',
      'L',
      s('Scale or pause', 'Escalar o apagar'),
      {
        items: [
          item('ad-1', s('Short video', 'Video corto'), 'scale', 80, 8_000, 100, 250),
          item('ad-2', s('Price carousel', 'Carrusel de precios'), 'scale', 60, 3_000, 50, 160),
          item('ad-3', s('Promo image', 'Imagen de promoción'), 'pause', 400, 4_000, 10, 20),
        ],
        groups: [
          { key: 'scale', label: s('Scale', 'Escalar'), tone: 'good' },
          { key: 'pause', label: s('Pause', 'Apagar'), tone: 'bad' },
        ],
      },
    ),
  ];
}

/** A base tab's opening over its modules, as the page writes it; `missing` has no data at all. */
export function galleryOpening(
  locale: GalleryLocale,
  tab: LiveTabKey | 'missing',
): { modules: LiveModule[]; opening: LiveTabHeadline } {
  const modules = tab === 'missing' ? [] : galleryTabModules(locale, tab);
  const opening = liveTabHeadline({ tab: tab === 'missing' ? 'paid' : tab, modules, locale });
  return { modules, opening };
}

export const GALLERY_OPENING_TABS = ['paid', 'organic', 'creative', 'missing'] as const;

// --- the two-beat wait ---------------------------------------------------------------------------

export type GalleryWaitFrame = {
  progress: JainaProgressPart;
  /** The answer's text so far: the first conclusion, then the whole answer. */
  text: string;
  streaming: boolean;
  /** The canvas modules of the turn that have landed by this frame. */
  landed: string[];
};

export function galleryWait(locale: GalleryLocale) {
  const s = (en: string, es: string) => say(locale, en, es);
  const first = s(
    'Your cost per lead rose to [risk: $54 | +12%] this week; the account summary is on the canvas.',
    'Tu costo por contacto subió a [risk: $54 MXN | +12%] esta semana; el resumen de la cuenta ya está en el lienzo.',
  );
  const rewritten = s(
    'Your cost per lead rose to [risk: $54 | +12%] because `the short video` stopped converting.',
    'Tu costo por contacto subió a [risk: $54 MXN | +12%] porque `el video corto` dejó de convertir.',
  );
  const body = s(
    '\n\nThe short video took 40% of the spend and brought 18% of the leads. The price carousel holds the lowest cost per lead.',
    '\n\nEl video corto se llevó 40% de la inversión y trajo 18% de los contactos. El carrusel de precios tiene el costo por contacto más bajo.',
  );
  const item = (
    id: string,
    kind: 'module' | 'analysis',
    label: string,
    etaMs: number,
    extra: Partial<JainaProgressPart['items'][number]> = {},
  ): JainaProgressPart['items'][number] => ({
    id,
    kind,
    label,
    status: 'working',
    startedMs: 0,
    etaMs,
    ...(kind === 'analysis' ? { leg: 'paid' as const } : {}),
    ...extra,
  });
  const kpis = item(
    'module:paid-meta-account-kpis',
    'module',
    s('Account summary', 'Resumen de la cuenta'),
    2_500,
    {
      type: 'paid-meta-account-kpis',
    },
  );
  const analysis = item(
    'analysis:paid',
    'analysis',
    s('Your paid media analysis', 'El análisis de tu pauta'),
    46_000,
    {
      tool: 'get_top_meta_campaigns',
    },
  );
  const topAds = item('module:paid-top-ads', 'module', s('Top ads', 'Mejores anuncios'), 18_000, {
    type: 'paid-top-ads',
    leg: 'paid',
    startedMs: 4_800,
  });
  const trend = item(
    'module:paid-metric-trend',
    'module',
    s('Cost per lead by day', 'Costo por contacto por día'),
    24_000,
    {
      type: 'paid-metric-trend',
      leg: 'paid',
      startedMs: 4_800,
    },
  );
  const ready = (part: JainaProgressPart['items'][number], readyMs: number) => ({
    ...part,
    status: 'ready' as const,
    readyMs,
  });
  const frames: GalleryWaitFrame[] = [
    {
      progress: {
        atMs: 6_100,
        firstBeatMs: 4_000,
        items: [ready(kpis, 2_400), analysis, topAds, trend],
      },
      text: first,
      streaming: true,
      landed: ['paid-meta-account-kpis'],
    },
    {
      progress: {
        atMs: 17_200,
        firstBeatMs: 4_000,
        items: [
          ready(kpis, 2_400),
          { ...analysis, tool: 'get_top_ads_batch' },
          ready(topAds, 17_200),
          trend,
        ],
      },
      text: first,
      streaming: true,
      landed: ['paid-meta-account-kpis', 'paid-top-ads'],
    },
    {
      progress: {
        atMs: 27_600,
        firstBeatMs: 4_000,
        items: [
          ready(kpis, 2_400),
          { ...analysis, tool: 'get_campaign_daily_trends' },
          ready(topAds, 17_200),
          ready(trend, 26_000),
        ],
        conclusion: { text: rewritten, replaces: first, atMs: 27_600 },
      },
      text: first,
      streaming: true,
      landed: ['paid-meta-account-kpis', 'paid-top-ads', 'paid-metric-trend'],
    },
    {
      progress: {
        atMs: 41_200,
        firstBeatMs: 4_000,
        doneMs: 41_200,
        items: [
          ready(kpis, 2_400),
          ready(analysis, 41_200),
          ready(topAds, 17_200),
          ready(trend, 26_000),
        ],
        conclusion: { text: rewritten, replaces: first, atMs: 27_600 },
      },
      text: `${first}${body}`,
      streaming: false,
      landed: ['paid-meta-account-kpis', 'paid-top-ads', 'paid-metric-trend'],
    },
  ];
  return {
    question: s('How are my ads doing this week?', '¿Cómo van mis anuncios esta semana?'),
    frames,
    modules: waitModules(locale),
  };
}

/** The turn's modules on the canvas, in the reader's layer, built from the gallery's fixtures. */
function waitModules(locale: GalleryLocale): LiveModule[] {
  const fixtures = new Map(galleryFixtures(locale).map((fixture) => [fixture.key, fixture]));
  const as = (key: string, type: string, title: string, size: LiveModule['size']) => {
    const fixture = fixtures.get(key);
    if (!fixture) throw new Error(`no gallery fixture ${key}`);
    const placed = galleryModule(
      { ...fixture, size, title },
      { status: 'ready', data: fixture.data, asOf: GALLERY_NOW, source: { surface: 'rpc' } },
      `wait-${type}`,
    );
    return { ...placed, type, layer: 'personal' as const, origin: 'jaina' as const, turn: 3 };
  };
  const s = (en: string, es: string) => say(locale, en, es);
  return [
    as('kpi_strip', 'paid-meta-account-kpis', s('Account summary', 'Resumen de la cuenta'), 'L'),
    as('media_grid', 'paid-top-ads', s('Top ads', 'Mejores anuncios'), 'L'),
    as(
      'timeseries',
      'paid-metric-trend',
      s('Cost per lead by day', 'Costo por contacto por día'),
      'L',
    ),
  ];
}
