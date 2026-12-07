// Fixtures for the events surfaces. SYNTHETIC: schema-valid shapes with invented, generic names (no
// brand, no client, no account id) and round numbers. The Frontend repo is public, so nothing here
// is read from a real brand; the Backend bench (live:v2:events:bench) proves the real rows.

import {
  type LiveBrandCountryResponse,
  type LiveEventDetail,
  type LiveEventMark,
  type LiveEventsReadResponse,
  type LiveSessionReplay,
  liveBrandCountryResponseSchema,
  liveEventDetailSchema,
  liveEventsReadResponseSchema,
  liveSessionReplaySchema,
} from '@continuum/contracts';

export const EVENTS_BRAND_ID = '00000000-0000-4000-8000-00000000e100';
const uuid = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;

export const MARK_BUDGET: LiveEventMark = {
  date: '2026-12-02',
  type: 'budget_change',
  label: 'Presupuesto · Portafolio de prueba: 2 ajustes',
  ref: 'optimizer:portfolio-1:2026-12-02:budget',
  source: 'Optimizer',
};

export const MARK_QUINCENA: LiveEventMark = {
  date: '2026-12-15',
  type: 'external_date',
  label: 'Quincena',
  ref: 'date:00000000-0000-4000-8000-00000000d001',
  source: 'Calendario MX',
};

export const MARK_BARE: LiveEventMark = {
  date: '2026-12-10',
  type: 'decision',
  label: 'Pausamos la campaña vieja',
  source: 'Equipo',
};

export const DETAIL_BUDGET: LiveEventDetail = liveEventDetailSchema.parse({
  ref: MARK_BUDGET.ref,
  type: 'budget_change',
  at: '2026-12-02T17:00:04.000Z',
  title: 'Presupuesto · Portafolio de prueba',
  source: 'Optimizer',
  sourceTable: 'optimizer_list_actions',
  lines: [
    {
      label: 'adset-1',
      value: '100 MXN → 125 MXN · Autopilot del Optimizer · Ganó más parte del pozo.',
    },
    { label: 'adset-2', value: '50 MXN → 40 MXN · Autopilot del Optimizer' },
  ],
});

export const DETAIL_QUINCENA: LiveEventDetail = liveEventDetailSchema.parse({
  ref: MARK_QUINCENA.ref,
  type: 'external_date',
  at: '2026-12-15',
  title: 'Quincena',
  source: 'Calendario MX',
  sourceTable: 'live_local_dates',
  lines: [
    { label: 'Clase', value: 'Quincena' },
    { label: 'País', value: 'MX' },
    { label: 'Cuándo', value: '2026-12-15' },
  ],
  note: 'Día de pago: el consumo se mueve.',
});

export const COUNTRY_FROM_TIMEZONE: LiveBrandCountryResponse = liveBrandCountryResponseSchema.parse(
  {
    country: 'MX',
    source: 'timezone',
    timezone: 'America/Mexico_City',
  },
);

export const COUNTRY_UNSET: LiveBrandCountryResponse = liveBrandCountryResponseSchema.parse({
  country: null,
  source: 'none',
  timezone: 'Europe/Madrid',
});

export const OWN_DATE_ID = '00000000-0000-4000-8000-00000000a001';

export const EVENTS_READ: LiveEventsReadResponse = liveEventsReadResponseSchema.parse({
  events: [
    {
      id: OWN_DATE_ID,
      brandId: EVENTS_BRAND_ID,
      type: 'external_date',
      occurredAt: '2026-12-12T00:00:00.000Z',
      label: { es: 'Venta de aniversario', en: 'Anniversary sale' },
      ref: 'custom:venta-de-aniversario-2026-12-12',
      source: 'user',
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: '00000000-0000-4000-8000-00000000a002',
      brandId: EVENTS_BRAND_ID,
      type: 'budget_change',
      occurredAt: '2026-12-02T17:00:04.000Z',
      label: {
        es: 'Presupuesto · Portafolio de prueba: 2 ajustes',
        en: 'Budget · Test portfolio: 2 changes',
      },
      ref: MARK_BUDGET.ref,
      source: 'optimizer',
      createdAt: '2026-12-02T17:00:04.000Z',
    },
  ],
  localDates: [
    {
      id: '00000000-0000-4000-8000-00000000d002',
      country: 'MX',
      date: '2026-12-25',
      kind: 'holiday',
      label: { es: 'Navidad', en: 'Christmas Day' },
    },
    {
      id: '00000000-0000-4000-8000-00000000d003',
      country: 'MX',
      date: '2026-12-15',
      kind: 'quincena',
      label: { es: 'Quincena', en: 'Payday (quincena)' },
    },
  ],
  sources: [
    { origin: 'stored', status: 'ok', count: 1 },
    { origin: 'optimizer', status: 'ok', count: 1 },
    { origin: 'inbox', status: 'empty', count: 0 },
    { origin: 'watchman', status: 'unavailable', count: 0, reason: 'not deployed' },
    { origin: 'calendar', status: 'ok', count: 2 },
  ],
});

const MODULE_A = uuid(1);
const MODULE_B = uuid(2);
export const REPLAY: LiveSessionReplay = liveSessionReplaySchema.parse({
  sessionId: 'session-demo',
  moduleCount: 2,
  from: '2026-12-02T10:00:00.000Z',
  to: '2026-12-02T10:09:00.000Z',
  steps: [
    {
      index: 0,
      at: '2026-12-02T10:00:00.000Z',
      kind: 'module_placed',
      title: 'Colocó «Costo por lead»',
      moduleId: MODULE_A,
      archetype: 'timeseries',
      moduleTitle: 'Costo por lead',
      detail: 'El costo por lead subió.',
    },
    {
      index: 1,
      at: '2026-12-02T10:01:00.000Z',
      kind: 'module_placed',
      title: 'Colocó «Gasto»',
      moduleId: MODULE_B,
      archetype: 'metric_hero',
      moduleTitle: 'Gasto',
    },
    {
      index: 2,
      at: '2026-12-02T10:05:00.000Z',
      kind: 'recipe_changed',
      title: 'Cambió el rango de «Costo por lead»',
      moduleId: MODULE_A,
      archetype: 'timeseries',
      moduleTitle: 'Costo por lead',
      detail: 'Ahora mira 14 días.',
    },
    {
      index: 3,
      at: '2026-12-02T10:07:00.000Z',
      kind: 'action_proposed',
      title: 'Propuso: Bajar el presupuesto',
      actionId: uuid(3),
    },
    {
      index: 4,
      at: '2026-12-02T10:09:00.000Z',
      kind: 'module_removed',
      title: 'Quitó «Gasto»',
      moduleId: MODULE_B,
      archetype: 'metric_hero',
      moduleTitle: 'Gasto',
    },
  ],
});
