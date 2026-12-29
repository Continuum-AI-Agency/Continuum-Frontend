// The one-figure family: which shapes each form accepts, what it says in es and en, and that it
// draws. Synthetic, generic figures only (this repository is public).

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveFigure } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FigureShape, FiguresShape, VisualShape } from '../shape';
import type { AnyFormSpec } from '../types';
import { ONE_FORMS } from './one';

afterEach(cleanup);

/** Intl may put a narrow or non-breaking space inside a figure; compare on plain spaces. */
const plain = (text: string | undefined) => (text ?? '').replace(/[\u00a0\u202f]/g, ' ');

const form = (id: string): AnyFormSpec => {
  const found = ONE_FORMS.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no form ${id}`);
  return found;
};

const cost: LiveFigure = {
  label: 'Cost per result',
  value: 120,
  unit: 'currency',
  currency: 'USD',
};
const spark = [80, 90, 100, 110, 120].map((value, index) => ({
  t: `2026-01-0${index + 1}`,
  value,
}));

const withSpark: FigureShape = { kind: 'figure', figure: cost, spark };
const bare: FigureShape = { kind: 'figure', figure: cost, spark: [] };
const withTarget: FigureShape = {
  kind: 'figure',
  figure: cost,
  spark: [],
  target: { label: 'Target', value: 100, unit: 'currency', currency: 'USD' },
};
const percentShape: FigureShape = {
  kind: 'figure',
  figure: { label: 'Click rate', value: 42, unit: 'percent' },
  spark: [],
};
const withDelta: FigureShape = {
  kind: 'figure',
  figure: {
    ...cost,
    delta: { value: 20, kind: 'percent', direction: 'up', good: false, versus: 'vs previous week' },
  },
  spark: [],
};
const countShape: FigureShape = {
  kind: 'figure',
  figure: { label: 'Results', value: 288, unit: 'count' },
  spark: [],
};

const figures = (count: number): FiguresShape => ({
  kind: 'figures',
  figures: Array.from({ length: count }, (_, index) => ({
    label: `Metric ${index + 1}`,
    value: 100 + index * 10,
    unit: 'count' as const,
    ...(index === 1
      ? { delta: { value: -15, kind: 'percent' as const, direction: 'down' as const, good: false } }
      : {}),
  })),
});

function draws(id: string, shape: VisualShape) {
  const { Chart } = form(id);
  const { container } = render(<Chart locale="es" shape={shape} size="L" />);
  expect(container.querySelector('[data-testid="live-form-chart"]')).not.toBeNull();
}

describe('figure-line', () => {
  it('fits a figure with a trend of three or more points', () => {
    expect(form('figure-line').fits(withSpark)).toBe(true);
    expect(form('figure-line').fits(bare)).toBe(false);
  });
  it('reads the change over the period in es and en', () => {
    expect(form('figure-line').read(withSpark, 'es').take).toBe(
      'Subió 50% de punta a punta del periodo.',
    );
    expect(form('figure-line').read(withSpark, 'en').take).toBe(
      'Up 50% from start to end of the period.',
    );
    expect(form('figure-line').read(withSpark, 'en').hero?.caption).toBe('Cost per result');
  });
  it('draws', () => draws('figure-line', withSpark));
});

describe('gauge', () => {
  it('fits only with a target', () => {
    expect(form('gauge').fits(withTarget)).toBe(true);
    expect(form('gauge').fits(bare)).toBe(false);
  });
  it('reads the gap to the target', () => {
    expect(form('gauge').read(withTarget, 'es').take).toContain('20% por encima de la meta');
    expect(form('gauge').read(withTarget, 'en').take).toContain('20% above the');
  });
  it('draws', () => draws('gauge', withTarget));
});

describe('ring', () => {
  it('fits a percent or a figure with a target, not a bare amount', () => {
    expect(form('ring').fits(percentShape)).toBe(true);
    expect(form('ring').fits(withTarget)).toBe(true);
    expect(form('ring').fits(bare)).toBe(false);
  });
  it('reads the share of the target', () => {
    expect(form('ring').read(withTarget, 'es').take).toContain('Va en 120% de la meta');
    expect(form('ring').read(withTarget, 'en').take).toContain('120% of the way');
  });
  it('draws', () => draws('ring', percentShape));
});

describe('before-after', () => {
  it('fits a percent change that moved', () => {
    expect(form('before-after').fits(withDelta)).toBe(true);
    expect(form('before-after').fits(bare)).toBe(false);
  });
  it('reads the change with its baseline', () => {
    expect(plain(form('before-after').read(withDelta, 'es').take)).toBe(
      'Cost per result subió 20% vs previous week.',
    );
    expect(form('before-after').read(withDelta, 'en').take).toBe(
      'Cost per result rose 20% vs previous week.',
    );
  });
  it('draws the earlier value, derived from the change', () => {
    const { Chart } = form('before-after');
    const { container } = render(<Chart locale="en" shape={withDelta} size="L" />);
    expect(container.textContent).toContain('$100');
    expect(container.textContent).toContain('$120');
  });
});

describe('pictogram', () => {
  it('fits a whole count between 5 and 2000', () => {
    expect(form('pictogram').fits(countShape)).toBe(true);
    expect(form('pictogram').fits(bare)).toBe(false);
    expect(
      form('pictogram').fits({ ...countShape, figure: { ...countShape.figure, value: 3 } }),
    ).toBe(false);
  });
  it('says what one icon is worth', () => {
    expect(form('pictogram').read(countShape, 'es').take).toBe('Cada figura vale 10.');
    expect(form('pictogram').read(countShape, 'en').take).toBe('Each figure stands for 10.');
  });
  it('draws one icon per unit', () => {
    const { Chart } = form('pictogram');
    const { container } = render(<Chart locale="es" shape={countShape} size="L" />);
    expect(container.querySelectorAll('circle').length).toBe(29);
  });
});

describe('trio and figure-grid', () => {
  it('trio fits 2 to 4 figures; the grid fits up to 8', () => {
    expect(form('trio').fits(figures(3))).toBe(true);
    expect(form('trio').fits(figures(6))).toBe(false);
    expect(form('figure-grid').fits(figures(6))).toBe(true);
    expect(form('figure-grid').fits(figures(9))).toBe(false);
  });
  it('reads the figure that moved most', () => {
    expect(plain(form('trio').read(figures(3), 'es').take)).toBe('Metric 2 bajó 15%.');
    expect(form('figure-grid').read(figures(3), 'en').take).toBe('Metric 2 fell 15%.');
  });
  it('draws', () => {
    draws('trio', figures(3));
    draws('figure-grid', figures(6));
  });
  it('writes a verdict change in the ink step, which holds 4.5:1 on the light card', () => {
    const shape = figures(3);
    shape.figures[0] = {
      ...shape.figures[0],
      delta: { value: 12, kind: 'percent', direction: 'up', good: true },
    } as LiveFigure;
    const { Chart } = form('trio');
    // Read from the server markup: the test DOM drops a var() colour set through element.style,
    // so a rendered span reports no colour at all.
    const markup = renderToStaticMarkup(<Chart locale="es" shape={shape} size="L" />);
    const inks = [...markup.matchAll(/<span[^>]*style="[^"]*?color:([^;"]+)/g)].map((match) =>
      (match[1] ?? '').trim(),
    );
    expect(inks).toContain('var(--live-good-ink, var(--success-ink))');
    expect(inks).toContain('var(--live-bad-ink, var(--destructive-ink))');
    expect(inks).not.toContain('var(--live-good, var(--success))');
    expect(inks).not.toContain('var(--live-bad, var(--destructive))');
  });
});
