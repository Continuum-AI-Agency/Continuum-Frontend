// What Ahora's places read from the modules the Backend serves (the gallery's invented morning and
// afternoon, ../../__gallery__/ahora.ts, in the Backend's shapes): the month's pace off its first
// row, the best pieces off each grid, the pieces waiting in the studio, the tiring ad, what ran
// overnight (Optimizer's and Scout's, one «Anoche»), the planner's week and the organic week.

import { describe, expect, it } from 'bun:test';
import {
  type AlertData,
  alertDataSchema,
  type CalendarData,
  calendarDataSchema,
  feedDataSchema,
  kpiStripDataSchema,
  type MediaGridData,
  mediaGridDataSchema,
  type ScoutFinding,
  type TableData,
  tableDataSchema,
} from '@continuum/contracts';
import { ahoraSceneModules } from '../../__gallery__/ahora';
import {
  ahoraNightOf,
  bestOf,
  competitionOf,
  daysToMonthEnd,
  fadingOf,
  organicWeekOf,
  overnightOf,
  pacingOf,
  pauseSummaryRead,
  plannerWeekOf,
  studioOf,
} from './placeReads';

const moduleOf = (scene: 'morning' | 'afternoon', type: string) => {
  const found = ahoraSceneModules(scene, 'es').find((module) => module.type === type);
  if (!found) throw new Error(`no ${type} in the ${scene}`);
  return found.envelope.data;
};
const table = (scene: 'morning' | 'afternoon', type: string): TableData =>
  tableDataSchema.parse(moduleOf(scene, type));
const grid = (type: string): MediaGridData => mediaGridDataSchema.parse(moduleOf('morning', type));
const alert = (scene: 'morning' | 'afternoon'): AlertData =>
  alertDataSchema.parse(moduleOf(scene, 'fading-creative-alert'));
// The plan's clock on a day, at the gallery morning's hour (AHORA_SCENE_NOW.morning).
const at = (day: string) => Date.parse(`${day}T14:40:00.000Z`);

describe('pacingOf', () => {
  it('reads the head row: spent, plan, the close at this pace and how far off the plan', () => {
    const pace = pacingOf(table('morning', 'paid-budget-pacing'));
    expect(pace?.spent.value).toBe(174_600);
    expect(pace?.plan?.value).toBe(186_000);
    expect(pace?.projected?.value).toBe(180_400);
    expect(pace?.spentShare).toBeCloseTo(0.939, 3);
    expect(pace?.projectedShare).toBeCloseTo(0.97, 3);
    expect(pace?.off).toBeCloseTo(-0.0301, 3);
  });

  it('has no share or gap without a plan, and nothing without a spent figure', () => {
    const data = table('morning', 'paid-budget-pacing');
    const head = data.rows[0];
    if (!head) throw new Error('no head row');
    const unplanned: TableData = {
      ...data,
      rows: [
        {
          ...head,
          cells: {
            ...head.cells,
            plan: { figure: { label: 'Plan', value: null, unit: 'currency', currency: 'MXN' } },
          },
        },
      ],
    };
    expect(pacingOf(unplanned)).toMatchObject({ plan: null, spentShare: null, off: null });
    expect(pacingOf({ ...data, rows: [] })).toBeNull();
  });
});

describe('daysToMonthEnd', () => {
  it("counts the days left in the brand's month", () => {
    expect(daysToMonthEnd('2026-12-30')).toBe(1);
    expect(daysToMonthEnd('2026-12-31')).toBe(0);
    expect(daysToMonthEnd('2027-02-01')).toBe(27);
    expect(daysToMonthEnd('2028-02-27')).toBe(2);
  });
});

describe('bestOf', () => {
  it('names each grid by what it is ranked on, with the window, three tiles and their figures', () => {
    expect(bestOf(grid('home-creative'), 'es')).toMatchObject({
      label: 'clases de prueba',
      window: '7 días',
      tiles: [
        { badge: '186 · nuevo 1.º', video: true },
        { badge: '142', video: false },
        { badge: '96', video: true },
      ],
    });
    // The shared figure rule shortens counts from 100 mil up, so reach reads whole here.
    expect(bestOf(grid('organic-top-posts'), 'es')?.tiles.map((tile) => tile.badge)).toEqual([
      '12,400',
      '8,900',
      '6,100',
    ]);
  });

  it("puts the item's own mark after its figure (a new leader by the afternoon)", () => {
    const afternoon = mediaGridDataSchema.parse(moduleOf('afternoon', 'home-creative'));
    expect(bestOf(afternoon, 'es')?.tiles[0]?.badge).toBe('214 · nuevo 1.º');
  });

  it('is nothing for an empty grid', () => {
    expect(bestOf({ items: [] }, 'es')).toBeNull();
  });
});

describe('studioOf', () => {
  it('lists the pieces ready for review with their pictures, and what is still being made apart', () => {
    const read = studioOf(table('morning', 'library-review-queue'));
    expect(read.pieces.map((piece) => [piece.key, piece.name, piece.video])).toEqual([
      ['asset-1', 'Reel «Rutina de 15 min»', true],
    ]);
    expect(read.pieces[0]?.thumbnailUrl?.startsWith('data:image/svg+xml')).toBe(true);
    expect(read.making).toEqual([
      { key: 'making-job-1', name: 'Reel «Reto de enero»', note: 'Se está haciendo' },
    ]);
    const afternoon = studioOf(table('afternoon', 'library-review-queue'));
    expect(afternoon.pieces).toHaveLength(3);
    expect(afternoon.making).toEqual([]);
  });
});

describe('fadingOf', () => {
  it('reads the ad, its picture, the figures of its case and the buttons', () => {
    const read = fadingOf(alert('morning'), '2026-12-30', at('2026-12-30'), 'es');
    expect(read).toMatchObject({
      name: 'Prospección – Video 15s',
      body: null,
      readOn: null,
      window: '7 días',
      actions: [
        { label: 'Cambiar el creativo', kind: 'execute', value: 'swap-ad-creative' },
        { label: 'Preguntar a Jaina', kind: 'ask' },
      ],
      tiring: true,
    });
    expect(read.thumbnailUrl?.startsWith('data:image/svg+xml')).toBe(true);
    expect(read.figures.map((figure) => [figure.label, figure.value, figure.note ?? null])).toEqual(
      [
        ['Frecuencia', 4.6, 'veces por persona'],
        ['Costo por clase de prueba', 214, null],
        ['Activo', 24, 'visto desde el 6 dic'],
      ],
    );
  });

  it('an older alert with only what it spent keeps its reason, and an old read says its day', () => {
    const data = alert('morning');
    const { figures: _figures, thumbnailUrl: _picture, ...older } = data;
    const read = fadingOf(older, '2027-01-02', at('2027-01-02'), 'es');
    expect(read.figures.map((figure) => figure.label)).toEqual(['Inversión · 7 días']);
    expect(read.body).toBe(
      'Frecuencia 4.6 y costo por clase 18% más alto en 7 días, y sigue gastando.',
    );
    expect(read.thumbnailUrl).toBeNull();
    expect(read.readOn).toBe('lectura del 30 dic');
  });

  it('a read from today past its cadence says its time; within it, nothing (QE-24)', () => {
    const data = alert('morning');
    // Read at 12:00 UTC: at 14:40 it is current (3 h), at 17:30 it is not, and says so.
    expect(fadingOf(data, '2026-12-30', at('2026-12-30'), 'es').readOn).toBeNull();
    const later = fadingOf(data, '2026-12-30', Date.parse('2026-12-30T17:30:00.000Z'), 'es');
    expect(later.readOn).toMatch(/^lectura del 30 dic, \d{2}:\d{2}$/);
    // With no clock the age is not known, and nothing is said.
    expect(fadingOf(data, '2027-01-02', null, 'es').readOn).toBeNull();
  });

  it('says nothing is tiring when the alert is only information', () => {
    expect(fadingOf(alert('afternoon'), '2026-12-30', at('2026-12-30'), 'es')?.tiring).toBe(false);
  });
});

describe('overnightOf', () => {
  const feed = () => feedDataSchema.parse(moduleOf('morning', 'home-overnight'));
  it('keeps what ran between 22:00 and 07:00 in the brand’s day, oldest first, with its time', () => {
    const night = overnightOf(feed(), '2026-12-30', 'America/Mexico_City');
    expect(night.map((item) => [item.time, item.title, item.mark])).toEqual([
      ['02:00', 'El Optimizer bajó «Remarketing – Video» de $900 a $800 diarios', 'meta'],
      ['06:00', 'Salieron 2 de las 3 publicaciones de la mañana', 'organic'],
      ['06:40', 'Meta aprobó 2 anuncios nuevos de «Lanzamiento HIIT»', 'meta'],
    ]);
    expect(night[0]?.body).toBe('Tu regla de costo por clase · se puede deshacer');
  });

  it('leaves out what ran outside the night, and is empty on another day', () => {
    const data = feed();
    const day = {
      ...data,
      items: [...data.items, { id: 'noon', at: '2026-12-30T18:00:00.000Z', title: 'x' }],
    };
    expect(overnightOf(day, '2026-12-30', 'America/Mexico_City')).toHaveLength(3);
    expect(overnightOf(data, '2026-12-31', 'America/Mexico_City')).toEqual([]);
  });
});

describe('ahoraNightOf', () => {
  const optimizer = () => {
    const found = ahoraSceneModules('morning', 'es').find((m) => m.type === 'home-overnight');
    if (!found) throw new Error('no overnight');
    return found;
  };
  const finding = (id: string, firedAt: string): ScoutFinding =>
    ({
      id,
      firedAt,
      headline: 'El costo por clase subió 28% anoche',
      why: 'Dos conjuntos se quedaron sin audiencia.',
    }) as ScoutFinding;

  it('one night: what Scout found sits among what the Optimizer did, by its time', () => {
    const night = ahoraNightOf(
      optimizer(),
      [finding('f1', '2026-12-30T09:10:00.000Z')],
      '2026-12-30',
      'America/Mexico_City',
    );
    expect(night?.map((item) => [item.time, item.mark, item.actor])).toEqual([
      ['02:00', 'meta', expect.anything()],
      ['03:10', 'scout', 'Scout'],
      ['06:00', 'organic', expect.anything()],
      ['06:40', 'meta', expect.anything()],
    ]);
    expect(night?.[1]).toMatchObject({
      id: 'scout:f1',
      title: 'El costo por clase subió 28% anoche',
      body: 'Dos conjuntos se quedaron sin audiencia.',
    });
  });

  it('Scout alone fills the night when the Optimizer read has nothing, and nothing is null', () => {
    const scout = [finding('f1', '2026-12-30T09:10:00.000Z')];
    expect(ahoraNightOf(undefined, scout, '2026-12-30', 'America/Mexico_City')).toHaveLength(1);
    // A finding from the afternoon is not the night's.
    expect(
      ahoraNightOf(
        undefined,
        [finding('f2', '2026-12-30T20:00:00.000Z')],
        '2026-12-30',
        'America/Mexico_City',
      ),
    ).toBeNull();
    expect(ahoraNightOf(optimizer(), scout, null, 'America/Mexico_City')).toBeNull();
  });
});

describe('plannerWeekOf', () => {
  const week = (scene: 'morning' | 'afternoon' = 'morning'): CalendarData =>
    calendarDataSchema.parse(moduleOf(scene, 'planner-week-glance'));
  const said = (read: ReturnType<typeof plannerWeekOf>) =>
    read.days.map((day) => [
      day.label,
      day.today,
      day.posts.map((post) => [post.title, post.sub, post.tone, post.mark]),
    ]);

  it('gives each post its picture, and none to a post that has none (the mark stands in)', () => {
    const read = plannerWeekOf(week(), '2026-12-30', 'es');
    const pictured = read.days.flatMap((day) =>
      day.posts.map((post) => [post.title, Boolean(post.thumbnailUrl)]),
    );
    expect(pictured).toEqual([
      ['Clases en grupo', true],
      ['3 de LinkedIn', true],
      ['Reto 15 min', false],
      ['Promo enero', true],
      ['Entrena 15 min', true],
      ['Tu primera clase', true],
      ['Reel «Entrena 15 min»', true],
      ['Carrusel «Reto de enero»', true],
      ['Año nuevo', false],
    ]);
  });

  it('lays the week out by day, today marked, each post with its time or where it stands', () => {
    const read = plannerWeekOf(week(), '2026-12-30', 'es');
    expect(said(read)).toEqual([
      [
        'lun 28',
        false,
        [
          ['Clases en grupo', 'publicada', 'muted', 'instagram'],
          ['3 de LinkedIn', 'no salió', 'bad', 'linkedin'],
        ],
      ],
      [
        'mar 29',
        false,
        [
          ['Reto 15 min', 'no salió', 'bad', 'tiktok'],
          ['Promo enero', 'sin confirmar', 'warn', 'facebook'],
        ],
      ],
      [
        'mié 30',
        true,
        [
          ['Entrena 15 min', '12:00', 'muted', 'instagram'],
          ['Tu primera clase', '18:00', 'muted', 'facebook'],
        ],
      ],
      [
        'jue 31',
        false,
        [
          ['Reel «Entrena 15 min»', 'borrador', 'warn', 'instagram'],
          ['Carrusel «Reto de enero»', 'borrador', 'warn', 'instagram'],
        ],
      ],
      ['vie 1', false, [['Año nuevo', '10:00', 'muted', 'tiktok']]],
      ['sáb 2', false, []],
      ['dom 3', false, []],
    ]);
    expect(read.span).toBe('lun 28 dic – dom 3 ene');
    expect(read.days[0]?.posts[0]?.href).toBe(
      '/organic?tab=planner&draftId=gallery-w-1&weekStartId=2026-12-28',
    );
  });

  it('says which days ahead have nothing and when the drafts go out', () => {
    expect(plannerWeekOf(week(), '2026-12-30', 'es').caption).toBe(
      'Sábado y domingo no tienen nada programado. El jueves salen 2 borradores que esperan tu aprobación.',
    );
    expect(plannerWeekOf(week(), '2026-12-30', 'en').caption).toBe(
      'Saturday and Sunday have nothing scheduled. 2 drafts waiting for your approval go out Thursday.',
    );
  });

  it('says one day and one draft in the singular, and nothing when the week ahead is full', () => {
    const data = week();
    const one = {
      ...data,
      events: [
        ...data.events.filter((event) => event.id !== 'w-7'),
        {
          id: 'sat',
          date: '2027-01-02',
          title: 'Sábado',
          status: 'Programada',
          tone: 'info' as const,
        },
      ],
    };
    expect(plannerWeekOf(one, '2026-12-30', 'es').caption).toBe(
      'El domingo no tiene nada programado. El jueves sale 1 borrador que espera tu aprobación.',
    );
    const full = {
      ...one,
      events: [
        ...one.events.map((event) =>
          event.status === 'Borrador'
            ? { ...event, status: 'Programada', tone: 'info' as const }
            : event,
        ),
        {
          id: 'sun',
          date: '2027-01-03',
          title: 'Domingo',
          status: 'Programada',
          tone: 'info' as const,
        },
      ],
    };
    expect(plannerWeekOf(full, '2026-12-30', 'es').caption).toBeNull();
  });

  it('a post without a link opens the planner on its week', () => {
    const data = week();
    const bare = { ...data, events: data.events.map(({ action: _action, ...event }) => event) };
    expect(plannerWeekOf(bare, '2026-12-30', 'es').days[0]?.posts[0]?.href).toBe(
      '/organic?tab=planner&weekStartId=2026-12-28',
    );
  });
});

describe('organicWeekOf', () => {
  const strip = () => kpiStripDataSchema.parse(moduleOf('morning', 'home-organic-week'));
  const shown = (read: ReturnType<typeof organicWeekOf>) =>
    read.map(({ figure, value, note }) => [figure.label, value, note]);

  it('the week as approved S1 reads it: four figures, published out of planned', () => {
    expect(shown(organicWeekOf(strip(), '2026-12-30', at('2026-12-30'), 'es'))).toEqual([
      ['Alcance', '48,200', null],
      ['Interacciones', '3,140', null],
      ['Publicadas', '9 de 15', '6 no salieron'],
      ['Seguidores nuevos', '+212', null],
    ]);
    expect(
      organicWeekOf(strip(), '2026-12-30', at('2026-12-30'), 'es').map(
        (f) => f.figure.delta?.value ?? null,
      ),
    ).toEqual([9, 4, null, -3]);
    expect(organicWeekOf(strip(), '2026-12-30', at('2026-12-30'), 'en')[2]?.value).toBe('9 of 15');
  });

  it('draws new followers signed, as the approved S1 does: a gain with «+», no sign on zero or a loss', () => {
    const data = strip();
    const followers = data.figures[3];
    if (!followers) throw new Error('no followers figure');
    const withValue = (value: number | null, label = followers.label) => ({
      ...data,
      figures: [{ ...followers, label, value, delta: undefined }],
    });
    const drawn = (read: ReturnType<typeof organicWeekOf>) => read[0]?.value;
    expect(drawn(organicWeekOf(withValue(1_240), '2026-12-30', at('2026-12-30'), 'es'))).toBe(
      '+1,240',
    );
    expect(drawn(organicWeekOf(withValue(0), '2026-12-30', at('2026-12-30'), 'es'))).toBe('0');
    expect(drawn(organicWeekOf(withValue(-5), '2026-12-30', at('2026-12-30'), 'es'))).not.toContain(
      '+',
    );
    // Not measured yet is said in words, never «—» or a signed zero.
    expect(drawn(organicWeekOf(withValue(null), '2026-12-30', at('2026-12-30'), 'es'))).toBe(
      'Sin medir todavía',
    );
    // The module's own language may differ from the page's.
    expect(
      drawn(organicWeekOf(withValue(40, 'New followers'), '2026-12-30', at('2026-12-30'), 'es')),
    ).toBe('+40');
    // Any other count stays unsigned.
    expect(
      drawn(organicWeekOf(withValue(40, 'Interacciones'), '2026-12-30', at('2026-12-30'), 'es')),
    ).toBe('40');
  });

  it('a figure past an organic read’s cadence says its day, never passing for today (QE-24)', () => {
    const data = strip();
    const [reach, ...rest] = data.figures;
    if (!reach) throw new Error('no reach');
    const old = { ...data, figures: [{ ...reach, asOf: '2026-12-27' }, ...rest] };
    expect(organicWeekOf(old, '2026-12-30', at('2026-12-30'), 'es')[0]?.note).toBe(
      'lectura del 27 dic',
    );
    // Yesterday's figures, well into today, are no longer today's (it said nothing before).
    expect(organicWeekOf(old, '2026-12-28', at('2026-12-28'), 'es')[0]?.note).toBe(
      'lectura del 27 dic',
    );
    // A figure dated today holds today's: current.
    expect(organicWeekOf(old, '2026-12-27', at('2026-12-27'), 'es')[0]?.note).toBeNull();
  });

  it('a figure keeps its own note; what the strip leaves out is said once, by the title', () => {
    const data = strip();
    const leftOut = {
      note: 'sin Plataforma B',
      lines: [
        {
          label: 'Plataforma B desconectado',
          action: { label: 'Reconectar', kind: 'href', value: '/settings?section=integrations' },
        },
      ],
    } as const;
    const marked = {
      ...data,
      figures: data.figures.map((figure) => ({
        ...figure,
        note: figure.note ? `${figure.note} · ${leftOut.note}` : leftOut.note,
      })),
      leftOut: { ...leftOut, lines: [...leftOut.lines] },
    };
    expect(organicWeekOf(marked, '2026-12-30', at('2026-12-30'), 'es').map((f) => f.note)).toEqual([
      null,
      null,
      '6 no salieron',
      null,
    ]);
  });

  it('says a shared comparison once, on the first, and keeps each one when they differ', () => {
    const data = strip();
    const delta = { value: 9, kind: 'percent', direction: 'up', good: true } as const;
    const [a, b, c] = data.figures;
    if (!a || !b || !c) throw new Error('no figures');
    const same = {
      ...data,
      figures: [a, b, c].map((f) => ({ ...f, delta: { ...delta, versus: 'vs semana anterior' } })),
    };
    expect(
      organicWeekOf(same, '2026-12-30', at('2026-12-30'), 'es').map(
        (f) => f.figure.delta?.versus ?? null,
      ),
    ).toEqual(['vs semana anterior', null, null]);
    const mixed = {
      ...data,
      figures: [
        { ...a, delta: { ...delta, versus: 'vs semana anterior' } },
        { ...b, delta: { ...delta, versus: 'vs mes anterior' } },
        c,
      ],
    };
    expect(
      organicWeekOf(mixed, '2026-12-30', at('2026-12-30'), 'es').map(
        (f) => f.figure.delta?.versus ?? null,
      ),
    ).toEqual(['vs semana anterior', 'vs mes anterior', null]);
  });
});

describe('organicWeekOf, a figure not measured yet', () => {
  it('says so in words, never «—» or 0', () => {
    const week = {
      window: '2026-12-28 – 2027-01-03',
      figures: [
        { label: 'Alcance', value: null, unit: 'count' },
        { label: 'Interacciones', value: null, unit: 'count' },
        { label: 'Publicadas', value: 5, unit: 'count', outOf: 16 },
      ],
    };
    const data = kpiStripDataSchema.parse(week);
    expect(
      organicWeekOf(data, '2026-12-30', at('2026-12-30'), 'es').map(({ value, measured }) => [
        value,
        measured,
      ]),
    ).toEqual([
      ['Sin medir todavía', false],
      ['Sin medir todavía', false],
      ['5 de 16', true],
    ]);
    expect(organicWeekOf(data, '2026-12-30', at('2026-12-30'), 'en')[0]?.value).toBe(
      'Not measured yet',
    );
  });
});

describe('competitionOf', () => {
  const news = (scene: 'morning' | 'afternoon') =>
    alertDataSchema.parse(moduleOf(scene, 'competitor-new-ads-alert'));

  it('says what a competitor launched, on which day, and offers the wall', () => {
    const read = competitionOf(news('afternoon'), '2026-12-30', 'es');
    expect(read).toMatchObject({
      headline: 'Un competidor lanzó 2 anuncios',
      body: 'Los dos ofrecen la primera clase gratis, como la tuya.',
      when: 'hoy',
      action: {
        label: 'Ver la pared',
        kind: 'ask',
        value: 'Muéstrame la pared de la competencia, ordenada por días activos.',
      },
    });
    expect(competitionOf(news('afternoon'), '2026-12-31', 'es')?.when).toBe('ayer');
    expect(competitionOf(news('afternoon'), '2027-01-04', 'es')?.when).toBe('mié 30 dic');
    expect(competitionOf(news('afternoon'), '2026-12-31', 'en')?.when).toBe('yesterday');
  });

  it('carries the newest ads the alert has: competitor, headline and picture when stored', () => {
    const ads = competitionOf(news('afternoon'), '2026-12-30', 'es')?.ads;
    expect(ads?.map((ad) => [ad.competitor, ad.headline, Boolean(ad.thumbnailUrl)])).toEqual([
      ['Un competidor', '«Enero sin inscripción»', true],
      ['Un competidor', '«Clases en grupo 2×1»', false],
    ]);
  });

  it('has nothing to say when no competitor launched', () => {
    expect(competitionOf(news('morning'), '2026-12-30', 'es')).toBeNull();
  });
});

describe('pauseSummaryRead', () => {
  const summary = {
    postsWaiting: 4,
    week: { from: '2026-12-28', to: '2027-01-03' },
    approvalsWaiting: 5,
    campaignsRunning: { count: 3, platforms: ['meta', 'google'], asOf: '2026-12-29T09:00:00.000Z' },
  };

  it('says the week, and a sync within the hour is not an old read', () => {
    const fresh = Date.parse('2026-12-29T09:40:00.000Z');
    expect(pauseSummaryRead(summary, '2026-12-29', fresh, 'es')).toEqual({
      postsWaiting: 4,
      span: 'lun 28 dic – dom 3 ene',
      approvalsWaiting: 5,
      campaigns: { count: 3, platforms: 'Meta y Google', readOn: null },
    });
  });

  it('a sync from yesterday is past a paid read’s hour and says its day (QE-24)', () => {
    expect(pauseSummaryRead(summary, '2026-12-30', at('2026-12-30'), 'es').campaigns?.readOn).toBe(
      '29 dic',
    );
  });

  it('a sync from before yesterday says its day; no campaign running is no campaigns figure', () => {
    expect(pauseSummaryRead(summary, '2027-01-02', at('2027-01-02'), 'es').campaigns?.readOn).toBe(
      '29 dic',
    );
    const none = { ...summary, campaignsRunning: { ...summary.campaignsRunning, count: 0 } };
    expect(pauseSummaryRead(none, '2026-12-30', at('2026-12-30'), 'es').campaigns).toBeNull();
    expect(
      pauseSummaryRead({ ...summary, campaignsRunning: null }, '2026-12-30', at('2026-12-30'), 'es')
        .campaigns,
    ).toBeNull();
  });
});
