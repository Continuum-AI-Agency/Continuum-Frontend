// The arithmetic behind BudgetMixer: channels share one fixed total, so moving one fader takes
// the difference from the others. Kept apart from the component so the Optimizer and Jaina can
// rebalance a plan without rendering it.

export type BudgetChannel = {
  id: string;
  name: string;
  /** What the channel holds of the total. */
  allocation: number;
  /** Spent so far. Omit it while planning: the strip then shows no meter. */
  spent?: number;
  /** A locked channel never moves and never gives or takes money. */
  locked?: boolean;
  /** Any CSS colour; defaults to the chart palette. */
  color?: string;
};

/** Meter segments lit when exactly the allocation is spent; the meter has room for 25% over. */
export const FULL_SEGMENTS = 24;
export const SEGMENTS = 30;
/** From 80% of the allocation a segment lights as a warning. */
export const NEAR_SEGMENT = FULL_SEGMENTS * 0.8;

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);

/**
 * Moves channel `id` to `value` and takes the difference from the other unlocked channels in
 * proportion to what they hold (equally when they hold nothing), so the total never changes.
 * The moved channel lands on a multiple of `step`, clamped to what the others can give up. The
 * others are shared to the cent, not to the step: a drag is many small steps, and rounding each
 * one to the step would hand it whole to the largest channel.
 */
export function rebalance(
  channels: BudgetChannel[],
  id: string,
  value: number,
  step = 1,
): BudgetChannel[] {
  const target = channels.find((c) => c.id === id);
  if (!target || target.locked) return channels;
  const pool = channels.filter((c) => c !== target && !c.locked);
  const poolTotal = sum(pool.map((c) => c.allocation));
  const next = Math.min(
    Math.max(Math.round(value / step) * step, 0),
    target.allocation + poolTotal,
  );
  if (next === target.allocation || pool.length === 0) return channels;

  const remaining = poolTotal - (next - target.allocation);
  const weights = poolTotal > 0 ? pool.map((c) => c.allocation) : pool.map(() => 1);
  const shares = shareByLargestRemainder(Math.round(remaining * 100), weights).map(
    (cents) => cents / 100,
  );

  const byId = new Map(pool.map((c, i) => [c.id, shares[i]]));
  return channels.map((c) => {
    const allocation = c === target ? next : byId.get(c.id);
    return allocation === undefined ? c : { ...c, allocation };
  });
}

/** Splits `units` whole units by `weights`, giving the leftovers to the largest fractions. */
function shareByLargestRemainder(units: number, weights: number[]): number[] {
  const weightTotal = sum(weights);
  const exact = weights.map((w) => (units * w) / weightTotal);
  const shares = exact.map(Math.floor);
  const order = exact.map((e, i) => [e - Math.floor(e), i] as const).sort((a, b) => b[0] - a[0]);
  const leftover = units - sum(shares);
  for (let k = 0; k < leftover; k++) shares[order[k][1]] += 1;
  return shares;
}

export type BudgetTotals = { spent: number; left: number; over: number; tracksSpend: boolean };

export function budgetTotals(channels: BudgetChannel[], total: number): BudgetTotals {
  const tracked = channels.filter((c) => c.spent !== undefined);
  const spent = sum(tracked.map((c) => c.spent ?? 0));
  return {
    spent,
    left: total - spent,
    over: sum(tracked.map((c) => Math.max(0, (c.spent ?? 0) - c.allocation))),
    tracksSpend: tracked.length > 0,
  };
}
