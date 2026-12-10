import { describe, expect, test } from 'bun:test';
import {
  type MultiPlatformSnapshot,
  MultiPlatformSnapshotSchema,
  OptimizerActionSchema,
  PlatformCardSchema,
  type PlatformSignals,
  PlatformSignalsSchema,
} from '@continuum/contracts';
import {
  evaluatePlatformSignals,
  type PlatformSignalsContext,
  type PlatformSignalsEvaluation,
  tiktokLearningMultiple,
} from '../../src';
import { googleCampaign, loadFixture } from './fixtures';

const NOW = '2026-10-05T12:00:00Z';
const ACCOUNT = '1112223333';

function campaign(
  id: string,
  over: { spend?: number; leads?: number; rankLost?: number; status?: string } = {},
): MultiPlatformSnapshot {
  const ref = {
    platform: 'google_ads' as const,
    level: 'campaign' as const,
    nativeLevel: 'campaign' as const,
    id,
    accountId: ACCOUNT,
  };
  const w = {
    spend: over.spend ?? 0,
    purchases: 0,
    addToCarts: 0,
    clicks: 0,
    impressions: 0,
    leads: over.leads ?? 0,
    ...(over.rankLost === undefined
      ? {}
      : { delivery: { rankLostImpressionShare: over.rankLost } }),
  };
  return MultiPlatformSnapshotSchema.parse({
    platform: 'google_ads',
    level: 'campaign',
    native_level: 'campaign',
    id,
    accountId: ACCOUNT,
    name: `Campaign ${id}`,
    automation: 'manual',
    budget: { kind: 'daily', minor: 100_000, currency: 'MXN', shared: false, ownerRef: ref },
    ...(over.status ? { primaryStatus: over.status } : {}),
    windows: { d3: w, d7: w, d14: w },
  });
}

function adGroup(id: string, budgetMajor: number, d7Leads = 0, d7Spend = 0): MultiPlatformSnapshot {
  const ref = {
    platform: 'tiktok_ads' as const,
    level: 'group' as const,
    nativeLevel: 'ad_group' as const,
    id,
    accountId: ACCOUNT,
  };
  const w = {
    spend: d7Spend,
    purchases: 0,
    addToCarts: 0,
    clicks: 0,
    impressions: 0,
    leads: d7Leads,
  };
  return MultiPlatformSnapshotSchema.parse({
    platform: 'tiktok_ads',
    level: 'group',
    native_level: 'ad_group',
    id,
    accountId: ACCOUNT,
    name: `Group ${id}`,
    automation: 'manual',
    budget: {
      kind: 'daily',
      minor: budgetMajor * 100,
      currency: 'MXN',
      shared: false,
      ownerRef: ref,
    },
    windows: { d3: w, d7: w, d14: w },
  });
}

const totals = (spend: number, conversions = 0) => ({
  spend,
  impressions: 100,
  clicks: 10,
  conversions,
});

function google(over: Partial<NonNullable<PlatformSignals['google']>>): PlatformSignals {
  return PlatformSignalsSchema.parse({
    account_id: ACCOUNT,
    currency: 'MXN',
    window: { since: '2026-09-21', until: '2026-10-04' },
    google: { search_terms: [], keywords: [], bid_targets: [], asset_groups: [], ...over },
    tiktok: null,
  });
}

function tiktok(over: Partial<NonNullable<PlatformSignals['tiktok']>>): PlatformSignals {
  return PlatformSignalsSchema.parse({
    account_id: ACCOUNT,
    currency: 'MXN',
    window: { since: '2026-09-21', until: '2026-10-04' },
    google: null,
    tiktok: { creatives: [], ad_groups: [], organic_posts: [], ...over },
  });
}

const ctx = (over: Partial<PlatformSignalsContext> = {}): PlatformSignalsContext => ({
  cpaTarget: { amount: 100, currency: 'MXN' },
  now: NOW,
  snapshots: [campaign('c1')],
  kpiField: 'leads',
  crossPlatformComparison: true,
  ...over,
});

function rules(r: PlatformSignalsEvaluation): string[] {
  return r.recommendations.map((x) => x.rule);
}

const DOLLAR_WITHOUT_CODE = /\$\d[\d,]*(?:\.\d+)?(?![\d.,]| [A-Z]{3}\b)/;

/** What every evaluation must hold, whatever it found. */
function assertWellFormed(r: PlatformSignalsEvaluation): void {
  const keys = new Set<string>();
  for (const rec of r.recommendations) {
    expect(PlatformCardSchema.safeParse(rec.platform_card).success).toBe(true);
    if (rec.action) expect(OptimizerActionSchema.safeParse(rec.action).success).toBe(true);
    expect(rec.needsApproval).toBe(true);
    // M1: a "$" is only the symbol before a figure whose ISO code follows it.
    expect(rec.reason).not.toMatch(DOLLAR_WITHOUT_CODE);
    const key = `${rec.rule}|${rec.entity.id}|${rec.subject_key}`;
    expect(keys.has(key)).toBe(false);
    keys.add(key);
  }
}

function evaluate(signals: PlatformSignals, context = ctx()): PlatformSignalsEvaluation {
  const r = evaluatePlatformSignals(signals, context);
  assertWellFormed(r);
  return r;
}

const term = (text: string, spend: number, conversions = 0, status = 'NONE', adGroupId = 'g1') => ({
  term: text,
  campaign_id: 'c1',
  ad_group_id: adGroupId,
  status: status as 'NONE',
  matched_keyword: 'gym',
  totals: totals(spend, conversions),
});

const keyword = (id: string, text: string, over: Record<string, unknown> = {}) => ({
  criterion_id: id,
  ad_group_id: 'g1',
  campaign_id: 'c1',
  text,
  match_type: 'BROAD' as const,
  status: 'ENABLED' as const,
  negative: false,
  quality_score: 7,
  totals: totals(0),
  ...over,
});

describe('G05 negative terms', () => {
  test('a term over target with no conversion fires; at target it does not', () => {
    const r = evaluate(
      google({ search_terms: [term('gym barato', 100.01), term('gym caro', 100)] }),
    );
    expect(rules(r)).toEqual(['G05']);
    const rec = r.recommendations[0]!;
    expect(rec.subject_key).toBe('negatives');
    expect(rec.platform_card.variant).toBe('google_negative_terms');
    expect(rec.action).toMatchObject({
      kind: 'add_negatives',
      scope: 'campaign',
      terms: [{ text: 'gym barato', matchType: 'EXACT' }],
    });
    // 100.01 over a 100 target: the cents show on both sides, never "$100 MXN ... $100 MXN target".
    expect(rec.reason).toContain('"gym barato" ($100.01 MXN)');
    expect(rec.reason).toContain('cost more than the $100.00 MXN target');
    expect(rec.reason).not.toContain('$100 MXN');
  });

  test('a converting term, an ADDED term and an active keyword are never negatives', () => {
    const r = evaluate(
      google({
        search_terms: [term('a', 500, 1), term('b', 500, 0, 'ADDED'), term('gym', 500)],
        keywords: [keyword('k1', 'Gym')],
      }),
    );
    expect(rules(r)).toEqual([]);
    expect(r.abstentions.some((a) => a.rule === 'G05' && a.reason.includes('active keyword'))).toBe(
      true,
    );
  });

  test('at most 20 negatives in one cycle, the most expensive first', () => {
    const many = Array.from({ length: 25 }, (_, i) => term(`term ${i}`, 200 + i));
    const r = evaluate(google({ search_terms: many }));
    const card = r.recommendations[0]!.platform_card;
    expect(card.variant === 'google_negative_terms' && card.terms.length).toBe(20);
    expect(card.variant === 'google_negative_terms' && card.terms[0]!.term).toBe('term 24');
    expect(r.abstentions.filter((a) => a.reason.includes('next cycle'))).toHaveLength(5);
  });

  test('a term over Google keyword limits is declined by name', () => {
    const r = evaluate(
      google({
        search_terms: [term('one two three four five six seven eight nine ten eleven', 500)],
      }),
    );
    expect(rules(r)).toEqual([]);
    expect(r.abstentions[0]!.reason).toContain('10-word');
  });

  test('G8 F5: a paused campaign gets no negative, no promoted term and no keyword pause', () => {
    const signals = google({
      search_terms: [term('gym barato', 500), term('gym 24 horas', 30, 3)],
      keywords: [
        keyword('k1', 'gym', { quality_score: 3, totals: totals(500) }),
        keyword('k2', 'gimnasio'),
      ],
    });
    // Live, the same signals fire all three: the filter is the campaign's status, nothing else.
    expect(rules(evaluate(signals)).sort()).toEqual(['G05', 'G05_promote', 'G11']);
    for (const status of ['PAUSED', 'REMOVED', 'ENDED']) {
      const r = evaluate(signals, ctx({ snapshots: [campaign('c1', { status })] }));
      expect(rules(r)).toEqual([]);
    }
  });

  test('no target, or one in another currency: G05, promote and G11 abstain by name', () => {
    for (const cpaTarget of [null, { amount: 100, currency: 'USD' }]) {
      const r = evaluate(google({ search_terms: [term('x', 500)] }), ctx({ cpaTarget }));
      expect(rules(r)).toEqual([]);
      expect(r.abstentions.map((a) => a.rule).sort()).toEqual(['G05', 'G05_promote', 'G11']);
    }
  });
});

describe('promote a converting term', () => {
  test('3 conversions at target promotes; 2 conversions or over target do not', () => {
    const r = evaluate(
      google({
        search_terms: [
          term('gym 24 horas', 300, 3),
          term('gym 24h', 200, 2),
          term('gym lujo', 301, 3),
          term('Gym 24 Horas', 10, 3, 'NONE', 'g2'),
        ],
      }),
    );
    const promotes = r.recommendations.filter((x) => x.rule === 'G05_promote');
    expect(promotes.map((p) => [p.entity.id, p.subject_key])).toEqual([
      ['g1', 'gym 24 horas'],
      ['g2', 'gym 24 horas'],
    ]);
    expect(promotes[0]!.action).toMatchObject({
      kind: 'add_keyword',
      keyword: { text: 'gym 24 horas', matchType: 'EXACT' },
    });
  });

  test('a term already a keyword is not promoted', () => {
    const r = evaluate(
      google({ search_terms: [term('gym', 30, 5)], keywords: [keyword('k1', 'gym')] }),
    );
    expect(rules(r)).toEqual([]);
  });
});

describe('G07 the portfolio CPA goal as the Google Ads cost cap', () => {
  const bid = (over: Record<string, unknown> = {}) => ({
    campaign_id: 'c1',
    strategy: 'target_cpa' as const,
    target_cpa: 400,
    target_roas: null,
    system_status: 'ENABLED',
    last_changed_at: null,
    ...over,
  });
  const goal = (amount: number, currency = 'MXN') => ({ cpaTarget: { amount, currency } });
  const capOn = (amount = 250, over: Partial<PlatformSignalsContext> = {}) => ({
    ...goal(amount),
    goalAsPlatformCostCap: true,
    ...over,
  });
  const run = (
    over: Record<string, unknown> = {},
    context: Partial<PlatformSignalsContext> = capOn(),
    snap: MultiPlatformSnapshot = campaign('c1', { spend: 3000, leads: 10, rankLost: 0.5 }),
  ) => evaluate(google({ bid_targets: [bid(over)] }), ctx({ snapshots: [snap], ...context }));
  const g07Abstentions = (r: PlatformSignalsEvaluation) =>
    r.abstentions.filter((a) => a.rule === 'G07').map((a) => a.reason);
  const g07 = (r: PlatformSignalsEvaluation) => r.recommendations.filter((x) => x.rule === 'G07');

  describe('the checkbox is off (the default): the goal is only measured, bid targets are never touched', () => {
    test('regression: goal 250, Google tCPA 400, paying 300 → no set_bid_target and no G07 abstention', () => {
      for (const context of [goal(250), { ...goal(250), goalAsPlatformCostCap: false }]) {
        const r = run({}, context);
        expect(g07(r)).toEqual([]);
        expect(r.recommendations.some((x) => x.action?.kind === 'set_bid_target')).toBe(false);
        expect(g07Abstentions(r)).toEqual([]);
      }
    });

    test('silent whatever the campaign does: under, over, learning, no target, no goal, another currency', () => {
      const cases: Array<[Record<string, unknown>, Partial<PlatformSignalsContext>]> = [
        [{ target_cpa: 100 }, goal(250)],
        [{ target_cpa: 1000 }, goal(250)],
        [{ system_status: 'LEARNING_NEW' }, goal(250)],
        [{ last_changed_at: '2026-10-01T12:00:00Z' }, goal(250)],
        [{ strategy: 'maximize_conversions', target_cpa: null }, goal(250)],
        [{}, { cpaTarget: null }],
        [{}, goal(250, 'USD')],
      ];
      for (const [over, context] of cases) {
        const r = run(over, context);
        expect(g07(r)).toEqual([]);
        expect(g07Abstentions(r)).toEqual([]);
      }
    });
  });

  describe('the checkbox is on: the goal is the cost cap we want on the platform', () => {
    test('a gap over the per-cycle limit (default 20%) → a capped step toward the goal, named a step', () => {
      const r = run();
      expect(rules(r)).toEqual(['G07']);
      const [rec] = r.recommendations;
      expect(rec!.action).toMatchObject({
        kind: 'set_bid_target',
        field: 'target_cpa_micros',
        expected: 400_000_000,
        target: 320_000_000,
      });
      expect(rec!.reason).toBe(
        "The portfolio uses its $250 MXN CPA goal as the platforms' cost cap. Set the Google Ads target CPA (bid setting) of Campaign c1 from $400 MXN to $320 MXN (a 20% step toward the goal).",
      );
      const card = rec!.platform_card;
      expect(card.variant).toBe('google_bid_target');
      if (card.variant !== 'google_bid_target') return;
      expect(card.current_target).toBe(400);
      expect(card.proposed_target).toBe(320);
      expect(card.portfolio_goal).toBe(250);
      expect(card.actual).toBe(300);
    });

    test('a gap within the limit → the goal itself', () => {
      const r = run({ target_cpa: 280 });
      expect(r.recommendations[0]!.action).toMatchObject({
        expected: 280_000_000,
        target: 250_000_000,
      });
      expect(r.recommendations[0]!.reason).toBe(
        "The portfolio uses its $250 MXN CPA goal as the platforms' cost cap. Set the Google Ads target CPA (bid setting) of Campaign c1 from $280 MXN to $250 MXN, the goal.",
      );
      // Exactly 20% away is within the limit: 312.50 → 250.
      expect(run({ target_cpa: 312.5 }).recommendations[0]!.action).toMatchObject({
        target: 250_000_000,
      });
    });

    test('a Google Ads target CPA under the goal is raised toward it the same way', () => {
      const step = run({ target_cpa: 150 });
      expect(step.recommendations[0]!.action).toMatchObject({
        expected: 150_000_000,
        target: 180_000_000,
      });
      expect(step.recommendations[0]!.reason).toContain(
        'from $150 MXN to $180 MXN (a 20% step toward the goal)',
      );
      expect(run({ target_cpa: 220 }).recommendations[0]!.action).toMatchObject({
        target: 250_000_000,
      });
    });

    test('the portfolio max_change_pct_per_cycle sets the step; 0 abstains by name', () => {
      const tenth = run({}, capOn(250, { maxChangePctPerCycle: 0.1 }));
      expect(tenth.recommendations[0]!.action).toMatchObject({ target: 360_000_000 });
      expect(tenth.recommendations[0]!.reason).toContain('(a 10% step toward the goal)');
      const wide = run({}, capOn(250, { maxChangePctPerCycle: 0.5 }));
      expect(wide.recommendations[0]!.action).toMatchObject({ target: 250_000_000 });
      const frozen = run({}, capOn(250, { maxChangePctPerCycle: 0 }));
      expect(g07(frozen)).toEqual([]);
      expect(g07Abstentions(frozen)).toEqual([
        "Campaign c1: the portfolio's per-cycle change limit is 0%, so its Google Ads target CPA (bid setting) cannot move toward the portfolio CPA goal of $250 MXN.",
      ]);
    });

    test('a step never rounds past the per-cycle limit the executor enforces', () => {
      for (const [current, target] of [
        [333.33, 100],
        [333.33, 900],
        [777.77, 1],
      ] as const) {
        const r = run({ target_cpa: current }, capOn(target));
        const action = r.recommendations[0]!.action;
        expect(action?.kind).toBe('set_bid_target');
        if (action?.kind !== 'set_bid_target') return;
        const change = Math.abs(action.target - action.expected) / action.expected;
        expect(change).toBeLessThanOrEqual(0.2 + 1e-12);
        expect(change).toBeGreaterThan(0.199);
      }
    });

    test('already at the goal → nothing', () => {
      const r = run({ target_cpa: 250 });
      expect(g07(r)).toEqual([]);
      expect(g07Abstentions(r)).toEqual([]);
    });

    test('Maximize Conversions WITH a target CPA moves like Target CPA', () => {
      const r = run({ strategy: 'maximize_conversions', target_cpa: 280 });
      expect(r.recommendations[0]!.action).toMatchObject({ target: 250_000_000 });
    });

    test('Maximize Conversions with NO target abstains: setting one changes the strategy, a human call', () => {
      const r = run({ strategy: 'maximize_conversions', target_cpa: null });
      expect(g07(r)).toEqual([]);
      expect(g07Abstentions(r)).toEqual([
        'Campaign c1 bids Maximize Conversions with no Google Ads target CPA (bid setting). Setting one to the portfolio CPA goal would change its bid strategy; that needs a human.',
      ]);
    });

    test('no goal, or a goal in another currency, abstains by name', () => {
      expect(g07Abstentions(run({}, { cpaTarget: null, goalAsPlatformCostCap: true }))).toEqual([
        'Campaign c1: the portfolio has no CPA goal in MXN, so there is no cost cap to set as its Google Ads target CPA (bid setting).',
      ]);
      const usd = run({}, capOn(250, goal(250, 'USD')));
      expect(g07(usd)).toEqual([]);
      expect(g07Abstentions(usd)).toEqual([
        'Campaign c1: the portfolio CPA goal is in USD and the account bills in MXN, so its Google Ads target CPA (bid setting) is not set to it; that needs a human.',
      ]);
    });

    test('never while learning; never within 14 days of the last change (Smart Bidding relearns)', () => {
      const learning = run({ system_status: 'LEARNING_NEW' });
      expect(g07(learning)).toEqual([]);
      expect(g07Abstentions(learning)[0]).toContain('LEARNING_NEW');
      const recent = run({ last_changed_at: '2026-09-22T12:00:00Z' });
      expect(g07(recent)).toEqual([]);
      expect(g07Abstentions(recent)).toEqual([
        "Campaign c1's Google Ads target CPA (bid setting) changed 13 days ago; Smart Bidding relearns after a change, so it waits 14 days before the next step toward the portfolio CPA goal.",
      ]);
      const after = run({ last_changed_at: '2026-09-21T12:00:00Z' });
      expect(rules(after)).toEqual(['G07']);
      const card = after.recommendations[0]!.platform_card;
      expect(card.variant === 'google_bid_target' && card.days_since_last_change).toBe(14);
    });

    test('paused campaigns and Target ROAS are skipped silently', () => {
      const paused = run({}, capOn(), campaign('c1', { spend: 3000, leads: 10, status: 'PAUSED' }));
      expect(g07(paused)).toEqual([]);
      expect(g07Abstentions(paused)).toEqual([]);
      const roas = run({ strategy: 'target_roas', target_cpa: null, target_roas: 4 });
      expect(g07(roas)).toEqual([]);
      expect(g07Abstentions(roas)).toEqual([]);
    });

    test('no conversions in 14 days still sets the cap; the card shows no actual cost', () => {
      const r = run({}, capOn(), campaign('c1', { spend: 3000, leads: 0 }));
      const card = r.recommendations[0]!.platform_card;
      expect(card.variant === 'google_bid_target' && card.actual).toBeNull();
      expect(r.recommendations[0]!.action).toMatchObject({ target: 320_000_000 });
    });
  });
});

describe('G11 low Quality Score', () => {
  const low = (id: string, over: Record<string, unknown> = {}) =>
    keyword(id, `kw ${id}`, { quality_score: 3, totals: totals(101), ...over });

  test('QS 3, over target, no conversions, with a sibling → pause the keyword', () => {
    const r = evaluate(google({ keywords: [low('k1'), keyword('k2', 'other')] }));
    expect(rules(r)).toEqual(['G11']);
    expect(r.recommendations[0]!.subject_key).toBe('k1');
    expect(r.recommendations[0]!.action).toMatchObject({
      kind: 'set_status',
      target: 'paused',
      expected: 'active',
      ref: { level: 'ad', nativeLevel: 'keyword', id: 'g1~k1' },
    });
  });

  test('the other sides: QS 4, spend at target, a conversion, paused', () => {
    for (const over of [
      { quality_score: 4 },
      { totals: totals(100) },
      { totals: totals(500, 1) },
      { status: 'PAUSED' },
    ]) {
      expect(
        rules(evaluate(google({ keywords: [low('k1', over), keyword('k2', 'other')] }))),
      ).toEqual([]);
    }
  });

  test('never the last active keyword of its ad group', () => {
    const only = evaluate(google({ keywords: [low('k1')] }));
    expect(rules(only)).toEqual([]);
    expect(only.abstentions[0]!.reason).toContain('last active keyword');
    const both = evaluate(google({ keywords: [low('k1'), low('k2', { totals: totals(200) })] }));
    expect(both.recommendations.map((x) => x.subject_key)).toEqual(['k2']);
  });
});

describe('PMax asset coverage', () => {
  const group = (strength: 'POOR' | 'AVERAGE' | 'GOOD', missing: string[], status = 'LIMITED') => ({
    asset_group_id: `ag-${strength}`,
    campaign_id: 'c1',
    name: `Group ${strength}`,
    ad_strength: strength,
    primary_status: status,
    missing,
  });
  test('POOR or AVERAGE with missing items → one card per campaign, no action', () => {
    const r = evaluate(
      google({
        asset_groups: [
          group('POOR', ['1 logo']),
          group('AVERAGE', ['3 headlines']),
          group('GOOD', ['1 video']),
        ],
      }),
    );
    expect(rules(r)).toEqual(['G18_pmax_coverage']);
    expect(r.recommendations[0]!.action).toBeNull();
    const card = r.recommendations[0]!.platform_card;
    expect(card.variant === 'google_pmax_asset_group' && card.asset_groups.length).toBe(2);
  });
  test('nothing missing, a NOT_ELIGIBLE group, or a paused campaign → no card', () => {
    expect(rules(evaluate(google({ asset_groups: [group('POOR', [])] })))).toEqual([]);
    expect(
      rules(evaluate(google({ asset_groups: [group('POOR', ['1 logo'], 'NOT_ELIGIBLE')] }))),
    ).toEqual([]);
    const paused = evaluate(
      google({ asset_groups: [group('POOR', ['1 logo'])] }),
      ctx({ snapshots: [campaign('c1', { status: 'PAUSED' })] }),
    );
    expect(rules(paused)).toEqual([]);
  });
});

type Day = NonNullable<PlatformSignals['tiktok']>['creatives'][number]['days'][number];
const day = (i: number, over: Partial<Day> = {}): Day => ({
  date: `2026-09-${String(21 + i).padStart(2, '0')}`
    .replace('2026-09-31', '2026-10-01')
    .replace('2026-09-32', '2026-10-02')
    .replace('2026-09-33', '2026-10-03')
    .replace('2026-09-34', '2026-10-04'),
  impressions: 1000,
  clicks: 10,
  spend: 100,
  results: 1,
  video_watched_2s: 300,
  video_watched_6s: 100,
  frequency: 1.5,
  ...over,
});
const creative = (id: string, days: Day[], group = 'ag1') => ({
  ad_id: id,
  ad_group_id: group,
  name: `Ad ${id}`,
  identity_type: 'TT_USER',
  tiktok_item_id: null,
  dark_post: true,
  created_at: '2026-09-01T00:00:00-06:00',
  days,
});
const days14 = (f: (i: number) => Partial<Day>) =>
  Array.from({ length: 14 }, (_, i) => day(i, f(i)));

describe('T1 weak hook', () => {
  const hold = (id: string, watched: number, impressions = 1000) =>
    creative(id, [
      day(0, { impressions, video_watched_2s: Math.round(watched * impressions) }),
      day(1, { impressions, video_watched_2s: Math.round(watched * impressions) }),
    ]);
  test('under the lower quartile fires; at it does not; under 2,000 impressions is not judged', () => {
    const r = evaluate(
      tiktok({
        creatives: [
          hold('a', 0.1),
          hold('b', 0.2),
          hold('c', 0.3),
          hold('d', 0.4),
          hold('e', 0.5),
          hold('f', 0.01, 999),
        ],
      }),
    );
    expect(r.recommendations.map((x) => x.subject_key)).toEqual(['a']);
    const card = r.recommendations[0]!.platform_card;
    expect(card.variant === 'tiktok_hook_retention' && card.portfolio_hold_2s).toBeCloseTo(0.2, 6);
  });
  test('fewer than 4 judged creatives: no quartile, said', () => {
    const r = evaluate(tiktok({ creatives: [hold('a', 0.1), hold('b', 0.2), hold('c', 0.3)] }));
    expect(rules(r)).toEqual([]);
    expect(r.abstentions[0]!.rule).toBe('T1');
  });
});

describe('T3 creative fatigue', () => {
  const tired = (over: (i: number) => Partial<Day> = () => ({})) =>
    days14((i) => ({
      spend: i < 11 ? 100 : 50,
      results: 1,
      frequency: i < 7 ? 1.5 : 2.5,
      ...over(i),
    }));
  test('CPA over target, 3 days under the 7-day average, reach under +5% → fires', () => {
    const r = evaluate(
      tiktok({
        creatives: [
          creative('x', tired()),
          creative(
            'y',
            days14(() => ({ clicks: 30 })),
          ),
        ],
      }),
      ctx({ cpaTarget: { amount: 70, currency: 'MXN' } }),
    );
    expect(r.recommendations.map((x) => [x.rule, x.subject_key])).toEqual([['T3', 'x']]);
    const card = r.recommendations[0]!.platform_card;
    expect(card.variant === 'tiktok_creative_fatigue' && card.replacement?.name).toBe('Ad y');
  });
  test('each signal alone is not enough', () => {
    const target = ctx({ cpaTarget: { amount: 70, currency: 'MXN' } });
    // CPA under target.
    expect(
      rules(
        evaluate(
          tiktok({
            creatives: [
              creative(
                'x',
                tired(() => ({ results: 3 })),
              ),
            ],
          }),
          target,
        ),
      ),
    ).toEqual([]);
    // Only 2 falling days.
    expect(
      rules(
        evaluate(
          tiktok({
            creatives: [
              creative(
                'x',
                tired((i) => ({ spend: i < 12 ? 100 : 50 })),
              ),
            ],
          }),
          target,
        ),
      ),
    ).toEqual([]);
    // Reach growing 5% or more: frequency falls instead of rising.
    expect(
      rules(
        evaluate(
          tiktok({
            creatives: [
              creative(
                'x',
                tired((i) => ({ frequency: i < 7 ? 1.5 : 0.9 })),
              ),
            ],
          }),
          target,
        ),
      ),
    ).toEqual([]);
  });
  test('without a target in the account currency it abstains by name', () => {
    const r = evaluate(tiktok({ creatives: [creative('x', tired())] }), ctx({ cpaTarget: null }));
    expect(rules(r)).toEqual([]);
    expect(r.abstentions.find((x) => x.rule === 'T3')!.reason).toContain('no target');
  });
});

describe('T5 Spark candidate', () => {
  const post = (id: string, views: number, postedAt: string, promoted = false) => ({
    post_id: id,
    caption: `Post ${id}`,
    posted_at: postedAt,
    views,
    engagement_rate: 0.05,
    promoted,
  });
  const old = Array.from({ length: 9 }, (_, i) =>
    post(`old${i}`, 100 * (i + 1), '2026-08-01T00:00:00Z'),
  );
  const snaps = [adGroup('ag1', 400, 2, 100), adGroup('ag2', 400, 5, 100)];
  test('fresh, at the 90th percentile and not promoted → card in the best ad group', () => {
    const r = evaluate(
      tiktok({ organic_posts: [...old, post('new', 5000, '2026-10-03T12:00:00Z')] }),
      ctx({ snapshots: snaps }),
    );
    expect(r.recommendations.map((x) => [x.rule, x.entity.id, x.subject_key])).toEqual([
      ['T5', 'ag2', 'new'],
    ]);
  });
  test('older than 72 h, under P90, promoted, or no ad group: no card', () => {
    expect(
      rules(
        evaluate(
          tiktok({ organic_posts: [...old, post('new', 5000, '2026-10-02T11:59:00Z')] }),
          ctx({ snapshots: snaps }),
        ),
      ),
    ).toEqual([]);
    expect(
      rules(
        evaluate(
          tiktok({ organic_posts: [...old, post('new', 850, '2026-10-04T00:00:00Z')] }),
          ctx({ snapshots: snaps }),
        ),
      ),
    ).toEqual([]);
    expect(
      rules(
        evaluate(
          tiktok({ organic_posts: [...old, post('new', 5000, '2026-10-04T00:00:00Z', true)] }),
          ctx({ snapshots: snaps }),
        ),
      ),
    ).toEqual([]);
    const homeless = evaluate(
      tiktok({ organic_posts: [...old, post('new', 5000, '2026-10-04T00:00:00Z')] }),
      ctx({ snapshots: [] }),
    );
    expect(rules(homeless)).toEqual([]);
    expect(homeless.abstentions[0]!.reason).toContain('no active TikTok ad group');
  });
});

describe('T7 budget below learning', () => {
  const group = (goal: string) => ({
    ad_group_id: 'ag1',
    optimization_goal: goal,
    click_attribution_window_days: 7,
    view_attribution_window_days: 1,
    bid_type: 'BID_TYPE_NO_BID',
  });
  test('documented multiples', () => {
    expect([
      tiktokLearningMultiple('INSTALL'),
      tiktokLearningMultiple('LEAD_GENERATION'),
      tiktokLearningMultiple('CLICK'),
      tiktokLearningMultiple('MYSTERY'),
    ]).toEqual([20, 10, 50, null]);
  });
  test('under 10× target fires; at it does not', () => {
    const at = (budget: number) =>
      evaluate(
        tiktok({ ad_groups: [group('LEAD_GENERATION')] }),
        ctx({ cpaTarget: { amount: 35, currency: 'MXN' }, snapshots: [adGroup('ag1', budget)] }),
      );
    expect(rules(at(349))).toEqual(['T7']);
    expect(rules(at(350))).toEqual([]);
  });
  test('without a target, only the 20 USD × 10 MXN floor applies', () => {
    const at = (budget: number) =>
      evaluate(
        tiktok({ ad_groups: [group('LEAD_GENERATION')] }),
        ctx({ cpaTarget: null, snapshots: [adGroup('ag1', budget)] }),
      );
    expect(rules(at(199))).toEqual(['T7']);
    expect(rules(at(200))).toEqual([]);
  });
});

describe('T12 attribution window', () => {
  const group = (click: number, view: number) => ({
    ad_group_id: 'ag1',
    optimization_goal: 'LEAD_GENERATION',
    click_attribution_window_days: click,
    view_attribution_window_days: view,
    bid_type: null,
  });
  test('a window other than 7/1 in a cross-platform comparison → card and G27 exclusion', () => {
    const r = evaluate(tiktok({ ad_groups: [group(1, 0)] }), ctx({ snapshots: [] }));
    expect(rules(r)).toEqual(['T12']);
    expect(r.comparisonExclusions).toEqual([
      { platform: 'tiktok_ads', entityId: 'ag1', reason: 'attribution_mismatch' },
    ]);
  });
  test('7/1, or a portfolio that does not compare platforms → nothing', () => {
    expect(rules(evaluate(tiktok({ ad_groups: [group(7, 1)] }), ctx({ snapshots: [] })))).toEqual(
      [],
    );
    const solo = evaluate(
      tiktok({ ad_groups: [group(1, 0)] }),
      ctx({ snapshots: [], crossPlatformComparison: false }),
    );
    expect(rules(solo)).toEqual([]);
    expect(solo.comparisonExclusions).toEqual([]);
  });
});

test('no google and no tiktok block → nothing at all', () => {
  const r = evaluate(
    PlatformSignalsSchema.parse({
      account_id: ACCOUNT,
      currency: null,
      window: { since: '2026-09-21', until: '2026-10-04' },
      google: null,
      tiktok: null,
    }),
  );
  expect(r).toEqual({ recommendations: [], abstentions: [], comparisonExclusions: [] });
});

describe('G03 budget limited (escenario 07)', () => {
  // EKATAR (Vivo 47, recorded GAQL): 1,179 MXN/day, 28% of impressions lost to budget,
  // 772.98 MXN per lead over 7 days.
  const ekatar = googleCampaign('vivo47', '20775796216').snapshot;
  const vivo = (): PlatformSignals =>
    PlatformSignalsSchema.parse({
      account_id: ekatar.accountId,
      currency: 'MXN',
      window: { since: '2026-09-21', until: '2026-10-04' },
      google: { search_terms: [], keywords: [], bid_targets: [], asset_groups: [] },
      tiktok: null,
    });
  const g03 = (over: Partial<PlatformSignalsContext> = {}) =>
    evaluate(
      vivo(),
      ctx({
        snapshots: [ekatar],
        cpaTarget: { amount: 900, currency: 'MXN' },
        objective: 'lead',
        ...over,
      }),
    ).recommendations.filter((rec) => rec.rule === 'G03');

  test('under target with a proposal → the card and a set_budget on the campaign budget, minor units', () => {
    const [rec, ...rest] = g03();
    expect(rest).toEqual([]);
    expect(rec?.subject_key).toBe('budget');
    expect(rec?.severity).toBe('medium');
    expect(rec?.platform_card).toMatchObject({
      variant: 'google_budget_limited',
      campaign_name: 'VIVO 47-EKATAR',
      budget_per_day: 1179,
      proposed_budget_per_day: 1473.75,
      result_label: 'leads',
      currency: 'MXN',
    });
    expect(rec?.action).toEqual({
      kind: 'set_budget',
      ref: {
        platform: 'google_ads',
        level: 'campaign',
        nativeLevel: 'campaign',
        id: '20775796216',
        accountId: ekatar.accountId,
        name: 'VIVO 47-EKATAR',
      },
      budget: ekatar.budget,
      expectedMinor: 117_900,
      targetMinor: 147_375,
    });
    expect(OptimizerActionSchema.parse(rec?.action)).toEqual(rec?.action as never);
  });

  test('no target in the account currency → the card asks for one, with no action', () => {
    const [rec] = g03({ cpaTarget: null });
    expect(rec?.platform_card).toMatchObject({ proposed_budget_per_day: null });
    expect(rec?.action).toBeNull();
    expect(rec?.severity).toBe('low');
    expect(rec?.reason).toContain('Set a target cost per result in MXN');
  });

  test('a shared budget is never changed in place: no card, abstains by name', () => {
    const shared = { ...ekatar, budget: { ...ekatar.budget, shared: true } };
    const r = evaluate(
      vivo(),
      ctx({ snapshots: [shared], cpaTarget: { amount: 900, currency: 'MXN' }, objective: 'lead' }),
    );
    expect(rules(r)).not.toContain('G03');
    expect(r.abstentions).toContainEqual({
      rule: 'G03',
      entityId: '20775796216',
      reason:
        'VIVO 47-EKATAR shares its budget with other campaigns; it is never changed in place.',
    });
  });

  test('no objective → G03 abstains by name and writes nothing', () => {
    const r = evaluate(vivo(), ctx({ snapshots: [ekatar], objective: undefined }));
    expect(rules(r)).not.toContain('G03');
    expect(r.abstentions.filter((a) => a.rule === 'G03')).toEqual([
      {
        rule: 'G03',
        entityId: null,
        reason: 'no portfolio objective; the budget step is unknown.',
      },
    ]);
  });

  test('a dark campaign is G12’s: no budget card, abstains by name', () => {
    const signals = PlatformSignalsSchema.parse({
      ...vivo(),
      google: {
        ...vivo().google,
        delivery: [
          {
            campaign_id: '20775796216',
            campaign_name: 'VIVO 47-EKATAR',
            primary_status: 'ELIGIBLE',
            primary_status_reasons: [],
            serving_status: 'SUSPENDED',
            budget_per_day: 1179,
            dark_days: 4,
            disapproved_ads: [],
          },
        ],
      },
    });
    const r = evaluate(
      signals,
      ctx({ snapshots: [ekatar], cpaTarget: { amount: 900, currency: 'MXN' }, objective: 'lead' }),
    );
    expect(rules(r)).not.toContain('G03');
    expect(r.abstentions).toContainEqual({
      rule: 'G03',
      entityId: '20775796216',
      reason: 'VIVO 47-EKATAR has shown no ad for 4 days; its delivery comes first.',
    });
  });

  test('G8 F8: suspended by Google, not yet dark → no raise, abstains by name', () => {
    const signals = PlatformSignalsSchema.parse({
      ...vivo(),
      google: {
        ...vivo().google,
        delivery: [
          {
            campaign_id: '20775796216',
            campaign_name: 'VIVO 47-EKATAR',
            primary_status: 'ELIGIBLE',
            primary_status_reasons: [],
            serving_status: 'SUSPENDED',
            budget_per_day: 1179,
            dark_days: 2,
            disapproved_ads: [],
          },
        ],
      },
    });
    const r = evaluate(
      signals,
      ctx({ snapshots: [ekatar], cpaTarget: { amount: 900, currency: 'MXN' }, objective: 'lead' }),
    );
    expect(rules(r)).not.toContain('G03');
    expect(r.abstentions).toContainEqual({
      rule: 'G03',
      entityId: '20775796216',
      reason:
        'VIVO 47-EKATAR is suspended by Google (serving status SUSPENDED); its delivery comes first.',
    });
    // Serving again: the same campaign gets its card back.
    const serving = PlatformSignalsSchema.parse({
      ...signals,
      google: {
        ...signals.google,
        delivery: [{ ...signals.google!.delivery![0]!, serving_status: 'SERVING', dark_days: 0 }],
      },
    });
    expect(
      rules(
        evaluate(
          serving,
          ctx({
            snapshots: [ekatar],
            cpaTarget: { amount: 900, currency: 'MXN' },
            objective: 'lead',
          }),
        ),
      ),
    ).toContain('G03');
  });

  test('a campaign losing nothing to budget, or another account’s, says nothing', () => {
    expect(g03({ snapshots: [campaign('c1')] })).toEqual([]);
    const foreign = { ...ekatar, accountId: '9999999999' };
    expect(g03({ snapshots: [foreign] })).toEqual([]);
  });
});

describe('G12 Google delivery issue', () => {
  type Delivery = NonNullable<NonNullable<PlatformSignals['google']>['delivery']>[number];
  const camp = (id: string, over: Partial<Delivery> = {}): Delivery => ({
    campaign_id: id,
    campaign_name: `Campaign ${id}`,
    primary_status: 'ELIGIBLE',
    primary_status_reasons: [],
    serving_status: 'SUSPENDED',
    budget_per_day: 100,
    dark_days: 30,
    disapproved_ads: [],
    ...over,
  });
  const card = (r: PlatformSignalsEvaluation, i = 0) => r.recommendations[i]?.platform_card;

  test('every campaign that should serve is dark → ONE account card, read-only', () => {
    const r = evaluate(
      google({
        delivery: [
          camp('c1', { budget_per_day: 800 }),
          camp('c2', { budget_per_day: 700, dark_days: 7 }),
          camp('c3', {
            primary_status: 'LIMITED',
            primary_status_reasons: ['MISSING_LEAD_FORM_EXTENSION'],
            budget_per_day: 700,
            dark_days: 14,
          }),
          camp('v1', {
            primary_status: 'ENDED',
            primary_status_reasons: ['CAMPAIGN_ENDED'],
            serving_status: 'ENDED',
            budget_per_day: null,
            dark_days: 0,
          }),
        ],
      }),
    );
    expect(rules(r)).toEqual(['G12']);
    const rec = r.recommendations[0]!;
    expect(rec.action).toBeNull();
    expect(rec.severity).toBe('high');
    expect(rec.subject_key).toBe('delivery_account');
    expect(rec.entity.id).toBe('c1');
    expect(card(r)).toEqual({
      variant: 'google_delivery_issue',
      campaign_name: 'Campaign c1',
      reasons: ['SERVING_STATUS_SUSPENDED', 'MISSING_LEAD_FORM_EXTENSION'],
      dark_days: 7,
      // The shortest dark run ends on the window's last day (10-04): no campaign since 09-28.
      dark_since: '2026-09-28',
      currency: 'MXN',
      budget_per_day: 2200,
      disapproved_ads: 0,
      account_wide: true,
    });
    expect(rec.reason).toContain('3 campaigns');
    expect(rec.reason).toContain('$2,200 MXN/day');
  });

  test('one dark campaign beside one that serves → a card for that campaign only', () => {
    const r = evaluate(
      google({
        delivery: [
          camp('c1', {
            serving_status: 'SERVING',
            primary_status_reasons: ['HAS_ADS_DISAPPROVED'],
            dark_days: 5,
          }),
          camp('c2', { serving_status: 'SERVING', dark_days: 0 }),
        ],
      }),
    );
    expect(rules(r)).toEqual(['G12']);
    expect(r.recommendations[0]!.entity.id).toBe('c1');
    expect(r.recommendations[0]!.subject_key).toBe('delivery');
    const c = card(r);
    expect(c?.variant === 'google_delivery_issue' && c.account_wide).toBe(false);
    expect(c?.variant === 'google_delivery_issue' && c.reasons).toEqual(['HAS_ADS_DISAPPROVED']);
  });

  test('a serving campaign with a DISAPPROVED ad → card quoting the policy topic; APPROVED_LIMITED alone → none', () => {
    const r = evaluate(
      google({
        delivery: [
          camp('c1', {
            serving_status: 'SERVING',
            dark_days: 0,
            disapproved_ads: [
              { ad_id: 'a1', approval_status: 'DISAPPROVED', topics: ['DESTINATION_NOT_WORKING'] },
              { ad_id: 'a2', approval_status: 'APPROVED_LIMITED', topics: ['ALCOHOL'] },
            ],
          }),
          camp('c2', {
            serving_status: 'SERVING',
            dark_days: 0,
            disapproved_ads: [
              { ad_id: 'a3', approval_status: 'APPROVED_LIMITED', topics: ['ALCOHOL'] },
            ],
          }),
        ],
      }),
    );
    expect(rules(r)).toEqual(['G12']);
    expect(r.recommendations[0]!.severity).toBe('medium');
    expect(card(r)).toMatchObject({
      campaign_name: 'Campaign c1',
      reasons: ['DESTINATION_NOT_WORKING'],
      disapproved_ads: 1,
      dark_days: 0,
      account_wide: false,
    });
  });

  test('dark under 3 days, or no budget → nothing', () => {
    const r = evaluate(
      google({
        delivery: [
          camp('c1', { dark_days: 2, serving_status: 'SERVING' }),
          camp('c2', { dark_days: 0, serving_status: 'SERVING' }),
        ],
      }),
    );
    expect(rules(r)).toEqual([]);
  });

  test('dark with no reason Google names → abstains by name, no card', () => {
    const r = evaluate(
      google({
        delivery: [
          camp('c1', { serving_status: 'SERVING', dark_days: 4 }),
          camp('c2', { serving_status: 'SERVING', dark_days: 0 }),
        ],
      }),
    );
    expect(rules(r)).toEqual([]);
    expect(r.abstentions.some((a) => a.rule === 'G12' && a.entityId === 'c1')).toBe(true);
  });

  test('a campaign the cycle’s D2 already carries → no second card', () => {
    const signals = google({
      delivery: [
        camp('c1', {
          serving_status: 'SERVING',
          primary_status_reasons: ['HAS_ADS_DISAPPROVED'],
          dark_days: 5,
        }),
        camp('c2', { serving_status: 'SERVING', dark_days: 0 }),
      ],
    });
    const r = evaluate(signals, ctx({ d2EntityIds: new Set(['c1']) }));
    expect(rules(r)).toEqual([]);
    expect(r.abstentions.find((a) => a.rule === 'G12')?.reason).toContain('D2');
    const all = evaluate(
      google({ delivery: [camp('c1'), camp('c2')] }),
      ctx({ d2EntityIds: new Set(['c1', 'c2']) }),
    );
    expect(rules(all)).toEqual([]);
  });

  test('signals recorded before wave 9 (no delivery) → nothing new', () => {
    expect(evaluate(google({}))).toEqual({
      recommendations: [],
      abstentions: [],
      comparisonExclusions: [],
    });
  });
});

describe('a dark account speaks once: the G12 account card stands alone', () => {
  type Delivery = NonNullable<NonNullable<PlatformSignals['google']>['delivery']>[number];
  const camp = (id: string, over: Partial<Delivery> = {}): Delivery => ({
    campaign_id: id,
    campaign_name: `Campaign ${id}`,
    primary_status: 'ELIGIBLE',
    primary_status_reasons: [],
    serving_status: 'SUSPENDED',
    budget_per_day: 100,
    dark_days: 30,
    disapproved_ads: [],
    ...over,
  });
  const coverage = {
    asset_group_id: 'ag1',
    campaign_id: 'c1',
    name: 'Group 1',
    ad_strength: 'AVERAGE' as const,
    primary_status: 'ELIGIBLE',
    missing: ['3 headlines'],
  };
  const suppressed = (r: PlatformSignalsEvaluation) =>
    r.abstentions.filter((a) => a.suppressedBy === 'G12');

  test('Easy Fit 2026 as read live on 2026-10-06: ONE G12 card, GA1 EASY’s coverage held back by name', () => {
    const recorded = loadFixture<PlatformSignals>('google-easyfit2026-signals-dark.json');
    const signals = PlatformSignalsSchema.parse(recorded.data);
    const pmax = googleCampaign('easyfit2026', '24298408295').snapshot;
    const r = evaluate(
      signals,
      ctx({ cpaTarget: { amount: 200, currency: 'MXN' }, snapshots: [pmax] }),
    );
    expect(rules(r)).toEqual(['G12']);
    const rec = r.recommendations[0]!;
    expect(rec.subject_key).toBe('delivery_account');
    expect(
      rec.platform_card.variant === 'google_delivery_issue' && rec.platform_card.account_wide,
    ).toBe(true);
    const held = suppressed(r);
    expect(held.map((a) => `${a.rule}:${a.entityId}`)).toEqual(['G18_pmax_coverage:24298408295']);
    expect(held[0]!.reason).toContain('GA1 EASY');
    expect(held[0]!.reason).toContain('whole account');
  });

  test('every per-entity finding on an all-dark account is held back, each by name, never silently', () => {
    const r = evaluate(
      google({
        delivery: [camp('c1'), camp('c2', { dark_days: 7 })],
        search_terms: [term('gym barato', 150)],
        keywords: [
          keyword('k1', 'gym'),
          keyword('k2', 'gimnasio caro', { quality_score: 2, totals: totals(200) }),
        ],
        asset_groups: [coverage],
      }),
    );
    expect(rules(r)).toEqual(['G12']);
    expect(
      suppressed(r)
        .map((a) => a.rule)
        .sort(),
    ).toEqual(['G05', 'G11', 'G18_pmax_coverage']);
    for (const a of suppressed(r)) expect(a.entityId).not.toBeNull();
  });

  test('a partially dark account keeps every card: the dark campaign’s G12 beside the rest', () => {
    const r = evaluate(
      google({
        delivery: [camp('c1'), camp('c2', { serving_status: 'SERVING', dark_days: 0 })],
        asset_groups: [coverage],
      }),
    );
    expect(rules(r).sort()).toEqual(['G12', 'G18_pmax_coverage']);
    expect(suppressed(r)).toEqual([]);
  });

  test('an all-dark account whose campaigns D2 already carries → no G12, so nothing is held back', () => {
    const r = evaluate(
      google({ delivery: [camp('c1'), camp('c2')], asset_groups: [coverage] }),
      ctx({ d2EntityIds: new Set(['c1', 'c2']) }),
    );
    expect(rules(r)).toEqual(['G18_pmax_coverage']);
    expect(suppressed(r)).toEqual([]);
  });
});

describe('T11 TikTok delivery issue', () => {
  type Delivery = NonNullable<NonNullable<PlatformSignals['tiktok']>['delivery']>[number];
  const group = (id: string, over: Partial<Delivery> = {}): Delivery => ({
    ad_group_id: id,
    ad_group_name: `Group ${id}`,
    secondary_status: 'ADGROUP_STATUS_BALANCE_EXCEED',
    budget_per_day: 250,
    dark_days: 6,
    rejected_ads: [],
    ...over,
  });

  test('a dark ad group → card with TikTok’s status, read-only', () => {
    const r = evaluate(tiktok({ delivery: [group('ag1')] }), ctx({ snapshots: [] }));
    expect(rules(r)).toEqual(['T11']);
    expect(r.recommendations[0]!.action).toBeNull();
    expect(r.recommendations[0]!.severity).toBe('high');
    expect(r.recommendations[0]!.platform_card).toEqual({
      variant: 'tiktok_delivery_issue',
      ad_group_name: 'Group ag1',
      secondary_status: 'ADGROUP_STATUS_BALANCE_EXCEED',
      dark_days: 6,
      rejected_ads: [],
    });
  });

  test('a refused ad in a delivering ad group → card with the review reason and suggestion', () => {
    const r = evaluate(
      tiktok({
        delivery: [
          group('ag1', {
            secondary_status: 'ADGROUP_STATUS_DELIVERY_OK',
            dark_days: 0,
            rejected_ads: [
              { ad_id: 'a1', reasons: ['Misleading claims'], suggestion: 'Remove the promise.' },
            ],
          }),
        ],
      }),
      ctx({ snapshots: [] }),
    );
    expect(rules(r)).toEqual(['T11']);
    expect(r.recommendations[0]!.severity).toBe('medium');
    expect(r.recommendations[0]!.reason).toContain('Remove the promise.');
  });

  test('paused by the advertiser, delivering, or already carried by D2 → no card', () => {
    const r = evaluate(
      tiktok({
        delivery: [
          group('ag1', { secondary_status: 'ADGROUP_STATUS_DISABLE' }),
          group('ag2', { secondary_status: 'ADGROUP_STATUS_DELIVERY_OK', dark_days: 0 }),
          group('ag3'),
        ],
      }),
      ctx({ snapshots: [], d2EntityIds: new Set(['ag3']) }),
    );
    expect(rules(r)).toEqual([]);
    expect(r.abstentions.some((a) => a.rule === 'T11' && a.entityId === 'ag3')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// G7: the creative and fatigue families on Google
// ---------------------------------------------------------------------------

type AdOver = { status?: 'ENABLED' | 'PAUSED'; best?: string[] };
const ad = (id: string, spend: number, conversions: number, over: AdOver = {}) => ({
  ad_id: id,
  ad_group_id: 'ag1',
  ad_group_name: 'Leads',
  campaign_id: 'c1',
  type: 'RESPONSIVE_SEARCH_AD',
  status: over.status ?? 'ENABLED',
  ad_strength: 'GOOD' as const,
  label: `Ad ${id}`,
  best_assets: over.best ?? [],
  totals: totals(spend, conversions),
});

describe('G09 an ad that drags its ad group (C1)', () => {
  test('zero conversions past the target beside a priced winner: pause it, the group keeps one', () => {
    const r = evaluate(google({ ads: [ad('a1', 150, 3), ad('a2', 100.01, 0)] }));
    const g09 = r.recommendations.filter((x) => x.rule === 'G09');
    expect(g09).toHaveLength(1);
    expect(g09[0]!.subject_key).toBe('a2');
    expect(g09[0]!.action).toMatchObject({
      kind: 'set_status',
      ref: { level: 'ad', nativeLevel: 'ad', id: 'ag1~a2' },
      expected: 'active',
      target: 'paused',
    });
    expect(g09[0]!.platform_card).toMatchObject({
      variant: 'google_ad_drag',
      cost_per_result: null,
      winner: { label: 'Ad a1', cost_per_result: 50 },
      ads_remaining: 1,
    });
    expect(g09[0]!.reason).toContain('with no conversion in the last 14 days');
  });

  test('at the target exactly it has not passed the floor', () => {
    expect(rules(evaluate(google({ ads: [ad('a1', 150, 3), ad('a2', 100, 0)] })))).not.toContain(
      'G09',
    );
  });

  test('a priced ad holding most of the spend at 1.25× the winner fires; 1.24× or under half does not', () => {
    // winner 100 / 4 = 25 per conversion
    const at = (cost: number, spend: number) =>
      rules(evaluate(google({ ads: [ad('a1', 100, 4), ad('a2', spend, spend / cost)] })));
    expect(at(31.25, 500)).toContain('G09');
    expect(at(31, 500)).not.toContain('G09');
    expect(at(31.25, 99)).not.toContain('G09');
  });

  test('never the only enabled ad, and a paused sibling does not count', () => {
    const r = evaluate(google({ ads: [ad('a1', 150, 3, { status: 'PAUSED' }), ad('a2', 500, 0)] }));
    expect(rules(r)).not.toContain('G09');
  });

  test('silent without a winner of at least 3 conversions', () => {
    expect(rules(evaluate(google({ ads: [ad('a1', 150, 2), ad('a2', 500, 0)] })))).not.toContain(
      'G09',
    );
  });

  test('one pause per group per cycle: the biggest fire', () => {
    const r = evaluate(google({ ads: [ad('a1', 150, 3), ad('a2', 300, 0), ad('a3', 400, 0)] }));
    const g09 = r.recommendations.filter((x) => x.rule === 'G09');
    expect(g09.map((x) => x.subject_key)).toEqual(['a3']);
    expect(g09[0]!.platform_card).toMatchObject({ ads_remaining: 2 });
  });

  test('without a target, or for a campaign this cycle did not read, it abstains by name', () => {
    const noTarget = evaluate(
      google({ ads: [ad('a1', 150, 3), ad('a2', 500, 0)] }),
      ctx({ cpaTarget: null }),
    );
    expect(noTarget.abstentions.some((a) => a.rule === 'G09')).toBe(true);
    const elsewhere = evaluate(
      google({ ads: [ad('a1', 150, 3), ad('a2', 500, 0)] }),
      ctx({ snapshots: [campaign('c2')] }),
    );
    expect(rules(elsewhere)).not.toContain('G09');
    expect(elsewhere.abstentions.some((a) => a.rule === 'G09' && a.entityId === 'ag1')).toBe(true);
  });
});

describe('G10 a winning ad worth a variation (C2)', () => {
  test('the winner beats a priced sibling by 1.25×: the card names it and what Google rates BEST', () => {
    const r = evaluate(
      google({ ads: [ad('a1', 150, 3, { best: ['Gym 24h'] }), ad('a2', 62.5, 1)] }),
    );
    const g10 = r.recommendations.find((x) => x.rule === 'G10')!;
    expect(g10.action).toBeNull();
    expect(g10.platform_card).toMatchObject({
      variant: 'google_ad_winner',
      winner: { label: 'Ad a1', cost_per_result: 50, conversions: 3 },
      comparator: { label: 'Ad a2', cost_per_result: 62.5 },
      best_assets: ['Gym 24h'],
    });
    expect(g10.reason).toContain('"Gym 24h"');
  });

  test('1.24× is not a gap, and a winner under 3 conversions is not a winner', () => {
    expect(rules(evaluate(google({ ads: [ad('a1', 150, 3), ad('a2', 62, 1)] })))).not.toContain(
      'G10',
    );
    expect(rules(evaluate(google({ ads: [ad('a1', 100, 2), ad('a2', 300, 1)] })))).not.toContain(
      'G10',
    );
  });
});

const asset = (
  id: string,
  fieldType: string,
  spend: number,
  conversions: number,
  text: string | null = `Text ${id}`,
) => ({
  asset_id: id,
  asset_group_id: 'g1',
  asset_group_name: 'Leads group',
  campaign_id: 'c1',
  field_type: fieldType,
  text,
  primary_status: 'ELIGIBLE',
  totals: totals(spend, conversions),
});

describe('G18_pmax_assets assets that drag their asset group', () => {
  test('a headline past the target with no conversion, beside a converting headline', () => {
    const r = evaluate(
      google({
        pmax_assets: [
          asset('h1', 'HEADLINE', 120, 4),
          asset('h2', 'HEADLINE', 120, 0),
          asset('i1', 'MARKETING_IMAGE', 500, 0, null),
        ],
      }),
    );
    const card = r.recommendations.find((x) => x.rule === 'G18_pmax_assets')!;
    expect(card.action).toBeNull();
    expect(card.entity).toMatchObject({ level: 'group', nativeLevel: 'asset_group', id: 'g1' });
    expect(card.platform_card).toMatchObject({
      variant: 'google_pmax_assets',
      assets: [
        {
          field_type: 'HEADLINE',
          label: 'Text h2',
          cost_per_result: null,
          best_of_kind: { label: 'Text h1', cost_per_result: 30 },
        },
      ],
    });
  });

  test('a priced asset at 2.5× the best of its kind drags; 2.49× does not', () => {
    // best 100 / 4 = 25; 2.5× = 62.5
    const at = (cost: number) =>
      rules(
        evaluate(
          google({
            pmax_assets: [
              asset('d1', 'DESCRIPTION', 100, 4),
              asset('d2', 'DESCRIPTION', 250, 250 / cost),
            ],
          }),
        ),
      );
    expect(at(62.5)).toContain('G18_pmax_assets');
    expect(at(62.25)).not.toContain('G18_pmax_assets');
  });

  test('one card per group, at most 5 assets, the most wasteful first', () => {
    const r = evaluate(
      google({
        pmax_assets: [
          asset('h0', 'HEADLINE', 100, 4),
          ...[1, 2, 3, 4, 5, 6].map((n) => asset(`h${n}`, 'HEADLINE', 100 + n * 10, 0)),
        ],
      }),
    );
    const cards = r.recommendations.filter((x) => x.rule === 'G18_pmax_assets');
    expect(cards).toHaveLength(1);
    const card = cards[0]!.platform_card as { assets: { label: string }[] };
    expect(card.assets.map((a) => a.label)).toEqual([
      'Text h6',
      'Text h5',
      'Text h4',
      'Text h3',
      'Text h2',
    ]);
  });

  test('a field type with one asset is compared with nothing; no target abstains', () => {
    expect(
      rules(
        evaluate(
          google({ pmax_assets: [asset('h1', 'HEADLINE', 100, 4), asset('i1', 'LOGO', 900, 0)] }),
        ),
      ),
    ).not.toContain('G18_pmax_assets');
    const r = evaluate(
      google({ pmax_assets: [asset('h1', 'HEADLINE', 120, 4), asset('h2', 'HEADLINE', 120, 0)] }),
      ctx({ cpaTarget: null }),
    );
    expect(r.abstentions.some((a) => a.rule === 'G18_pmax_assets')).toBe(true);
  });
});

function displayCampaign(
  id: string,
  d3: { spend: number; leads: number },
  d14: { spend: number; leads: number },
) {
  const base = campaign(id);
  const w = (x: { spend: number; leads: number }) => ({
    ...base.windows.d3,
    spend: x.spend,
    leads: x.leads,
  });
  return MultiPlatformSnapshotSchema.parse({
    ...base,
    windows: { d3: w(d3), d7: w(d14), d14: w(d14) },
  });
}

describe('G23 audience saturation (F2)', () => {
  const audience = (frequency: number | null, channel = 'DISPLAY') => ({
    campaign_id: 'c1',
    channel_type: channel,
    frequency_7d: frequency,
    unique_users_7d: 12_000,
  });
  // d14: 400 / 10 = 40 per lead.
  const run = (frequency: number | null, d3Spend: number, channel = 'DISPLAY') =>
    evaluate(
      google({ audience: [audience(frequency, channel)] }),
      ctx({
        snapshots: [displayCampaign('c1', { spend: d3Spend, leads: 1 }, { spend: 400, leads: 10 })],
      }),
    );

  test('frequency at the cap and cost up more than 20%: a read-only card', () => {
    const g23 = run(3, 48.1).recommendations.find((x) => x.rule === 'G23')!;
    expect(g23.action).toBeNull();
    expect(g23.platform_card).toMatchObject({
      variant: 'google_audience_saturation',
      frequency: 3,
      frequency_cap: 3,
      cost_per_result_now: 48.1,
      cost_per_result_before: 40,
    });
  });

  test('under the cap, a 20% rise exactly, a Search campaign or no frequency: silent', () => {
    expect(rules(run(2.9, 60))).not.toContain('G23');
    expect(rules(run(3, 48))).not.toContain('G23');
    expect(rules(run(5, 60, 'SEARCH'))).not.toContain('G23');
    expect(rules(run(null, 60))).not.toContain('G23');
  });
});
