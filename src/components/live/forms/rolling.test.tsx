// A card's figure rolls from its previous value only when the person changed it.

import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { markIntent, resetChartMotion } from './motion';
import { parseFigure, RollingFigure } from './rolling';

afterEach(() => {
  cleanup();
  resetChartMotion();
});

describe('parseFigure', () => {
  it('reads the number and the words around it, in each locale', () => {
    expect(parseFigure('$1,234.5K', 'en')).toEqual({
      prefix: '$',
      value: 1234.5,
      digits: 1,
      suffix: 'K',
    });
    expect(parseFigure('12.5%', 'es')).toEqual({
      prefix: '',
      value: 12.5,
      digits: 1,
      suffix: '%',
    });
    expect(parseFigure('$1,200 MXN', 'es')).toEqual({
      prefix: '$',
      value: 1200,
      digits: 0,
      suffix: ' MXN',
    });
    // Every Spanish figure reads in Mexico's marks, whatever its currency (owner, 2026-12-29).
    expect(parseFigure('$1,200.50 ARS', 'es')).toEqual({
      prefix: '$',
      value: 1200.5,
      digits: 2,
      suffix: ' ARS',
    });
    expect(parseFigure('-3', 'en')).toEqual({ prefix: '', value: -3, digits: 0, suffix: '' });
    // The minus sign the formatter writes («−», U+2212) is a minus, not a word around the number.
    expect(parseFigure('−3', 'es')).toEqual({ prefix: '', value: -3, digits: 0, suffix: '' });
    expect(parseFigure('−10%', 'es')).toEqual({ prefix: '', value: -10, digits: 0, suffix: '%' });
    expect(parseFigure('—', 'en')).toBeNull();
  });
});

describe('RollingFigure', () => {
  it('shows a refreshed value at once when the person did not change it', () => {
    const view = render(<RollingFigure locale="en" value="$120" />);
    view.rerender(<RollingFigure locale="en" value="$180" />);
    const figure = view.getByTestId('live-form-hero-value');
    expect(figure.textContent).toBe('$180');
    expect(figure.hasAttribute('data-rolling')).toBe(false);
  });

  it('rolls toward the new value after the person acts, from the old one', () => {
    const view = render(<RollingFigure locale="en" value="$120" />);
    markIntent();
    view.rerender(<RollingFigure locale="en" value="$180" />);
    const figure = view.getByTestId('live-form-hero-value');
    const shown = parseFigure(figure.textContent ?? '', 'en');
    expect(shown?.prefix).toBe('$');
    expect(shown?.value).toBeGreaterThanOrEqual(120);
    expect(shown?.value).toBeLessThanOrEqual(180);
  });
});
