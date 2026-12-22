// Sample payloads the library previews draw: one per archetype, so a person sees the module's
// form before adding it. They are SAMPLE SHAPES — round numbers, generic labels, no brand, no
// account, no client — never a real read (this repository is public). samples.test.ts proves each
// one matches its archetype's schema, so a preview can never draw a payload a renderer refuses.

import {
  type ArchetypeData,
  type LiveArchetype,
  type LiveFigure,
  type LiveLocale,
  type LiveModule,
  type LiveSize,
  liveReady,
} from '@continuum/contracts';
import { BOARD, BUBBLE_MAP, RETENTION, SANKEY, SCENARIO } from '../archetypes/__fixtures__/v2';

/** Not a brand: the nil-style uuid marks every preview module. */
export const PREVIEW_BRAND_ID = '00000000-0000-4000-8000-0000000011b0';
const PREVIEW_AT = '2026-01-01T00:00:00.000Z';

type Say = (es: string, en: string) => string;

const count = (label: string, value: number, delta?: LiveFigure['delta']): LiveFigure => ({
  label,
  value,
  unit: 'count',
  ...(delta ? { delta } : {}),
});
const money = (label: string, value: number, delta?: LiveFigure['delta']): LiveFigure => ({
  label,
  value,
  unit: 'currency',
  currency: 'USD',
  ...(delta ? { delta } : {}),
});
const up = (value: number, good: boolean | null = true): LiveFigure['delta'] => ({
  value,
  kind: 'percent',
  direction: 'up',
  good,
});
const down = (value: number, good: boolean | null = true): LiveFigure['delta'] => ({
  value,
  kind: 'percent',
  direction: 'down',
  good,
});

function days(n: number): string[] {
  const start = Date.parse('2026-01-01T00:00:00Z');
  return Array.from({ length: n }, (_, i) =>
    new Date(start + i * 86_400_000).toISOString().slice(0, 10),
  );
}

/** A gentle, deterministic wave: reads as a trend, carries no meaning. */
const wave = (base: number, i: number) => Math.round(base * (1 + 0.18 * Math.sin(i / 2) + i / 40));

function sampleData(archetype: LiveArchetype, say: Say): unknown {
  switch (archetype) {
    case 'metric_hero':
      return {
        figure: money(say('Costo por resultado', 'Cost per result'), 12.5, down(8)),
        spark: days(14).map((t, i) => ({ t, value: wave(12, i) })),
      } satisfies ArchetypeData['metric_hero'];
    case 'kpi_strip':
      return {
        window: say('Últimos 7 días', 'Last 7 days'),
        figures: [
          money(say('Inversión', 'Spend'), 1200, up(5, null)),
          count(say('Resultados', 'Results'), 96, up(12)),
          money(say('Costo por resultado', 'Cost per result'), 12.5, down(6)),
          count(say('Alcance', 'Reach'), 48000, up(3)),
        ],
      } satisfies ArchetypeData['kpi_strip'];
    case 'timeseries':
      return {
        unit: 'count',
        granularity: 'day',
        series: [
          {
            key: 'results',
            label: say('Resultados', 'Results'),
            points: days(14).map((t, i) => ({ t, value: wave(14, i) })),
          },
        ],
      } satisfies ArchetypeData['timeseries'];
    case 'comparison':
      return {
        basis: say('Esta semana vs la anterior', 'This week vs last week'),
        subjects: [
          {
            key: 'now',
            label: say('Esta semana', 'This week'),
            figures: [count(say('Resultados', 'Results'), 96), money(say('Costo', 'Cost'), 12.5)],
          },
          {
            key: 'before',
            label: say('Semana anterior', 'Last week'),
            figures: [count(say('Resultados', 'Results'), 84), money(say('Costo', 'Cost'), 13.4)],
          },
        ],
        winnerKey: 'now',
      } satisfies ArchetypeData['comparison'];
    case 'ranked_list':
      return {
        rankedBy: say('Más resultados primero', 'Most results first'),
        items: ['A', 'B', 'C', 'D'].map((letter, i) => ({
          key: letter,
          label: say(`Campaña ${letter}`, `Campaign ${letter}`),
          figure: count(say('Resultados', 'Results'), 60 - i * 13),
        })),
      } satisfies ArchetypeData['ranked_list'];
    case 'table':
      return {
        columns: [
          { key: 'name', label: say('Nombre', 'Name'), kind: 'text' },
          { key: 'spend', label: say('Inversión', 'Spend'), kind: 'figure', align: 'end' },
          { key: 'results', label: say('Resultados', 'Results'), kind: 'figure', align: 'end' },
        ],
        rows: ['A', 'B', 'C'].map((letter, i) => ({
          key: letter,
          cells: {
            name: { text: say(`Conjunto ${letter}`, `Ad set ${letter}`) },
            spend: { figure: money(say('Inversión', 'Spend'), 400 - i * 90) },
            results: { figure: count(say('Resultados', 'Results'), 36 - i * 8) },
          },
        })),
      } satisfies ArchetypeData['table'];
    case 'breakdown':
      return {
        dimension: say('Edad', 'Age'),
        slices: [
          ['18-24', 0.22],
          ['25-34', 0.38],
          ['35-44', 0.26],
          ['45+', 0.14],
        ].map(([label, share]) => ({
          key: String(label),
          label: String(label),
          share: Number(share),
          figure: count(say('Resultados', 'Results'), Math.round(Number(share) * 100)),
        })),
      } satisfies ArchetypeData['breakdown'];
    case 'funnel':
      return {
        stages: [
          { key: 'seen', label: say('Impresiones', 'Impressions'), value: 40000, from: null },
          { key: 'click', label: say('Clics', 'Clicks'), value: 1200, from: 0.03 },
          { key: 'result', label: say('Resultados', 'Results'), value: 96, from: 0.08 },
        ].map((stage) => ({
          key: stage.key,
          label: stage.label,
          figure: count(stage.label, stage.value),
          fromPrevious: stage.from,
        })),
        leakKey: 'click',
      } satisfies ArchetypeData['funnel'];
    case 'feed':
      return {
        items: [
          [say('Presupuesto ajustado', 'Budget adjusted'), 'Optimizer'],
          [say('Nuevo anuncio activo', 'New ad live'), say('Persona', 'Person')],
          [say('Alerta resuelta', 'Alert resolved'), 'Scout'],
        ].map(([title, actor], i) => ({
          id: `feed-${i}`,
          at: `2026-01-0${3 - i}T10:00:00.000Z`,
          title: String(title),
          actor: String(actor),
        })),
      } satisfies ArchetypeData['feed'];
    case 'alert':
      return {
        severity: 'warning',
        headline: say('El costo por resultado subió', 'Cost per result went up'),
        observed: money(say('Costo por resultado', 'Cost per result'), 18),
        threshold: money(say('Límite', 'Limit'), 15),
      } satisfies ArchetypeData['alert'];
    case 'calendar':
      return {
        from: '2026-01-05',
        to: '2026-01-11',
        events: [
          ['2026-01-05', say('Publicación', 'Post'), 'Instagram'],
          ['2026-01-07', say('Reel', 'Reel'), 'Instagram'],
          ['2026-01-09', say('Historia', 'Story'), 'Facebook'],
        ].map(([date, title, channel], i) => ({
          id: `cal-${i}`,
          date: String(date),
          title: String(title),
          channel: String(channel),
        })),
      } satisfies ArchetypeData['calendar'];
    case 'media_grid':
      return {
        orderedBy: say('Mejor costo por resultado primero', 'Best cost per result first'),
        items: [0, 1, 2, 3].map((i) => ({
          id: `media-${i}`,
          kind: 'image' as const,
          thumbnailUrl: null,
          figures: [money(say('Costo por resultado', 'Cost per result'), 10 + i * 2)],
        })),
      } satisfies ArchetypeData['media_grid'];
    case 'gauge':
      return {
        figure: { label: say('Ritmo de inversión', 'Spend pace'), value: 72, unit: 'percent' },
        min: 0,
        max: 100,
        target: 80,
      } satisfies ArchetypeData['gauge'];
    case 'questionnaire':
      return {
        questions: [
          {
            key: 'goal',
            question: say('¿Cuál es tu objetivo principal?', 'What is your main goal?'),
            options: [say('Ventas', 'Sales'), say('Clientes potenciales', 'Leads')],
            allowText: true,
          },
        ],
        score: 40,
      } satisfies ArchetypeData['questionnaire'];
    case 'executable_form':
      return {
        tool: 'preview',
        previewAction: 'preview',
        confirmAction: 'confirm',
        writesPlatform: true,
        summary: say('Prepara un cambio que apruebas antes de aplicarlo.', 'Prepares a change you approve before it applies.'),
        fields: [
          {
            key: 'budget',
            label: say('Presupuesto diario', 'Daily budget'),
            kind: 'currency',
            value: '50',
            currency: 'USD',
            required: true,
          },
        ],
        warnings: [say('Se crea en pausa.', 'Created paused.')],
      } satisfies ArchetypeData['executable_form'];
    case 'narrative':
      return {
        headline: say('Lo que cambió esta semana', 'What changed this week'),
        paragraphs: [
          say(
            'Los resultados subieron y el costo por resultado bajó frente a la semana anterior.',
            'Results went up and cost per result went down against last week.',
          ),
        ],
      } satisfies ArchetypeData['narrative'];
    case 'sankey':
      return SANKEY;
    case 'scenario':
      return SCENARIO;
    case 'retention':
      return RETENTION;
    case 'bubble_map':
      return BUBBLE_MAP;
    case 'board':
      return BOARD;
  }
}

/** The sample payload for an archetype, in the reader's language. */
export function samplePayload(archetype: LiveArchetype, locale: LiveLocale): unknown {
  return sampleData(archetype, (es, en) => (locale === 'es' ? es : en));
}

/** A stable uuid per type, so every preview keeps its own form choice. */
function previewId(type: string): string {
  let hash = 0x811c9dc5;
  for (const char of type) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `00000000-0000-4000-8000-${hash.toString(16).padStart(12, '0')}`;
}

/** A preview module: the entry's own type, title and size over a sample payload. */
export function previewModule(input: {
  type: string;
  archetype: LiveArchetype;
  title: string;
  size: LiveSize;
  locale: LiveLocale;
}): LiveModule {
  return {
    id: previewId(input.type),
    brandId: PREVIEW_BRAND_ID,
    canvasId: null,
    type: input.type,
    archetype: input.archetype,
    title: input.title,
    reason: '',
    origin: 'user',
    sessionRef: null,
    params: {},
    spec: { tool: 'preview', args: {} },
    envelope: liveReady({ surface: 'http' }, samplePayload(input.archetype, input.locale), PREVIEW_AT),
    zone: 'focus',
    size: input.size,
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: PREVIEW_AT,
    updatedAt: PREVIEW_AT,
    seq: 0,
  };
}
