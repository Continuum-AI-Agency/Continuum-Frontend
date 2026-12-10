import { describe, expect, test } from 'bun:test';
import { type PlatformSignals, PlatformSignalsSchema } from '@continuum/contracts';
import { evaluatePlatformSignals } from '../../src';

// PP-DT-B-suspended-account-buried-as-low-card / -dark-account-window-frozen-on-last-delivering-
// week. A suspended Google account must lead the Google tab as a status with a date ("not
// delivering since Oct 26"), not as a count of days a person has to subtract from a cycle time
// they cannot see. G12 knows the date: its dark days count back from the signals window's last
// day, the customer's yesterday.

const ACCOUNT = '5251780631';

type Delivery = NonNullable<NonNullable<PlatformSignals['google']>['delivery']>[number];

/** Easy Fit 2026's two ENABLED campaigns as the 10-31 signals read them (window 10-17..10-30). */
const easyFit = (over: Array<Partial<Delivery>> = []): PlatformSignals =>
  PlatformSignalsSchema.parse({
    account_id: ACCOUNT,
    currency: 'MXN',
    window: { since: '2026-10-17', until: '2026-10-30' },
    google: {
      search_terms: [],
      keywords: [],
      bid_targets: [],
      asset_groups: [],
      delivery: [
        {
          campaign_id: '24321097869',
          campaign_name: 'Search | Octubre | Easy Fit',
          primary_status: 'ELIGIBLE',
          primary_status_reasons: [],
          serving_status: 'SUSPENDED',
          budget_per_day: 350,
          dark_days: 5,
          disapproved_ads: [],
          ...over[0],
        },
        {
          campaign_id: '24321868026',
          campaign_name: 'PMax | Octubre | Easy Fit | Leads',
          primary_status: 'LIMITED',
          primary_status_reasons: ['BUDGET_CONSTRAINED'],
          serving_status: 'SUSPENDED',
          budget_per_day: 320,
          dark_days: 6,
          disapproved_ads: [],
          ...over[1],
        },
      ],
    },
    tiktok: null,
  });

const evaluate = (signals: PlatformSignals) =>
  evaluatePlatformSignals(signals, {
    cpaTarget: { amount: 99, currency: 'MXN' },
    now: '2026-10-31T06:57:10Z',
    snapshots: [],
    kpiField: 'leads',
    crossPlatformComparison: false,
  });

describe('G12 dates the dark run it reports', () => {
  test('the account card names the first day NO campaign showed an ad', () => {
    const [rec] = evaluate(easyFit()).recommendations;
    const card = rec?.platform_card;
    expect(card?.variant === 'google_delivery_issue' && card.account_wide).toBe(true);
    // The shortest dark run (5 days, through 10-30) starts on 10-26: from then on, nothing.
    expect(card).toMatchObject({ dark_days: 5, dark_since: '2026-10-26' });
  });

  test('a campaign card names the first day that campaign showed nothing', () => {
    const recs = evaluate(
      easyFit([{ serving_status: 'SERVING', dark_days: 0 }, { dark_days: 3 }]),
    ).recommendations;
    const card = recs.find((r) => r.entity.id === '24321868026')?.platform_card;
    expect(card).toMatchObject({ account_wide: false, dark_days: 3, dark_since: '2026-10-28' });
  });
});
