// Fitted forms (owner rule 2026-12-11, no grey margins): given the measured box of their card's
// chart slot, they draw to its whole width and share its height; unmeasured, they keep their own.

import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { PARTS_FORMS } from './families/parts';
import { RANK_FORMS } from './families/rank';
import { type ItemsShape, shapeOf } from './shape';
import { ChartBoxProvider, chartBoxOf, fitHeight, VIEW_W } from './svg';
import type { AnyFormSpec } from './types';

afterEach(cleanup);

const formOf = (forms: readonly AnyFormSpec[], id: string): AnyFormSpec => {
  const found = forms.find((spec) => spec.id === id);
  if (!found) throw new Error(`no form ${id}`);
  return found;
};

function items(values: number[]): ItemsShape {
  const shape = shapeOf('ranked_list', {
    rankedBy: 'Most first',
    items: values.map((value, index) => ({
      key: `k${index}`,
      label: `Item ${String.fromCharCode(65 + index)}`,
      figure: { label: 'Cost per result', value, unit: 'currency', currency: 'USD' },
    })),
  });
  if (shape?.kind !== 'items') throw new Error('expected items');
  return shape;
}

function viewBoxOf(form: AnyFormSpec, shape: ItemsShape, box?: { w: number; h: number }) {
  const { Chart } = form;
  const chart = <Chart locale="en" shape={shape} size="L" />;
  const view = render(box ? <ChartBoxProvider value={box}>{chart}</ChartBoxProvider> : chart);
  const svg = view.getByTestId('live-form-chart');
  const [, , w, h] = (svg.getAttribute('viewBox') ?? '').split(' ').map(Number);
  return { w, h, fitted: svg.getAttribute('data-fitted') === 'true', view };
}

describe('the measured box', () => {
  it('turns pixels into viewBox units, never narrower than the fixed width', () => {
    expect(chartBoxOf({ width: 805, height: 250 })).toEqual({ w: 700, h: 200 });
    expect(chartBoxOf({ width: 200, height: 100 }).w).toBe(VIEW_W);
  });

  it('holds a height between what the content needs and the most it can use', () => {
    expect(fitHeight({ w: 700, h: 0 }, 170, 120, 360)).toBe(170);
    expect(fitHeight({ w: 700, h: 90 }, 170, 120, 360)).toBe(120);
    expect(fitHeight({ w: 700, h: 500 }, 170, 120, 360)).toBe(360);
  });
});

describe('fitted forms', () => {
  const shape = items([40, 30, 20, 10, 8]);

  it('a treemap fills a wide card instead of drawing at 320 units', () => {
    expect(viewBoxOf(formOf(PARTS_FORMS, 'treemap'), shape, { w: 700, h: 220 })).toMatchObject({
      w: 700,
      h: 220,
      fitted: true,
    });
  });

  it('a diverging list spans the card and spreads its rows over the height', () => {
    const wide = viewBoxOf(formOf(RANK_FORMS, 'diverging'), shape, { w: 700, h: 180 });
    expect(wide.w).toBe(700);
    expect(wide.h).toBe(180);
  });

  it('a donut in a wide card puts its legend beside the ring', () => {
    const { view } = viewBoxOf(formOf(PARTS_FORMS, 'donut'), shape, { w: 700, h: 200 });
    expect(view.queryByTestId('live-form-donut-beside')).not.toBeNull();
  });

  it('unmeasured, a form keeps its own size', () => {
    const fixed = viewBoxOf(formOf(PARTS_FORMS, 'treemap'), shape);
    expect(fixed.w).toBe(VIEW_W);
    expect(fixed.h).toBe(170);
  });
});
