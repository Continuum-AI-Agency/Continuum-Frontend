import { describe, expect, test } from 'bun:test';
import { OptimizerActionSchema, PlatformCardSchema } from '@continuum/contracts';
import {
  evaluateMetaCostCap,
  META_COST_CAP_COOLDOWN_DAYS,
  type MetaBidSetting,
  type MetaCostCapContext,
  stepTowardMinor,
} from '../../src';

// Easy Fit's Meta account; the ad sets are fixtures.
const ACCOUNT = '521903353286118';
const NOW = '2026-10-31T12:00:00.000Z';
const ADSET = '120200000000000001';

const setting = (over: Partial<MetaBidSetting> = {}): MetaBidSetting => ({
  adsetId: ADSET,
  status: 'ACTIVE',
  adsetBidStrategy: 'COST_CAP',
  bidAmountMinor: 40_000,
  campaignId: '120200000000000900',
  campaignName: 'FORMULARIOS // TODOS',
  campaignBidStrategy: null,
  campaignBudget: false,
  ...over,
});

const context = (over: Partial<MetaCostCapContext> = {}): MetaCostCapContext => ({
  goalAsPlatformCostCap: true,
  level: 'adset',
  accountId: ACCOUNT,
  cpaTarget: { amount: 250, currency: 'MXN' },
  accountCurrency: 'MXN',
  maxChangePctPerCycle: null,
  now: NOW,
  bidSettings: new Map([[ADSET, setting()]]),
  lastChangedAt: new Map(),
  ...over,
});

const snapshot = { id: ADSET, name: 'Leads — Cost cap', learningPhase: false };
const run = (over: Partial<MetaCostCapContext> = {}, snap = snapshot) =>
  evaluateMetaCostCap([snap], context(over));
const withSetting = (over: Partial<MetaBidSetting>) =>
  run({ bidSettings: new Map([[ADSET, setting(over)]]) });

describe('meta_cost_cap: the portfolio CPA goal as the Meta cost cap', () => {
  test('checkbox OFF (the default): silent — no proposal and no abstention', () => {
    expect(run({ goalAsPlatformCostCap: false })).toEqual({
      recommendations: [],
      abstentions: [],
    });
  });

  test('checkbox ON: a COST_CAP ad set 400 → goal 250 moves in a 20% step, 400 → 320, as bid_amount_minor', () => {
    const { recommendations, abstentions } = run();
    expect(abstentions).toEqual([]);
    expect(recommendations).toHaveLength(1);
    const rec = recommendations[0]!;
    expect(rec.action).toEqual({
      kind: 'set_bid_target',
      ref: {
        platform: 'meta',
        level: 'group',
        nativeLevel: 'adset',
        id: ADSET,
        accountId: ACCOUNT,
        name: 'Leads — Cost cap',
      },
      field: 'bid_amount_minor',
      expected: 40_000,
      target: 32_000,
    });
    expect(OptimizerActionSchema.safeParse(rec.action).success).toBe(true);
    expect(PlatformCardSchema.safeParse(rec.platform_card).success).toBe(true);
    expect(rec.platform_card).toMatchObject({
      variant: 'meta_cost_cap',
      current_cap: 400,
      proposed_cap: 320,
      portfolio_goal: 250,
      strategy_owner: 'adset',
      max_change_pct: 0.2,
    });
    expect(rec.reason).toBe(
      "The portfolio uses its $250 MXN CPA goal as the platforms' cost cap. Set the Meta cost cap (bid setting) of Leads — Cost cap from $400 MXN to $320 MXN (a 20% step toward the goal).",
    );
  });

  test('a gap inside the per-cycle limit sets the goal itself; the portfolio limit sizes the step', () => {
    const near = withSetting({ bidAmountMinor: 28_000 }).recommendations[0]!;
    expect(near.action).toMatchObject({ expected: 28_000, target: 25_000 });
    expect(near.reason).toEndWith('to $250 MXN, the goal.');
    const wide = run({ maxChangePctPerCycle: 1 }).recommendations[0]!;
    expect(wide.action).toMatchObject({ target: 25_000 });
    const raise = withSetting({ bidAmountMinor: 10_000 }).recommendations[0]!;
    expect(raise.action).toMatchObject({ expected: 10_000, target: 12_000 });
  });

  test('a cost cap already at the goal says nothing', () => {
    expect(withSetting({ bidAmountMinor: 25_000 })).toEqual({
      recommendations: [],
      abstentions: [],
    });
  });

  test('CBO: the campaign holds COST_CAP, the ad set holds bid_amount — the write is the ad set', () => {
    const cbo = withSetting({
      adsetBidStrategy: null,
      campaignBidStrategy: 'COST_CAP',
      campaignBudget: true,
    });
    expect(cbo.recommendations[0]?.platform_card).toMatchObject({ strategy_owner: 'campaign' });
    expect(cbo.recommendations[0]?.action).toMatchObject({ ref: { level: 'group', id: ADSET } });
  });

  describe('abstains by name', () => {
    const reasonOf = (over: Partial<MetaBidSetting>) => {
      const result = withSetting(over);
      expect(result.recommendations).toEqual([]);
      return result.abstentions[0]?.reason ?? '';
    };

    test('LOWEST_COST_WITHOUT_CAP: switching to COST_CAP changes the bid strategy — a human', () => {
      expect(reasonOf({ adsetBidStrategy: 'LOWEST_COST_WITHOUT_CAP', bidAmountMinor: null })).toBe(
        'Leads — Cost cap bids LOWEST_COST_WITHOUT_CAP, with no Meta cost cap (bid setting). Setting the portfolio CPA goal as its cost cap would switch its bid strategy to COST_CAP; that needs a human.',
      );
    });

    test('LOWEST_COST_WITH_BID_CAP: a per-auction cap is not a cost per result', () => {
      expect(reasonOf({ adsetBidStrategy: 'LOWEST_COST_WITH_BID_CAP' })).toContain(
        'caps each auction bid, not the average cost per result',
      );
    });

    test('CBO on lowest cost: names the campaign that holds the strategy', () => {
      expect(
        reasonOf({
          adsetBidStrategy: null,
          campaignBidStrategy: 'LOWEST_COST_WITHOUT_CAP',
          campaignBudget: true,
        }),
      ).toContain('its campaign FORMULARIOS // TODOS holds the bid strategy under campaign budget');
    });

    test('COST_CAP with no bid_amount read', () => {
      expect(reasonOf({ bidAmountMinor: null })).toContain('Meta reported no bid_amount');
    });

    test('not ACTIVE', () => {
      expect(reasonOf({ status: 'PAUSED' })).toContain('is PAUSED, not ACTIVE');
    });

    test('learning phase', () => {
      const result = run({}, { ...snapshot, learningPhase: true });
      expect(result.recommendations).toEqual([]);
      expect(result.abstentions[0]?.reason).toContain("Meta's learning phase");
    });

    test(`cooldown: a cost cap changed under ${META_COST_CAP_COOLDOWN_DAYS} days ago waits; after it, it steps`, () => {
      const recent = run({ lastChangedAt: new Map([[ADSET, '2026-10-28T12:00:00.000Z']]) });
      expect(recent.recommendations).toEqual([]);
      expect(recent.abstentions[0]?.reason).toContain('changed 3 days ago');
      const old = run({ lastChangedAt: new Map([[ADSET, '2026-10-20T12:00:00.000Z']]) });
      expect(old.recommendations[0]?.platform_card).toMatchObject({ days_since_last_change: 11 });
    });

    test('no goal, a goal in another currency, an unknown account currency', () => {
      expect(run({ cpaTarget: null }).abstentions[0]?.reason).toContain('has no CPA goal in MXN');
      expect(run({ cpaTarget: { amount: 15, currency: 'USD' } }).abstentions[0]?.reason).toContain(
        'is in USD and the ad account bills in MXN',
      );
      expect(run({ accountCurrency: null }).abstentions[0]?.reason).toContain(
        'currency is unknown',
      );
    });

    test('a 0% per-cycle limit', () => {
      expect(run({ maxChangePctPerCycle: 0 }).abstentions[0]?.reason).toContain('limit is 0%');
    });

    test('settings not read this cycle, or not read for one ad set', () => {
      const unread = run({ bidSettings: null, unreadReason: 'observe mode reads no Meta setting' });
      expect(unread.abstentions).toEqual([
        {
          rule: 'meta_cost_cap',
          entityId: null,
          reason:
            "the ad sets' bid settings were not read this cycle (observe mode reads no Meta setting), so no Meta cost cap (bid setting) is proposed.",
        },
      ]);
      expect(run({ bidSettings: new Map() }).abstentions[0]?.reason).toContain(
        'its bid settings were not read',
      );
    });

    test('a campaign-level portfolio: bid_amount lives on its ad sets, which it does not enroll', () => {
      const result = run({ level: 'campaign' });
      expect(result.recommendations).toEqual([]);
      expect(result.abstentions[0]?.reason).toContain('never on the campaign');
    });
  });

  test('the step never exceeds the bound the executor checks, and rounds toward the current cap', () => {
    for (const [current, goal, limit] of [
      [40_000, 25_000, 0.2],
      [33_333, 10_000, 0.15],
      [999, 5_000, 0.2],
      [7, 1, 0.33],
    ] as const) {
      const step = stepTowardMinor(current, goal, limit);
      expect(Number.isInteger(step)).toBe(true);
      expect(Math.abs(step - current) / current).toBeLessThanOrEqual(limit + 1e-12);
    }
  });
});
