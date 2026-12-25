import { describe, expect, it } from 'bun:test';
import { type BudgetChannel, budgetTotals, rebalance } from './budget-mixer-model';

const desk: BudgetChannel[] = [
  { id: 'rent', name: 'Rent', allocation: 1600, spent: 1600, locked: true },
  { id: 'food', name: 'Food', allocation: 800, spent: 690 },
  { id: 'transport', name: 'Transport', allocation: 400, spent: 263 },
  { id: 'fun', name: 'Fun', allocation: 400, spent: 563 },
  { id: 'savings', name: 'Savings', allocation: 1000, spent: 570 },
];

const allocations = (channels: BudgetChannel[]) => channels.map((c) => c.allocation);
const total = (channels: BudgetChannel[]) => allocations(channels).reduce((a, b) => a + b, 0);

describe('rebalance', () => {
  it('takes a raise from the unlocked channels in proportion, to the cent, and keeps the total', () => {
    const next = rebalance(desk, 'fun', 900);
    expect(allocations(next)).toEqual([1600, 618.18, 309.09, 900, 772.73]);
    expect(total(next)).toBeCloseTo(4200, 9);
  });

  it('splits a drag of many small steps the same as one big step', () => {
    let dragged = desk;
    for (let v = 410; v <= 900; v += 10) dragged = rebalance(dragged, 'fun', v, 10);
    const jumped = rebalance(desk, 'fun', 900, 10);
    for (const [i, c] of dragged.entries()) {
      expect(Math.abs(c.allocation - jumped[i].allocation)).toBeLessThanOrEqual(0.25);
    }
    expect(total(dragged)).toBeCloseTo(4200, 9);
  });

  it('gives a cut back in proportion', () => {
    const next = rebalance(rebalance(desk, 'fun', 900), 'fun', 400);
    expect(total(next)).toBe(4200);
    expect(next[3].allocation).toBe(400);
    expect(next[0].allocation).toBe(1600);
  });

  it('clamps to what the pool can give up and to zero', () => {
    expect(allocations(rebalance(desk, 'fun', 9999))).toEqual([1600, 0, 0, 2600, 0]);
    expect(rebalance(desk, 'fun', -50)[3].allocation).toBe(0);
  });

  it('shares equally when the pool holds nothing', () => {
    const drained = rebalance(desk, 'fun', 9999);
    expect(allocations(rebalance(drained, 'fun', 2300))).toEqual([1600, 100, 100, 2300, 100]);
  });

  it('never moves a locked channel, nor anything when no pool is left', () => {
    expect(rebalance(desk, 'rent', 100)).toBe(desk);
    const pair: BudgetChannel[] = [
      { id: 'a', name: 'A', allocation: 50 },
      { id: 'b', name: 'B', allocation: 50, locked: true },
    ];
    expect(rebalance(pair, 'a', 80)).toBe(pair);
  });

  it('snaps the moved channel to the step and keeps the total', () => {
    const odd: BudgetChannel[] = [
      { id: 'a', name: 'A', allocation: 333.33 },
      { id: 'b', name: 'B', allocation: 333.33 },
      { id: 'c', name: 'C', allocation: 333.34 },
    ];
    const next = rebalance(odd, 'a', 512, 10);
    expect(next[0].allocation).toBe(510);
    expect(total(next)).toBeCloseTo(1000, 9);
  });
});

describe('budgetTotals', () => {
  it('sums spend and overspend across tracked channels', () => {
    expect(budgetTotals(desk, 4200)).toEqual({
      spent: 3686,
      left: 514,
      over: 163,
      tracksSpend: true,
    });
  });

  it('reports no spend tracking while planning', () => {
    const plan = desk.map(({ spent: _, ...c }) => c);
    expect(budgetTotals(plan, 4200).tracksSpend).toBe(false);
  });
});
