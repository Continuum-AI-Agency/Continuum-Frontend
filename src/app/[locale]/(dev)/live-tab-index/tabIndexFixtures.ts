// Invented, neutral data for the tab-index harness (page.dev.tsx): the canvases a demo brand's tabs
// draw, built from the Live gallery's fixtures under real catalog types, so every module lands in
// the section its type belongs to and the index lists what the real canvas lays out. Nothing here
// is real: the gallery's round figures, ids derived from seeds, generic questions.

import {
  LIVE_RECOMMENDED_ACTIONS_TYPE,
  type LiveModule,
  type LiveTabHeadline,
  liveTabHeadline,
} from '@continuum/contracts';
import { galleryCanvas } from '@/components/live/__gallery__/canvas';
import {
  GALLERY_NOW,
  type GalleryLocale,
  galleryFixtures,
  galleryModule,
} from '@/components/live/__gallery__/fixtures';
import { galleryTabModules } from '@/components/live/__gallery__/opening';
import recorded from '@/components/live/inbox/__fixtures__/recorded.json';

const say = (locale: GalleryLocale, en: string, es: string) => (locale === 'es' ? es : en);

function fromFixture(
  locale: GalleryLocale,
  key: string,
  seed: string,
  patch: Partial<LiveModule>,
): LiveModule {
  const fixture = galleryFixtures(locale).find((one) => one.key === key);
  if (!fixture) throw new Error(`the gallery has no ${key} fixture`);
  const envelope = {
    status: 'ready',
    data: fixture.data,
    asOf: GALLERY_NOW,
    source: { surface: 'http', endpoint: '/harness' },
  } as const;
  return { ...galleryModule(fixture, envelope, `tab-index-${seed}`), ...patch };
}

/** The questions the reader asked in Ahora, newest first (12: the list folds after 4). */
const QUESTIONS: ReadonlyArray<{ en: string; es: string; fixture: string; minutes: number }> = [
  {
    es: '¿Por qué subió el costo por contacto?',
    en: 'Why did the cost per lead go up?',
    fixture: 'timeseries-spend',
    minutes: 1,
  },
  {
    es: '¿Qué campaña trae más contactos?',
    en: 'Which campaign brings the most leads?',
    fixture: 'ranked_list',
    minutes: 20,
  },
  {
    es: '¿Cómo viene el gasto del mes?',
    en: 'How is this month’s spend going?',
    fixture: 'gauge',
    minutes: 60,
  },
  {
    es: '¿Cuál fue mi mejor publicación del mes?',
    en: 'What was my best post this month?',
    fixture: 'media_grid',
    minutes: 60 * 24,
  },
  {
    es: '¿Qué anuncio conviene pausar?',
    en: 'Which ad should I pause?',
    fixture: 'table-ads',
    minutes: 60 * 26,
  },
  {
    es: '¿Cómo me fue contra el mes pasado?',
    en: 'How did I do against last month?',
    fixture: 'comparison',
    minutes: 60 * 30,
  },
  {
    es: '¿De dónde vienen mis contactos?',
    en: 'Where do my leads come from?',
    fixture: 'breakdown',
    minutes: 60 * 48,
  },
  {
    es: '¿Dónde se pierden las ventas?',
    en: 'Where are sales lost?',
    fixture: 'funnel',
    minutes: 60 * 50,
  },
  {
    es: '¿Qué formato rinde más?',
    en: 'Which format performs best?',
    fixture: 'ranked_list-creatives',
    minutes: 60 * 72,
  },
  {
    es: '¿Cuántos seguidores gané?',
    en: 'How many followers did I gain?',
    fixture: 'metric_hero-count',
    minutes: 60 * 80,
  },
  {
    es: '¿Qué días vendo más?',
    en: 'Which days do I sell most?',
    fixture: 'timeseries',
    minutes: 60 * 96,
  },
  {
    es: '¿Llego a la meta del mes?',
    en: 'Will I reach this month’s goal?',
    fixture: 'metric_hero',
    minutes: 60 * 120,
  },
];

/** Ahora, as the mockup draws it: the brief, a key-figure band, two protagonists, three
 *  operation parts, and the reader's twelve questions (asked minutes to days before `now`). */
export function nowCanvas(
  locale: GalleryLocale,
  now: number,
): { modules: LiveModule[]; order: string[] } {
  const s = (en: string, es: string) => say(locale, en, es);
  const brief = {
    ...(galleryCanvas(locale).modules[0] as LiveModule),
    title: s('Jaina’s brief', 'Resumen de Jaina'),
  };
  const base = [
    brief,
    fromFixture(locale, 'kpi_strip', 'now-week', {
      type: 'home-organic-week',
      title: s('Organic week', 'Semana orgánica'),
      size: 'L',
    }),
    fromFixture(locale, 'feed', 'now-actions', {
      type: LIVE_RECOMMENDED_ACTIONS_TYPE,
      title: s('Recommended actions', 'Acciones recomendadas'),
      size: 'L',
    }),
    fromFixture(locale, 'ranked_list', 'now-opportunities', {
      type: 'home-opportunities',
      title: s('Opportunities', 'Oportunidades'),
      size: 'L',
    }),
    fromFixture(locale, 'feed', 'now-overnight', {
      type: 'home-overnight',
      title: s('Last night', 'Anoche'),
      size: 'M',
    }),
    fromFixture(locale, 'table', 'now-health', {
      type: 'home-health',
      title: s('Account health', 'Salud de la cuenta'),
      size: 'M',
    }),
    fromFixture(locale, 'media_grid', 'now-creatives', {
      type: 'home-creative',
      title: s('Top creatives', 'Creativos destacados'),
      size: 'M',
    }),
  ];
  const personal = QUESTIONS.map((question, index) => {
    const asked = new Date(now - question.minutes * 60_000).toISOString();
    return fromFixture(locale, question.fixture, `q${index}`, {
      type: `harness-question-${index}`,
      layer: 'personal',
      origin: 'jaina',
      turn: 4,
      spec: { tool: 'harness', args: {}, asked: s(question.en, question.es) },
      createdAt: asked,
      updatedAt: asked,
    });
  });
  const modules = [...base, ...personal];
  return { modules, order: modules.map((module) => module.id) };
}

/** Canales pagos: its conclusion over the channels, the spend line and four performance parts. */
export function paidCanvas(locale: GalleryLocale): {
  modules: LiveModule[];
  opening: LiveTabHeadline;
} {
  const s = (en: string, es: string) => say(locale, en, es);
  const own = galleryTabModules(locale, 'paid').map((module) => ({
    ...module,
    title: s('Channels at a glance', 'Canales de un vistazo'),
    size: 'L' as const,
  }));
  const more = [
    fromFixture(locale, 'timeseries-spend', 'paid-line', {
      type: 'paid-account-read',
      title: s('One metric over time', 'Una métrica en el tiempo'),
      size: 'L',
    }),
    fromFixture(locale, 'ranked_list', 'paid-campaigns', {
      type: 'opt-portfolios',
      title: s('Top campaigns', 'Campañas principales'),
      size: 'M',
    }),
    fromFixture(locale, 'table-ads', 'paid-ads', {
      type: 'paid-ad-table',
      title: s('Top ads', 'Anuncios principales'),
      size: 'M',
    }),
    fromFixture(locale, 'comparison-single', 'paid-pace', {
      type: 'paid-account-kpis',
      title: s('Budget pace', 'Ritmo de presupuesto'),
      size: 'M',
    }),
    fromFixture(locale, 'ranked_list', 'paid-google', {
      type: 'opt-google-mix',
      title: s('Google: top campaigns', 'Google: campañas principales'),
      size: 'M',
    }),
  ];
  const modules = [...own, ...more];
  return { modules, opening: liveTabHeadline({ tab: 'paid', modules, locale }) };
}

/** A saved project tab: one part read, one still reading, one the platform would not give. */
export function projectCanvas(locale: GalleryLocale): { modules: LiveModule[]; order: string[] } {
  const s = (en: string, es: string) => say(locale, en, es);
  const modules = [
    fromFixture(locale, 'narrative', 'project-brief', {
      type: 'harness-project-brief',
      title: s('Launch summary', 'Resumen del lanzamiento'),
      size: 'L',
    }),
    fromFixture(locale, 'timeseries', 'project-leads', {
      type: 'paid-account-read',
      title: s('Leads per day', 'Contactos por día'),
      envelope: { status: 'pending', source: { surface: 'http' } } as LiveModule['envelope'],
    }),
    fromFixture(locale, 'table-ads', 'project-ads', {
      type: 'paid-ad-table',
      title: s('Launch ads', 'Anuncios del lanzamiento'),
      envelope: {
        status: 'missing',
        reasonCode: 'read_failed',
        source: { surface: 'http' },
      } as LiveModule['envelope'],
    }),
  ];
  return { modules, order: modules.map((module) => module.id) };
}

/** Two pending recommended actions (the inbox's recorded, synthetic queue), for the count. */
export function pendingActions(brandId: string) {
  const list = recorded.pendingTarget;
  const actions = list.actions.slice(0, 2).map((action) => ({ ...action, brandId }));
  return { ...list, actions, pending: actions.length };
}

/** The same queue's history, empty. */
export function historyActions() {
  return { ...recorded.pendingTarget, actions: [], pending: 0 };
}
