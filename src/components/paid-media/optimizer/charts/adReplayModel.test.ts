import { describe, expect, it } from 'bun:test';
import type { AdDailyTrendPoint } from '@continuum/contracts';
import type { OptimizerActionFeedRow } from '../useOptimizerData';
import {
  defaultPrimaryKpi,
  judgeKpiDays,
  kpiAggregate,
  kpiValue,
  placeReplayActions,
} from './adReplayModel';

function day(date: string, patch: Partial<AdDailyTrendPoint> = {}): AdDailyTrendPoint {
  return {
    date,
    spend: 100,
    impressions: 10_000,
    clicks: 100,
    ctr: 1,
    cpc: 1,
    cpa: 20,
    roas: 2,
    purchases: 5,
    purchase_value: 200,
    ...patch,
  };
}

const steady = (count: number) =>
  Array.from({ length: count }, (_, i) => day(`2026-10-${String(i + 1).padStart(2, '0')}`));

function action(patch: Partial<OptimizerActionFeedRow>): OptimizerActionFeedRow {
  return {
    id: patch.id ?? 'a1',
    ts: '2026-10-04T15:00:00Z',
    family: 'money',
    op: 'budget',
    entity_id: 'adset-1',
    ...patch,
  } as OptimizerActionFeedRow;
}

describe('judgeKpiDays', () => {
  it('stays flat until there are three prior days to compare against', () => {
    expect(judgeKpiDays(steady(4), 'roas')).toEqual(['flat', 'flat', 'flat', 'good']);
  });

  it('flags a ROAS drop past the threshold and lets a rise pass', () => {
    const series = steady(6);
    series[4] = day('2026-10-05', { roas: 1 });
    series[5] = day('2026-10-06', { roas: 3 });
    expect(judgeKpiDays(series, 'roas').slice(4)).toEqual(['bad', 'good']);
  });

  it('treats a CPA rise as bad and a CPA fall as good (cost polarity)', () => {
    const series = steady(6);
    series[4] = day('2026-10-05', { cpa: 40 });
    series[5] = day('2026-10-06', { cpa: 10 });
    expect(judgeKpiDays(series, 'cpa').slice(4)).toEqual(['bad', 'good']);
  });

  it('treats a CPC fall as good', () => {
    const series = steady(5);
    series[4] = day('2026-10-05', { cpc: 0.5 });
    expect(judgeKpiDays(series, 'cpc')[4]).toBe('good');
  });

  it('keeps a move inside the noise band good', () => {
    const series = steady(5);
    series[4] = day('2026-10-05', { roas: 1.7 });
    expect(judgeKpiDays(series, 'roas')[4]).toBe('good');
  });

  it('never judges volume KPIs, only delivered vs not', () => {
    const series = steady(5);
    series[4] = day('2026-10-05', { spend: 0 });
    series[3] = day('2026-10-04', { spend: 900 });
    expect(judgeKpiDays(series, 'spend')).toEqual(['flat', 'flat', 'flat', 'flat', 'none']);
  });

  it('marks a null ratio day as none and skips it in the baseline', () => {
    const series = steady(5);
    series[1] = day('2026-10-02', { cpa: null });
    expect(judgeKpiDays(series, 'cpa')).toEqual(['flat', 'none', 'flat', 'flat', 'good']);
  });
});

describe('kpiValue', () => {
  it('reads a zero-denominator ratio as no value, never as a free day', () => {
    expect(kpiValue(day('2026-10-01', { clicks: 0, cpc: 0 }), 'cpc')).toBeNull();
    expect(kpiValue(day('2026-10-01', { impressions: 0, ctr: 0 }), 'ctr')).toBeNull();
    expect(kpiValue(day('2026-10-01'), 'cpc')).toBe(1);
  });

  it('keeps a no-click day out of the CPC verdicts', () => {
    const series = steady(5);
    series[4] = day('2026-10-05', { clicks: 0, cpc: 0 });
    expect(judgeKpiDays(series, 'cpc')[4]).toBe('none');
  });
});

describe('kpiAggregate', () => {
  it('recomputes ratios from sums, not averages of daily ratios', () => {
    const series = [
      day('2026-10-01', {
        spend: 100,
        purchase_value: 400,
        clicks: 50,
        impressions: 1000,
        purchases: 4,
      }),
      day('2026-10-02', {
        spend: 300,
        purchase_value: 300,
        clicks: 150,
        impressions: 9000,
        purchases: 1,
      }),
    ];
    expect(kpiAggregate(series, 'roas')).toBeCloseTo(700 / 400);
    expect(kpiAggregate(series, 'ctr')).toBeCloseTo((200 / 10_000) * 100);
    expect(kpiAggregate(series, 'cpc')).toBeCloseTo(400 / 200);
    expect(kpiAggregate(series, 'cpa')).toBeCloseTo(400 / 5);
    expect(kpiAggregate(series, 'spend', 0)).toBe(100);
  });

  it('returns null for an undefined ratio', () => {
    expect(kpiAggregate([day('2026-10-01', { purchases: 0 })], 'cpa')).toBeNull();
    expect(kpiAggregate([], 'spend')).toBeNull();
  });
});

describe('placeReplayActions', () => {
  const series = steady(7);

  it('pins actions on the ad or its ad set to their day, in order', () => {
    const placed = placeReplayActions(
      series,
      [
        action({ id: 'b', ts: '2026-10-06T01:00:00Z', op: 'status', entity_id: 'ad-1' }),
        action({ id: 'a', ts: '2026-10-03T09:00:00Z' }),
      ],
      ['ad-1', 'adset-1'],
    );
    expect(placed.map((p) => [p.row.id, p.dayIndex])).toEqual([
      ['a', 2],
      ['b', 5],
    ]);
  });

  it('drops other entities, settings rows and rows outside the window', () => {
    const placed = placeReplayActions(
      series,
      [
        action({ id: 'other', entity_id: 'adset-2' }),
        action({ id: 'setting', op: 'setting', entity_id: 'adset-1' }),
        action({ id: 'early', ts: '2026-09-20T00:00:00Z' }),
        action({ id: 'late', ts: '2026-10-09T00:00:00Z' }),
      ],
      ['ad-1', 'adset-1'],
    );
    expect(placed).toEqual([]);
  });

  it('lands a gap-day action on the next delivered day', () => {
    const gappy = [day('2026-10-01'), day('2026-10-03')];
    const placed = placeReplayActions(gappy, [action({ ts: '2026-10-02T12:00:00Z' })], ['adset-1']);
    expect(placed[0]?.dayIndex).toBe(1);
  });
});

describe('defaultPrimaryKpi', () => {
  it('plots ROAS when there is any, else spend', () => {
    expect(defaultPrimaryKpi(steady(2))).toBe('roas');
    expect(defaultPrimaryKpi([day('2026-10-01', { roas: null })])).toBe('spend');
  });
});
