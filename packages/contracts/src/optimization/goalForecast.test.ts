import { describe, expect, it } from 'bun:test';
import { forecastGoal, forecastTotal, type GoalDay, goalResults, paidGoalOf } from './goalForecast';

const DAY = 86_400_000;
const at = (offset: number) =>
  new Date(Date.UTC(2026, 10, 1) + offset * DAY).toISOString().slice(0, 10);
const days = (count: number, spend: number, results: number, from = 0): GoalDay[] =>
  Array.from({ length: count }, (_, i) => ({ date: at(from + i), spend, results }));

// 30 days, 30,000 to spend, at most 100 each: 300 results.
const goal = { start: at(0), end: at(29), budget: 30_000, costCeiling: 100 };

describe('paidGoalOf', () => {
  it('needs dates, a budget and a cost ceiling', () => {
    expect(paidGoalOf(goal)).toEqual(goal);
    expect(paidGoalOf({ ...goal, costCeiling: null })).toBeNull();
    expect(paidGoalOf({ ...goal, budget: 0 })).toBeNull();
    expect(paidGoalOf({ ...goal, end: null })).toBeNull();
    expect(paidGoalOf({ ...goal, end: '2026-10-01' })).toBeNull();
  });

  it('is no goal when the budget cannot buy one result', () => {
    expect(paidGoalOf({ ...goal, budget: 99 })).toBeNull();
    expect(goalResults(goal)).toBe(300);
  });
});

describe('forecastTotal', () => {
  it('widens with the horizon and never goes below zero', () => {
    const week = forecastTotal([4, 6, 5, 7, 3, 5, 5], 7);
    const month = forecastTotal([4, 6, 5, 7, 3, 5, 5], 28);
    expect(week.mid).toBeGreaterThan(30);
    expect(week.mid).toBeLessThan(40);
    expect(month.high - month.mid).toBeGreaterThan((week.high - week.mid) * 4);
    expect(forecastTotal([0, 1, 0, 0, 0, 0, 0], 7).low).toBe(0);
  });

  it('stays uncertain after a week of identical days', () => {
    const range = forecastTotal([5, 5, 5, 5, 5, 5, 5], 7);
    expect(range.mid).toBeCloseTo(35);
    expect(range.high - range.low).toBeGreaterThan(10);
  });
});

describe('forecastGoal', () => {
  const run = (rows: GoalDay[], today: number, over = {}) =>
    forecastGoal({ goal: { ...goal, ...over }, days: rows, today: at(today) });

  it('is on track when the pace and the cost both hold', () => {
    const read = run(days(15, 1_000, 11), 15);
    expect(read).toMatchObject({ kind: 'ready', status: 'on_track', obstacle: null, target: 300 });
    if (read.kind !== 'ready') throw new Error('expected a forecast');
    expect(read.projected.mid).toBeCloseTo(330);
    expect(read.remainingDays).toBe(15);
  });

  it('names the cost when results are too expensive', () => {
    expect(run(days(15, 1_000, 8), 15)).toMatchObject({
      kind: 'ready',
      status: 'at_risk',
      obstacle: 'cost',
    });
  });

  it('names the pace when results are cheap enough but too few', () => {
    expect(run(days(15, 300, 4), 15)).toMatchObject({ obstacle: 'pace', status: 'off_track' });
  });

  it('is at risk, not on track, when it lands but costs too much', () => {
    expect(run(days(15, 2_000, 11), 15)).toMatchObject({ status: 'at_risk', obstacle: 'cost' });
  });

  it('is reached as soon as the results are in', () => {
    expect(run(days(6, 1_000, 60), 6)).toMatchObject({ status: 'reached', obstacle: null });
  });

  it('never counts today, which is not over', () => {
    const rows = [...days(10, 1_000, 10), { date: at(10), spend: 5, results: 999 }];
    expect(run(rows, 10)).toMatchObject({ results: 100 });
  });

  it('adds the ad sets of one day together', () => {
    expect(run([...days(10, 500, 5), ...days(10, 500, 5)], 10)).toMatchObject({
      results: 100,
      spend: 10_000,
    });
  });

  it('refuses old data instead of forecasting from it', () => {
    expect(run(days(8, 1_000, 10), 15)).toMatchObject({ kind: 'stale', ageDays: 7 });
    expect(run([], 15)).toMatchObject({ kind: 'stale', lastDay: null });
  });

  it('refuses a total when the stored days begin after the goal did', () => {
    expect(run(days(8, 1_000, 10, 10), 18)).toMatchObject({ kind: 'partial_history' });
  });

  it('waits for a week of days', () => {
    expect(run(days(3, 1_000, 10), 3)).toEqual({
      kind: 'too_early',
      target: 300,
      days: 3,
      needed: 7,
    });
  });

  it('says how it ended', () => {
    expect(run(days(30, 1_000, 9), 31)).toMatchObject({
      kind: 'ended',
      results: 270,
      reached: false,
    });
    expect(run([], -1)).toEqual({ kind: 'not_started', target: 300 });
  });
});
