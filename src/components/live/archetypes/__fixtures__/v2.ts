// Fixtures for the five V2 archetypes and the event_marks overlay. No catalog type produces these
// yet (the V2 lanes add the mappers), so there is no real read to record: these payloads are
// SYNTHETIC — schema-valid shapes with invented, generic names (no brand, no client, no account
// id) and round numbers. They prove the renderers, never a figure. When a lane's mapper lands,
// its recorded envelopes join recorded.json and these stay as the shape tests.

import { type ArchetypeData, ArchetypeDataSchemas, type LiveArchetype } from '@continuum/contracts';
import type { RecordedEntry } from './index';

/** Not a real brand: the nil-style uuid marks every synthetic entry. */
export const SYNTHETIC_BRAND_ID = '00000000-0000-4000-8000-00000000f200';
const AT = '2026-12-03T00:00:00.000Z';

const money = (label: string, value: number | null) => ({
  label,
  value,
  unit: 'currency' as const,
  currency: 'MXN',
});
const count = (label: string, value: number | null) => ({ label, value, unit: 'count' as const });
const ratio = (label: string, value: number | null) => ({ label, value, unit: 'ratio' as const });

function days(from: string, n: number): string[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) =>
    new Date(start + i * 86_400_000).toISOString().slice(0, 10),
  );
}

export const SANKEY: ArchetypeData['sankey'] = {
  window: 'Últimos 7 días',
  total: money('Presupuesto', 7000),
  highlightKey: 'meta-prospecting',
  nodes: [
    { key: 'budget', label: 'Presupuesto', kind: 'budget', figure: money('Presupuesto', 7000) },
    { key: 'meta', label: 'Meta', kind: 'platform' },
    { key: 'google', label: 'Google', kind: 'platform' },
    { key: 'prospecting', label: 'Prospecting', kind: 'campaign' },
    { key: 'retargeting', label: 'Retargeting', kind: 'campaign' },
    { key: 'search', label: 'Search', kind: 'campaign' },
    { key: 'leads', label: 'Leads', kind: 'result', figure: count('Leads', 140) },
    { key: 'unspent', label: 'Sin gastar', kind: 'unspent' },
  ],
  flows: [
    { key: 'budget-meta', from: 'budget', to: 'meta', amount: money('Gasto', 4500) },
    { key: 'budget-google', from: 'budget', to: 'google', amount: money('Gasto', 2000) },
    { key: 'budget-unspent', from: 'budget', to: 'unspent', amount: money('Sin gastar', 500) },
    {
      key: 'meta-prospecting',
      from: 'meta',
      to: 'prospecting',
      amount: money('Gasto', 3000),
      reason: 'El Optimizer subió el presupuesto 20% el 28 nov tras bajar el CPA.',
    },
    { key: 'meta-retargeting', from: 'meta', to: 'retargeting', amount: money('Gasto', 1500) },
    { key: 'google-search', from: 'google', to: 'search', amount: money('Gasto', 2000) },
    { key: 'prospecting-leads', from: 'prospecting', to: 'leads', amount: money('Gasto', 3000) },
    { key: 'retargeting-leads', from: 'retargeting', to: 'leads', amount: money('Gasto', 1500) },
    { key: 'search-leads', from: 'search', to: 'leads', amount: money('Gasto', 2000) },
    // Never drawn: an unmeasured amount and a loop back to the budget.
    { key: 'search-unmeasured', from: 'search', to: 'unspent', amount: money('Gasto', null) },
    { key: 'leads-loop', from: 'leads', to: 'budget', amount: money('Gasto', 100) },
  ],
};

const fitDays = days('2026-11-05', 28);
const nextDays = days('2026-12-03', 7);

export const SCENARIO: ArchetypeData['scenario'] = {
  method: 'Proyección lineal sobre 28 días',
  metric: 'results',
  unit: 'count',
  granularity: 'day',
  sliders: [
    {
      key: 'prospecting',
      label: 'Prospecting · presupuesto diario',
      entityKey: 'prospecting',
      unit: 'currency',
      currency: 'MXN',
      min: 0,
      max: 1000,
      step: 50,
      current: 400,
    },
    {
      key: 'retargeting',
      label: 'Retargeting · cambio',
      entityKey: 'retargeting',
      unit: 'percent',
      min: -50,
      max: 50,
      step: 5,
      current: 0,
    },
  ],
  models: [
    {
      entityKey: 'prospecting',
      entityLabel: 'Prospecting',
      currency: 'MXN',
      windowDays: 28,
      samples: 28,
      intercept: 12,
      slope: 0.02,
      floor: 20,
      residual: 2,
      currentSpend: 400,
    },
    {
      entityKey: 'retargeting',
      entityLabel: 'Retargeting',
      currency: 'MXN',
      windowDays: 28,
      samples: 26,
      intercept: 25,
      slope: 0,
      floor: 25,
      residual: 3,
      currentSpend: 200,
    },
  ],
  observed: {
    key: 'observed',
    label: 'Resultados por día',
    points: fitDays.map((t, i) => ({ t, value: i === 9 ? null : 26 + (i % 5) })),
  },
  projected: {
    key: 'projected',
    label: 'Proyectado',
    // 400 / 20 + 200 / 25 = 28 results a day; the band at ±residual.
    points: nextDays.map((t) => ({
      t,
      value: 28,
      low: 400 / 22 + 200 / 28,
      high: 400 / 20 + 200 / 22,
    })),
  },
  outcomes: [
    count('Resultados por día', 28),
    money('Costo por resultado', 600 / 28),
    money('Gasto diario', 600),
  ],
};

export const RETENTION: ArchetypeData['retention'] = {
  video: { id: 'video-1', title: 'Video de prueba 0:30' },
  duration: { label: 'Duración', value: 30, unit: 'seconds' },
  plays: count('Reproducciones', 1000),
  points: [
    { mark: 'p25', viewers: count('Al 25%', 620), share: ratio('Al 25%', 0.62) },
    { mark: 'p50', viewers: count('Al 50%', 410), share: ratio('Al 50%', 0.41) },
    { mark: 'p75', viewers: count('Al 75%', 300), share: ratio('Al 75%', 0.3) },
    { mark: 'p95', viewers: count('Al 95%', 220), share: ratio('Al 95%', 0.22) },
    { mark: 'p100', viewers: count('Al 100%', 200), share: ratio('Al 100%', 0.2) },
  ],
  hook: ratio('Gancho', 0.31),
  hold: ratio('Retención', 0.18),
};

/** The account returned no quartiles: hook and hold only, and the note says why. */
export const RETENTION_NO_QUARTILES: ArchetypeData['retention'] = {
  video: { id: 'video-2' },
  duration: { label: 'Duración', value: null, unit: 'seconds' },
  points: [],
  hook: ratio('Gancho', 0.27),
  hold: ratio('Retención', null),
  note: 'La cuenta no devolvió cuartiles para este anuncio.',
};

export const BUBBLE_MAP: ArchetypeData['bubble_map'] = {
  x: { label: 'Racional ↔ Emocional', unit: 'score', lowLabel: 'Racional', highLabel: 'Emocional' },
  y: { label: 'Precio ↔ Valor', unit: 'score', lowLabel: 'Precio', highLabel: 'Valor' },
  sizeLabel: 'Anuncios activos',
  quadrants: { topRight: 'Espacio libre' },
  bubbles: [
    {
      key: 'own-transformacion',
      label: 'Transformación',
      owner: 'own',
      x: count('Emocional', 80),
      y: count('Valor', 70),
      size: count('Anuncios activos', 12),
    },
    {
      key: 'own-precio',
      label: 'Precio bajo',
      owner: 'own',
      x: count('Emocional', 30),
      y: count('Valor', 20),
      size: count('Anuncios activos', 5),
    },
    {
      key: 'a-garantia',
      label: 'Garantía',
      owner: 'competitor',
      ownerName: 'Competidor A',
      x: count('Emocional', 40),
      y: count('Valor', 60),
      size: count('Anuncios activos', 20),
    },
    {
      key: 'b-urgencia',
      label: 'Urgencia',
      owner: 'competitor',
      ownerName: 'Competidor B',
      x: count('Emocional', 60),
      y: count('Valor', 30),
      size: count('Anuncios activos', 8),
    },
    // Not placed: its y was not measured.
    {
      key: 'b-comunidad',
      label: 'Comunidad',
      owner: 'competitor',
      ownerName: 'Competidor B',
      x: count('Emocional', 70),
      y: count('Valor', null),
      size: count('Anuncios activos', 3),
    },
  ],
};

export const BOARD: ArchetypeData['board'] = {
  columns: [
    {
      key: 'todo',
      label: 'Por hacer',
      tone: 'neutral',
      cards: [
        {
          id: 'c1',
          title: 'Nuevo creativo para Prospecting',
          owner: 'Equipo',
          due: '2026-12-05',
          body: 'Tres variantes de gancho.',
        },
        {
          id: 'c2',
          title: 'Revisar audiencias',
          owner: 'Jaina',
          badge: { label: 'Sugerido', tone: 'info' },
        },
        { id: 'c3', title: 'Reporte semanal', due: '2026-12-07' },
      ],
      more: 2,
    },
    {
      key: 'running',
      label: 'Corriendo',
      tone: 'good',
      cards: [
        {
          id: 'c4',
          title: 'Prospecting',
          tone: 'good',
          figures: [money('Gasto', 3000), count('Leads', 90)],
        },
      ],
    },
    { key: 'done', label: 'Hecho', cards: [] },
  ],
};

export const TIMESERIES_WITH_MARKS: ArchetypeData['timeseries'] = {
  unit: 'currency',
  currency: 'MXN',
  granularity: 'day',
  series: [
    {
      key: 'cpl',
      label: 'CPL',
      points: days('2026-11-26', 7).map((t, i) => ({
        t,
        value: [18, 19, 22, 24, 21, 17, 16][i] ?? null,
      })),
    },
  ],
  eventMarks: {
    events: [
      {
        date: '2026-11-28',
        type: 'budget_change',
        label: 'Presupuesto +20% en Prospecting',
        ref: 'action:demo-1',
        source: 'Optimizer',
      },
      {
        date: '2026-11-29T15:00:00Z',
        type: 'alert_fired',
        label: 'CPL pasó de 20',
        ref: 'alert:demo-2',
        source: 'Watchman',
      },
      { date: '2026-11-30', type: 'external_date', label: 'Quincena', source: 'Calendario MX' },
      // Outside the window: listed, not drawn.
      { date: '2026-10-01', type: 'decision', label: 'Pausar el set B', source: 'Equipo' },
    ],
    thresholds: [
      {
        label: 'Tope de CPL',
        value: 20,
        unit: 'currency',
        currency: 'MXN',
        ruleId: 'rule-demo',
        breachWhen: 'above',
      },
    ],
  },
};

export const COMPARISON_WITH_MARKS: ArchetypeData['comparison'] = {
  basis: 'Esta semana vs la anterior',
  subjects: [
    { key: 'this', label: 'Esta semana', figures: [money('CPL', 23), count('Leads', 80)] },
    { key: 'last', label: 'Semana anterior', figures: [money('CPL', 18), count('Leads', 95)] },
  ],
  eventMarks: {
    events: [
      {
        date: '2026-11-28',
        type: 'creative_launch',
        label: 'Nuevo video en Prospecting',
        source: 'Meta',
      },
    ],
    thresholds: [
      {
        label: 'Tope',
        value: 20,
        unit: 'currency',
        currency: 'MXN',
        appliesTo: 'CPL',
        breachWhen: 'above',
      },
    ],
  },
};

function entry<A extends LiveArchetype>(
  archetype: A,
  key: string,
  data: ArchetypeData[A],
): RecordedEntry {
  return {
    type: `v2-fixture-${key}`,
    archetype,
    size: 'L',
    title: { es: `Fixture ${key}`, en: `Fixture ${key}` },
    brandId: SYNTHETIC_BRAND_ID,
    recordedAt: AT,
    synthetic: true,
    envelope: {
      status: 'ready',
      data: ArchetypeDataSchemas[archetype].parse(data),
      source: { surface: 'http', endpoint: '/fixture' },
    },
  };
}

/** Ready entries for the V2 archetypes and the overlay, shaped like recorded ones. */
export const SYNTHETIC: readonly RecordedEntry[] = [
  entry('sankey', 'sankey', SANKEY),
  entry('scenario', 'scenario', SCENARIO),
  entry('retention', 'retention', RETENTION),
  entry('retention', 'retention-no-quartiles', RETENTION_NO_QUARTILES),
  entry('bubble_map', 'bubble-map', BUBBLE_MAP),
  entry('board', 'board', BOARD),
  entry('timeseries', 'timeseries-marks', TIMESERIES_WITH_MARKS),
  entry('comparison', 'comparison-marks', COMPARISON_WITH_MARKS),
];

export function syntheticOf(archetype: LiveArchetype): RecordedEntry[] {
  return SYNTHETIC.filter((candidate) => candidate.archetype === archetype);
}
