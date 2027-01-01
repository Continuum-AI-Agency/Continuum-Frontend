// The creative forms: a gallery when the payload carries real thumbnails, each tile badged good or
// bad against the mean (a cost reads lower-is-better), and a mosaic sized by an additive metric.

import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { type ItemsShape, shapeOf } from '../shape';
import type { AnyFormSpec } from '../types';
import { CREATIVE_FORMS } from './creative';

afterEach(cleanup);

const form = (id: string): AnyFormSpec => {
  const found = CREATIVE_FORMS.find((spec) => spec.id === id);
  if (!found) throw new Error(`no form ${id}`);
  return found;
};

function ads(label: string, values: number[], thumbs: number): ItemsShape {
  const shape = shapeOf('ranked_list', {
    rankedBy: 'Order',
    items: values.map((value, index) => ({
      key: `ad${index}`,
      label: `Ad ${index + 1}`,
      figure: { label, value, unit: 'currency', currency: 'USD' },
      ...(index < thumbs ? { thumbnailUrl: `https://example.com/${index}.jpg` } : {}),
    })),
  });
  if (shape?.kind !== 'items') throw new Error('expected items');
  return shape;
}

const costAds = ads('Cost per result', [20, 10, 30, 40], 4);
const spendAds = ads('Spend', [500, 300, 200, 100], 4);
const fewThumbs = ads('Spend', [500, 300, 200, 100], 2);

describe('creative forms fit', () => {
  it('gallery needs three thumbnails, or every item pictured when there are only two', () => {
    expect(form('gallery').fits(costAds)).toBe(true);
    expect(form('gallery').fits(fewThumbs)).toBe(false);
    // Two ads, both pictured: their pictures, not bars (QE-23). One picture of two is not enough.
    expect(form('gallery').fits(ads('Spend', [500, 300], 2))).toBe(true);
    expect(form('gallery').fits(ads('Spend', [500, 300], 1))).toBe(false);
  });

  it('mosaic needs thumbnails and an additive metric', () => {
    expect(form('mosaic').fits(spendAds)).toBe(true);
    expect(form('mosaic').fits(costAds)).toBe(false);
    expect(form('mosaic').fits(fewThumbs)).toBe(false);
  });
});

describe('creative forms read', () => {
  it('gallery names the cheapest when the metric is a cost', () => {
    const es = form('gallery').read(costAds, 'es');
    expect(es.hero?.caption).toBe('Ad 2');
    expect(es.take).toBe('Ad 2 es el más barato; Ad 4, 60% sobre el promedio.');
    expect(form('gallery').read(costAds, 'en').take).toBe(
      'Ad 2 is cheapest; Ad 4 sits 60% above average.',
    );
  });

  it('mosaic gives the total and the largest share', () => {
    expect(form('mosaic').read(spendAds, 'en').take).toBe('Size = Spend; Ad 1 takes 45%.');
  });
});

describe('creative forms draw', () => {
  it('gallery shows a thumbnail per tile and badges against the mean', () => {
    const Chart = form('gallery').Chart;
    const { container } = render(<Chart locale="en" shape={costAds} size="L" />);
    const grid = container.querySelector('[data-testid="live-form-chart"]');
    expect(grid).not.toBeNull();
    expect(container.querySelectorAll('img').length).toBe(4);
    // mean 25: 20 and 10 are good for a cost, 30 and 40 are bad
    const tones = [...container.querySelectorAll('[data-form-tone]')].map((el) =>
      el.getAttribute('data-form-tone'),
    );
    expect(tones).toEqual(['good', 'good', 'bad', 'bad']);
  });

  it('gallery shows the label on a tile without a thumbnail', () => {
    const Chart = form('gallery').Chart;
    const { container } = render(<Chart locale="en" shape={fewThumbs} size="L" />);
    expect(container.textContent).toContain('Ad 4');
  });

  it('mosaic renders an image per tile', () => {
    const Chart = form('mosaic').Chart;
    const { container } = render(<Chart locale="es" shape={spendAds} size="L" />);
    expect(container.querySelector('[data-testid="live-form-chart"]')).not.toBeNull();
    expect(container.querySelectorAll('image').length).toBe(4);
  });
});
