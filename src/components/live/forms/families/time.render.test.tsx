// The time family: which series each form accepts, what it says in es and en, and that each one
// actually draws. Synthetic series only: generic labels, made-up values.

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveProjection } from '@continuum/contracts';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { hasReducedMotionListener, prefersReducedMotion } from 'motion-dom';
import { ChartMotionKey, resetChartMotion } from '../motion';
import type { SeriesShape, VisualMetric } from '../shape';
import type { AnyFormSpec } from '../types';
import { TIME_FORMS } from './time';

afterEach(cleanup);

const RESULTS: VisualMetric = { label: 'Results', unit: 'count', lowIsGood: false, additive: true };
const COST: VisualMetric = {
  label: 'Cost per result',
  unit: 'currency',
  currency: 'USD',
  lowIsGood: true,
  additive: false,
};

/** n daily points from 2026-01-05 (a Monday), values cycling deterministically. */
function days(count: number, start = '2026-01-05'): { t: string; value: number }[] {
  const base = new Date(`${start}T12:00:00Z`).getTime();
  return Array.from({ length: count }, (_, i) => ({
    t: new Date(base + i * 86_400_000).toISOString().slice(0, 10),
    value: 100 + ((i * 37) % 50) + (i === 9 ? 120 : 0),
  }));
}

function series(
  count: number,
  options: Partial<Pick<SeriesShape, 'metric' | 'granularity' | 'events' | 'anomalies'>> & {
    lines?: number;
    start?: string;
  } = {},
): SeriesShape {
  const lines = options.lines ?? 1;
  return {
    kind: 'series',
    metric: options.metric ?? RESULTS,
    granularity: options.granularity ?? 'day',
    series: Array.from({ length: lines }, (_, k) => ({
      key: `s${k}`,
      label: `Series ${k + 1}`,
      points: days(count, options.start).map((point) => ({
        ...point,
        value: point.value + k * 10,
      })),
    })),
    events: options.events ?? [],
    anomalies: options.anomalies ?? [],
  };
}

const form = (id: string): AnyFormSpec => {
  const found = TIME_FORMS.find((entry) => entry.id === id);
  if (!found) throw new Error(`no form ${id}`);
  return found;
};

describe('time forms: fits', () => {
  it('multi-line needs two series', () => {
    expect(form('multi-line').fits(series(10, { lines: 2 }))).toBe(true);
    expect(form('multi-line').fits(series(10))).toBe(false);
  });
  it('area-peak needs three points', () => {
    expect(form('area-peak').fits(series(3))).toBe(true);
    expect(form('area-peak').fits(series(2))).toBe(false);
  });
  it('daily-columns needs an additive daily metric with 3..62 points', () => {
    expect(form('daily-columns').fits(series(30))).toBe(true);
    expect(form('daily-columns').fits(series(30, { metric: COST }))).toBe(false);
    expect(form('daily-columns').fits(series(70))).toBe(false);
    expect(form('daily-columns').fits(series(30, { granularity: 'week' }))).toBe(false);
  });
  it('band needs ten points', () => {
    expect(form('band').fits(series(10))).toBe(true);
    expect(form('band').fits(series(9))).toBe(false);
  });
  it('week-heat and weekday-rose need 14 daily points', () => {
    for (const id of ['week-heat', 'weekday-rose']) {
      expect(form(id).fits(series(14))).toBe(true);
      expect(form(id).fits(series(13))).toBe(false);
      expect(form(id).fits(series(20, { granularity: 'week' }))).toBe(false);
    }
  });
  it('histogram needs 14 points', () => {
    expect(form('histogram').fits(series(14))).toBe(true);
    expect(form('histogram').fits(series(13))).toBe(false);
  });
  it('events-line takes events in the window, or ten points', () => {
    const event = {
      date: '2026-01-07',
      type: 'budget_change' as const,
      label: 'Budget up',
      source: 'Optimizer',
    };
    expect(form('events-line').fits(series(5, { events: [event] }))).toBe(true);
    expect(
      form('events-line').fits(series(5, { events: [{ ...event, date: '2025-06-01' }] })),
    ).toBe(false);
    expect(form('events-line').fits(series(10))).toBe(true);
  });
  it('month-pace needs an additive daily metric with three points in the last month', () => {
    expect(form('month-pace').fits(series(30))).toBe(true);
    expect(form('month-pace').fits(series(30, { metric: COST }))).toBe(false);
    // 2026-01-29 + 4 days ends on 2026-02-01: one point in February.
    expect(form('month-pace').fits(series(4, { start: '2026-01-29' }))).toBe(false);
    expect(form('month-pace').estimate).toBe(true);
  });
});

describe('time forms: read', () => {
  it('every form says one line in es and en', () => {
    const shape = series(30, { lines: 2 });
    for (const entry of TIME_FORMS) {
      if (!entry.fits(shape)) continue;
      const es = entry.read(shape, 'es');
      const en = entry.read(shape, 'en');
      expect(es.take.length).toBeGreaterThan(0);
      expect(es.take.length).toBeLessThan(90);
      expect(en.take).not.toBe(es.take);
    }
  });
  it('daily-columns names the best day', () => {
    const shape = series(30);
    expect(form('daily-columns').read(shape, 'es').take).toContain('El mejor día fue el');
    expect(form('daily-columns').read(shape, 'en').take).toContain('The best day was');
  });
  it('band counts points outside the normal range', () => {
    const reading = form('band').read(series(30), 'es');
    expect(Number(reading.hero?.value)).toBeGreaterThan(0);
    expect(reading.take).toContain('El peor fue');
  });
  it('histogram says where the middle half sits', () => {
    expect(form('histogram').read(series(30), 'es').take).toContain('La mitad de los días');
  });
  it('month-pace projects the month close', () => {
    const reading = form('month-pace').read(series(27), 'en');
    expect(reading.hero?.caption).toBe('projected close');
    expect(reading.take).toContain('the month closes near');
  });
  it('events-line reads the payload events when present', () => {
    const event = {
      date: '2026-01-07',
      type: 'budget_change' as const,
      label: 'Budget up',
      source: 'Optimizer',
    };
    expect(form('events-line').read(series(10, { events: [event] }), 'en').take).toBe(
      'One moment marks the period.',
    );
    expect(form('events-line').read(series(12), 'es').take).toContain('Máximo el');
  });
});

describe('time forms: draw', () => {
  it('every form renders its chart', () => {
    const shape = series(30, { lines: 2 });
    for (const entry of TIME_FORMS) {
      const Chart = entry.Chart;
      const { container, unmount } = render(<Chart locale="es" shape={shape} size="L" />);
      expect(container.querySelector('[data-testid="live-form-chart"]')).not.toBeNull();
      unmount();
    }
  });
  it('daily-columns marks one best column', () => {
    const Chart = form('daily-columns').Chart;
    const { container } = render(<Chart locale="en" shape={series(30)} size="L" />);
    expect(container.querySelectorAll('[data-form-best]').length).toBe(1);
  });
  it('multi-line draws one line per series and a legend', () => {
    const Chart = form('multi-line').Chart;
    const { container } = render(<Chart locale="en" shape={series(10, { lines: 3 })} size="L" />);
    expect(container.querySelectorAll('[data-form-series]').length).toBe(3);
    expect(container.querySelector('[data-testid="live-form-legend"]')).not.toBeNull();
  });
  it('month-pace draws the projection', () => {
    const Chart = form('month-pace').Chart;
    const { container } = render(<Chart locale="en" shape={series(27)} size="L" />);
    expect(container.querySelector('[data-form-projection]')).not.toBeNull();
  });
});

describe('time forms: the reference line', () => {
  const withReference = (shape: SeriesShape, value: number): SeriesShape => ({
    ...shape,
    reference: { label: 'Target CPA', value, unit: 'currency', currency: 'USD' },
  });

  for (const [id, lines] of [
    ['multi-line', 2],
    ['area-peak', 1],
    ['daily-columns', 1],
    ['band', 1],
  ] as const) {
    it(`${id} draws the reference inside the chart and names it`, () => {
      const Chart = form(id).Chart;
      // Far above every point: the scale must reach it, or the line would sit outside the drawing.
      const shape = withReference(series(30, { lines }), 900);
      const { container } = render(<Chart locale="en" shape={shape} size="L" />);
      const reference = container.querySelector('[data-form-reference]');
      expect(reference?.getAttribute('data-form-reference')).toBe('900');
      const line = reference?.querySelector('line');
      const y = Number(line?.getAttribute('y1'));
      const height = Number(
        container.querySelector('svg')?.getAttribute('viewBox')?.split(' ')[3] ?? Number.NaN,
      );
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(height);
      expect(reference?.textContent).toContain('Target CPA');
    });
  }

  it('draws nothing without a reference, or with an unmeasured one', () => {
    const Chart = form('area-peak').Chart;
    const plain = render(<Chart locale="en" shape={series(30)} size="L" />);
    expect(plain.container.querySelector('[data-form-reference]')).toBeNull();
    cleanup();
    const unmeasured: SeriesShape = {
      ...series(30),
      reference: { label: 'Target', value: null, unit: 'count' },
    };
    const none = render(<Chart locale="en" shape={unmeasured} size="L" />);
    expect(none.container.querySelector('[data-form-reference]')).toBeNull();
  });
});

describe('time forms: anomalies and long series', () => {
  const anomaly = {
    t: '',
    value: 0,
    direction: 'up' as const,
    severity: 'high' as const,
    reason: { es: 'Muy por encima de lo usual', en: 'Far above the usual' },
    good: false,
  };

  it('rings an out-of-normal point in its verdict colour and names the reason in the readout', () => {
    for (const id of ['area-peak', 'band', 'multi-line']) {
      const shape = series(12, { lines: id === 'multi-line' ? 2 : 1 });
      const point = shape.series[0]?.points[9];
      if (!point || point.value == null) throw new Error('no point');
      const drawn = { ...shape, anomalies: [{ ...anomaly, t: point.t, value: point.value }] };
      const Chart = form(id).Chart;
      const { container } = render(<Chart locale="en" shape={drawn} size="L" />);
      const ring = container.querySelector(`[data-form-anomaly="${point.t}"]`);
      expect(ring?.getAttribute('data-anomaly-good')).toBe('false');
      expect(ring?.getAttribute('stroke')).toContain('--live-bad');
      fireEvent.focus(container.querySelector('[data-form-slot="9"]') as Element);
      expect(container.querySelector('[data-form-read="anomaly"]')?.textContent).toBe(
        'Far above the usual',
      );
      cleanup();
    }
  });

  it('reads a very long series through one slot the arrows walk, and draws it on a canvas', () => {
    const Chart = form('area-peak').Chart;
    const { container } = render(<Chart locale="en" shape={series(2500)} size="L" />);
    expect(container.querySelector('[data-form-canvas] canvas')).not.toBeNull();
    const slots = container.querySelectorAll('[data-form-slot]');
    expect(slots.length).toBe(1);
    const slot = slots[0] as Element;
    fireEvent.focus(slot);
    const first = slot.getAttribute('data-form-item');
    fireEvent.keyDown(slot, { key: 'ArrowRight' });
    expect(slot.getAttribute('data-form-item')).not.toBe(first);
    fireEvent.keyDown(slot, { key: 'End' });
    expect(slot.getAttribute('data-form-item')).toBe(series(2500).series[0]?.points[2499]?.t ?? '');
  });

  it('keeps the week calendar to about a year of days', () => {
    expect(form('week-heat').fits(series(60))).toBe(true);
    expect(form('week-heat').fits(series(800))).toBe(false);
    expect(form('weekday-rose').fits(series(800))).toBe(true);
  });
});

describe('time forms: projection (stage 6.7)', () => {
  // 21 days from 2026-01-05; the projection covers the 7 days after 2026-01-25.
  const ready: LiveProjection = {
    status: 'ready',
    method: 'damped_trend',
    horizon: 7,
    level: 0.8,
    basis: 21,
    weekly: false,
    points: days(7, '2026-01-26').map((point, i) => ({
      t: point.t,
      value: 130,
      low: 110 - i,
      high: 150 + i,
    })),
    margin: { absolute: 26, percent: 0.2 },
  };
  const skipped: LiveProjection = {
    status: 'skipped',
    reason: 'too_noisy',
    detail: { es: 'La banda sería demasiado ancha.', en: 'The band would be too wide.' },
  };
  const projected = (projection: LiveProjection): SeriesShape => ({
    ...series(21),
    projection,
  });
  const xsOf = (element: Element | null | undefined) =>
    (element?.getAttribute('points') ?? '').split(' ').map((p) => Number(p.split(',')[0]));

  afterEach(resetChartMotion);

  for (const id of ['area-peak', 'band']) {
    it(`${id} draws the band, the dashed line and its margin after the last actual day`, () => {
      const Chart = form(id).Chart;
      const { container } = render(<Chart locale="es" shape={projected(ready)} size="L" />);
      const layer = container.querySelector('[data-trend-projection]');
      expect(layer?.querySelector('[data-projection-band]')).not.toBeNull();
      const line = layer?.querySelector('[data-projection-line]');
      expect(line?.getAttribute('stroke-dasharray')).toBe('5 4');
      // Anchored on the last measured day, then the 7 projected days.
      const xs = xsOf(line);
      expect(xs).toHaveLength(8);
      const actualXs = [...container.querySelectorAll('[data-form-series] polyline')].flatMap(
        (polyline) => xsOf(polyline),
      );
      const lastActual = Math.max(...actualXs);
      expect(xs[0]).toBe(lastActual);
      for (const x of xs.slice(1)) expect(x).toBeGreaterThan(lastActual);
      expect(layer?.textContent).toContain('Proyección ±20%');
      expect(layer?.getAttribute('pointer-events')).toBe('none');
    });

    it(`${id}: a skipped projection draws nothing and says why`, () => {
      const Chart = form(id).Chart;
      const { container } = render(<Chart locale="en" shape={projected(skipped)} size="L" />);
      expect(container.querySelector('[data-trend-projection]')).toBeNull();
      const desc = container.querySelector('desc[data-projection-skipped]');
      expect(desc?.getAttribute('data-projection-skipped')).toBe('too_noisy');
      expect(desc?.textContent).toBe('The band would be too wide.');
    });
  }

  it('keeps the band and drops the words at the small size', () => {
    const Chart = form('area-peak').Chart;
    const { container } = render(<Chart locale="es" shape={projected(ready)} size="S" />);
    expect(container.querySelector('[data-projection-band]')).not.toBeNull();
    expect(container.querySelector('[data-trend-projection]')?.textContent).toBe('');
  });

  it('draws nothing for a projection of another series', () => {
    const Chart = form('area-peak').Chart;
    const other = { ...ready, series: 'elsewhere' };
    const { container } = render(<Chart locale="es" shape={projected(other)} size="L" />);
    expect(container.querySelector('[data-trend-projection]')).toBeNull();
  });

  it('fades in after the line draws on load; a refresh and reduced motion show it at once', () => {
    const Chart = form('area-peak').Chart;
    const drawOnce = () =>
      render(
        <ChartMotionKey value="module-p:area-peak">
          <Chart locale="es" shape={projected(ready)} size="L" />
        </ChartMotionKey>,
      );
    const first = drawOnce();
    const fade = first.container.querySelector('[data-form-motion="fade-after-draw"]');
    expect(fade?.querySelector('[data-trend-projection]')).not.toBeNull();
    // It waits for the line: the line draws first, the band follows.
    expect(fade?.getAttribute('opacity')).toBe('0');
    first.unmount();
    const refresh = drawOnce();
    expect(refresh.container.querySelector('[data-form-motion="fade-after-draw"]')).toBeNull();
    expect(refresh.container.querySelector('[data-trend-projection]')).not.toBeNull();
    refresh.unmount();
    resetChartMotion();

    const saved = prefersReducedMotion.current;
    const listening = hasReducedMotionListener.current;
    hasReducedMotionListener.current = true;
    prefersReducedMotion.current = true;
    try {
      const reduced = drawOnce();
      expect(reduced.container.querySelector('[data-form-motion]')).toBeNull();
      expect(reduced.container.querySelector('[data-trend-projection]')).not.toBeNull();
    } finally {
      prefersReducedMotion.current = saved;
      hasReducedMotionListener.current = listening;
    }
  });
});
