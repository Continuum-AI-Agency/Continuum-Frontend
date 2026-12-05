// Invented answers of GET /api/live/network/benchmarks for the render tests. No real brand, id,
// rubro choice or figure: Brand A's own figures and the bands are made up, and the shapes are the
// contract's (network.render.test.tsx parses each one).

import type { LiveNetworkBenchmarksResponse } from '@continuum/contracts';

export const BANDED: LiveNetworkBenchmarksResponse = {
  agencyOnly: true,
  notice:
    'Solo vista de agencia: no aparece en la vista del cliente ni en sus snapshots hasta que legal lo apruebe.',
  segment: { industry: 'fitness', country: 'MX', countrySource: 'setting' },
  window: 'd14',
  asOf: '2026-11-30',
  metrics: [
    {
      metric: 'cpa',
      platform: 'meta',
      resultKind: 'leads',
      unit: 'currency',
      currency: 'MXN',
      own: 42.5,
      status: 'band',
      band: { p25: 50, p50: 64, p75: 81 },
      group: '10+',
      position: 'below',
      refusal: null,
    },
    {
      metric: 'ctr',
      platform: 'meta',
      resultKind: null,
      unit: 'percent',
      currency: null,
      own: 1.2,
      status: 'band',
      band: { p25: 0.8, p50: 1.1, p75: 1.4 },
      group: '5+',
      position: 'within',
      refusal: null,
    },
    {
      metric: 'cpm',
      platform: 'meta',
      resultKind: null,
      unit: 'currency',
      currency: 'MXN',
      own: 70,
      status: 'refused',
      band: null,
      group: null,
      position: null,
      refusal: {
        code: 'group_too_small',
        message:
          'Menos de 5 cuentas de Gimnasios y fitness, México tienen esta cifra: la banda no se muestra para no exponer a ninguna.',
      },
    },
  ],
};

export const NO_INDUSTRY: LiveNetworkBenchmarksResponse = {
  agencyOnly: true,
  notice:
    'Agency view only: it stays out of the client view and client snapshots until legal signs off.',
  segment: { industry: null, country: 'MX', countrySource: 'timezone' },
  window: 'd14',
  asOf: '2026-11-30',
  metrics: (['cpa', 'ctr', 'cpm'] as const).map((metric) => ({
    metric,
    platform: 'meta' as const,
    resultKind: metric === 'cpa' ? 'conversations' : null,
    unit: metric === 'ctr' ? ('percent' as const) : ('currency' as const),
    currency: metric === 'ctr' ? null : 'MXN',
    own: metric === 'ctr' ? 0.6 : 30,
    status: 'refused' as const,
    band: null,
    group: null,
    position: null,
    refusal: {
      code: 'no_industry' as const,
      message:
        'This brand has no industry yet: pick one to compare it with other accounts in its industry and country.',
    },
  })),
};
