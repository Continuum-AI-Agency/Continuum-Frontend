import { describe, expect, it } from 'bun:test';
import { goalBar, goalDays, readPortfolioGoal } from './goalReadModel';

const day = (offset: number) => new Date(Date.UTC(2026, 10, 1 + offset)).toISOString().slice(0, 10);
const snapshot = (id: string, leads: number, spend: number, count = 15) => ({
  id,
  daily: Array.from({ length: count }, (_, i) => ({ date: day(i), spend, leads })),
});
const portfolio = {
  period_start: day(0),
  period_end: day(29),
  period_budget: 30_000,
  platforms: ['meta' as const],
};
const base = {
  portfolio,
  costTarget: 100,
  metric: { kpiField: 'leads', denominatorMultiplier: 1 } as const,
  snapshots: [snapshot('a', 6, 500), snapshot('b', 5, 500), snapshot('other', 99, 9)],
  enrolledIds: ['a', 'b'],
  today: day(15),
};

describe('readPortfolioGoal', () => {
  it('reads the enrolled ad sets only, against budget over cost', () => {
    const read = readPortfolioGoal(base);
    expect(read).toMatchObject({
      kind: 'goal',
      forecast: { kind: 'ready', status: 'on_track', target: 300, results: 165, spend: 15_000 },
    });
  });

  it('names every part that is missing', () => {
    expect(
      readPortfolioGoal({
        ...base,
        costTarget: null,
        portfolio: { ...portfolio, period_end: null, period_budget: null },
      }),
    ).toEqual({ kind: 'missing', parts: ['cost', 'dates', 'budget'] });
  });

  it('refuses a price per thousand and a portfolio the daily rows only half cover', () => {
    expect(
      readPortfolioGoal({
        ...base,
        metric: { kpiField: 'impressions', denominatorMultiplier: 1000 },
      }),
    ).toEqual({ kind: 'unsupported' });
    expect(
      readPortfolioGoal({
        ...base,
        portfolio: { ...portfolio, platforms: ['meta', 'google_ads'] },
      }),
    ).toEqual({ kind: 'unsupported' });
  });

  it('says the data is old instead of forecasting from it', () => {
    const read = readPortfolioGoal({ ...base, today: day(25) });
    expect(read).toMatchObject({ kind: 'goal', forecast: { kind: 'stale', lastDay: day(14) } });
  });

  it('treats a missing daily value as zero', () => {
    expect(goalDays([{ id: 'a', daily: [{ date: day(0), spend: null }] }], ['a'], 'leads')).toEqual(
      [{ date: day(0), spend: 0, results: 0 }],
    );
  });

  it('keeps every mark of the bar inside it, in order', () => {
    const read = readPortfolioGoal(base);
    if (read.kind !== 'goal' || read.forecast.kind !== 'ready') throw new Error('no forecast');
    const bar = goalBar(read.forecast);
    expect(bar.results).toBeLessThanOrEqual(bar.low);
    expect(bar.low).toBeLessThan(bar.high);
    expect(bar.high).toBeLessThan(100);
    expect(bar.target).toBeLessThan(100);
  });
});
