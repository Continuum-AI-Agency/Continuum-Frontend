// The portfolio's paid goal, read from what the page already holds: its flight dates and budget, its
// cost target, and the enrolled ad sets' daily rows. Budget over cost target is the number of
// results the goal asks for. The forecast itself lives in the contracts package; this file only feeds it.

import type { OptimizationMetricDefinition, PortfolioListItem } from '@continuum/contracts';
import {
  forecastGoal,
  type GoalDay,
  type GoalForecast,
  type PaidGoal,
  paidGoalOf,
} from '@continuum/contracts';
import type { RecapSnapshot } from '../detail/recapModel';
import { holdsOtherPlatforms } from '../portfolioFigure';

export type GoalPart = 'cost' | 'dates' | 'budget';

export type GoalRead =
  /** A goal cannot be told here: no cost per single result, or members the daily rows leave out. */
  | { kind: 'unsupported' }
  | { kind: 'missing'; parts: GoalPart[] }
  | { kind: 'goal'; goal: PaidGoal; forecast: GoalForecast };

const amount = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

/** Spend and results of the enrolled ad sets, one row per ad set and day. */
export function goalDays(
  snapshots: readonly RecapSnapshot[],
  enrolledIds: readonly string[],
  kpiField: string,
): GoalDay[] {
  const enrolled = new Set(enrolledIds);
  return snapshots
    .filter((snapshot) => enrolled.has(snapshot.id))
    .flatMap((snapshot) =>
      (snapshot.daily ?? []).map((day) => ({
        date: day.date,
        spend: amount(day.spend),
        results: amount(day[kpiField]),
      })),
    );
}

export function readPortfolioGoal(input: {
  portfolio: Pick<PortfolioListItem, 'period_start' | 'period_end' | 'period_budget' | 'platforms'>;
  /** Stored cost per result, in the portfolio's currency. */
  costTarget: number | null;
  metric: Pick<OptimizationMetricDefinition, 'kpiField' | 'denominatorMultiplier'>;
  snapshots: readonly RecapSnapshot[];
  enrolledIds: readonly string[];
  today: string;
}): GoalRead {
  const { portfolio, costTarget, metric } = input;
  // A price per thousand is no cost per result, and only Meta members carry daily rows: half a
  // mixed portfolio's results would read as falling behind.
  if (metric.denominatorMultiplier !== 1 || holdsOtherPlatforms(portfolio)) {
    return { kind: 'unsupported' };
  }
  const parts: GoalPart[] = [];
  if (!costTarget || costTarget <= 0) parts.push('cost');
  if (!portfolio.period_start || !portfolio.period_end) parts.push('dates');
  if (!portfolio.period_budget || portfolio.period_budget <= 0) parts.push('budget');
  if (parts.length > 0) return { kind: 'missing', parts };
  const goal = paidGoalOf({
    start: portfolio.period_start,
    end: portfolio.period_end,
    budget: portfolio.period_budget,
    costCeiling: costTarget,
  });
  // Set, but the dates are reversed or the budget cannot buy one result.
  if (!goal) return { kind: 'missing', parts: ['budget', 'dates'] };
  return {
    kind: 'goal',
    goal,
    forecast: forecastGoal({
      goal,
      days: goalDays(input.snapshots, input.enrolledIds, metric.kpiField),
      today: input.today,
    }),
  };
}

/** Where the bar's marks sit, 0 to 100, on one scale that fits both the target and the range. */
export function goalBar(forecast: Extract<GoalForecast, { kind: 'ready' }>) {
  const top = Math.max(forecast.target, forecast.projected.high, forecast.results) * 1.04;
  const at = (value: number) => Math.min(100, Math.max(0, (value / top) * 100));
  return {
    results: at(forecast.results),
    low: at(forecast.projected.low),
    high: at(forecast.projected.high),
    target: at(forecast.target),
  };
}
