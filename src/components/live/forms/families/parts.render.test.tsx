// The parts-of-a-whole forms: they draw only additive, non-negative metrics, fold everything past
// the fifth part into "Others" from real values, and say what the split means in es and en.

import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { type ItemsShape, shapeOf } from '../shape';
import type { AnyFormSpec } from '../types';
import { PARTS_FORMS } from './parts';

afterEach(cleanup);

const form = (id: string): AnyFormSpec => {
  const found = PARTS_FORMS.find((spec) => spec.id === id);
  if (!found) throw new Error(`no form ${id}`);
  return found;
};

function items(
  label: string,
  values: number[],
  unit: 'currency' | 'count' = 'currency',
): ItemsShape {
  const shape = shapeOf('ranked_list', {
    rankedBy: 'Most first',
    items: values.map((value, index) => ({
      key: `k${index}`,
      label: `Item ${String.fromCharCode(65 + index)}`,
      figure: { label, value, unit, ...(unit === 'currency' ? { currency: 'USD' } : {}) },
    })),
  });
  if (shape?.kind !== 'items') throw new Error('expected items');
  return shape;
}

const spend4 = items('Spend', [400, 300, 200, 100]);
const spend3 = items('Spend', [500, 300, 200]);
const spend9 = items('Spend', [900, 800, 700, 600, 500, 400, 300, 200, 100]);
const costPer = items('Cost per result', [12, 15, 18, 20]);
const withNegative = items('Spend', [400, -50, 200, 100]);

describe('parts forms fit only additive wholes', () => {
  it('none draws a cost per result', () => {
    for (const spec of PARTS_FORMS) expect(spec.fits(costPer)).toBe(false);
  });

  it('none draws a negative part', () => {
    for (const spec of PARTS_FORMS) expect(spec.fits(withNegative)).toBe(false);
  });

  it('donut, waffle and the 100% bar take 2..6 parts, folding past the fifth into Others', () => {
    for (const id of ['donut', 'waffle', 'stacked-100']) {
      expect(form(id).fits(spend4)).toBe(true);
      // nine items fold into five + Others = six parts
      expect(form(id).fits(spend9)).toBe(true);
    }
  });

  it('treemap needs four positive items', () => {
    expect(form('treemap').fits(spend4)).toBe(true);
    expect(form('treemap').fits(spend3)).toBe(false);
  });

  it('waterfall takes 3..7 parts', () => {
    expect(form('waterfall').fits(spend3)).toBe(true);
    expect(form('waterfall').fits(items('Spend', [10, 5]))).toBe(false);
  });
});

describe('parts forms read the split', () => {
  it('donut names the largest part and its share', () => {
    expect(form('donut').read(spend4, 'es').take).toBe('Item A se lleva 40% del total.');
    expect(form('donut').read(spend4, 'en').take).toBe('Item A takes 40% of the total.');
  });

  it('treemap gives the total and the two largest', () => {
    const reading = form('treemap').read(spend4, 'en');
    expect(reading.hero?.value).toContain('1K');
    expect(reading.take).toBe('The two largest hold 70% of the total.');
  });

  it('waffle counts out of every 100', () => {
    expect(form('waffle').read(spend4, 'es').take).toBe('De cada 100, 40 van a Item A.');
  });

  it('Others is the sum of the real folded values', () => {
    // five largest = 900..500 (3,500); Others = 400+300+200+100 = 1,000 of 4,500 total
    const Chart = form('stacked-100').Chart;
    const { container } = render(<Chart locale="en" shape={spend9} size="L" />);
    expect(container.textContent).toContain('Others 22%');
  });

  it('waterfall sums the parts', () => {
    expect(form('waterfall').read(spend3, 'en').take).toBe('How the 3 parts add up to the total.');
  });
});

describe('parts forms draw', () => {
  for (const spec of PARTS_FORMS) {
    it(`${spec.id} renders its chart`, () => {
      const Chart = spec.Chart;
      const { container } = render(<Chart locale="es" shape={spend9} size="L" />);
      expect(container.querySelector('[data-testid="live-form-chart"]')).not.toBeNull();
    });
  }

  it('waffle draws exactly 100 cells', () => {
    const Chart = form('waffle').Chart;
    const { container } = render(<Chart locale="es" shape={spend4} size="L" />);
    expect(container.querySelectorAll('[data-testid="live-form-chart"] rect').length).toBe(100);
  });

  it('waterfall writes a step value only where it fits its column, and always the total', () => {
    const tight = items('Spend', [14_000, 12_000, 11_000, 9_000, 8_900, 8_500, 7_800]);
    const Chart = form('waterfall').Chart;
    const { container } = render(<Chart locale="es" shape={tight} size="M" />);
    const values = [...container.querySelectorAll('text')]
      .map((node) => node.textContent ?? '')
      .filter((text) => text.startsWith('+'));
    // Seven parts fold to six plus Others: eight columns of 40 units, too narrow for "+$14 mil".
    expect(values.length).toBe(0);
    expect(container.textContent).toContain('Total');
  });
});
