// A chart never pushes what is drawn with it out of its card. A form that draws HTML under its
// chart (a legend) in the card's chart slot used to give the chart the slot's whole height; the
// chart, a flex item that never shrank, pushed the legend past the card, where the module's body
// cut it. A donut drawn beside its legend sat in a column with no height, so on a wide card the
// ring grew past the card.

import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { COMPARE_FORMS } from './families/compare';
import { PARTS_FORMS } from './families/parts';
import { type ItemsShape, shapeOf } from './shape';
import { ChartBoxProvider } from './svg';
import type { AnyFormSpec } from './types';

afterEach(cleanup);

const donut = PARTS_FORMS.find((spec) => spec.id === 'donut') as AnyFormSpec;

function parts(): ItemsShape {
  const shape = shapeOf('ranked_list', {
    rankedBy: 'Most first',
    items: ['North', 'South', 'East', 'West'].map((label, index) => ({
      key: `k${index}`,
      label,
      figure: { label: 'Spend', value: 100 + index * 40, unit: 'currency', currency: 'USD' },
    })),
  });
  if (shape?.kind !== 'items') throw new Error('expected items');
  return shape;
}

function drawn(form: AnyFormSpec, box: { w: number; h: number }) {
  const { Chart } = form;
  return render(
    <ChartBoxProvider value={box}>
      <Chart locale="en" shape={parts()} size="L" />
    </ChartBoxProvider>,
  );
}

const classesOf = (element: Element) => (element.getAttribute('class') ?? '').split(/\s+/);

describe('a chart drawn with a legend in its card', () => {
  it('gives up height before its legend does (donut, legend under the ring)', () => {
    const view = drawn(donut, { w: 320, h: 260 });
    expect(view.queryByTestId('live-form-donut-beside')).toBeNull();
    const svg = view.getByTestId('live-form-chart');
    expect(classesOf(svg)).toEqual(expect.arrayContaining(['min-h-0', 'shrink', 'max-h-full']));
    expect(classesOf(view.getByTestId('live-form-legend'))).toContain('shrink-0');
  });

  it('holds a ring beside its legend to the height of the slot (wide card)', () => {
    const view = drawn(donut, { w: 900, h: 150 });
    const row = view.getByTestId('live-form-donut-beside');
    expect(classesOf(row)).toEqual(expect.arrayContaining(['flex-1', 'min-h-0']));
    const ringColumn = view.getByTestId('live-form-chart').parentElement as Element;
    expect(classesOf(ringColumn)).toEqual(expect.arrayContaining(['h-full', 'min-h-0']));
  });

  it('every form drawing an svg chart can shrink inside its slot', () => {
    for (const form of [...PARTS_FORMS, ...COMPARE_FORMS]) {
      if (form.kind !== 'items') continue;
      const view = drawn(form, { w: 400, h: 120 });
      for (const svg of view.queryAllByTestId('live-form-chart'))
        expect(classesOf(svg)).toEqual(expect.arrayContaining(['min-h-0', 'shrink']));
      cleanup();
    }
  });
});
