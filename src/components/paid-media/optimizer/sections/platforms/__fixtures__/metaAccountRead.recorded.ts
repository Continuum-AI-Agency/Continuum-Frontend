// Recorded 2026-12-31 from one production account whose Meta portfolios were one paused, one
// not started: the producer's frame (optimizer_get_account_platform_metrics, d7), the account's
// Meta portfolios, and paid-media-metrics' account_overview for the frame's window — the same
// read the Meta truth calculator (perfplus:truth:meta) matched to the cent and the count.
// Anonymized: every id and name is replaced, and the amounts of each window and the counts are
// scaled by constants that are not recorded here, so the arithmetic is the recorded arithmetic
// and no figure, total or ratio is the account's. `RECORDED_TRUTH` is the calculator's answer
// put through the same scaling.

import {
  type AccountPlatformMetrics,
  AccountPlatformMetricsSchema,
  type PaidAccountOverview,
  paidAccountOverviewSchema,
} from '@continuum/contracts';
import type { MetaPortfolioRef } from '../metaAccountRead';

export const RECORDED_FRAME: AccountPlatformMetrics = AccountPlatformMetricsSchema.parse({
  brand_id: '0c6f1d2e-3b4a-4c5d-8e9f-a0b1c2d3e4f5',
  window: {
    label: 'd7',
    since: '2026-12-24',
    until: '2026-12-30',
    ends_yesterday: false,
  },
  prior_window: {
    label: 'd7',
    since: '2026-12-17',
    until: '2026-12-23',
    ends_yesterday: false,
  },
  spend_by_currency: [
    {
      currency: 'MXN',
      spend: 0,
    },
  ],
  totals_by_platform: [
    {
      spend: null,
      accounts: [
        {
          currency: 'USD',
          ingested: false,
          account_id: '900000000000002',
        },
        {
          currency: 'USD',
          ingested: false,
          account_id: '900000000000003',
        },
        {
          currency: 'USD',
          ingested: false,
          account_id: '900000000000004',
        },
        {
          currency: 'USD',
          ingested: false,
          account_id: '900000000000005',
        },
        {
          currency: 'USD',
          ingested: false,
          account_id: '900000000000006',
        },
        {
          currency: 'MXN',
          ingested: false,
          account_id: '900000000000007',
        },
        {
          currency: 'MXN',
          ingested: false,
          account_id: '900000000000001',
        },
        {
          currency: 'USD',
          ingested: false,
          account_id: '900000000000008',
        },
        {
          currency: 'MXN',
          ingested: false,
          account_id: '900000000000009',
        },
        {
          currency: 'USD',
          ingested: false,
          account_id: '900000000000010',
        },
      ],
      coverage: 'portfolios',
      currency: null,
      platform: 'meta',
      connected: true,
      prior_spend: null,
      share_of_spend: null,
      results_by_kind: [],
      spend_delta_pct: null,
      unclassified_spend: null,
    },
    {
      spend: 0,
      accounts: [
        {
          account_id: '8000000001',
          currency: 'MXN',
          ingested: true,
        },
      ],
      coverage: 'account',
      currency: 'MXN',
      platform: 'google_ads',
      connected: true,
      prior_spend: 1760.75,
      share_of_spend: null,
      results_by_kind: [
        {
          kind: 'leads',
          results: 0,
          spend: 0,
          cost_per_result: null,
          prior_results: 592.463874,
          prior_cost_per_result: 2.971911161624683,
        },
      ],
      spend_delta_pct: -1,
      unclassified_spend: 0,
    },
    {
      spend: null,
      accounts: [],
      coverage: 'account',
      currency: null,
      platform: 'tiktok_ads',
      connected: false,
      prior_spend: null,
      share_of_spend: null,
      results_by_kind: [],
      spend_delta_pct: null,
      unclassified_spend: null,
    },
  ],
  results_by_kind: [
    {
      kind: 'leads',
      spend: 0,
      results: 0,
      currency: 'MXN',
      platforms: [
        {
          spend: 0,
          results: 0,
          platform: 'google_ads',
          cost_per_result: null,
        },
      ],
      cost_per_result: null,
    },
  ],
  decisions_waiting: 0,
  autopilot: {
    on: 0,
    total: 2,
  },
  headline_facts: {
    cheapest: [],
    top_spend: null,
  },
  portfolios: {
    counted: 0,
    excluded: [
      {
        portfolio_id: '1a2b3c4d-0000-4000-8000-00000000000a',
        reason: 'no_cycle',
      },
    ],
  },
  read_at: '2026-12-31T20:00:00.000Z',
});

export const RECORDED_PORTFOLIOS: MetaPortfolioRef[] = [
  {
    name: 'Tours // Meta A',
    status: 'active',
    platforms: ['meta'],
    ad_account_id: 'act_900000000000001',
    objective: 'purchase',
    target_metric: 'purchase',
  },
  {
    name: 'Tours // Meta B',
    status: 'paused',
    platforms: ['meta'],
    ad_account_id: 'act_900000000000001',
    objective: 'purchase',
    target_metric: 'purchase',
  },
  {
    name: 'Leads // Google',
    status: 'active',
    platforms: ['google_ads'],
    ad_account_id: '8000000001',
    objective: 'lead',
    target_metric: null,
  },
];

export const RECORDED_META_ACCOUNT = 'act_900000000000001';

export const RECORDED_META_OVERVIEW: PaidAccountOverview = paidAccountOverviewSchema.parse({
  currency: 'MXN',
  timezone: 'America/Mexico_City',
  metrics: {
    spend: 10866.2,
    roas: 0,
    ctr: 0,
    purchases: 136,
    conversations: 684,
    leads: 0,
  },
  comparison: {
    spend: {
      current: 10866.2,
      previous: 23617.32,
    },
    purchases: {
      current: 136,
      previous: 138,
    },
    conversations: {
      current: 684,
      previous: 1212,
    },
    leads: {
      current: 0,
      previous: 3,
    },
  },
  trends: [
    {
      date: '2026-12-24',
      spend: 0.0,
      purchases: 6,
      conversations: 4,
      leads: 0,
    },
    {
      date: '2026-12-25',
      spend: 3.99,
      purchases: 2,
      conversations: 2,
      leads: 0,
    },
    {
      date: '2026-12-26',
      spend: 1034.79,
      purchases: 14,
      conversations: 62,
      leads: 0,
    },
    {
      date: '2026-12-27',
      spend: 924.24,
      purchases: 24,
      conversations: 96,
      leads: 0,
    },
    {
      date: '2026-12-28',
      spend: 5526.99,
      purchases: 50,
      conversations: 322,
      leads: 0,
    },
    {
      date: '2026-12-29',
      spend: 3376.19,
      purchases: 36,
      conversations: 194,
      leads: 0,
    },
    {
      date: '2026-12-30',
      spend: 0.0,
      purchases: 4,
      conversations: 4,
      leads: 0,
    },
  ],
});

export const RECORDED_TRUTH = {
  spend: 10866.2,
  priorSpend: 23617.32,
  tours: 136,
  priorTours: 138,
  accountPriorSpend: 25378.07,
  accountDeltaPct: -57,
  metaDeltaPct: -54,
} as const;
