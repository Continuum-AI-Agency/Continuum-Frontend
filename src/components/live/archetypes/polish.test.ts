import { describe, expect, it } from 'bun:test';
import type { BreakdownData } from '@continuum/contracts';
import { fillRowEnds } from '../layout/solver';
import { breakdownForm } from './renderers/Breakdown';
import { citesFigures } from './renderers/Narrative';

// What the first real-browser pass over Live (live:browser:bench) showed and these pin.

const slice = (label: string, share: number | null): BreakdownData['slices'][number] => ({
  key: label,
  label,
  share,
  figure: { label, value: 100, unit: 'currency' as const, currency: 'MXN' },
});

describe('breakdownForm', () => {
  it('draws bars, not a one-slice ring, when every share sits on one slice', () => {
    const data: BreakdownData = {
      dimension: 'Platform',
      slices: [slice('Meta', 0), slice('Google Ads', 1)],
    };
    expect(breakdownForm(data, 'M')).toBe('bars');
  });

  it('keeps the donut for two or more measured slices', () => {
    const data: BreakdownData = {
      dimension: 'Platform',
      slices: [slice('Meta', 0.4), slice('Google Ads', 0.6)],
    };
    expect(breakdownForm(data, 'M')).toBe('donut');
  });
});

describe('citesFigures', () => {
  it('reads "[1]" markers as citations when each names a listed figure', () => {
    expect(citesFigures(['Revenue: 4,500 MXN[1].', 'Top: 2,795 MXN[2] per day.'], 2)).toBe(true);
  });

  it('leaves the text alone when a marker points past the figures or there is none', () => {
    expect(citesFigures(['Revenue[3].'], 2)).toBe(false);
    expect(citesFigures(['No markers here.'], 2)).toBe(false);
  });

  it('does not take a Markdown link for a citation', () => {
    expect(citesFigures(['See [1](/scale).'], 1)).toBe(false);
  });
});

describe('fillRowEnds', () => {
  const at = (id: string, row: number, col: number, colSpan: number) => ({
    id,
    zone: 'focus' as const,
    state: 'active' as const,
    row,
    col,
    colSpan,
    rowSpan: 1,
  });

  it('widens the last module of a row into the hole after it, and nothing else', () => {
    const filled = fillRowEnds([at('wide', 1, 1, 8), at('metric', 2, 1, 4)], 8);
    expect(filled.map((p) => [p.id, p.colSpan])).toEqual([
      ['wide', 8],
      ['metric', 8],
    ]);
  });

  it('leaves a full row as it is', () => {
    const row = [at('a', 1, 1, 4), at('b', 1, 5, 4)];
    expect(fillRowEnds(row, 8)).toEqual(row);
  });
});
