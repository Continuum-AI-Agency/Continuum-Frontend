// One paid goal, forecast from the days already delivered: "N results by a date, at no more than X
// each, with this budget". Pure: the caller passes the days and today's date.
//
// The remaining days are projected as a total, never day by day: a person asks where the goal
// lands, and the errors of single days do not add up to the error of their sum. The range comes
// from three things that make a total miss:
//   noise   how much this portfolio's own days jump around (never less than plain counting noise)
//   level   how well the recent days pin the current rate
//   drift   rates change over weeks; the further the deadline, the wider the range
// DRIFT_PER_ROOT_DAY was set on past portfolios: 107 of 137 real 7, 14 and 21 day totals (78%) landed
// inside the range, 74% on the half it was not tuned on. Only 4 portfolios, so re-check it as data grows.

const DAY_MS = 86_400_000;
/** 80% of a normal distribution lies within this many standard deviations. */
const Z80 = 1.2816;
const HISTORY_DAYS = 28;
const HALF_LIFE_DAYS = 7;
const DRIFT_PER_ROOT_DAY = 0.12;
/** Fewer complete days than this and any range would be a guess. */
export const GOAL_MIN_DAYS = 7;
/** Data older than this many days cannot say where the goal stands today. */
export const GOAL_MAX_AGE_DAYS = 3;

export type GoalDay = { date: string; spend: number; results: number };

export type PaidGoal = {
  /** First and last day, inclusive (YYYY-MM-DD). */
  start: string;
  end: string;
  /** Money for the whole period, in the portfolio's own currency. */
  budget: number;
  /** The most one result may cost, in the same currency. */
  costCeiling: number;
};

export type GoalRange = { low: number; mid: number; high: number };

export type PaidGoalStatus = 'reached' | 'on_track' | 'at_risk' | 'off_track';

/** What holds the goal back: each result costs too much, or the money is not being spent. */
export type GoalObstacle = 'cost' | 'pace';

export type GoalForecast =
  | { kind: 'not_started'; target: number }
  | { kind: 'too_early'; target: number; days: number; needed: number }
  | { kind: 'stale'; target: number; lastDay: string | null; ageDays: number | null }
  /** The stored days begin after the goal did: a total to date would be too low. */
  | { kind: 'partial_history'; target: number; firstDay: string }
  | {
      kind: 'ended';
      target: number;
      results: number;
      spend: number;
      costPerResult: number | null;
      reached: boolean;
    }
  | {
      kind: 'ready';
      status: PaidGoalStatus;
      obstacle: GoalObstacle | null;
      /** Results the budget buys at the cost ceiling. */
      target: number;
      results: number;
      spend: number;
      /** Where the period's total lands, 80% range. */
      projected: GoalRange;
      projectedSpend: number;
      /** Projected spend over projected results; null when no result is expected. */
      projectedCost: number | null;
      remainingDays: number;
      /** Results a day the rest of the period has to average. */
      neededPerDay: number;
      currentPerDay: number;
    };

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
const isoOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** What the budget buys at the cost ceiling: the results this goal is for. */
export const goalResults = (goal: Pick<PaidGoal, 'budget' | 'costCeiling'>): number =>
  Math.floor(goal.budget / goal.costCeiling + 1e-9);

/** A goal needs its dates, its budget and its cost ceiling; with one missing there is none. */
export function paidGoalOf(input: {
  start?: string | null;
  end?: string | null;
  budget?: number | null;
  costCeiling?: number | null;
}): PaidGoal | null {
  const { start, end, budget, costCeiling } = input;
  if (!start || !end || !budget || !costCeiling || budget <= 0 || costCeiling <= 0) return null;
  const goal = { start: start.slice(0, 10), end: end.slice(0, 10), budget, costCeiling };
  if (Number.isNaN(dayNumber(goal.start)) || Number.isNaN(dayNumber(goal.end))) return null;
  return goal.end < goal.start || goalResults(goal) < 1 ? null : goal;
}

/** The total of the next `horizon` days, from consecutive complete days (oldest first). */
export function forecastTotal(history: readonly number[], horizon: number): GoalRange {
  const values = history.slice(-HISTORY_DAYS);
  if (horizon <= 0 || values.length === 0) return { low: 0, mid: 0, high: 0 };
  const weights = values.map((_, i) => 0.5 ** ((values.length - 1 - i) / HALF_LIFE_DAYS));
  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  const squaredSum = weights.reduce((sum, w) => sum + w * w, 0);
  const rate = values.reduce((sum, v, i) => sum + v * (weights[i] ?? 0), 0) / weightSum;
  const spread =
    values.reduce((sum, v, i) => sum + (weights[i] ?? 0) * (v - rate) ** 2, 0) / weightSum;
  const effectiveDays = weightSum ** 2 / squaredSum;
  // Counting noise is the floor: a week of identical days does not make tomorrow certain.
  const dayVariance = Math.max(spread, rate, 1 / values.length);
  const drift = rate * DRIFT_PER_ROOT_DAY;
  const variance =
    horizon * dayVariance +
    horizon ** 2 * (dayVariance / effectiveDays) +
    horizon ** 3 * drift ** 2;
  const half = Z80 * Math.sqrt(variance);
  const mid = rate * horizon;
  return { low: Math.max(0, mid - half), mid, high: mid + half };
}

function statusOf(input: {
  target: number;
  results: number;
  projected: GoalRange;
  projectedCost: number | null;
  costCeiling: number;
}): PaidGoalStatus {
  if (input.results >= input.target) return 'reached';
  if (input.projected.high < input.target) return 'off_track';
  const affordable = input.projectedCost !== null && input.projectedCost <= input.costCeiling;
  return input.projected.mid >= input.target && affordable ? 'on_track' : 'at_risk';
}

export function forecastGoal(input: {
  goal: PaidGoal;
  /** Any days, any order; today's partial day is ignored. */
  days: readonly GoalDay[];
  today: string;
}): GoalForecast {
  const { goal } = input;
  const target = goalResults(goal);
  const today = dayNumber(input.today);
  const start = dayNumber(goal.start);
  const end = dayNumber(goal.end);
  if (today < start) return { kind: 'not_started', target };

  const byDay = new Map<number, { spend: number; results: number }>();
  for (const day of input.days) {
    const at = dayNumber(day.date);
    if (Number.isNaN(at) || at >= today) continue;
    const held = byDay.get(at) ?? { spend: 0, results: 0 };
    byDay.set(at, { spend: held.spend + day.spend, results: held.results + day.results });
  }
  const measured = [...byDay.keys()].sort((a, b) => a - b);
  const first = measured[0];
  const last = measured[measured.length - 1];
  const expectedLast = Math.min(today - 1, end);
  if (first === undefined || last === undefined || expectedLast - last > GOAL_MAX_AGE_DAYS) {
    return {
      kind: 'stale',
      target,
      lastDay: last === undefined ? null : isoOf(last),
      ageDays: last === undefined ? null : today - 1 - last,
    };
  }
  if (first > start && today > start && first - start > GOAL_MAX_AGE_DAYS) {
    return { kind: 'partial_history', target, firstDay: isoOf(first) };
  }

  let results = 0;
  let spend = 0;
  for (const [at, day] of byDay) {
    if (at < start || at > end) continue;
    results += day.results;
    spend += day.spend;
  }
  if (today > end) {
    return {
      kind: 'ended',
      target,
      results,
      spend,
      costPerResult: results > 0 ? spend / results : null,
      reached: results >= target,
    };
  }

  // A day between two measured ones with no row is a day without delivery, not a gap.
  const span = Array.from({ length: last - first + 1 }, (_, i) => byDay.get(first + i));
  if (span.length < GOAL_MIN_DAYS && results < target) {
    return { kind: 'too_early', target, days: span.length, needed: GOAL_MIN_DAYS };
  }
  // Days the platforms have not reported yet are still ahead for the total.
  const remainingDays = end - Math.max(last, start - 1);
  const ahead = forecastTotal(
    span.map((day) => day?.results ?? 0),
    remainingDays,
  );
  const spendAhead = forecastTotal(
    span.map((day) => day?.spend ?? 0),
    remainingDays,
  );
  const projected = {
    low: results + ahead.low,
    mid: results + ahead.mid,
    high: results + ahead.high,
  };
  const projectedSpend = spend + spendAhead.mid;
  const projectedCost = projected.mid > 0 ? projectedSpend / projected.mid : null;
  const status = statusOf({
    target,
    results,
    projected,
    projectedCost,
    costCeiling: goal.costCeiling,
  });
  const settled = status === 'reached' || status === 'on_track';
  return {
    kind: 'ready',
    status,
    obstacle: settled
      ? null
      : projectedCost === null || projectedCost > goal.costCeiling
        ? 'cost'
        : 'pace',
    target,
    results,
    spend,
    projected,
    projectedSpend,
    projectedCost,
    remainingDays,
    neededPerDay: Math.max(0, target - results) / Math.max(1, remainingDays),
    currentPerDay: remainingDays > 0 ? ahead.mid / remainingDays : 0,
  };
}
