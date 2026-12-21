// The relations forms: quadrant, scatter and the two funnels. Synthetic data only (public repo).

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveFigure } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { type ItemsShape, metricOf, type SeriesShape, type StagesShape } from '../shape';
import type { AnyFormSpec } from '../types';
import { RELATIONS_FORMS } from './relations';

afterEach(cleanup);

const cost = (value: number | null): LiveFigure => ({
  label: 'Cost per result',
  value,
  unit: 'currency',
  currency: 'USD',
});
const spend = (value: number | null): LiveFigure => ({
  label: 'Spend',
  value,
  unit: 'currency',
  currency: 'USD',
});
const results = (value: number | null): LiveFigure => ({ label: 'Results', value, unit: 'count' });

const item = (key: string, c: number, s: number | null, r: number) => ({
  key,
  label: key,
  value: c,
  figure: cost(c),
  extra: [spend(s), results(r)],
});

const ITEMS: ItemsShape = {
  kind: 'items',
  metric: metricOf(cost(1)),
  more: 0,
  items: [
    item('North', 310, 22000, 72),
    item('South', 395, 21000, 53),
    item('East', 412, 10000, 25),
    item('West', 549, 6000, 11),
  ],
};

const days = (n: number, f: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => ({
    t: `2026-01-${String(i + 1).padStart(2, '0')}`,
    value: f(i),
  }));

const SERIES: SeriesShape = {
  kind: 'series',
  metric: metricOf(spend(1)),
  granularity: 'day',
  events: [],
  anomalies: [],
  series: [
    { key: 'a', label: 'Spend', points: days(12, (i) => 100 + i * 10) },
    { key: 'b', label: 'Results', points: days(12, (i) => 5 + i * 2) },
  ],
};

const STAGES: StagesShape = {
  kind: 'stages',
  stages: [
    {
      key: 'imp',
      label: 'Impressions',
      figure: { label: 'Impressions', value: 100000, unit: 'count' },
      fromPrevious: null,
    },
    {
      key: 'clk',
      label: 'Clicks',
      figure: { label: 'Clicks', value: 2000, unit: 'count' },
      fromPrevious: null,
    },
    {
      key: 'res',
      label: 'Results',
      figure: { label: 'Results', value: 500, unit: 'count' },
      fromPrevious: null,
    },
  ],
};

const form = (id: string): AnyFormSpec => {
  const found = RELATIONS_FORMS.find((f) => f.id === id);
  if (!found) throw new Error(`no form ${id}`);
  return found;
};

describe('relations forms', () => {
  it('registers quadrant, scatter and two funnels', () => {
    expect(RELATIONS_FORMS.map((f) => [f.id, f.kind, f.rank])).toEqual([
      ['quadrant', 'items', 60],
      ['scatter', 'series', 50],
      ['funnel', 'stages', 100],
      ['funnel-steps', 'stages', 90],
    ]);
  });

  it('quadrant needs three items that all carry the same extra figure', () => {
    const f = form('quadrant');
    expect(f.fits(ITEMS)).toBe(true);
    expect(f.fits({ ...ITEMS, items: ITEMS.items.slice(0, 2) })).toBe(false);
    const holes = {
      ...ITEMS,
      items: ITEMS.items.map((i, n) => (n === 0 ? { ...i, extra: [] } : i)),
    };
    expect(f.fits(holes)).toBe(false);
    const es = f.read(ITEMS, 'es');
    expect(es.hero?.value).toBe('3 de 4');
    expect(es.take).toBe('North: más Spend y mejor resultado.');
    expect(f.read(ITEMS, 'en').hero?.caption).toBe('better than average');
  });

  it('scatter pairs two series day by day and reads the correlation', () => {
    const f = form('scatter');
    expect(f.fits(SERIES)).toBe(true);
    expect(f.fits({ ...SERIES, series: SERIES.series.slice(0, 1) })).toBe(false);
    const short = {
      ...SERIES,
      series: SERIES.series.map((s) => ({ ...s, points: s.points.slice(0, 5) })),
    };
    expect(f.fits(short)).toBe(false);
    const en = f.read(SERIES, 'en');
    expect(en.hero?.value).toBe('r = 1.00');
    expect(en.take).toBe('When Spend rises, Results rises.');
    expect(f.read(SERIES, 'es').hero?.caption).toBe('relación clara');
  });

  it('funnels read the overall conversion and the biggest drop', () => {
    const funnel = form('funnel');
    expect(funnel.fits(STAGES)).toBe(true);
    expect(funnel.fits({ kind: 'stages', stages: STAGES.stages.slice(0, 1) })).toBe(false);
    const es = funnel.read(STAGES, 'es');
    expect(es.hero?.value).toBe('0,5%');
    expect(es.take).toBe('La mayor caída está entre Impressions y Clicks.');
    const steps = form('funnel-steps');
    expect(steps.fits(STAGES)).toBe(true);
    expect(steps.read(STAGES, 'en').take).toBe('0.5% of Impressions reach Results.');
  });

  for (const [id, shape] of [
    ['quadrant', ITEMS],
    ['scatter', SERIES],
    ['funnel', STAGES],
    ['funnel-steps', STAGES],
  ] as const) {
    it(`${id} draws`, () => {
      const f = form(id);
      const { container } = render(<f.Chart locale="es" shape={shape} size="L" />);
      expect(container.querySelector('[data-testid="live-form-chart"]')).not.toBeNull();
      expect(container.querySelectorAll('[data-form-item]').length).toBeGreaterThan(0);
    });
  }
});
