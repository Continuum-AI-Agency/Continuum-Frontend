// The timeseries chart, actually drawn: the forms' own SVG trend (forms/trend.tsx), which needs no
// layout engine to lay its lines out. The assertions read what a person would see: one line per
// series through every measured point (a gap stays a gap), the reference line, axis labels that
// read as dates, not ISO codes, and the readout a slot shows.
//
// The renderer is drawn directly (after its payload passes the contract schema, as ArchetypeBody
// does) so this file does not depend on the executable seam the registry imports.

import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { ArchetypeDataSchemas } from '@continuum/contracts';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { moduleOf, recordedOf } from './__fixtures__';
import { TimeseriesView } from './renderers/Timeseries';
import type { ArchetypeSize } from './types';

afterEach(cleanup);

function Provider({ locale, children }: { locale: string; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}

function drawChart(
  entry: ReturnType<typeof recordedOf>[number],
  size: ArchetypeSize,
  locale = 'en',
) {
  const warnings: unknown[][] = [];
  const errors: unknown[][] = [];
  const warnSpy = spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
    warnings.push(args);
  });
  const errorSpy = spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    errors.push(args);
  });
  try {
    const view = render(
      <Provider locale={locale}>
        <TimeseriesView
          data={ArchetypeDataSchemas.timeseries.parse(
            entry.envelope.status === 'ready' ? entry.envelope.data : null,
          )}
          module={moduleOf(entry)}
          size={size}
        />
      </Provider>,
    );
    return { view, warnings, errors };
  } finally {
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  }
}

const READY = recordedOf('timeseries', 'ready');
const ISO_DATE = /\d{4}-\d{2}-\d{2}/;
const X_TICKS = '[data-trend-axis="x"] text';

type Point = { t: string; value: number | null };

/** The points a series' line passes through: every polyline vertex and every lone dot, in order. */
function lineVertices(group: Element | undefined): { x: number; y: number }[] {
  const vertices: { x: number; y: number }[] = [];
  for (const mark of group?.querySelectorAll('polyline, circle') ?? []) {
    if (mark.tagName.toLowerCase() === 'circle') {
      vertices.push({ x: Number(mark.getAttribute('cx')), y: Number(mark.getAttribute('cy')) });
      continue;
    }
    for (const pair of (mark.getAttribute('points') ?? '').trim().split(/\s+/)) {
      const [x, y] = pair.split(',').map(Number);
      vertices.push({ x: x as number, y: y as number });
    }
  }
  return vertices.sort((a, b) => a.x - b.x);
}

/** The drawing's own size, from its viewBox. */
function viewBoxOf(root: HTMLElement): { width: number; height: number } {
  const [, , width, height] = (
    root.querySelector('[data-testid="live-timeseries-chart"] svg')?.getAttribute('viewBox') ?? ''
  )
    .split(' ')
    .map(Number);
  return { width: width as number, height: height as number };
}

/** Measured points in the order the chart draws them (time order, as timeseriesRows sorts). */
function measuredInDrawOrder(points: readonly Point[], granularity: string): Point[] {
  const ordered = [...points];
  if (granularity !== 'cycle' && ordered.every((point) => !Number.isNaN(Date.parse(point.t)))) {
    ordered.sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  }
  return ordered.filter((point) => point.value != null);
}

describe('timeseries chart (measured container)', () => {
  it('has recorded ready timeseries envelopes to draw', () => {
    expect(READY.length).toBeGreaterThan(0);
  });

  for (const entry of READY) {
    const data = ArchetypeDataSchemas.timeseries.parse(
      entry.envelope.status === 'ready' ? entry.envelope.data : null,
    );
    const anyMeasured = data.series.some((line) => line.points.some((p) => p.value != null));

    if (!anyMeasured) {
      // A recorded read whose every point is unmeasured: no line, no axis drawn at zero.
      it(`${entry.type} (no measured point) says so instead of drawing a zero line`, () => {
        for (const size of ['S', 'M', 'L', 'XL'] as const) {
          const { view, warnings, errors } = drawChart(entry, size);
          expect(errors).toEqual([]);
          expect(warnings).toEqual([]);
          expect(view.container.querySelector('[data-testid="live-trend-plot"]')).toBeNull();
          expect(view.container.querySelector('[data-not-measured]')).not.toBeNull();
          cleanup();
        }
      });
      continue;
    }

    for (const size of ['M', 'L', 'XL'] as const) {
      it(`${entry.type} draws every measured point of every series at ${size}`, () => {
        const { view, warnings, errors } = drawChart(entry, size);
        expect(errors).toEqual([]);
        expect(warnings).toEqual([]);

        const plot = view.container.querySelector('[data-testid="live-trend-plot"]');
        expect(plot).not.toBeNull();
        const { width: CHART_WIDTH, height: CHART_HEIGHT } = viewBoxOf(view.container);
        expect(CHART_WIDTH).toBeGreaterThan(0);

        const curves = [...view.container.querySelectorAll('[data-form-series]')];
        expect(curves.length).toBe(data.series.length);
        data.series.forEach((line, index) => {
          const points = measuredInDrawOrder(line.points, data.granularity);
          const vertices = lineVertices(curves[index]);
          expect(vertices.length).toBe(points.length);
          for (const vertex of vertices) {
            expect(vertex.x).toBeGreaterThanOrEqual(0);
            expect(vertex.x).toBeLessThanOrEqual(CHART_WIDTH);
            expect(vertex.y).toBeGreaterThanOrEqual(0);
            expect(vertex.y).toBeLessThanOrEqual(CHART_HEIGHT);
          }
          // Left to right in draw order, and a larger figure sits higher (smaller y).
          for (let i = 1; i < vertices.length; i += 1) {
            expect((vertices[i] as { x: number }).x).toBeGreaterThan(
              (vertices[i - 1] as { x: number }).x,
            );
          }
          for (let i = 0; i < points.length; i += 1) {
            for (let j = 0; j < points.length; j += 1) {
              const a = points[i]?.value as number;
              const b = points[j]?.value as number;
              const ya = (vertices[i] as { y: number }).y;
              const yb = (vertices[j] as { y: number }).y;
              if (a > b) expect(ya).toBeLessThan(yb);
              if (a === b) expect(Math.abs(ya - yb)).toBeLessThan(0.001);
            }
          }
        });

        if (data.reference?.value != null) {
          expect(view.container.querySelector('[data-reference]')).not.toBeNull();
        }
      });
    }

    it(`${entry.type} labels its time axis with dates, not ISO codes (en and es)`, () => {
      for (const locale of ['en', 'es']) {
        const { view } = drawChart(entry, 'XL', locale);
        const ticks = [...view.container.querySelectorAll(X_TICKS)].map(
          (tick) => tick.textContent ?? '',
        );
        expect(ticks.length).toBeGreaterThan(0);
        for (const tick of ticks) {
          expect(tick.trim()).not.toBe('');
          expect(ISO_DATE.test(tick)).toBe(false);
        }
        cleanup();
      }
    });

    it(`${entry.type} hides its axes at S and still draws its line`, () => {
      const { view } = drawChart(entry, 'S');
      expect(view.container.querySelectorAll('[data-form-series]').length).toBe(data.series.length);
      expect(view.container.querySelector(X_TICKS)).toBeNull();
    });

    it(`${entry.type} reads an instant: the arrows walk one tab stop, the readout names it`, () => {
      const { view } = drawChart(entry, 'L');
      const slots = view.container.querySelectorAll<SVGElement>('[data-form-slot]');
      expect(slots.length).toBeGreaterThan(1);
      expect([...slots].filter((slot) => slot.getAttribute('tabindex') === '0').length).toBe(1);
      fireEvent.focus(slots[0] as SVGElement);
      expect(view.container.querySelector('[data-testid="live-form-day"]')).not.toBeNull();
    });
  }
});

describe('timeseries chart: out-of-normal points', () => {
  it('rings each anomaly at its point, coloured by verdict, its reason in the readout', () => {
    const points = Array.from({ length: 10 }, (_, index) => ({
      t: `2026-03-${String(index + 1).padStart(2, '0')}`,
      value: index === 6 ? 90 : 20 + index,
    }));
    const data = ArchetypeDataSchemas.timeseries.parse({
      unit: 'count',
      granularity: 'day',
      series: [{ key: 'results', label: 'Results', points }],
      anomalies: [
        {
          t: '2026-03-07',
          value: 90,
          direction: 'up',
          severity: 'high',
          reason: { es: 'Muy por encima de lo usual', en: 'Far above the usual' },
          good: true,
        },
      ],
    });
    const entry = READY[0];
    if (!entry) throw new Error('no recorded trend');
    const view = render(
      <Provider locale="en">
        <TimeseriesView data={data} module={moduleOf(entry)} size="L" />
      </Provider>,
    );
    const ring = view.container.querySelector('[data-form-anomaly="2026-03-07"]');
    expect(ring?.getAttribute('data-anomaly-good')).toBe('true');
    fireEvent.focus(view.container.querySelector('[data-form-slot="6"]') as Element);
    expect(view.container.querySelector('[data-form-read="anomaly"]')?.textContent).toBe(
      'Far above the usual',
    );
  });
});

describe('timeseries chart: projection (stage 6.7)', () => {
  const points = Array.from({ length: 21 }, (_, i) => ({
    t: `2026-03-${String(i + 1).padStart(2, '0')}`,
    value: 40 + (i % 5),
  }));
  const ahead = Array.from({ length: 7 }, (_, i) => ({
    t: `2026-03-${String(i + 22).padStart(2, '0')}`,
    value: 43,
    low: 38 - i * 0.3,
    high: 48 + i * 0.3,
  }));

  function drawWith(projection: unknown, locale = 'es') {
    const data = ArchetypeDataSchemas.timeseries.parse({
      unit: 'count',
      granularity: 'day',
      series: [{ key: 'results', label: 'Results', points }],
      projection,
    });
    const entry = READY[0];
    if (!entry) throw new Error('no recorded trend');
    return render(
      <Provider locale={locale}>
        <TimeseriesView data={data} module={moduleOf(entry)} size="L" />
      </Provider>,
    ).container;
  }

  it('draws the week ahead after the last actual day, labelled with its margin', () => {
    const container = drawWith({
      status: 'ready',
      method: 'damped_trend',
      horizon: 7,
      level: 0.8,
      basis: 21,
      weekly: false,
      points: ahead,
      margin: { absolute: 5.1, percent: 0.12 },
    });
    const layer = container.querySelector('[data-trend-projection]');
    expect(layer?.querySelector('[data-projection-band]')).not.toBeNull();
    expect(layer?.querySelector('[data-projection-line]')?.getAttribute('stroke-dasharray')).toBe(
      '5 4',
    );
    expect(layer?.textContent).toContain('Proyección ±12%');
    // The x axis now ends on the last projected day.
    const ticks = [...container.querySelectorAll(X_TICKS)].map((tick) => tick.textContent);
    expect(ticks[ticks.length - 1]).toMatch(/28/);
  });

  it('a skipped projection draws nothing and says why in the chart description', () => {
    const container = drawWith(
      {
        status: 'skipped',
        reason: 'short_history',
        detail: { es: 'Solo 12 días medidos.', en: 'Only 12 measured days.' },
      },
      'en',
    );
    expect(container.querySelector('[data-trend-projection]')).toBeNull();
    expect(container.querySelector('[data-testid="live-trend-plot"] desc')?.textContent).toBe(
      'Only 12 measured days.',
    );
  });
});
