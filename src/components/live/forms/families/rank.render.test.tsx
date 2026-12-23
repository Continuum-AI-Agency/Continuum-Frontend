// The ranking forms, drawn from synthetic items: which shapes each one accepts, what its one line
// says in es and en, and that it actually draws.

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveFigure } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { type ItemsShape, metricOf, type VisualItem } from '../shape';
import { clipNames, clipToWidth, textWidth } from '../svg';
import type { AnyFormSpec } from '../types';
import { RANK_FORMS } from './rank';

afterEach(cleanup);

const form = (id: string): AnyFormSpec => {
  const found = RANK_FORMS.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no form ${id}`);
  return found;
};

const cost = (value: number | null): LiveFigure => ({
  label: 'Cost per result',
  value,
  unit: 'currency',
  currency: 'USD',
});
const spend = (value: number): LiveFigure => ({
  label: 'Spend',
  value,
  unit: 'currency',
  currency: 'USD',
});
const clicks = (value: number | null): LiveFigure => ({ label: 'Clicks', value, unit: 'count' });

function item(
  key: string,
  figure: LiveFigure,
  extra: LiveFigure[] = [],
  more: Partial<VisualItem> = {},
): VisualItem {
  return { key, label: `Group ${key}`, value: figure.value, figure, extra, ...more };
}

function shapeOf(items: VisualItem[]): ItemsShape {
  const first = items.find((entry) => entry.value != null) ?? items[0];
  if (!first) throw new Error('empty');
  return { kind: 'items', metric: metricOf(first.figure), items, more: 0 };
}

const DivergingChart = form('diverging').Chart;
const PodiumChart = form('podium').Chart;
const SlopeChart = form('slope').Chart;

const COSTS = shapeOf([
  item('a', cost(40), [spend(900)]),
  item('b', cost(25), [spend(400)]),
  item('c', cost(60), [spend(1200)]),
  item('d', cost(32), [spend(300)]),
]);
const COUNTS = shapeOf([item('a', clicks(120)), item('b', clicks(300)), item('c', clicks(80))]);
const TWO = shapeOf([item('a', cost(10)), item('b', cost(20))]);
const ONE_MEASURED = shapeOf([item('a', cost(10)), item('b', cost(null))]);

describe('ranking forms', () => {
  it('registers the six ranking forms with their ranks', () => {
    expect(RANK_FORMS.map((entry) => [entry.id, entry.rank])).toEqual([
      ['sorted-bars', 100],
      ['lollipop', 90],
      ['diverging', 85],
      ['slope', 65],
      ['podium', 55],
      ['bullet', 70],
    ]);
    expect(RANK_FORMS.every((entry) => entry.kind === 'items' && entry.family === 'rank')).toBe(
      true,
    );
  });

  it('sorted-bars and lollipop need two measured items', () => {
    for (const id of ['sorted-bars', 'lollipop']) {
      expect(form(id).fits(TWO)).toBe(true);
      expect(form(id).fits(ONE_MEASURED)).toBe(false);
    }
  });

  it('diverging and podium need three', () => {
    for (const id of ['diverging', 'podium']) {
      expect(form(id).fits(COSTS)).toBe(true);
      expect(form(id).fits(TWO)).toBe(false);
    }
  });

  it('slope needs a second figure every item carries under one label', () => {
    expect(form('slope').fits(COSTS)).toBe(true);
    expect(form('slope').fits(COUNTS)).toBe(false);
    const missing = shapeOf([
      item('a', cost(40), [spend(900)]),
      item('b', cost(25)),
      item('c', cost(60), [spend(100)]),
    ]);
    expect(form('slope').fits(missing)).toBe(false);
  });

  it('bullet draws rates, never additive values', () => {
    expect(form('bullet').fits(COSTS)).toBe(true);
    expect(form('bullet').fits(COUNTS)).toBe(false);
  });

  it('reads the best item first: lowest for a cost', () => {
    const bars = form('sorted-bars').read(COSTS, 'en');
    expect(bars.hero?.caption).toBe('Group b');
    expect(bars.take).toContain('Group b');
    expect(bars.take).toContain('cheaper');
    expect(form('sorted-bars').read(COSTS, 'es').take).toContain('más barato');
  });

  it('every form says its line in es and en, under 70 characters', () => {
    for (const entry of RANK_FORMS) {
      const es = entry.read(COSTS, 'es').take;
      const en = entry.read(COSTS, 'en').take;
      expect(es.length).toBeGreaterThan(0);
      expect(en.length).toBeGreaterThan(0);
      expect(es).not.toBe(en);
      expect(es.length).toBeLessThan(70);
      expect(en.length).toBeLessThan(70);
    }
  });

  it('diverging counts the items on the good side of the mean', () => {
    // mean 39.25: 25 and 32 (and not 40, 60) are below it, and a lower cost is better.
    expect(form('diverging').read(COSTS, 'en').take).toBe(
      '2 of 4 sit on the good side of the average.',
    );
  });

  it('slope names the item that moves most between the two rankings', () => {
    // by spend: c, a, b, d; by cost: b, d, a, c → c moves 0→3.
    expect(form('slope').read(COSTS, 'en').take).toContain(
      'Group c: #1 by spend, #4 by cost per result',
    );
  });

  it('every form draws a chart', () => {
    for (const entry of RANK_FORMS) {
      const { container, unmount } = render(<entry.Chart locale="en" shape={COSTS} size="L" />);
      expect(container.querySelector('[data-testid="live-form-chart"]')).not.toBeNull();
      unmount();
    }
  });

  it('diverging colours the good side green and the rest red', () => {
    const { container } = render(<DivergingChart locale="en" shape={COSTS} size="L" />);
    const good = container.querySelectorAll('[data-form-good="true"]');
    const bad = container.querySelectorAll('[data-form-good="false"]');
    expect(good.length).toBe(2);
    expect(bad.length).toBe(2);
  });

  it('podium puts the best item in the middle column and uses a thumbnail when there is one', () => {
    const withThumb = shapeOf([
      item('a', cost(40)),
      item('b', cost(25), [], { thumbnailUrl: 'https://example.com/b.jpg' }),
      item('c', cost(60)),
    ]);
    const { container } = render(<PodiumChart locale="es" shape={withThumb} size="L" />);
    const columns = [...container.querySelectorAll('[data-podium-place]')];
    expect(columns.map((column) => column.getAttribute('data-podium-place'))).toEqual([
      '2',
      '1',
      '3',
    ]);
    expect(columns[1]?.querySelector('img')?.getAttribute('src')).toBe('https://example.com/b.jpg');
    expect(columns[0]?.querySelector('img')).toBeNull();
  });

  it('slope highlights one line', () => {
    const { container } = render(<SlopeChart locale="en" shape={COSTS} size="L" />);
    expect(container.querySelectorAll('[data-form-hot="true"]').length).toBe(1);
    expect(container.querySelector('[data-form-hot="true"]')?.getAttribute('data-form-item')).toBe(
      'c',
    );
  });

  it('slope draws every row inside its own chart, however many items there are', () => {
    const many = shapeOf(
      Array.from({ length: 16 }, (_, index) =>
        item(String(index), cost(10 + ((index * 7) % 23)), [spend(100 + index * 37)]),
      ),
    );
    const { container } = render(<SlopeChart locale="es" shape={many} size="M" />);
    const height = Number(container.querySelector('svg')?.getAttribute('viewBox')?.split(' ')[3]);
    const rows = container.querySelectorAll('[data-form-item]');
    expect(rows.length).toBe(6);
    for (const circle of container.querySelectorAll('circle'))
      expect(Number(circle.getAttribute('cy'))).toBeLessThan(height);
  });

  it('diverging keeps every value clear of the name column', () => {
    // The largest gap is below the mean: its bar is the longest on the left side, where its value
    // is written leftwards, towards the names.
    const wide = shapeOf([
      item('a', spend(1_000)),
      item('b', spend(50_000)),
      item('c', spend(52_000)),
      item('d', spend(51_000)),
    ]);
    const { container } = render(<DivergingChart locale="es" shape={wide} size="M" />);
    const left = [...container.querySelectorAll('text[text-anchor="end"]')];
    expect(left.length).toBeGreaterThan(0);
    for (const label of left) {
      const start = Number(label.getAttribute('x')) - textWidth(label.textContent ?? '');
      // The names are clipped to 17 characters of 11-unit text: they end before ~100 units.
      expect(start).toBeGreaterThanOrEqual(100);
    }
  });

  it('podium lets a long name with no spaces break inside its column', () => {
    const long = shapeOf([
      item('a', clicks(300), [], { label: 'Group|Variant|LongNameWithoutSpaces|Set-04|Image' }),
      item('b', clicks(200)),
      item('c', clicks(100)),
    ]);
    const { container } = render(<PodiumChart locale="es" shape={long} size="M" />);
    const name = [...container.querySelectorAll('span')].find((node) =>
      node.textContent?.startsWith('Group|Variant'),
    );
    expect(name?.className).toContain('[overflow-wrap:anywhere]');
    expect(name?.parentElement?.className).toContain('overflow-hidden');
  });

  it('cuts a name by the room it takes, so capitals never reach the bars', () => {
    const capitals = clipToWidth('NORTHWOOD // MESSAGES // NOVEMBER', 114);
    const lower = clipToWidth('northwood // messages // november', 114);
    expect(capitals.endsWith('…')).toBe(true);
    expect(capitals.length).toBeLessThan(lower.length);
    expect(clipToWidth('Group a', 114)).toBe('Group a');
  });

  it('tells apart names that start alike, and leaves the rest cut at the end', () => {
    const names = clipNames(
      [
        'NORTHWOOD // NOV26 - BROAD 18-44 - Messages',
        'NORTHWOOD // NOV26 - LKL - Messages',
        'EASTSIDE // NOV26 - BAU - Messages',
      ],
      114,
    );
    expect(new Set(names).size).toBe(3);
    expect(names[0]).toMatch(/^NORTH.*…BROAD/);
    expect(names[1]).toMatch(/^NORTH.*…LKL/);
    expect(names[2]?.endsWith('…')).toBe(true);
    // The same name twice stays the same name.
    expect(new Set(clipNames(['NORTHWOOD // NOV26 - A', 'NORTHWOOD // NOV26 - A'], 60)).size).toBe(
      1,
    );
  });

  it('keeps the whole name of a cut label one hover away', () => {
    const long = 'NORTHWOOD // MESSAGES // NOVEMBER';
    const Bars = form('sorted-bars').Chart;
    const shape = shapeOf([item('a', cost(10), [], { label: long }), item('b', cost(20))]);
    const { container } = render(<Bars locale="es" shape={shape} size="M" />);
    expect(container.querySelector('[data-form-item="a"] title')?.textContent).toBe(long);
  });
});
