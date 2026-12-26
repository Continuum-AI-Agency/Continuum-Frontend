// Live chart cost on a dense canvas (speed lever 12, Frontend part): is chart work heavy enough to
// move off the main thread (a Comlink worker) or onto uPlot? Measured, in happy-dom (React's work
// and the chart's JS; no browser layout or paint), on the invented 50-module canvas the speed
// budget uses (live-perf/perfCanvas.ts) and on two synthetic dense series:
//
//   transform   timeseriesRows: the data reshaping a worker could take (pure JS, no React)
//   render      TimeseriesView mounted: React + the SVG TrendPlot, transform included
//
// Each figure is the median of RUNS timed passes after a warm-up pass. Prints a table; asserts only
// that every chart drew, so it never fails on a slow machine.
//
//   bun --no-env-file test ./scripts/live/chart-cost.bench.tsx

import { describe, expect, it } from 'bun:test';
import { ArchetypeDataSchemas, type LiveModule, type TimeseriesData } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { perfNow } from '../../src/app/[locale]/(dev)/live-perf/perfCanvas';
import {
  timeseriesRows,
  TimeseriesView,
} from '../../src/components/live/archetypes/renderers/Timeseries';

const RUNS = 15;
const TRANSFORM_REPEAT = 50;

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

type Chart = { module: LiveModule; data: TimeseriesData };

function chartsOf(modules: readonly LiveModule[]): Chart[] {
  return modules.flatMap((module) => {
    if (module.archetype !== 'timeseries' || module.envelope.status !== 'ready') return [];
    const parsed = ArchetypeDataSchemas.timeseries.safeParse(module.envelope.data);
    return parsed.success ? [{ module, data: parsed.data }] : [];
  });
}

/** Three daily series of `days` points each: invented values, a gap every 17th day. */
function denseChart(template: Chart, days: number): Chart {
  const start = Date.UTC(2024, 0, 1);
  const series = [0, 1, 2].map((index) => ({
    key: `s${index}`,
    label: `Series ${index + 1}`,
    points: Array.from({ length: days }, (_, day) => ({
      t: new Date(start + day * 86_400_000).toISOString().slice(0, 10),
      value: day % 17 === 0 ? null : 100 + index * 40 + Math.sin(day / 9) * 30,
    })),
  }));
  return {
    module: { ...template.module, id: `00000000-0000-4000-8000-${String(days).padStart(12, '0')}` },
    data: { ...template.data, granularity: 'day', series, eventMarks: undefined },
  };
}

function timeTransform(charts: readonly Chart[]): number {
  const passes: number[] = [];
  for (let run = 0; run <= RUNS; run += 1) {
    const started = performance.now();
    for (let repeat = 0; repeat < TRANSFORM_REPEAT; repeat += 1) {
      for (const chart of charts) timeseriesRows(chart.data);
    }
    if (run > 0) passes.push((performance.now() - started) / TRANSFORM_REPEAT);
  }
  return median(passes);
}

function timeRender(charts: readonly Chart[]): number {
  const passes: number[] = [];
  for (let run = 0; run <= RUNS; run += 1) {
    const started = performance.now();
    const view = render(
      <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
        {charts.map((chart) => (
          <TimeseriesView key={chart.module.id} data={chart.data} module={chart.module} size="L" />
        ))}
      </NextIntlClientProvider>,
    );
    const elapsed = performance.now() - started;
    expect(view.container.querySelectorAll('svg').length).toBeGreaterThanOrEqual(charts.length);
    cleanup();
    if (run > 0) passes.push(elapsed);
  }
  return median(passes);
}

describe('chart cost on a dense canvas', () => {
  it('measures the transform and the render', () => {
    const canvas = perfNow();
    const charts = chartsOf(canvas.modules);
    expect(charts.length).toBeGreaterThan(0);
    const template = charts[0] as Chart;
    const cases: [string, Chart[]][] = [
      [`dense canvas: ${charts.length} timeseries of ${canvas.modules.length} modules`, charts],
      ['one chart, 3 series x 365 days', [denseChart(template, 365)]],
      ['one chart, 3 series x 1,500 days', [denseChart(template, 1_500)]],
    ];
    const rows = cases.map(([label, set]) => {
      const points = set.reduce(
        (sum, chart) => sum + chart.data.series.reduce((n, s) => n + s.points.length, 0),
        0,
      );
      const transform = timeTransform(set);
      const total = timeRender(set);
      return { label, points, transform, total };
    });
    console.info(
      `\n| case | points | transform ms (median of ${RUNS}) | render ms incl. transform (median of ${RUNS}) | transform share |\n|---|---|---|---|---|`,
    );
    for (const row of rows) {
      console.info(
        `| ${row.label} | ${row.points} | ${row.transform.toFixed(3)} | ${row.total.toFixed(1)} | ${((row.transform / row.total) * 100).toFixed(1)}% |`,
      );
    }
  }, 120_000);
});
