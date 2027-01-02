import { describe, expect, it } from 'bun:test';
import type { LiveFigure } from './archetypes';
import { liveNowResponseSchema } from './http';
import type { LiveModule } from './module';
import { liveTabHeadline, liveTabHeadlineSchema } from './tabHeadline';

let n = 0;
function moduleOf(
  type: string,
  envelope: LiveModule['envelope'],
  params: Record<string, string> = {},
): LiveModule {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    brandId: '00000000-0000-4000-8000-00000000aaaa',
    canvasId: '00000000-0000-4000-8000-00000000bbbb',
    type,
    archetype: 'table',
    title: type,
    reason: '',
    origin: 'system',
    sessionRef: null,
    params,
    spec: { tool: 'live', args: {} },
    envelope,
    zone: 'focus',
    size: 'M',
    pinned: false,
    locked: true,
    state: 'active',
    turn: 0,
    createdAt: '2026-12-28T00:00:00Z',
    updatedAt: '2026-12-28T00:00:00Z',
    seq: n,
  };
}

const ready = (data: unknown, asOf = '2026-12-28T10:00:00Z'): LiveModule['envelope'] => ({
  status: 'ready',
  data,
  asOf,
  source: { surface: 'rpc' },
});

const money = (label: string, value: number | null): LiveFigure => ({
  label,
  value,
  unit: 'currency',
  currency: 'MXN',
});
const count = (label: string, value: number | null): LiveFigure => ({
  label,
  value,
  unit: 'count',
});

function channelRow(
  key: string,
  label: string,
  spend: number | null,
  results: number | null,
  cost: number | null,
) {
  return {
    key,
    cells: {
      platform: { text: label },
      spend: { figure: money('Inversión', spend) },
      results: { figure: count('Clases de prueba', results) },
      cpr: { figure: money('Costo por clase de prueba', cost) },
    },
  };
}

function channels(rows: ReturnType<typeof channelRow>[]) {
  return moduleOf(
    'paid-channels-glance',
    ready({
      columns: [
        { key: 'platform', label: 'Canal', kind: 'text' },
        { key: 'spend', label: 'Inversión', kind: 'figure' },
      ],
      rows,
    }),
  );
}

describe('the paid tab opening', () => {
  it('names who brings most and who is cheaper, with the proof and a before → after decision', () => {
    // 3 in 4 results from the first channel, the second 10% cheaper per result.
    const modules = [
      channels([
        channelRow('meta_ads', 'Meta', 30_000, 300, 100),
        channelRow('google_ads', 'Google', 9_000, 100, 90),
      ]),
    ];
    const out = liveTabHeadline({ tab: 'paid', modules, locale: 'es' });
    expect(liveTabHeadlineSchema.parse(out)).toEqual(out);
    expect(out.status).toBe('answer');
    expect(out.text).toBe(
      'Meta trae 3 de cada 4 clases de prueba, pero en Google el costo por clase de prueba es 10% menor.',
    );
    expect(out.emphasis).toBe('10% menor');
    expect(out.kicker).toBe('Canales pagos · Últimos 7 días');
    expect(out.proof?.kind).toBe('channels');
    expect(out.from).toEqual([modules[0]?.id as string]);
    expect(out.decision).toMatchObject({
      title: 'Pasar 10% de la inversión de Meta a Google',
      kind: 'platform_change',
    });
    expect(out.decision?.changes[0]?.rows[0]).toMatchObject({
      before: '$30,000 MXN',
      after: '$27,000 MXN',
    });
    expect(out.decision?.changes[1]?.rows[0]).toMatchObject({
      before: '$9,000 MXN',
      after: '$12,000 MXN',
    });
    // 3,000 moved: 33.3 results at 90 instead of 30 at 100 → +3 a week.
    expect(out.decision?.impact).toBe('+3 clases de prueba en 7 días, estimado');
  });

  it('says the leader is also the cheapest, in English', () => {
    const modules = [
      channels([
        channelRow('meta_ads', 'Meta', 10_000, 200, 50),
        channelRow('google_ads', 'Google', 10_000, 100, 100),
      ]),
    ];
    const out = liveTabHeadline({ tab: 'paid', modules, locale: 'en' });
    expect(out.text).toBe(
      'Meta brings 2 in 3 clases de prueba at the lowest costo por clase de prueba.',
    );
    expect(out.kicker).toBe('Paid channels · Last 7 days');
  });

  it('with one channel, gives its results and cost; no decision', () => {
    const out = liveTabHeadline({
      tab: 'paid',
      modules: [channels([channelRow('meta_ads', 'Meta', 5_000, 50, 100)])],
      locale: 'es',
    });
    expect(out.text).toBe(
      'Meta trajo 50 clases de prueba con un costo por clase de prueba de $100 MXN.',
    );
    expect(out.emphasis).toBe('$100 MXN');
    expect(out.decision).toBeUndefined();
  });

  // ML3 a (owner 2027-01-01): Canales pagos reads 30 days by default, like mockup 4B, so a lone
  // channel is drawn against the month before. The server names the window it read on the glance
  // (`window: 'd30'`); a glance that names none is today's server, which read 7 days.
  it('says the window the glance read: 30 days and the month before (ML3 a)', () => {
    const row = channelRow('meta_ads', 'Meta', 5_000, 50, 100);
    const delta = (value: number, baseline: number) => ({
      value,
      kind: 'percent' as const,
      direction: value > 0 ? ('up' as const) : ('down' as const),
      good: true,
      versus: 'vs 30 días anteriores',
      baseline,
    });
    row.cells.results.figure = { ...count('Clases de prueba', 50), delta: delta(25, 40) };
    row.cells.cpr.figure = { ...money('Costo por clase de prueba', 100), delta: delta(-20, 125) };
    const monthly = channels([row]);
    monthly.envelope = ready({ ...(monthly.envelope as { data: object }).data, window: 'd30' });
    const es = liveTabHeadline({ tab: 'paid', modules: [monthly], locale: 'es' });
    expect(es.kicker).toBe('Canales pagos · Últimos 30 días');
    expect(es.proof?.kind === 'channels' && es.proof.bars.map((b) => b.label)).toEqual([
      'Mes anterior',
      'Últimos 30 días',
    ]);
    const en = liveTabHeadline({ tab: 'paid', modules: [monthly], locale: 'en' });
    expect(en.kicker).toBe('Paid channels · Last 30 days');
    // The module's own window param still outranks what the data says.
    monthly.params = { window: 'd7' };
    expect(liveTabHeadline({ tab: 'paid', modules: [monthly], locale: 'es' }).kicker).toBe(
      'Canales pagos · Últimos 7 días',
    );
    // Today's server names no window on the glance: it read 7 days.
    const today = liveTabHeadline({ tab: 'paid', modules: [channels([row])], locale: 'es' });
    expect(today.kicker).toBe('Canales pagos · Últimos 7 días');
  });

  it('says plainly when nothing was spent, still reading, or unreadable', () => {
    const none = liveTabHeadline({
      tab: 'paid',
      modules: [channels([channelRow('meta_ads', 'Meta', 0, 0, 0)])],
      locale: 'es',
    });
    expect(none).toMatchObject({
      status: 'missing',
      text: 'Tus canales pagos no invirtieron en 7 días.',
    });
    expect(none.kicker).toBe('Canales pagos');

    const pending = liveTabHeadline({
      tab: 'paid',
      modules: [
        moduleOf('paid-channels-glance', { status: 'pending', source: { surface: 'rpc' } }),
      ],
      locale: 'es',
    });
    expect(pending.text).toBe(
      'Todavía estoy leyendo tus canales pagos; la conclusión aparece cuando llegue.',
    );

    // A channel whose figures came back empty was not read: named, never counted as zero.
    const partly = liveTabHeadline({
      tab: 'paid',
      modules: [
        channels([
          channelRow('meta_ads', 'Meta', null, null, null),
          channelRow('google_ads', 'Google', 50, 10, 5),
        ]),
      ],
      locale: 'es',
    });
    expect(partly).toMatchObject({
      status: 'answer',
      text: 'Google trajo 10 clases de prueba con un costo por clase de prueba de $5.00 MXN. No pude leer Meta.',
    });
    const unread = liveTabHeadline({
      tab: 'paid',
      modules: [
        channels([
          channelRow('meta_ads', 'Meta', null, null, null),
          channelRow('tiktok_ads', 'TikTok', null, null, null),
        ]),
      ],
      locale: 'en',
    });
    expect(unread).toMatchObject({
      status: 'missing',
      text: 'I could not read Meta and TikTok, so there is no conclusion for your paid channels yet.',
    });

    const absent = liveTabHeadline({ tab: 'paid', modules: [], locale: 'en' });
    expect(absent).toMatchObject({
      status: 'missing',
      text: 'I could not read your paid channels, so there is no conclusion yet.',
      from: [],
    });
  });
});

describe('the organic tab opening', () => {
  const slice = (key: string, label: string, reach: number, share: number, posts: number) => ({
    key,
    label,
    figure: { ...count('Alcance', reach), note: `${posts} posts` },
    share,
  });

  it('names the format that brings the reach, with its share of posts, and moves posts to it', () => {
    const mix = moduleOf(
      'organic-format-mix',
      ready({
        dimension: 'Formato',
        slices: [slice('reel', 'Reels', 60_000, 0.6, 6), slice('image', 'Imagen', 40_000, 0.4, 14)],
      }),
      { window: 'last_30d' },
    );
    const out = liveTabHeadline({ tab: 'organic', modules: [mix], locale: 'es' });
    expect(out.text).toBe('El formato Reels trae 60% de tu alcance con 30% de tus publicaciones.');
    expect(out.emphasis).toBe('60%');
    expect(out.kicker).toBe('Orgánico · Últimos 30 días');
    expect(out.proof).toMatchObject({ kind: 'shares', lead: 'reel' });
    expect(out.decision).toMatchObject({
      kind: 'human_task',
      title: 'Pasar 4 publicaciones de Imagen a Reels el próximo mes',
    });
    expect(out.decision?.changes[0]?.rows[0]).toMatchObject({ before: 6, after: 10 });
  });

  it('falls back to reach and its change when there is no format mix', () => {
    const kpis = moduleOf(
      'organic-kpi-strip',
      ready({
        figures: [
          {
            ...count('Alcance', 12_400),
            delta: { value: -18.2, kind: 'percent', direction: 'down' },
          },
        ],
      }),
    );
    const out = liveTabHeadline({ tab: 'organic', modules: [kpis], locale: 'es' });
    expect(out.text).toBe('Tu alcance bajó 18% frente al periodo anterior, a 12,400.');
    expect(out.emphasis).toBe('18%');
  });

  it('says plainly when there is no organic data', () => {
    const out = liveTabHeadline({ tab: 'organic', modules: [], locale: 'es' });
    expect(out).toMatchObject({
      status: 'missing',
      text: 'Todavía no hay datos de tus cuentas orgánicas para concluir.',
    });
  });
});

describe('the creative tab opening', () => {
  const item = (
    id: string,
    name: string,
    group: 'scale' | 'pause',
    cost: number,
    spend: number,
    results: number,
  ) => ({
    id,
    kind: 'video',
    thumbnailUrl: null,
    caption: name,
    group,
    figures: [
      money('Costo por clase de prueba', cost),
      money('Inversión', spend),
      count('Clases de prueba', results),
    ],
    entity: { level: 'ad', id, name, platform: 'meta' },
  });

  it('names the creative that brings most, the cheapest, and proposes pausing the costliest to pause', () => {
    const grid = moduleOf(
      'creative-scale-pause',
      ready({
        items: [
          item('a1', 'Video 15s', 'scale', 80, 8_000, 100),
          item('a2', 'Carrusel precios', 'scale', 60, 3_000, 50),
          item('a3', 'Imagen promo', 'pause', 400, 4_000, 10),
        ],
        groups: [
          { key: 'scale', label: 'Escalar' },
          { key: 'pause', label: 'Apagar' },
        ],
      }),
    );
    const out = liveTabHeadline({ tab: 'creative', modules: [grid], locale: 'es' });
    expect(out.text).toBe(
      'Video 15s trae más clases de prueba (100), pero Carrusel precios tiene el costo por clase de prueba más bajo ($60.00 MXN).',
    );
    expect(out.proof).toMatchObject({ kind: 'creatives', lead: 'a1' });
    expect(out.decision).toMatchObject({
      title: 'Pausar Imagen promo',
      kind: 'platform_change',
      changes: [
        {
          target: { platform: 'meta', level: 'ad', id: 'a3', name: 'Imagen promo' },
          rows: [{ field: 'status', before: 'Activo', after: 'En pausa' }],
        },
      ],
    });
  });

  it('names ads of one naming convention by what sets them apart; the change keeps the full name', () => {
    const grid = moduleOf(
      'creative-scale-pause',
      ready({
        items: [
          item('b1', 'BOFU|Oferta|Mes1|A1-PRECIO|Video', 'scale', 300, 9_000, 30),
          item('b2', 'BOFU|Oferta|Mes1|C4-FOTO|Imagen', 'scale', 100, 1_000, 10),
          item('b3', 'BOFU|Oferta|Mes1|B2-TEXTO|Imagen', 'pause', 500, 2_000, 4),
        ],
      }),
    );
    const out = liveTabHeadline({ tab: 'creative', modules: [grid], locale: 'es' });
    expect(out.text).toBe(
      'A1-PRECIO|Video trae más clases de prueba (30), pero C4-FOTO|Imagen tiene el costo por clase de prueba más bajo ($100 MXN).',
    );
    expect(out.decision?.title).toBe('Pausar B2-TEXTO|Imagen');
    expect(out.decision?.changes[0]?.target.name).toBe('BOFU|Oferta|Mes1|B2-TEXTO|Imagen');
    expect(out.decision?.ask).toContain('BOFU|Oferta|Mes1|B2-TEXTO|Imagen');

    // Names that share no leading segment stay whole.
    const mixed = moduleOf(
      'creative-scale-pause',
      ready({
        items: [
          item('c1', 'TOFU|Video|A', 'scale', 50, 500, 10),
          item('c2', 'BOFU|Video|B', 'scale', 60, 600, 10),
        ],
      }),
    );
    const whole = liveTabHeadline({ tab: 'creative', modules: [mixed], locale: 'es' });
    expect(whole.text).toContain('TOFU|Video|A');
  });

  it('says plainly when no creative has measured results', () => {
    const grid = moduleOf('creative-scale-pause', ready({ items: [] }));
    const out = liveTabHeadline({ tab: 'creative', modules: [grid], locale: 'en' });
    expect(out).toMatchObject({
      status: 'missing',
      text: 'There are no creatives with measured results to conclude from yet.',
    });
  });
});

it('a base tab response carries its opening; any other response parses without one', () => {
  const opening = liveTabHeadline({ tab: 'paid', modules: [], locale: 'es' });
  const headline = liveNowResponseSchema.shape.headline;
  expect(headline.safeParse(opening).success).toBe(true);
  expect(headline.safeParse(undefined).success).toBe(true);
});
