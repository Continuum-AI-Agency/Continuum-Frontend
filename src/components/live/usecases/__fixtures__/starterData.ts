// Invented reads for the default panels' modules, each in its own vocabulary: an organic module
// says reach and views, never spend or leads; every module that names a creative carries its
// picture (owner, 2026-12-17). The archetype fixtures fill anything not named here. The pictures
// are flat swatches, never a real creative; the names and figures are invented.

import {
  type ArchetypeData,
  ArchetypeDataSchemas,
  getLiveCatalogEntry,
  type LiveArchetype,
  type LiveFigure,
} from '@continuum/contracts';
import type { GalleryLocale } from '@/components/live/__gallery__/fixtures';

const money = (label: string, value: number, extra: Partial<LiveFigure> = {}): LiveFigure => ({
  label,
  value,
  unit: 'currency',
  currency: 'USD',
  ...extra,
});
const count = (label: string, value: number, extra: Partial<LiveFigure> = {}): LiveFigure => ({
  label,
  value,
  unit: 'count',
  ...extra,
});
const percent = (label: string, value: number): LiveFigure => ({ label, value, unit: 'percent' });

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

function wave(n: number, base: number, swing: number, drift: number): number[] {
  return Array.from({ length: n }, (_, i) =>
    Math.round(base + swing * Math.sin((i * 2 * Math.PI) / 7) + drift * i + ((i * 37) % 11) - 5),
  );
}

const delta = (value: number, good: boolean | null, versus: string) => ({
  value,
  kind: 'percent' as const,
  direction: value > 0 ? ('up' as const) : value < 0 ? ('down' as const) : ('flat' as const),
  good,
  versus,
});

type Reads = Partial<Record<string, unknown>>;

function reads(locale: GalleryLocale): Reads {
  const es = locale === 'es';
  const s = (spanish: string, english: string) => (es ? spanish : english);
  const versus = s('vs 7 días anteriores', 'vs previous 7 days');
  const month = days('2026-11-03', 28);
  const reach = wave(28, 4200, 900, 40);
  const views = wave(28, 9800, 1800, 70);
  const ad = (i: number) => s(`Anuncio ${i}`, `Ad ${i}`);
  const post = (i: number) => s(`Publicación ${i}`, `Post ${i}`);

  const channel = (
    key: string,
    name: string,
    spend: number,
    spendDelta: number,
    results: number,
    resultsDelta: number,
    cpr: number,
    cprDelta: number,
  ) => ({
    key,
    cells: {
      platform: { text: name },
      spend: {
        figure: money(s('Inversión', 'Spend'), spend, { delta: delta(spendDelta, null, versus) }),
      },
      results: {
        figure: count(s('Contactos', 'Leads'), results, {
          delta: delta(resultsDelta, true, versus),
        }),
      },
      cpr: {
        figure: money(s('Costo por contacto', 'Cost per lead'), cpr, {
          delta: delta(cprDelta, cprDelta < 0, versus),
        }),
      },
    },
  });

  const tile = (i: number, group: string, hue: number, cpr: number, spend: number) => ({
    id: `ad-${group}-${i}`,
    kind: i % 2 === 0 ? ('video' as const) : ('image' as const),
    thumbnailUrl: swatch(hue),
    caption: ad(i),
    group,
    figures: [
      money(s('Costo por contacto', 'Cost per lead'), cpr),
      money(s('Inversión', 'Spend'), spend),
      count(s('Contactos', 'Leads'), Math.round(spend / cpr)),
    ],
    entity: { level: 'ad' as const, id: `ad-${group}-${i}`, name: ad(i), platform: 'meta' },
  });

  const pictured = (
    label: (i: number) => string,
    figure: (i: number) => LiveFigure,
    rankedBy: string,
    hue: number,
    secondary?: (i: number) => LiveFigure[],
  ) => ({
    rankedBy,
    items: Array.from({ length: 6 }, (_, i) => ({
      key: `item-${i + 1}`,
      label: label(i + 1),
      figure: figure(i),
      thumbnailUrl: swatch(hue + i * 47),
      ...(secondary ? { secondary: secondary(i) } : {}),
    })),
  });

  // "Ritmo de presupuesto": spent against a month spend goal, and each campaign's projected close.
  // The strings are what the Backend's mapper writes (budgetPacingPlan.ts) for invented reads.
  const days17 = s('2026-11-01 a 2026-11-17', '2026-11-01 to 2026-11-17');
  const ratePer = (perDay: string) =>
    s(
      `Lo gastado más el promedio de 7 días completos (2026-11-11 a 2026-11-17), ${perDay} USD por día, en los días que faltan.`,
      `What was spent plus the average of 7 complete days (2026-11-11 to 2026-11-17), ${perDay} USD a day, over the days left.`,
    );
  const noPlan = s('Sin plan', 'No plan');
  const planPeriod = s('Periodo del plan (2026-11-01 a 2026-11-30)', 'Plan period (2026-11-01 to 2026-11-30)');
  const paceRow = (
    key: string,
    name: string,
    spent: number,
    today: string,
    projected: number,
    perDay: string,
    plan: { expected: number; total: number; gap: string; basis: string } | null,
  ) => ({
    key,
    cells: {
      scope: { text: name },
      status: {
        badge: plan
          ? { label: s('Por debajo del plan', 'Behind plan'), tone: 'warning' as const }
          : { label: noPlan, tone: 'neutral' as const },
      },
      gap: {
        figure: money(s('Diferencia a hoy', 'Gap to date'), plan ? spent - plan.expected : 0, {
          ...(plan ? { note: plan.gap } : { value: null }),
        }),
      },
      spent: {
        figure: money(`${s('Gastado', 'Spent')} · ${days17}`, spent, {
          note: s(`Días completos; hoy van ${today} USD más.`, `Complete days; today adds ${today} USD so far.`),
        }),
      },
      expected: {
        figure: money(s('Esperado a hoy', 'Expected by today'), plan?.expected ?? 0, {
          ...(plan ? {} : { value: null, note: s('Sin plan para este periodo.', 'No plan for this period.') }),
        }),
      },
      projected: {
        figure: money(s('Cierre proyectado', 'Projected close'), projected, { note: ratePer(perDay) }),
      },
      plan: {
        figure: money(s('Plan del periodo', 'Plan for the period'), plan?.total ?? 0, {
          ...(plan ? {} : { value: null }),
        }),
      },
      basis: {
        text: `${planPeriod} · ${plan ? plan.basis : s('sin plan: proyección al ritmo actual.', 'no plan: projected at the current pace.')}`,
      },
    },
  });

  return {
    'paid-channels-glance': {
      columns: [
        { key: 'platform', label: s('Canal', 'Channel'), kind: 'text' },
        { key: 'spend', label: s('Inversión', 'Spend'), kind: 'figure', align: 'end' },
        { key: 'results', label: s('Resultados', 'Results'), kind: 'figure', align: 'end' },
        {
          key: 'cpr',
          label: s('Costo por resultado', 'Cost per result'),
          kind: 'figure',
          align: 'end',
        },
      ],
      rows: [
        channel('meta', 'Meta', 12_400, 6, 620, 11, 20, -4),
        channel('google', 'Google Ads', 6_300, -3, 210, -8, 30, 5),
      ],
    },
    'paid-budget-pacing': {
      columns: [
        { key: 'scope', label: s('Cuenta o campaña', 'Account or campaign'), kind: 'text' },
        { key: 'status', label: s('Estado', 'Status'), kind: 'badge' },
        { key: 'gap', label: s('Diferencia a hoy', 'Gap to date'), kind: 'figure', align: 'end' },
        { key: 'spent', label: s('Gastado', 'Spent'), kind: 'figure', align: 'end' },
        {
          key: 'expected',
          label: s('Esperado a hoy', 'Expected by today'),
          kind: 'figure',
          align: 'end',
        },
        {
          key: 'projected',
          label: s('Cierre proyectado', 'Projected close'),
          kind: 'figure',
          align: 'end',
        },
        {
          key: 'plan',
          label: s('Plan del periodo', 'Plan for the period'),
          kind: 'figure',
          align: 'end',
        },
        { key: 'basis', label: s('Base', 'Basis'), kind: 'text' },
      ],
      rows: [
        paceRow(
          'account:act_100000000000001',
          `${s('Toda la cuenta', 'Whole account')} · act_100000000000001`,
          5714.35,
          '$149',
          10_004.35,
          '$330',
          {
            expected: 6233.33,
            total: 11_000,
            gap: s('8,3 % por debajo de lo esperado a hoy.', '8.3% below what was expected by today.'),
            basis: s('Meta de gasto en Home: $11.000 USD por mes.', 'Home spend goal: $11,000 USD a month.'),
          },
        ),
        paceRow('campaign:9000000000000001', s('Campaña A', 'Campaign A'), 2770.6, s('$72,00', '$72.00'), 4850.6, '$160', null),
        paceRow('campaign:9000000000000002', s('Campaña B', 'Campaign B'), 1904.78, s('$49,50', '$49.50'), 3334.78, '$110', null),
        paceRow('campaign:9000000000000003', s('Campaña C', 'Campaign C'), 1038.97, s('$27,00', '$27.00'), 1818.97, '$60,00', null),
      ],
    },
    'creative-scale-pause': {
      orderedBy: s(
        'Mayor inversión primero · últimos 14 días',
        'Highest spend first · last 14 days',
      ),
      groups: [
        { key: 'scale', label: s('Escalar', 'Scale'), tone: 'good' },
        { key: 'pause', label: s('Apagar', 'Pause'), tone: 'bad' },
      ],
      items: [
        tile(1, 'scale', 150, 14, 2_900),
        tile(2, 'scale', 190, 16, 2_100),
        tile(3, 'scale', 230, 17, 1_400),
        tile(4, 'scale', 110, 18, 900),
        tile(5, 'pause', 10, 62, 1_800),
        tile(6, 'pause', 340, 55, 1_100),
        tile(7, 'pause', 30, 48, 700),
      ],
    },
    'creative-angle-winners': {
      orderedBy: s(
        'El ganador de cada conjunto, por ángulo · últimos 14 días',
        "Each ad set's winner, by angle · last 14 days",
      ),
      groups: [
        { key: 'offer_discount', label: s('Oferta con descuento', 'Discount offer'), tone: 'good' },
        {
          key: 'risk_reversal_trial',
          label: s('Pruébalo antes de comprometerte', 'Try before you commit'),
          tone: 'good',
        },
        {
          key: 'unidentified',
          label: s('Ángulo sin identificar', 'Angle not identified'),
          tone: 'neutral',
        },
      ],
      items: [
        tile(1, 'offer_discount', 25, 12, 2_400),
        tile(2, 'offer_discount', 45, 15, 1_700),
        tile(3, 'offer_discount', 65, 19, 900),
        tile(4, 'risk_reversal_trial', 200, 16, 1_300),
        tile(5, 'unidentified', 280, 21, 800),
      ],
    },
    'paid-top-ads': pictured(
      ad,
      (i) => money(s('Costo por contacto', 'Cost per lead'), 14 + i * 3),
      s('Menor costo por contacto primero', 'Lowest cost per lead first'),
      150,
      (i) => [money(s('Inversión', 'Spend'), 2_900 - i * 380)],
    ),
    'creative-life': pictured(
      ad,
      (i) => percent(s('CTR contra su mejor semana', 'CTR against its best week'), -6 - i * 9),
      s('Los más cansados primero', 'Most fatigued first'),
      20,
      (i) => [count(s('Frecuencia', 'Frequency'), 2 + i)],
    ),
    'organic-top-posts': {
      orderedBy: s('Mayor alcance primero', 'Highest reach first'),
      items: Array.from({ length: 6 }, (_, i) => ({
        id: `post-${i + 1}`,
        kind: i % 3 === 0 ? ('video' as const) : ('image' as const),
        thumbnailUrl: swatch(260 + i * 47),
        caption: post(i + 1),
        figures: [
          count(s('Alcance', 'Reach'), 18_400 - i * 2_300),
          count(s('Interacciones', 'Interactions'), 940 - i * 110),
        ],
      })),
    },
    'organic-reels-retention': pictured(
      (i) => s(`Reel ${i}`, `Reel ${i}`),
      (i) => percent(s('Retención a 3 s', '3 s retention'), 71 - i * 6),
      s('Mayor retención primero', 'Highest retention first'),
      300,
      (i) => [count(s('Vistas', 'Views'), 22_000 - i * 2_800)],
    ),
    'paid-winning-angles': {
      rankedBy: s('Más victorias primero', 'Most wins first'),
      items: [
        [s('Precio de entrada', 'Entry price'), 64],
        [s('Testimonio de socio', 'Member testimonial'), 52],
        [s('Antes y después', 'Before and after'), 41],
        [s('Clase gratis', 'Free class'), 33],
      ].map(([label, rate], i) => ({
        key: `angle-${i}`,
        label: String(label),
        figure: percent(s('Gana contra sus pares', 'Wins against its peers'), Number(rate)),
      })),
    },
    'creative-hook-posts': {
      orderedBy: s(
        'Mejor interacción promedio primero · últimos 30 días',
        'Best average engagement first · last 30 days',
      ),
      groups: [
        { key: 'curiosity_gap', label: s('Brecha de curiosidad', 'Curiosity gap'), tone: 'good' },
        {
          key: 'problem_agitation',
          label: s('Agitar el problema', 'Problem agitation'),
          tone: 'good',
        },
      ],
      items: [
        ['curiosity_gap', 6.4],
        ['curiosity_gap', 5.1],
        ['curiosity_gap', 4.2],
        ['problem_agitation', 4.8],
        ['problem_agitation', 3.3],
      ].map(([group, rate], i) => ({
        id: `hook-post-${i + 1}`,
        kind: i % 2 === 0 ? ('image' as const) : ('video' as const),
        group: String(group),
        thumbnailUrl: swatch(40 + i * 61),
        caption: post(i + 1),
        figures: [
          percent(s('Tasa de interacción', 'Engagement rate'), Number(rate)),
          count(s('Alcance', 'Reach'), 9_800 - i * 1_200),
        ],
      })),
    },
    'organic-hook-leaderboard': {
      rankedBy: s('Mayor alcance promedio primero', 'Highest average reach first'),
      items: [
        [s('Pregunta directa', 'Direct question'), 14_200],
        [s('Dato sorprendente', 'Surprising fact'), 11_800],
        [s('Detrás de escena', 'Behind the scenes'), 9_300],
        [s('Tutorial rápido', 'Quick tutorial'), 7_600],
      ].map(([label, value], i) => ({
        key: `hook-${i}`,
        label: String(label),
        figure: count(s('Alcance promedio', 'Average reach'), Number(value)),
      })),
    },
    'organic-kpi-strip': {
      window: s('Últimos 7 días', 'Last 7 days'),
      figures: [
        count(s('Alcance', 'Reach'), 48_200, { delta: delta(9, true, versus) }),
        count(s('Vistas', 'Views'), 131_000, { delta: delta(14, true, versus) }),
        count(s('Cuentas que interactuaron', 'Accounts engaged'), 3_900, {
          delta: delta(-3, false, versus),
        }),
        count(s('Interacciones', 'Interactions'), 6_100, { delta: delta(5, true, versus) }),
        count(s('Nuevos seguidores', 'New followers'), 412, { delta: delta(18, true, versus) }),
        count(s('Vistas de reels', 'Reels views'), 88_000, { delta: delta(21, true, versus) }),
      ],
    },
    'organic-daily-trend': {
      unit: 'count',
      granularity: 'day',
      series: [
        {
          key: 'reach',
          label: s('Alcance', 'Reach'),
          points: month.map((t, i) => ({ t, value: reach[i] ?? null })),
        },
        {
          key: 'views',
          label: s('Vistas', 'Views'),
          points: month.map((t, i) => ({ t, value: views[i] ?? null })),
        },
      ],
      summary: count(s('Alcance', 'Reach'), 131_400),
    },
    'organic-period-compare': {
      basis: s('Este periodo contra el anterior', 'This period vs the one before'),
      subjects: [
        {
          key: 'this',
          label: s('Últimos 7 días', 'Last 7 days'),
          figures: [
            count(s('Alcance', 'Reach'), 48_200),
            count(s('Vistas', 'Views'), 131_000),
            count(s('Interacciones', 'Interactions'), 6_100),
          ],
        },
        {
          key: 'last',
          label: s('7 días anteriores', 'Previous 7 days'),
          figures: [
            count(s('Alcance', 'Reach'), 44_100),
            count(s('Vistas', 'Views'), 115_000),
            count(s('Interacciones', 'Interactions'), 5_800),
          ],
        },
      ],
      winnerKey: 'this',
    },
    'organic-format-mix': {
      dimension: s('Formato', 'Format'),
      total: count(s('Alcance', 'Reach'), 48_200),
      slices: [
        ['reels', 'Reels', 29_400],
        ['carousel', s('Carrusel', 'Carousel'), 11_600],
        ['image', s('Imagen', 'Image'), 5_300],
        ['story', s('Historias', 'Stories'), 1_900],
      ].map(([key, label, value]) => ({
        key: String(key),
        label: String(label),
        figure: count(s('Alcance', 'Reach'), Number(value)),
        share: Number(value) / 48_200,
      })),
    },
    'organic-audience-age': {
      dimension: s('Edad', 'Age'),
      total: count(s('Seguidores', 'Followers'), 21_000),
      slices: [
        ['18-24', 4_200],
        ['25-34', 8_900],
        ['35-44', 5_100],
        ['45-54', 1_900],
        ['55+', 900],
      ].map(([label, value]) => ({
        key: String(label),
        label: String(label),
        figure: count(s('Seguidores', 'Followers'), Number(value)),
        share: Number(value) / 21_000,
      })),
    },
  };
}

/** The invented read for one starter module, checked against its archetype; undefined when none. */
export function starterRead(type: string, locale: GalleryLocale): unknown {
  const data = reads(locale)[type];
  const archetype = getLiveCatalogEntry(type)?.archetype as LiveArchetype | undefined;
  if (data === undefined || !archetype) return undefined;
  return ArchetypeDataSchemas[archetype].parse(data) as ArchetypeData[LiveArchetype];
}
