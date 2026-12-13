// What a form needs from the canvas, in grid columns and a row class: the helpers each form
// declares its `prefers` with, and the forms' own declarations for shapes of known size.

import { describe, expect, it } from 'bun:test';
import type { LiveFigure } from '@continuum/contracts';
import { formById } from './choose';
import {
  FORM_SPANS,
  figuresPrefers,
  listPrefers,
  prefer,
  seriesPrefers,
  snapCols,
  tablePrefers,
} from './prefers';
import type { ItemsShape, SeriesShape, VisualShape } from './shape';

const figure = (label: string, value: number): LiveFigure => ({ label, value, unit: 'count' });

function items(count: number, label = (i: number) => `Item ${i + 1}`): ItemsShape {
  return {
    kind: 'items',
    metric: { label: 'Results', unit: 'count', lowIsGood: false, additive: true },
    items: Array.from({ length: count }, (_, i) => ({
      key: `k${i}`,
      label: label(i),
      value: 100 - i * 7,
      figure: figure('Results', 100 - i * 7),
      extra: [],
    })),
    more: 0,
  };
}

function series(points: number, lines = 1): SeriesShape {
  return {
    kind: 'series',
    metric: { label: 'Results', unit: 'count', lowIsGood: false, additive: true },
    granularity: 'day',
    series: Array.from({ length: lines }, (_, s) => ({
      key: `s${s}`,
      label: `Series ${s + 1}`,
      points: Array.from({ length: points }, (_, i) => ({
        t: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
        value: 10 + ((i * 7 + s) % 5),
      })),
    })),
    events: [],
    anomalies: [],
  };
}

const prefersOf = (id: string, shape: VisualShape) => {
  const form = formById(id);
  if (!form?.prefers) throw new Error(`${id} declares no prefers`);
  return form.prefers(shape);
};

describe('snapCols and prefer', () => {
  it('snaps to the spans the canvas draws with', () => {
    expect([1, 3, 4, 5, 6, 7, 8, 9, 12, 20].map(snapCols)).toEqual([
      3, 3, 4, 6, 6, 8, 8, 12, 12, 12,
    ]);
  });

  it('never gives an ideal under the minimum', () => {
    expect(prefer(6, 3, 'none')).toEqual({ minCols: 6, idealCols: 6, grows: 'none', tall: false });
    expect(prefer(4, 7, 'x', true)).toEqual({ minCols: 4, idealCols: 8, grows: 'x', tall: true });
  });
});

describe('listPrefers', () => {
  it('a short list of short names reads in a metric cell and a short row', () => {
    expect(listPrefers(['A', 'B', 'C'], 5)).toEqual({
      minCols: 4,
      idealCols: 4,
      grows: 'y',
      tall: false,
    });
  });

  it('long names want the wider list; more rows than six want a tall row', () => {
    expect(listPrefers(['A name that runs well past the column'], 5).idealCols).toBe(6);
    expect(
      listPrefers(
        Array.from({ length: 8 }, (_, i) => `${i}`),
        8,
      ).tall,
    ).toBe(true);
    expect(
      listPrefers(
        Array.from({ length: 8 }, (_, i) => `${i}`),
        5,
      ).tall,
    ).toBe(false);
  });
});

describe('seriesPrefers', () => {
  it('more points want more columns, up to the full canvas', () => {
    expect(seriesPrefers(7, 1, 18).idealCols).toBe(4);
    expect(seriesPrefers(30, 1, 18).idealCols).toBe(6);
    expect(seriesPrefers(31, 1, 24).idealCols).toBe(12);
    expect(seriesPrefers(90, 1, 18).idealCols).toBe(12);
    expect(seriesPrefers(90, 1, 18).grows).toBe('x');
  });

  it('three series want room for a legend; four want a tall row', () => {
    expect(seriesPrefers(7, 3, 18).idealCols).toBe(6);
    expect(seriesPrefers(7, 3, 18).tall).toBe(false);
    expect(seriesPrefers(7, 4, 18).tall).toBe(true);
  });
});

describe('figuresPrefers and tablePrefers', () => {
  it('a KPI strip widens with its figures and does not grow past them', () => {
    expect(figuresPrefers(2)).toEqual({ minCols: 3, idealCols: 3, grows: 'none', tall: false });
    expect(figuresPrefers(3)).toEqual({ minCols: 4, idealCols: 6, grows: 'none', tall: false });
    expect(figuresPrefers(6).idealCols).toBe(12);
  });

  it('a table widens with its columns and wants a tall row past six rows', () => {
    expect(tablePrefers(2, 3)).toEqual({ minCols: 4, idealCols: 4, grows: 'x', tall: false });
    expect(tablePrefers(4, 10)).toEqual({ minCols: 4, idealCols: 8, grows: 'x', tall: true });
    expect(tablePrefers(9, 3).idealCols).toBe(12);
  });
});

describe('the forms declare what they need', () => {
  it('bar lists size by their items and names', () => {
    expect(prefersOf('sorted-bars', items(5))).toEqual({
      minCols: 4,
      idealCols: 4,
      grows: 'y',
      tall: false,
    });
    expect(
      prefersOf(
        'sorted-bars',
        items(5, (i) => `A much longer campaign name ${i}`),
      ).idealCols,
    ).toBe(6);
    expect(prefersOf('diverging', items(8)).tall).toBe(true);
  });

  it('a donut stays small; a treemap of many parts wants an area', () => {
    expect(prefersOf('donut', items(4))).toEqual({
      minCols: 3,
      idealCols: 4,
      grows: 'none',
      tall: false,
    });
    expect(prefersOf('treemap', items(4))).toEqual({
      minCols: 4,
      idealCols: 6,
      grows: 'both',
      tall: false,
    });
    expect(prefersOf('treemap', items(8))).toEqual({
      minCols: 4,
      idealCols: 8,
      grows: 'both',
      tall: true,
    });
  });

  it('time series size by points and series', () => {
    expect(prefersOf('area-peak', series(7)).idealCols).toBe(4);
    expect(prefersOf('area-peak', series(90)).idealCols).toBe(12);
    expect(prefersOf('daily-columns', series(14)).idealCols).toBe(4);
    expect(prefersOf('multi-line', series(14, 4))).toEqual({
      minCols: 4,
      idealCols: 6,
      grows: 'x',
      tall: true,
    });
  });

  it('a KPI strip sizes by its figures', () => {
    const strip = (count: number): VisualShape => ({
      kind: 'figures',
      figures: Array.from({ length: count }, (_, i) => figure(`Figure ${i}`, i + 1)),
    });
    expect(prefersOf('trio', strip(3)).idealCols).toBe(6);
    expect(prefersOf('figure-grid', strip(8)).idealCols).toBe(12);
  });

  it('every declaration is in canvas spans, the ideal never under the minimum', () => {
    const spans = new Set<number>(FORM_SPANS);
    const shapes: VisualShape[] = [items(2), items(5), items(9), series(3), series(60, 3)];
    for (const id of ['sorted-bars', 'lollipop', 'donut', 'treemap', 'area-peak', 'multi-line']) {
      for (const shape of shapes) {
        const form = formById(id);
        if (!form?.prefers || form.kind !== shape.kind) continue;
        const need = form.prefers(shape);
        expect(spans.has(need.minCols)).toBe(true);
        expect(spans.has(need.idealCols)).toBe(true);
        expect(need.idealCols).toBeGreaterThanOrEqual(need.minCols);
      }
    }
  });
});
