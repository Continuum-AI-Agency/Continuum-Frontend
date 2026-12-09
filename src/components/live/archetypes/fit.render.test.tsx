// The demo's pieces, in the renderers: on the fitted Live canvas a module's content grows with the
// cell it was given instead of leaving it empty, and a narrow cell never clips a table column.
// Drawn from the envelopes recorded in __fixtures__/recorded.json (no figure is written here).
// Bun resolves a CSS module to no class names, so the fit classes are given readable names here
// (the only stand-in); the rules themselves are read from the stylesheet.
//
//   - figures, the hero number, charts and the donut carry the fit classes, whose rules live only
//     inside `@container piece` (so a flowing canvas, the gallery or a shared page keep their size);
//   - a KPI strip's figure cell is its own container, so a figure grows with its cell, not the row,
//     and in a tall piece the strip spreads over the height in balanced rows;
//   - a table's header and cells at one position hide together as the table narrows, the first two
//     always stay, and headers wrap instead of pushing the last column out of the card.

import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentType, ReactNode } from 'react';
import { moduleOf, recordedOf } from './__fixtures__';
import { measureChartContainers } from './__fixtures__/measuredChart';
import type { ArchetypeBodyProps } from './ArchetypeBody';
import type { fitClass as FitClass } from './fit';
import type { kpiFitColumns as KpiFitColumns } from './renderers/KpiStrip';
import type {
  tableColumnFit as TableColumnFit,
  tableColumnFitWith as TableColumnFitWith,
} from './renderers/Table';

const fitClass: typeof FitClass = {
  figure: 'fit-figure',
  hero: 'fit-hero',
  chart: 'fit-chart',
  donut: 'fit-donut',
  strip: 'fit-strip',
};
mock.module('./fit', () => ({ fitClass }));

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

let ArchetypeBody: ComponentType<ArchetypeBodyProps>;
let tableColumnFit: typeof TableColumnFit;
let tableColumnFitWith: typeof TableColumnFitWith;
let kpiFitColumns: typeof KpiFitColumns;
let restoreMeasure: (() => void) | null = null;
beforeAll(async () => {
  restoreMeasure = measureChartContainers();
  ({ ArchetypeBody } = await import('./ArchetypeBody'));
  ({ tableColumnFit, tableColumnFitWith } = await import('./renderers/Table'));
  ({ kpiFitColumns } = await import('./renderers/KpiStrip'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);
afterAll(() => restoreMeasure?.());

function Provider({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}

const ready = (archetype: Parameters<typeof recordedOf>[0]) => {
  const entries = recordedOf(archetype, 'ready');
  if (entries.length === 0) throw new Error(`no recorded ready ${archetype}`);
  return entries;
};

describe('fit classes', () => {
  it('have their rules only inside a fitted piece', () => {
    const css = readFileSync(join(import.meta.dir, 'archetypes.module.css'), 'utf8');
    const piece = css.indexOf('@container piece');
    expect(piece).toBeGreaterThan(-1);
    for (const rule of ['.fitFigure', '.fitHero', '.fitChart', '.fitDonut', '.fitStrip']) {
      expect(css.indexOf(rule)).toBeGreaterThan(piece);
    }
  });

  it('a KPI strip draws every figure in its own container, sized to the piece', () => {
    for (const entry of ready('kpi_strip')) {
      const { container } = render(
        <Provider>
          <ArchetypeBody view="data" module={moduleOf(entry)} size="L" />
        </Provider>,
      );
      const values = container.querySelectorAll(`.${fitClass.figure}`);
      const cells = container.querySelectorAll('dl > div');
      expect(values.length).toBe(cells.length);
      for (const cell of cells) expect(cell.className).toContain('@container/kpi');
      const strip = container.querySelector('dl');
      expect(strip?.className).toContain(fitClass.strip);
      expect(strip?.style.getPropertyValue('--kpi-fit-columns')).toBe(
        String(kpiFitColumns(cells.length)),
      );
      cleanup();
    }
  });

  it('a KPI strip in a tall piece spreads over its height in balanced rows', () => {
    const css = readFileSync(join(import.meta.dir, 'archetypes.module.css'), 'utf8');
    const strip = css.slice(css.indexOf('.fitStrip'));
    expect(strip).toMatch(/min-height: clamp\(0px, calc\(100cqh - [0-9.]+rem\)/);
    expect(strip).toContain('align-content: space-evenly');
    // The wrapped columns apply only to a wide piece that is not a short band.
    expect(css).toMatch(
      /@container piece \(min-width: [0-9.]+rem\) and \(max-aspect-ratio: 3 \/ 1\)/,
    );
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(kpiFitColumns)).toEqual([1, 2, 3, 2, 3, 3, 4, 4]);
  });

  it('the hero number, the charts and the donut grow with the piece', () => {
    const drawn = (archetype: Parameters<typeof recordedOf>[0], className: string) =>
      ready(archetype).some((entry) => {
        const { container } = render(
          <Provider>
            <ArchetypeBody view="data" module={moduleOf(entry)} size="L" />
          </Provider>,
        );
        const found = container.querySelector(`.${className}`) !== null;
        cleanup();
        return found;
      });
    expect(drawn('metric_hero', fitClass.hero)).toBe(true);
    expect(drawn('timeseries', fitClass.chart)).toBe(true);
    expect(drawn('breakdown', fitClass.donut)).toBe(true);
  });
});

describe('a table in a narrow cell', () => {
  it('keeps the first two columns, then lets the trailing ones step out as it narrows', () => {
    expect(tableColumnFit(0)).toBeUndefined();
    expect(tableColumnFit(1)).toBeUndefined();
    const steps = [2, 3, 4, 5, 9].map((index) => tableColumnFit(index));
    for (const step of steps)
      expect(step).toMatch(/^@max-(?:[0-9a-z]+|\[[0-9.]+rem\])\/archetype:hidden$/);
    // Each step is a wider breakpoint than the last, and every column past the fifth shares one.
    expect(new Set(steps.slice(0, 4)).size).toBe(4);
    expect(tableColumnFit(9)).toBe(tableColumnFit(5));
  });

  it('a table that ends with an action lets its trailing columns step out one breakpoint sooner', () => {
    expect(tableColumnFitWith(1, true)).toBeUndefined();
    expect(tableColumnFitWith(2, true)).toBe(tableColumnFit(3));
    expect(tableColumnFitWith(3, true)).toBe(tableColumnFit(4));
    expect(tableColumnFitWith(2, false)).toBe(tableColumnFit(2));
  });

  it('hides a header and its cells together, and wraps headers instead of clipping', () => {
    for (const entry of ready('table')) {
      const { container } = render(
        <Provider>
          <ArchetypeBody view="data" module={moduleOf(entry)} size="M" />
        </Provider>,
      );
      const headers = [...container.querySelectorAll('th[data-column-index]')];
      expect(headers.length).toBeGreaterThan(0);
      const rows = (moduleOf(entry).envelope as { data?: { rows?: { action?: unknown }[] } }).data
        ?.rows;
      const hasActions = Boolean(rows?.some((row) => row.action));
      for (const header of headers) {
        const index = Number(header.getAttribute('data-column-index'));
        const step = tableColumnFitWith(index, hasActions);
        expect(header.className).toContain('whitespace-normal');
        expect(header.className.includes(step ?? '@max-')).toBe(step !== undefined);
        for (const cell of container.querySelectorAll(`td[data-column-index="${index}"]`)) {
          expect(cell.className.includes(step ?? '@max-')).toBe(step !== undefined);
        }
      }
      cleanup();
    }
  });
});
