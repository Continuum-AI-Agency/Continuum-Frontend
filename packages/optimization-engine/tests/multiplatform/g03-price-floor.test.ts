// PP-DT-B-pmax-cpa-from-fractional-conversions, the engine half (G8 F13): Vivo 47's Performance
// Max read "$68,187 MXN per conversion" from 0.05 fractional leads. The Google tab got one floor
// (Frontend pricedPerResult: under one result there is no price); G03's card still priced
// spend / results for any result above zero, so a budget-limited campaign with 0.05 leads in 7
// days was refused or raised on a cost per result of 143,105 MXN.
import { describe, expect, test } from 'bun:test';
import { type G03Context, g03BudgetLimitedRaise } from '../../src';
import { googleCampaign } from './fixtures';

// EKATAR (Vivo 47, scenario 07): budget-limited, 28% of impressions lost to budget.
const ekatar = googleCampaign('vivo47', '20775796216').snapshot;
const base: G03Context = { objective: 'lead', kpiField: 'leads', cpaTarget: null, historyDays: 30 };
const mxn = (amount: number) => ({ amount, currency: 'MXN' });

/** The same campaign with Performance Max's 7 days: 7,155.26 MXN for `leads` leads. */
const withLeads = (leads: number) => ({
  ...ekatar,
  windows: {
    ...ekatar.windows,
    d7: { ...ekatar.windows.d7, spend: 7155.26, leads },
  },
});

describe('G03 never prices a result it has less than one of', () => {
  test('0.05 leads in 7 days: no price, with or without a target', () => {
    for (const cpaTarget of [null, mxn(35), mxn(200_000)]) {
      const result = g03BudgetLimitedRaise(withLeads(0.05), { ...base, cpaTarget });
      expect(result.outcome).toBe('refusal');
      if (result.outcome !== 'refusal') continue;
      expect(result.refusal).toBe('no_results');
      expect(result.reason).not.toMatch(/143,1|per result|each result costs/);
      expect(result.reason).toMatch(/under 1 lead|fewer than one/i);
    }
  });

  test('0.99 leads is still under one result; one whole result is priced', () => {
    const under = g03BudgetLimitedRaise(withLeads(0.99), { ...base, cpaTarget: mxn(200_000) });
    expect(under.outcome === 'refusal' && under.refusal).toBe('no_results');

    const one = g03BudgetLimitedRaise(withLeads(1), { ...base, cpaTarget: mxn(200_000) });
    expect(one.outcome).toBe('proposal');
    if (one.outcome === 'proposal') expect(one.costPerResult).toBe(7155.26);
  });
});
