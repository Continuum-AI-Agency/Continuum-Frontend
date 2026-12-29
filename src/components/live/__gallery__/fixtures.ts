// Invented fixtures for the Live gallery (/[locale]/live-gallery, dev only). Every payload is
// typed by the archetype schema from @continuum/contracts and parsed against it when built, so a
// contract change that breaks a fixture fails loudly here instead of drawing an invalid state.
//
// Nothing here is a real brand, account, campaign or figure: names are generic ("Campaign A",
// "Studio North"), the brand id is a nil-style uuid and the numbers are round. The V2 payloads come
// from the archetypes' own synthetic shape fixtures (../archetypes/__fixtures__/v2.ts), which are
// invented the same way. The recorded fixture beside them is NOT used: it holds real reads.
//
// Each fixture is built per locale (the labels a brand's reads would carry in that language), and
// a few archetypes carry extra variants so every visual form has a payload it fits (see items.ts).

import {
  type ArchetypeData,
  ArchetypeDataSchemas,
  type LiveArchetype,
  type LiveFigure,
  type LiveModule,
  type LiveSize,
} from '@continuum/contracts';
import { BOARD, BUBBLE_MAP, RETENTION, SANKEY, SCENARIO } from '../archetypes/__fixtures__/v2';

export type GalleryLocale = 'en' | 'es';

export const GALLERY_BRAND_ID = '00000000-0000-4000-8000-00000000a110';
/** The instant the fixtures are "read" at; the Playwright specs freeze the clock just after it. */
export const GALLERY_NOW = '2026-12-01T12:00:00.000Z';
/** A read this old is what the gallery shows as the stale state. */
export const GALLERY_STALE_AS_OF = '2026-10-15T09:00:00.000Z';

export type GalleryFixture = {
  /** Kebab id, unique across fixtures: `<archetype>` for the primary one, `<archetype>-<variant>`. */
  key: string;
  archetype: LiveArchetype;
  size: LiveSize;
  title: string;
  data: unknown;
};

const say = (locale: GalleryLocale, en: string, es: string) => (locale === 'es' ? es : en);

const money = (label: string, value: number | null, extra: Partial<LiveFigure> = {}) =>
  ({ label, value, unit: 'currency', currency: 'USD', ...extra }) satisfies LiveFigure;
const count = (label: string, value: number | null, extra: Partial<LiveFigure> = {}) =>
  ({ label, value, unit: 'count', ...extra }) satisfies LiveFigure;
const percent = (label: string, value: number | null, extra: Partial<LiveFigure> = {}) =>
  ({ label, value, unit: 'percent', ...extra }) satisfies LiveFigure;

/** A flat, text-free swatch: a thumbnail that needs no network and carries no real creative. */
function swatch(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="hsl(${hue} 55% 62%)"/><circle cx="84" cy="38" r="18" fill="hsl(${hue} 60% 82%)"/><rect x="14" y="78" width="92" height="28" rx="6" fill="hsl(${hue} 45% 42%)"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function days(from: string, n: number): string[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) =>
    new Date(start + i * 86_400_000).toISOString().slice(0, 10),
  );
}

/** A deterministic wave, so a series looks like a week-shaped read without any randomness. */
function wave(n: number, base: number, swing: number, drift: number): number[] {
  return Array.from({ length: n }, (_, i) =>
    Math.round(base + swing * Math.sin((i * 2 * Math.PI) / 7) + drift * i + ((i * 37) % 11) - 5),
  );
}

function typed<A extends LiveArchetype>(
  key: string,
  archetype: A,
  size: LiveSize,
  title: string,
  data: ArchetypeData[A],
): GalleryFixture {
  return { key, archetype, size, title, data: ArchetypeDataSchemas[archetype].parse(data) };
}

export function galleryFixtures(locale: GalleryLocale): GalleryFixture[] {
  const s = (en: string, es: string) => say(locale, en, es);
  const month = days('2026-11-03', 28);
  const leads = wave(28, 120, 30, 1.5);
  const spend = wave(28, 900, 160, 6);
  const campaigns = [
    s('Campaign A', 'Campaña A'),
    s('Campaign B', 'Campaña B'),
    s('Campaign C', 'Campaña C'),
    s('Campaign D', 'Campaña D'),
    s('Campaign E', 'Campaña E'),
    s('Campaign F', 'Campaña F'),
  ];
  const versus = s('vs previous 28 days', 'vs 28 días anteriores');

  return [
    typed('metric_hero', 'metric_hero', 'M', s('Leads this month', 'Leads este mes'), {
      figure: count('Leads', 1240, {
        delta: { value: 12, kind: 'percent', direction: 'up', good: true, versus },
      }),
      target: count(s('Goal', 'Meta'), 1500),
      context: s('On pace to reach the goal by the 28th.', 'Al ritmo para llegar a la meta el 28.'),
      spark: month.slice(-10).map((t, i) => ({ t, value: leads[18 + i] ?? null })),
      badge: { label: s('On track', 'En camino'), tone: 'good' },
    }),
    typed('kpi_strip', 'kpi_strip', 'L', s('Paid overview', 'Resumen pagado'), {
      window: s('Last 28 days', 'Últimos 28 días'),
      figures: [
        money(s('Spend', 'Inversión'), 25_400, {
          delta: { value: 4, kind: 'percent', direction: 'up', good: null, versus },
        }),
        count('Leads', 1240, {
          delta: { value: 12, kind: 'percent', direction: 'up', good: true, versus },
        }),
        money(s('Cost per lead', 'Costo por lead'), 20.5, {
          delta: { value: -7, kind: 'percent', direction: 'down', good: true, versus },
        }),
        percent('CTR', 1.8),
      ],
    }),
    typed('timeseries', 'timeseries', 'L', s('Daily leads by channel', 'Leads diarios por canal'), {
      unit: 'count',
      granularity: 'day',
      series: [
        {
          key: 'search',
          label: s('Search', 'Búsqueda'),
          points: month.map((t, i) => ({ t, value: leads[i] ?? null })),
        },
        {
          key: 'social',
          label: s('Social', 'Social'),
          points: month.map((t, i) => ({
            t,
            value: Math.round((leads[i] ?? 0) * 0.6 + ((i * 13) % 9)),
          })),
        },
      ],
      reference: count(s('Daily goal', 'Meta diaria'), 140),
      summary: count('Leads', 5420),
      eventMarks: {
        events: [
          {
            date: '2026-11-14',
            type: 'budget_change',
            label: s('Budget +20% on Campaign A', 'Presupuesto +20% en Campaña A'),
            source: 'Optimizer',
          },
        ],
        thresholds: [],
      },
    }),
    typed('timeseries-spend', 'timeseries', 'L', s('Daily spend', 'Inversión diaria'), {
      unit: 'currency',
      currency: 'USD',
      granularity: 'day',
      series: [
        {
          key: 'spend',
          label: s('Spend', 'Inversión'),
          points: month.map((t, i) => ({ t, value: spend[i] ?? null })),
        },
      ],
      summary: money(s('Spend', 'Inversión'), 25_400),
    }),
    typed(
      'comparison',
      'comparison',
      'L',
      s('This week vs last week', 'Esta semana vs la anterior'),
      {
        basis: s('This week vs last week', 'Esta semana vs la anterior'),
        subjects: [
          {
            key: 'this',
            label: s('This week', 'Esta semana'),
            figures: [
              count('Leads', 310),
              count(s('Clicks', 'Clics'), 4200),
              count(s('Sales', 'Ventas'), 42),
            ],
          },
          {
            key: 'last',
            label: s('Last week', 'Semana anterior'),
            figures: [
              count('Leads', 270),
              count(s('Clicks', 'Clics'), 3900),
              count(s('Sales', 'Ventas'), 35),
            ],
          },
        ],
        winnerKey: 'this',
        verdict: s(
          'This week brought more leads for less.',
          'Esta semana trajo más leads por menos.',
        ),
      },
    ),
    typed(
      'ranked_list',
      'ranked_list',
      'M',
      s('Cost per lead by campaign', 'Costo por lead por campaña'),
      {
        rankedBy: s('Lowest cost per lead first', 'Menor costo por lead primero'),
        items: campaigns.map((label, i) => ({
          key: `c${i + 1}`,
          label,
          sublabel: i % 2 === 0 ? 'Meta' : 'Google',
          figure: money(
            s('Cost per lead', 'Costo por lead'),
            [14, 17.5, 21, 24, 29, 35][i] ?? null,
          ),
          secondary: [
            count('Leads', [220, 180, 150, 120, 90, 60][i] ?? null),
            percent('CTR', [2.4, 2.1, 1.8, 1.5, 1.2, 0.9][i] ?? null),
          ],
          ...(i === 5
            ? { badge: { label: s('Above cap', 'Sobre el tope'), tone: 'bad' as const } }
            : {}),
        })),
        more: 3,
      },
    ),
    typed('table', 'table', 'L', s('Campaigns', 'Campañas'), {
      columns: [
        { key: 'name', label: s('Campaign', 'Campaña'), kind: 'text' },
        { key: 'spend', label: s('Spend', 'Inversión'), kind: 'figure', align: 'end' },
        { key: 'leads', label: 'Leads', kind: 'figure', align: 'end' },
        { key: 'status', label: s('Status', 'Estado'), kind: 'badge' },
      ],
      rows: campaigns.slice(0, 5).map((name, i) => ({
        key: `r${i + 1}`,
        cells: {
          name: { text: name },
          spend: {
            figure: money(s('Spend', 'Inversión'), [6200, 5100, 4800, 3900, 2400][i] ?? null),
          },
          leads: { figure: count('Leads', [310, 260, 190, 150, 80][i] ?? null) },
          status: {
            badge:
              i === 4
                ? { label: s('Paused', 'Pausada'), tone: 'warning' }
                : { label: s('Active', 'Activa'), tone: 'good' },
          },
        },
      })),
    }),
    typed('breakdown', 'breakdown', 'M', s('Spend by platform', 'Inversión por plataforma'), {
      dimension: s('Platform', 'Plataforma'),
      total: money(s('Spend', 'Inversión'), 25_400),
      slices: [
        {
          key: 'meta',
          label: 'Meta',
          figure: money(s('Spend', 'Inversión'), 12_000),
          share: 0.472,
        },
        {
          key: 'google',
          label: 'Google',
          figure: money(s('Spend', 'Inversión'), 8_400),
          share: 0.331,
        },
        {
          key: 'tiktok',
          label: 'TikTok',
          figure: money(s('Spend', 'Inversión'), 3_500),
          share: 0.138,
        },
        {
          key: 'other',
          label: s('Other', 'Otros'),
          figure: money(s('Spend', 'Inversión'), 1_500),
          share: 0.059,
        },
      ],
    }),
    typed('funnel', 'funnel', 'M', s('From impression to sale', 'De impresión a venta'), {
      stages: [
        {
          key: 'imp',
          label: s('Impressions', 'Impresiones'),
          figure: count(s('Impressions', 'Impresiones'), 480_000),
          fromPrevious: null,
        },
        {
          key: 'clk',
          label: s('Clicks', 'Clics'),
          figure: count(s('Clicks', 'Clics'), 8_600),
          fromPrevious: 0.018,
        },
        { key: 'lead', label: 'Leads', figure: count('Leads', 1_240), fromPrevious: 0.144 },
        {
          key: 'sale',
          label: s('Sales', 'Ventas'),
          figure: count(s('Sales', 'Ventas'), 150),
          fromPrevious: 0.121,
        },
      ],
      leakKey: 'clk',
    }),
    typed('feed', 'feed', 'M', s('What changed', 'Qué cambió'), {
      items: [
        {
          id: 'f1',
          at: '2026-12-01T10:00:00.000Z',
          title: s('Budget raised on Campaign A', 'Presupuesto subido en Campaña A'),
          body: s('From 200 to 240 per day.', 'De 200 a 240 por día.'),
          actor: 'Optimizer',
          tone: 'info',
        },
        {
          id: 'f2',
          at: '2026-11-30T16:30:00.000Z',
          title: s('Cost per lead above cap', 'Costo por lead sobre el tope'),
          actor: 'Watchman',
          tone: 'warning',
          figure: money(s('Cost per lead', 'Costo por lead'), 35),
        },
        {
          id: 'f3',
          at: '2026-11-29T08:15:00.000Z',
          title: s('New video launched', 'Nuevo video publicado'),
          actor: s('Alex (team)', 'Alex (equipo)'),
          tone: 'good',
        },
      ],
      more: 4,
    }),
    // A feed of posts, as a competitor's posts read: each row names a post and carries its
    // picture, except one the platform gave none for (the placeholder).
    typed('feed-posts', 'feed', 'M', s('Competitor posts', 'Publicaciones de la competencia'), {
      items: [
        {
          id: 'p1',
          at: '2026-12-01T09:40:00.000Z',
          title: 'Studio North · Reel',
          body: s(
            'Three moves for a stronger back in ten minutes.',
            'Tres ejercicios para la espalda en diez minutos.',
          ),
          actor: 'Studio North',
          figure: count(s('Views', 'Vistas'), 12_400),
          thumbnailUrl: swatch(150),
          action: { label: s('Open', 'Abrir'), kind: 'href', value: 'https://example.com/p/1' },
        },
        {
          id: 'p2',
          at: '2026-11-30T18:05:00.000Z',
          title: s('Club Ola · Carousel', 'Club Ola · Carrusel'),
          body: s(
            'Our new morning schedule, class by class.',
            'El nuevo horario de la mañana, clase por clase.',
          ),
          actor: 'Club Ola',
          figure: count('Likes', 860),
          thumbnailUrl: swatch(30),
          action: { label: s('Open', 'Abrir'), kind: 'href', value: 'https://example.com/p/2' },
        },
        {
          id: 'p3',
          at: '2026-11-29T15:20:00.000Z',
          title: s('Studio North · Post', 'Studio North · Publicación'),
          body: s(
            'A member story: six months, one goal.',
            'Historia de un socio: seis meses, una meta.',
          ),
          actor: 'Studio North',
          figure: count('Likes', 310),
          action: { label: s('Open', 'Abrir'), kind: 'href', value: 'https://example.com/p/3' },
        },
        {
          id: 'p4',
          at: '2026-11-28T11:00:00.000Z',
          title: 'Ola Fit · Reel',
          body: s('What a first week looks like.', 'Así es la primera semana.'),
          actor: 'Ola Fit',
          figure: count(s('Views', 'Vistas'), 5_900),
          thumbnailUrl: swatch(270),
          action: { label: s('Open', 'Abrir'), kind: 'href', value: 'https://example.com/p/4' },
        },
      ],
      more: 6,
    }),
    typed('alert', 'alert', 'M', s('Cost per lead alert', 'Alerta de costo por lead'), {
      severity: 'warning',
      headline: s(
        'Campaign F costs more per lead than your cap',
        'Campaña F cuesta más por lead que tu tope',
      ),
      body: s('It has been above the cap for 3 days.', 'Lleva 3 días por encima del tope.'),
      observed: money(s('Cost per lead', 'Costo por lead'), 35),
      threshold: money(s('Cap', 'Tope'), 25),
      firedAt: '2026-12-01T09:00:00.000Z',
      actions: [
        {
          label: s('Ask why', 'Preguntar por qué'),
          kind: 'ask',
          value: 'Why is Campaign F above the cap?',
        },
      ],
    }),
    typed('calendar', 'calendar', 'L', s('Publishing plan', 'Plan de publicación'), {
      from: '2026-11-30',
      to: '2026-12-06',
      events: [
        {
          id: 'e1',
          date: '2026-12-01',
          time: '10:00',
          title: s('Product reel', 'Reel de producto'),
          channel: 'Instagram',
          status: s('Scheduled', 'Programado'),
          tone: 'info',
        },
        {
          id: 'e2',
          date: '2026-12-02',
          time: '18:30',
          title: s('Customer story', 'Historia de cliente'),
          channel: 'TikTok',
          status: s('Draft', 'Borrador'),
          tone: 'neutral',
        },
        {
          id: 'e3',
          date: '2026-12-04',
          title: s('Weekly tips', 'Consejos de la semana'),
          channel: 'LinkedIn',
          status: s('Published', 'Publicado'),
          tone: 'good',
        },
      ],
    }),
    typed('media_grid', 'media_grid', 'L', s('Creatives by leads', 'Creativos por leads'), {
      orderedBy: s('Most leads first', 'Más leads primero'),
      items: [210, 150, 120, 80].map((value, i) => ({
        id: `m${i + 1}`,
        kind: i === 1 ? ('video' as const) : ('image' as const),
        thumbnailUrl: swatch(200 + i * 40),
        caption: s(`Creative ${i + 1}`, `Creativo ${i + 1}`),
        figures: [
          count('Leads', value),
          money(s('Cost per lead', 'Costo por lead'), [16, 19, 22, 30][i] ?? null),
        ],
      })),
    }),
    typed('gauge', 'gauge', 'S', s('Budget used', 'Presupuesto usado'), {
      figure: percent(s('Budget used', 'Presupuesto usado'), 68),
      min: 0,
      max: 100,
      target: 75,
      bands: [
        { from: 0, to: 60, tone: 'neutral' },
        { from: 60, to: 90, tone: 'good' },
        { from: 90, to: 100, tone: 'warning' },
      ],
      verdict: s('Slightly behind pace for the month.', 'Un poco por debajo del ritmo del mes.'),
    }),
    typed('questionnaire', 'questionnaire', 'M', s('About your business', 'Sobre tu negocio'), {
      questions: [
        {
          key: 'goal',
          question: s('What counts as a result for you?', '¿Qué cuenta como resultado para ti?'),
          options: [
            s('A lead', 'Un lead'),
            s('A sale', 'Una venta'),
            s('A booking', 'Una reserva'),
          ],
          allowText: true,
          why: s(
            'So costs are read against the right result.',
            'Para leer los costos contra el resultado correcto.',
          ),
          answer: null,
        },
        {
          key: 'margin',
          question: s('What is your average margin?', '¿Cuál es tu margen promedio?'),
          options: [],
          allowText: true,
          answer: '30%',
        },
      ],
      score: 50,
    }),
    typed(
      'executable_form',
      'executable_form',
      'M',
      s('Raise the budget', 'Subir el presupuesto'),
      {
        tool: 'paid_manage',
        previewAction: 'budget_preview',
        confirmAction: 'budget_confirm',
        writesPlatform: true,
        summary: s('Raise Campaign A to 240 per day.', 'Subir Campaña A a 240 por día.'),
        fields: [
          {
            key: 'budget',
            label: s('Daily budget', 'Presupuesto diario'),
            kind: 'currency',
            value: '240',
            current: '200',
            currency: 'USD',
            min: 1,
            required: true,
          },
          {
            key: 'note',
            label: s('Note', 'Nota'),
            kind: 'text',
            value: null,
            required: false,
            help: s('Optional.', 'Opcional.'),
          },
        ],
      },
    ),
    typed('narrative', 'narrative', 'M', s('What happened this week', 'Qué pasó esta semana'), {
      headline: s('Leads grew while costs fell', 'Los leads crecieron y los costos bajaron'),
      paragraphs: [
        s(
          'Campaign A carried most of the growth after its budget rose on the 14th.',
          'Campaña A llevó la mayor parte del crecimiento después de subir su presupuesto el 14.',
        ),
        s(
          'Campaign F stays above the cost cap and is worth a look.',
          'Campaña F sigue sobre el tope de costo y vale la pena revisarla.',
        ),
      ],
      figures: [count('Leads', 310), money(s('Cost per lead', 'Costo por lead'), 20.5)],
      attribution: 'Jaina',
    }),
    typed(
      'sankey',
      'sankey',
      'L',
      s('Where the budget went', 'A dónde fue el presupuesto'),
      SANKEY,
    ),
    typed(
      'scenario',
      'scenario',
      'L',
      s('If you move the budget', 'Si mueves el presupuesto'),
      SCENARIO,
    ),
    typed('retention', 'retention', 'M', s('Video retention', 'Retención del video'), RETENTION),
    typed(
      'bubble_map',
      'bubble_map',
      'L',
      s('Angles vs competitors', 'Ángulos vs competidores'),
      BUBBLE_MAP,
    ),
    typed('board', 'board', 'L', s('Campaign board', 'Tablero de campañas'), BOARD),

    // Variants, so every visual form has a payload it can draw (see items.ts).
    typed('kpi_strip-wide', 'kpi_strip', 'L', s('Account health', 'Salud de la cuenta'), {
      window: s('Last 7 days', 'Últimos 7 días'),
      figures: [
        count(s('Impressions', 'Impresiones'), 120_000),
        count(s('Clicks', 'Clics'), 2_100),
        count('Leads', 310),
        count(s('Sales', 'Ventas'), 42),
        money(s('Spend', 'Inversión'), 6_200),
        percent('CTR', 1.75),
      ],
    }),
    typed(
      'ranked_list-creatives',
      'ranked_list',
      'L',
      s('Top creatives by leads', 'Mejores creativos por leads'),
      {
        rankedBy: s('Most leads first', 'Más leads primero'),
        items: [240, 180, 140, 95, 60].map((value, i) => ({
          key: `k${i + 1}`,
          label: s(`Creative ${i + 1}`, `Creativo ${i + 1}`),
          figure: count('Leads', value),
          thumbnailUrl: swatch(20 + i * 50),
        })),
      },
    ),
    typed('comparison-single', 'comparison', 'M', s('Leads by platform', 'Leads por plataforma'), {
      basis: s('Meta vs Google vs TikTok', 'Meta vs Google vs TikTok'),
      subjects: [
        { key: 'meta', label: 'Meta', figures: [count('Leads', 640)] },
        { key: 'google', label: 'Google', figures: [count('Leads', 420)] },
        { key: 'tiktok', label: 'TikTok', figures: [count('Leads', 180)] },
      ],
    }),
    typed('metric_hero-count', 'metric_hero', 'S', s('New customers', 'Clientes nuevos'), {
      figure: count(s('Customers', 'Clientes'), 48, {
        delta: { value: -8, kind: 'percent', direction: 'down', good: false, versus },
      }),
    }),

    // Stress variants with the shapes real reads arrive in (items.ts draws a few forms with them):
    // marks that pile up on one day, ad names with no spaces, more parts than colours, creatives
    // whose signed thumbnail link has expired. Invented names and figures, like the rest.
    typed(
      'timeseries-events',
      'timeseries',
      'L',
      s('Daily cost per result by campaign', 'Costo por resultado diario por campaña'),
      {
        unit: 'currency',
        currency: 'USD',
        granularity: 'day',
        series: campaigns.slice(0, 3).map((label, k) => ({
          key: `cpr${k + 1}`,
          label,
          // Days without a result have no cost per result: the line has gaps.
          points: month.map((t, i) => ({
            t,
            value: (i + k) % 4 === 3 ? null : 20 + (((i + 3) * (k + 7)) % 13) + k * 4,
          })),
        })),
        summary: money(s('Cost per result', 'Costo por resultado'), 27.5),
        eventMarks: {
          events: [
            ...[
              s(
                'Decision · Messages: 5 recommendations decided',
                'Decisión · Mensajes: 5 recomendaciones decididas',
              ),
              s(
                'Decision · Scheduled visits: 4 recommendations decided',
                'Decisión · Visitas agendadas: 4 recomendaciones decididas',
              ),
            ].map((label) => ({
              date: '2026-11-10',
              type: 'decision' as const,
              label,
              source: 'Optimizer',
            })),
            ...[
              s(
                'Budget · Messages: +15% on Campaign A',
                'Presupuesto · Mensajes: +15% en Campaña A',
              ),
              s(
                'Budget · Scheduled visits: −10% on Campaign B',
                'Presupuesto · Visitas agendadas: −10% en Campaña B',
              ),
            ].map((label) => ({
              date: '2026-11-10',
              type: 'budget_change' as const,
              label,
              source: 'Optimizer',
            })),
            {
              date: '2026-11-12',
              type: 'external_date',
              label: s('Payday', 'Quincena'),
              source: s('Calendar', 'Calendario'),
            },
            ...days('2026-11-13', 6).map((date) => ({
              date,
              type: 'budget_change' as const,
              label: s(
                'Budget · Messages: +5% on Campaign C',
                'Presupuesto · Mensajes: +5% en Campaña C',
              ),
              source: 'Optimizer',
            })),
            {
              date: '2026-11-26',
              type: 'decision',
              label: s(
                'Decision · Messages: 2 recommendations decided',
                'Decisión · Mensajes: 2 recomendaciones decididas',
              ),
              source: 'Optimizer',
            },
            {
              date: '2026-11-30',
              type: 'external_date',
              label: s('Payday', 'Quincena'),
              source: s('Calendar', 'Calendario'),
            },
          ],
          thresholds: [],
        },
      },
    ),
    typed('table-ads', 'table', 'L', s('Ads by spend', 'Anuncios por inversión'), {
      columns: [
        { key: 'ad', label: s('Ad', 'Anuncio'), kind: 'entity' },
        { key: 'spend', label: s('Spend', 'Inversión'), kind: 'figure', align: 'end' },
      ],
      rows: [9500, 8700, 2700, 2600, 2000, 1900, 1700, 1500, 1200, 900].map((value, i) => {
        const name = s(
          `BOFU|Offer|FirstMonth|Nov26-A${i + 1}-PRICE|Video`,
          `BOFU|Oferta|PrimerMes|Nov26-A${i + 1}-PRECIO|Video`,
        );
        return {
          key: `ad${i + 1}`,
          cells: {
            ad: { entity: { id: `ad${i + 1}`, name, level: 'ad', platform: 'meta' } },
            spend: { figure: money(s('Spend', 'Inversión'), value) },
          },
        };
      }),
    }),
    typed(
      'media_grid-expired',
      'media_grid',
      'L',
      s('Winning creative by ad set', 'Creativo ganador por ad set'),
      {
        orderedBy: s('Lowest cost per result first', 'Menor costo por resultado primero'),
        items: [27, 30, 33, 36, 38, 50].map((value, i) => {
          const name = s(
            [
              'NORTH // 1 IMAGE FIRST MONTH // NOVEMBER',
              'CENTER // 2 VIDEO FIRST MONTH // NOVEMBER',
              'SOUTH // IMAGE 1 FIRST MONTH // NOVEMBER',
              'NOVEMBER//EAST // 1 VIDEO FIRST MONTH',
              'WEST // 3 CAROUSEL FIRST MONTH // NOVEMBER',
              'NORTH // 2 VIDEO THREE MONTHS // NOVEMBER',
            ][i] ?? '',
            [
              'NORTE // 1 IMAGEN PRIMER MES // NOVIEMBRE',
              'CENTRO // 2 VIDEO PRIMER MES // NOVIEMBRE',
              'SUR // IMAGEN 1 PRIMER MES // NOVIEMBRE',
              'NOVIEMBRE//ORIENTE // 1 VIDEO PRIMER MES',
              'PONIENTE // 3 CARRUSEL PRIMER MES // NOVIEMBRE',
              'NORTE // 2 VIDEO TRES MESES // NOVIEMBRE',
            ][i] ?? '',
          );
          return {
            id: `x${i + 1}`,
            kind: i % 2 === 1 ? ('video' as const) : ('image' as const),
            // A signed platform link past its end (`oe`, hex seconds, is in 2020): the tile draws
            // the name instead, without asking the network.
            thumbnailUrl: `https://scontent.example.fbcdn.net/v/thumb-${i + 1}.jpg?oe=5F000000`,
            entity: { id: `x${i + 1}`, name, level: 'ad', platform: 'meta' },
            caption: name,
            figures: [money(s('Cost per result', 'Costo por resultado'), value)],
          };
        }),
      },
    ),
  ];
}

/** A fixture as the Live service would store it on a canvas, in one envelope state. */
export function galleryModule(
  fixture: GalleryFixture,
  envelope: LiveModule['envelope'],
  stateKey: string,
): LiveModule {
  return {
    id: stableUuid(`${fixture.key}:${stateKey}`),
    brandId: GALLERY_BRAND_ID,
    canvasId: stableUuid('gallery-canvas'),
    type: `gallery-${fixture.key}`,
    archetype: fixture.archetype,
    title: fixture.title,
    reason: '',
    origin: 'system',
    sessionRef: null,
    params: {},
    spec: { tool: 'gallery', args: {} },
    envelope,
    zone: fixture.size === 'L' || fixture.size === 'XL' ? 'focus' : 'rail',
    size: fixture.size,
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: GALLERY_NOW,
    updatedAt: GALLERY_NOW,
    seq: 1,
  };
}

/** A deterministic uuid-shaped id from a seed (fixture bookkeeping only, never a real id). */
function stableUuid(seed: string): string {
  const digits: string[] = [];
  let hash = 7;
  for (let round = 0; digits.length < 32; round += 1) {
    for (const char of `${seed}:${round}`) hash = (hash * 31 + char.charCodeAt(0)) % 4_294_967_291;
    digits.push(...hash.toString(16).padStart(8, '0').slice(-4));
  }
  const hex = digits.join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
