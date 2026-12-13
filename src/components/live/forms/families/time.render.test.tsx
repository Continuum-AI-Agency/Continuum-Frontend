// The time family: which series each form accepts, what it says in es and en, and that each one
// actually draws. Synthetic series only: generic labels, made-up values.

import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, fireEvent, render } from '@testing-library/react';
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
