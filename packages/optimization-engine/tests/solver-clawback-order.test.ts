// When the pool cannot fund every box, the money that has to come back must come from the
// least efficient ad sets first — never from the best one while a weaker one gains.
//
// The solver used to freeze winners at their cap, then freeze the rest at their floors; the
// floors took more than the pool had left, and the over-commit was clawed back in proportion
// to score — so the ad set with the most score gave back the most. The fixture is the
// optimizer:adset:actions bench on 2026-11-10: the winner (40/day, the best efficiency in the
// portfolio) ended at 39.72 while three weaker ad sets each gained about 11 %.
import { expect, test } from 'bun:test';
import type { SolverItem } from '../src/index';
import { DEFAULT_CONFIG, solve } from '../src/index';

const EPS = 1e-6;

// score is the allocation weight the engine hands the solver: composite × current budget.
const box = (
  id: string,
  composite: number,
  current: number,
  downPct: number,
  upPct: number,
  floor: number,
): SolverItem => ({
  id,
  score: composite * current,
  current,
  floor,
  velocityDown: current * (1 - downPct),
  velocityUp: current * (1 + upPct),
});

// The bench portfolio, as the engine boxes it: everyone in learning (−8 % down-cap), the
// creative-drag ad set may not grow, three starved ad sets carry no score.
const ADSET_ACTIONS_2026_11_10: SolverItem[] = [
  box('winner', 0.23, 40, 0.08, 0.3, 7.142857),
  box('weak', 0.082, 30, 0.08, 0.3, 7.142857),
  box('starved_p1', 0, 10, 0.08, 0.3, 7.142857),
  box('starved_p2', 0, 10, 0.08, 0.3, 7.142857),
  box('starved_p3', 0, 10, 0.08, 0.3, 7.142857),
  box('f2', 0.145, 20, 0.08, 0.3, 7.142857),
  box('f1', 0.137, 20, 0.08, 0.3, 7.142857),
  box('c1c2_drag', 0.156, 20, 0.08, 0, 7.142857),
  box('c3', 0.143, 20, 0.08, 0.3, 7.142857),
];

const efficiency = (it: SolverItem): number => (it.current > 0 ? it.score / it.current : 0);

/** For any two ad sets, the more efficient one ends with at least the same budget ratio as the
 *  less efficient one — unless a guardrail pins one of them (the better one at its cap, the
 *  worse one at its floor). That is the whole claw-back ordering, stated once. */
function orderingViolations(items: SolverItem[], pool: number): string[] {
  const out = solve(items, pool, DEFAULT_CONFIG);
  const byId = new Map(out.allocations.map((a) => [a.id, a]));
  const violations: string[] = [];
  for (const better of items) {
    for (const worse of items) {
      if (efficiency(better) <= efficiency(worse) + EPS) continue;
      if (better.current <= 0 || worse.current <= 0) continue;
      const b = byId.get(better.id)!;
      const w = byId.get(worse.id)!;
      const betterPinned = b.amount >= b.upperBound - EPS;
      const worsePinned = w.amount <= w.lowerBound + EPS;
      if (betterPinned || worsePinned) continue;
      if (b.amount / better.current < w.amount / worse.current - EPS) {
        violations.push(
          `${better.id} (${b.amount.toFixed(3)}/${better.current}) below ${worse.id} (${w.amount.toFixed(3)}/${worse.current})`,
        );
      }
    }
  }
  return violations;
}

test('the best ad set is not cut to fund weaker ones when floors over-commit the pool', () => {
  const out = solve(ADSET_ACTIONS_2026_11_10, 180, DEFAULT_CONFIG);
  const amount = new Map(out.allocations.map((a) => [a.id, a.amount]));
  expect(Math.abs(out.allocatedTotal - 180)).toBeLessThan(EPS);
  expect(amount.get('winner')!).toBeGreaterThan(40);
  for (const id of ['f2', 'f1', 'c3']) expect(amount.get(id)!).toBeLessThanOrEqual(20 + EPS);
});

test('no less efficient ad set gains while a more efficient one is cut', () => {
  const out = solve(ADSET_ACTIONS_2026_11_10, 180, DEFAULT_CONFIG);
  const byId = new Map(out.allocations.map((a) => [a.id, a]));
  for (const better of ADSET_ACTIONS_2026_11_10) {
    if (byId.get(better.id)!.amount >= better.current - EPS) continue;
    for (const worse of ADSET_ACTIONS_2026_11_10) {
      if (efficiency(worse) >= efficiency(better)) continue;
      const w = byId.get(worse.id)!;
      expect(w.amount).toBeLessThanOrEqual(Math.max(worse.current, w.lowerBound) + EPS);
    }
  }
});

test('the bench portfolio holds the ordering invariant', () => {
  expect(orderingViolations(ADSET_ACTIONS_2026_11_10, 180)).toEqual([]);
});

// A deterministic generator, so a failure names a reproducible case.
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('ordering and conservation hold across 500 random portfolios', () => {
  const rand = mulberry32(20261110);
  for (let round = 0; round < 500; round++) {
    const n = 2 + Math.floor(rand() * 9);
    const floor = rand() * 15;
    const items: SolverItem[] = Array.from({ length: n }, (_, i) => {
      const current = 5 + rand() * 95;
      const composite = rand() < 0.2 ? 0 : rand();
      const downPct = rand() < 0.5 ? 0.08 : 0.4;
      const upPct = rand() < 0.15 ? 0 : 0.3;
      return box(`r${round}_${i}`, composite, current, downPct, upPct, floor);
    });
    const lo = items.reduce((s, it) => s + Math.max(it.floor, it.velocityDown), 0);
    const hi = items.reduce((s, it) => s + Math.max(it.velocityUp, it.floor), 0);
    const pool = lo + rand() * (hi - lo);
    const out = solve(items, pool, DEFAULT_CONFIG);
    expect(Math.abs(out.allocatedTotal - pool)).toBeLessThan(1e-6);
    for (const a of out.allocations) {
      expect(a.amount).toBeGreaterThanOrEqual(a.lowerBound - EPS);
      expect(a.amount).toBeLessThanOrEqual(a.upperBound + EPS);
    }
    expect(orderingViolations(items, pool)).toEqual([]);
  }
});
