// Invented shape fixtures for the agency views: no real brand, person or figure. The Frontend repo
// is public; the Backend bench (live:v2:agency:bench) is where real data runs.

import type {
  HandoffPlan,
  LiveCall,
  PortfolioCard,
  SpokenRule,
  TimeseriesData,
} from '@continuum/contracts';

export const BRAND_A = '00000000-0000-4000-8000-0000000000a1';
export const BRAND_B = '00000000-0000-4000-8000-0000000000b2';
export const BRAND_C = '00000000-0000-4000-8000-0000000000c3';

export const PORTFOLIO: PortfolioCard[] = [
  {
    brandId: BRAND_A,
    brandName: 'Marca Alfa',
    liveEnabled: true,
    health: 'bad',
    healthReason: '1 alerta de Watchman en 7 días.',
    figures: [
      { label: 'Inversión 7 días', value: 1000, unit: 'currency', currency: 'MXN' },
      { label: 'Conversaciones', value: 10, unit: 'count' },
    ],
    alerts: 1,
    pendingActions: 0,
    connections: { healthy: 2, total: 2 },
  },
  {
    brandId: BRAND_B,
    brandName: 'Marca Beta',
    liveEnabled: true,
    health: 'warning',
    healthReason: '2 cambios esperando decisión en la Bandeja.',
    figures: [],
    alerts: 0,
    pendingActions: 2,
    connections: { healthy: 1, total: 2 },
  },
  {
    brandId: BRAND_C,
    brandName: 'Marca Gamma',
    liveEnabled: false,
    health: 'good',
    figures: [],
    alerts: 0,
    pendingActions: 0,
    connections: { healthy: 1, total: 1 },
  },
];

const KEYS = ['state', 'running', 'risks', 'pending', 'context'] as const;
export const HANDOFF: HandoffPlan = {
  id: '00000000-0000-4000-8000-0000000000d4',
  brandId: BRAND_A,
  title: 'Traspaso · Persona B',
  from: 'Persona A',
  to: 'Persona B',
  canvases: KEYS.map((key, index) => ({
    key,
    name: `Parada ${key}`,
    purpose: `Propósito ${key}`,
    moduleTypes: ['paid-result-hero'].slice(0, index === 2 ? 0 : 1),
    canvasId: `00000000-0000-4000-8000-00000000010${index}`,
  })),
  createdAt: '2026-01-01T00:00:00.000Z',
};

export const RULE: SpokenRule = {
  spoken: 'si el CPL pasa de 20 y la frecuencia de 3, pausá y lanzá una variante',
  match: 'all',
  conditions: [
    {
      metric: 'cpl',
      op: 'above',
      threshold: 20,
      window: 'd7',
      scopeLevel: 'account',
      scopeId: 'act_1',
      scopeName: 'Cuenta Alfa',
    },
    {
      metric: 'frequency',
      op: 'above',
      threshold: 3,
      window: 'd7',
      scopeLevel: 'account',
      scopeId: 'act_1',
      scopeName: 'Cuenta Alfa',
    },
  ],
  actions: [
    { kind: 'pause', channels: [] },
    { kind: 'recommend', channels: [] },
  ],
  unresolved: [],
};

const DAYS = Array.from({ length: 30 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`);
export const BACKTEST: TimeseriesData = {
  unit: 'count',
  granularity: 'day',
  series: [
    {
      key: 'condition-0',
      label: 'CPL > 20 (7 días)',
      points: DAYS.map((t, i) => ({ t, value: i % 5 === 0 ? 1 : 0 })),
    },
    {
      key: 'condition-1',
      label: 'Frecuencia > 3 (7 días)',
      points: DAYS.map((t, i) => ({ t, value: i < 2 ? null : i % 10 === 0 ? 1 : 0 })),
    },
    {
      key: 'fired',
      label: 'Se habría disparado',
      points: DAYS.map((t, i) => ({ t, value: i < 2 ? null : i % 10 === 0 ? 1 : 0 })),
    },
  ],
  summary: { label: 'Disparos en 30 días', value: 2, unit: 'count', note: 'Nota de método.' },
  eventMarks: {
    events: [
      {
        date: '2026-01-11',
        type: 'alert_fired',
        label: 'CPL 25 MXN · Frecuencia 3,4',
        source: 'Backtest',
      },
      {
        date: '2026-01-21',
        type: 'alert_fired',
        label: 'CPL 22 MXN · Frecuencia 3,1',
        source: 'Backtest',
      },
    ],
    thresholds: [],
  },
};

const PLAIN =
  'Ana (Cliente): ¿Cuánto gastamos esta semana?\nLuis (Agencia): Acordamos subir el presupuesto el lunes.';
export const CALL: LiveCall = {
  id: '00000000-0000-4000-8000-0000000000e5',
  brandId: BRAND_A,
  title: 'Llamada inventada',
  source: 'paste',
  format: 'txt',
  occurredAt: '2026-01-05T15:00:00.000Z',
  status: 'extracted',
  extraction: {
    questions: [
      {
        text: '¿Cuánto gastamos esta semana?',
        owner: 'Ana',
        span: {
          start: 15,
          end: 44,
          quote: PLAIN.slice(15, 44),
          speaker: 'Ana (Cliente)',
          atSeconds: 75,
        },
      },
    ],
    requests: [],
    decisions: [
      {
        text: 'Subir el presupuesto el lunes.',
        owner: 'Luis',
        span: { start: 61, end: PLAIN.length, quote: PLAIN.slice(61), speaker: 'Luis (Agencia)' },
      },
    ],
    summary: 'Una llamada inventada.',
  },
  sessionId: '00000000-0000-4000-8000-0000000000f6',
  createdBy: null,
  createdAt: '2026-01-05T16:00:00.000Z',
};
export const CALL_PLAIN = PLAIN;
