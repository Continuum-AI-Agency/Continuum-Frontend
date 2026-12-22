import { describe, expect, it } from 'bun:test';
import type { CycleRunReport } from '@continuum/contracts';
import mensajes from '../../../../../../packages/contracts/src/optimization/fixtures/optimizer-status-mensajes.json';
import formularios from '../../__fixtures__/optimizer-status-formularios.json';
import test1Google from '../../__fixtures__/optimizer-status-test1-google.json';
import tours from '../../__fixtures__/optimizer-status-tours.json';
import { parseReport } from '../../reportModel';
import { goalMismatchOf, readMismatchMessage } from './goalMismatch';

// Tours is the real case: a `conversations` portfolio whose 12 of 12 ad sets optimise for
// pixel PURCHASE with a WhatsApp destination. Every cycle holds all twelve and moves
// nothing. The prod body carries no kpi_mismatch actionable yet (the engine that writes one
// is not deployed), so the items' freezeReason is the fallback that has to work today.

type Mutable = {
  latest_run: { confidence: { actionables: unknown[] } };
  latest_items: Array<{ current_budget: number; diagnostics: { freezeReason?: string } }>;
};

const clone = (body: unknown): Mutable => structuredClone(body) as Mutable;
const read = (body: unknown) => {
  const report = parseReport(body as CycleRunReport);
  if (!report) throw new Error('fixture did not parse');
  return goalMismatchOf({ report, measures: 'conversations' });
};

const ENGINE_MESSAGE =
  '12 of 12 ad sets (100% of spend) bid for purchases, not the conversations this portfolio prices, so the optimizer holds their budgets and moves nothing. Set the portfolio’s objective to what they buy, or move them to a portfolio that prices it.';

function withActionable(body: Mutable, message: string, adsetIds: string[], spendShare: number) {
  body.latest_run.confidence.actionables = [
    { code: 'kpi_mismatch', adsetIds, spendShare, projectedScore: null, message },
    ...body.latest_run.confidence.actionables,
  ];
  return body;
}

describe('goalMismatchOf — all mismatched', () => {
  it('Tours as prod serves it today: the items say kpi_mismatch, the result is unknown', () => {
    const mismatch = read(tours);
    expect(mismatch).toMatchObject({
      scope: 'all',
      mismatched: 12,
      total: 12,
      bought: null,
      measures: 'conversations',
      share: null,
    });
    expect(mismatch?.text).toBe(
      'All 12 ad sets bid for a different result than the conversations this portfolio measures — the optimizer holds them and moves nothing.',
    );
  });

  it('Tours with the engine actionable: names what they bid for', () => {
    const ids = tours.latest_items.map((item) => item.adset_id);
    const mismatch = read(withActionable(clone(tours), ENGINE_MESSAGE, ids, 1));
    expect(mismatch).toMatchObject({
      scope: 'all',
      mismatched: 12,
      total: 12,
      bought: 'purchases',
    });
    expect(mismatch?.text).toBe(
      'All 12 ad sets bid for purchases, not the conversations this portfolio measures — the optimizer holds them and moves nothing.',
    );
  });

  it('a single ad set is "the one", never "all 1"', () => {
    const body = clone(tours);
    body.latest_items = body.latest_items.slice(0, 1);
    expect(read(body)?.text).toBe(
      'The one ad set bids for a different result than the conversations this portfolio measures — the optimizer holds it and moves nothing.',
    );
  });
});

describe('goalMismatchOf — some mismatched', () => {
  it('without the actionable: N of M and their share of the budget', () => {
    const body = clone(tours);
    for (const item of body.latest_items.slice(3)) delete item.diagnostics.freezeReason;
    body.latest_items[0].current_budget = 250;
    const mismatch = read(body);
    // 250 + 62.5 + 62.5 of 250 + 11 × 62.5 = 375 of 937.5.
    expect(mismatch).toMatchObject({
      scope: 'some',
      mismatched: 3,
      total: 12,
      share: { pct: 40, of: 'budget' },
    });
    expect(mismatch?.text).toBe(
      '3 of 12 ad sets (40% of budget) bid for a different result than the conversations this portfolio measures — the optimizer holds them and moves only the rest.',
    );
  });

  it('with the actionable: its count, its spend share and what they bid for', () => {
    const body = clone(tours);
    for (const item of body.latest_items.slice(2)) delete item.diagnostics.freezeReason;
    const ids = body.latest_items.slice(0, 2).map((_, i) => `a${i}`);
    withActionable(
      body,
      '2 of 12 ad sets (31% of spend) bid for leads / purchases, not the conversations this portfolio prices, so the optimizer holds their budgets and moves none of theirs.',
      ids,
      0.3125,
    );
    const mismatch = read(body);
    expect(mismatch).toMatchObject({
      scope: 'some',
      mismatched: 2,
      total: 12,
      bought: 'leads / purchases',
      share: { pct: 31, of: 'spend' },
    });
    expect(mismatch?.text).toBe(
      '2 of 12 ad sets (31% of spend) bid for leads / purchases, not the conversations this portfolio measures — the optimizer holds them and moves only the rest.',
    );
  });
});

describe('goalMismatchOf — none mismatched', () => {
  it('FORMULARIOS and MENSAJES have nothing to say', () => {
    expect(read(formularios)).toBeNull();
    expect(read(mensajes)).toBeNull();
  });

  it('no report, no banner', () => {
    expect(goalMismatchOf({ report: null, measures: 'conversations' })).toBeNull();
  });

  it('an actionable naming no ad sets is not a mismatch', () => {
    const body = withActionable(clone(mensajes), ENGINE_MESSAGE, [], 0);
    expect(read(body)).toBeNull();
  });
});

describe('readMismatchMessage', () => {
  it('reads the engine sentence and refuses a shape it does not know', () => {
    expect(readMismatchMessage(ENGINE_MESSAGE)).toEqual({
      mismatched: 12,
      total: 12,
      bought: 'purchases',
      priced: 'conversations',
    });
    expect(
      readMismatchMessage(
        '1 of 3 ad sets (10% of spend) bid for another result, not the leads this portfolio prices',
      )?.bought,
    ).toBeNull();
    expect(readMismatchMessage('Something else entirely.')).toBeNull();
  });
});

describe('goalMismatchOf — a Google Ads portfolio names campaigns', () => {
  // The Optimizer (PR #21) records Google rows with platform google_ads and an entity_ref
  // carrying the level; the engine's sentence then says "campaigns".
  const asGoogle = (body: unknown) => {
    const google = clone(body) as Mutable & {
      latest_items: Array<Record<string, unknown>>;
    };
    for (const item of google.latest_items) {
      item.platform = 'google_ads';
      item.entity_ref = { platform: 'google_ads', level: 'campaign', id: item.adset_id };
    }
    return google;
  };

  it('all held: says campaigns, never ad sets', () => {
    const mismatch = read(asGoogle(tours));
    expect(mismatch?.entities).toBe('campaigns');
    expect(mismatch?.text).toBe(
      'All 12 campaigns bid for a different result than the conversations this portfolio measures — the optimizer holds them and moves nothing.',
    );
  });

  it('reads the engine sentence when it names campaigns', () => {
    expect(
      readMismatchMessage(
        '1 of 2 campaigns (28% of spend) bid for purchases, not the leads this portfolio prices, so the optimizer holds their budgets and moves none of theirs.',
      ),
    ).toEqual({ mismatched: 1, total: 2, bought: 'purchases', priced: 'leads' });
  });

  it('one held of one: the singular noun', () => {
    const one = asGoogle(tours);
    one.latest_items = one.latest_items.slice(0, 1);
    expect(read(one)?.text).toStartWith('The one campaign bids');
  });
});

describe('goalMismatchOf — Test 1, the real Google-only Agencia Demo cycle', () => {
  // optimizer_get_portfolio_performance for "Test 1 — Google Ads (Agencia Demo)", run 5d52714f
  // (2026-10-09): the first cycle recorded with platform google_ads. PMax is held kpi_mismatch.
  it('names the held PMax campaign as a campaign, from the engine sentence', () => {
    const report = parseReport(test1Google as unknown as CycleRunReport);
    if (!report) throw new Error('fixture did not parse');
    const mismatch = goalMismatchOf({ report, measures: 'leads' });
    expect(mismatch).toMatchObject({ scope: 'some', mismatched: 1, total: 2, entities: 'campaigns' });
    expect(mismatch?.text).toStartWith('1 of 2 campaigns');
    expect(mismatch?.text).not.toContain('ad set');
  });
});
