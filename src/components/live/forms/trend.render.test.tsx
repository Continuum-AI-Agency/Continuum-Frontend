// A trend's projection (stage 6.7): drawn after the last actual day as a soft band and a dashed
// line labelled with its margin, never as an actual; a skipped one draws nothing and says why.
// Synthetic data only.

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveProjection } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { resetChartMotion } from './motion';
import { projectionLabel } from './projection';
import { TrendPlot } from './trend';

afterEach(() => {
  cleanup();
  resetChartMotion();
});

const days = (from: number, n: number) =>
  Array.from({ length: n }, (_, i) => `2026-11-${String(from + i).padStart(2, '0')}`);

const instants = days(1, 21);
const values = instants.map((_, i) => (i === 20 ? null : 20 + (i % 4)));

const ready: LiveProjection = {
  status: 'ready',
  method: 'damped_trend',
  horizon: 7,
  level: 0.8,
  basis: 20,
  weekly: false,
  points: days(22, 7).map((t, i) => ({ t, value: 22, low: 20 - i * 0.2, high: 24 + i * 0.2 })),
  margin: { absolute: 3.2, percent: 0.146 },
};

function draw(projection: LiveProjection | null, axes = true) {
  return render(
    <TrendPlot
      axes={axes}
      granularity="day"
      instants={instants}
      label="Leads"
      lines={[{ key: 'leads', label: 'Leads', values }]}
      locale="es"
      projection={projection}
      size="L"
      unit="count"
    />,
  );
}

describe('TrendPlot · projection', () => {
  it('draws the band and the dashed line after the actuals, labelled with its margin', () => {
    const { container } = draw(ready);
    const layer = container.querySelector('[data-trend-projection]');
    expect(layer).not.toBeNull();
    const band = layer?.querySelector('[data-projection-band]');
    expect(band?.getAttribute('fill-opacity')).toBe('0.12');
    // The band starts on the last measured actual (day 20) and spans the 7 projected days, both
    // edges: 1 + 7 + 7 + 1 corners.
    expect(band?.getAttribute('points')?.split(' ')).toHaveLength(16);
    const line = layer?.querySelector('[data-projection-line]');
    expect(line?.getAttribute('stroke-dasharray')).toBe('5 4');
    expect(line?.getAttribute('points')?.split(' ')).toHaveLength(8);
    expect(layer?.textContent).toContain('Proyección ±15%');
    // The projection never reads as an actual: it is not one of the drawn lines and is inert.
    expect(layer?.getAttribute('pointer-events')).toBe('none');
  });

  it('places every projected day to the right of every actual day', () => {
    const { container } = draw(ready);
    const line = container.querySelector('[data-projection-line]');
    const xs = (line?.getAttribute('points') ?? '').split(' ').map((p) => Number(p.split(',')[0]));
    const divider = container.querySelector('[data-trend-projection] line');
    const edge = Number(divider?.getAttribute('x1'));
    for (const x of xs.slice(1)) expect(x).toBeGreaterThan(edge);
    expect(xs[0]).toBeLessThan(edge);
  });

  it('keeps the band and drops the words at the small size', () => {
    const { container } = draw(ready, false);
    expect(container.querySelector('[data-projection-band]')).not.toBeNull();
    expect(container.querySelector('[data-trend-projection]')?.textContent).toBe('');
  });

  it('a skipped projection draws nothing and says why', () => {
    const { container } = draw({
      status: 'skipped',
      reason: 'short_history',
      detail: { es: 'Solo 12 días medidos.', en: 'Only 12 measured days.' },
    });
    expect(container.querySelector('[data-trend-projection]')).toBeNull();
    const plot = container.querySelector('[data-testid="live-trend-plot"]');
    expect(plot?.getAttribute('data-projection-skipped')).toBe('short_history');
    expect(plot?.querySelector('desc')?.textContent).toBe('Solo 12 días medidos.');
  });

  it('without a projection the trend is drawn as before', () => {
    const { container } = draw(null);
    expect(container.querySelector('[data-trend-projection]')).toBeNull();
    expect(
      container
        .querySelector('[data-testid="live-trend-plot"]')
        ?.hasAttribute('data-projection-skipped'),
    ).toBe(false);
  });

  it('says the margin in the unit when the projected value is zero', () => {
    const zero = { ...ready, margin: { absolute: 3, percent: null } } as typeof ready;
    expect(projectionLabel(zero, 'count', undefined, 'en')).toMatch(/^Projection ±3/);
  });
});
