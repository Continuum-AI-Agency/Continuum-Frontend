// The timeseries chart, actually drawn. happy-dom has no layout engine, so recharts'
// ResponsiveContainer measures 0×0 and draws no line at all — a test that only renders the
// archetype proves the wrapper, never the chart. Here the chart container reports a real size
// (the same 480×160 a module body gets on the Live canvas), so recharts lays the lines out and
// the assertions read what a person would see: one curve per series, a path through every
// measured point, the reference line, and axis ticks that read as dates, not ISO codes.
//
// The renderer is drawn directly (after its payload passes the contract schema, as ArchetypeBody
// does) so this file does not depend on the executable seam the registry imports.
//
// The size is reported only for the recharts container element, and only while this file runs
// (__fixtures__/measuredChart.ts); text measurement and every other element keep happy-dom's
// defaults.

import { afterAll, afterEach, beforeAll, describe, expect, it, spyOn } from 'bun:test';
import { ArchetypeDataSchemas } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { moduleOf, recordedOf } from './__fixtures__';
import { MEASURED_CHART, measureChartContainers } from './__fixtures__/measuredChart';
import { TimeseriesView } from './renderers/Timeseries';
import type { ArchetypeSize } from './types';

const CHART_WIDTH = MEASURED_CHART.width;
const CHART_HEIGHT = MEASURED_CHART.height;

let restoreMeasure: (() => void) | null = null;
beforeAll(() => {
  restoreMeasure = measureChartContainers();
});
afterAll(() => restoreMeasure?.());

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
const X_TICKS = '.recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value';

type Point = { t: string; value: number | null };

/** The points a path passes through: each M/L target and each cubic segment's end point. */
function curveVertices(d: string): { x: number; y: number }[] {
  const vertices: { x: number; y: number }[] = [];
  for (const [, command, args] of d.matchAll(/([MLC])([^MLCZ]*)/g)) {
    const numbers = (args.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? []).map(Number);
    const stride = command === 'C' ? 6 : 2;
    for (let index = 0; index + stride <= numbers.length; index += stride) {
      vertices.push({
        x: numbers[index + stride - 2] as number,
        y: numbers[index + stride - 1] as number,
      });
    }
  }
  return vertices;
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
          expect(view.container.querySelector('svg.recharts-surface')).toBeNull();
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
        const sizeWarnings = warnings.filter((args) =>
          String(args[0]).includes('of chart should be greater than 0'),
        );
        expect(sizeWarnings).toEqual([]);

        const surface = view.container.querySelector('svg.recharts-surface');
        expect(surface).not.toBeNull();
        expect(surface?.getAttribute('width')).toBe(String(CHART_WIDTH));

        const curves = [...view.container.querySelectorAll('path.recharts-line-curve')];
        expect(curves.length).toBe(data.series.length);
        data.series.forEach((line, index) => {
          const points = measuredInDrawOrder(line.points, data.granularity);
          const vertices = curveVertices(curves[index]?.getAttribute('d') ?? '');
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
          expect(view.container.querySelector('.recharts-reference-line')).not.toBeNull();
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
      expect(view.container.querySelectorAll('path.recharts-line-curve').length).toBe(
        data.series.length,
      );
      expect(view.container.querySelector(X_TICKS)).toBeNull();
    });
  }
});
