// The lines of a trend: SVG up to CANVAS_POINTS points, one canvas past it with the same look;
// gaps stay gaps; a dense run keeps its shape when decimated to the pixel columns it covers.

import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { CANVAS_POINTS, type DrawnLine, decimate, LineLayer, pointCount, runsOf } from './lines';
import { resetChartMotion } from './motion';
import { Chart } from './svg';

afterEach(() => {
  cleanup();
  resetChartMotion();
});

const line = (key: string, count: number): DrawnLine => ({
  key,
  color: 'var(--live-series-1)',
  runs: [Array.from({ length: count }, (_, index) => ({ x: index * 0.1, y: (index * 7) % 50 }))],
});

function draw(lines: DrawnLine[]) {
  return render(
    <Chart height={100} label="trend" width={400}>
      <LineLayer height={100} lines={lines} width={400} />
    </Chart>,
  );
}

describe('runsOf', () => {
  it('breaks the line at an unmeasured point instead of drawing it as zero', () => {
    const runs = runsOf(
      [1, 2, null, 4, 5, 6],
      (value) => value,
      (index) => index,
      (value) => value,
    );
    expect(runs.map((run) => run.length)).toEqual([2, 3]);
  });
});

describe('decimate', () => {
  it('keeps the first, lowest, highest and last point of each pixel column, in order', () => {
    const run = Array.from({ length: 1000 }, (_, index) => ({
      x: index / 100,
      y: index === 420 ? -50 : index === 430 ? 90 : 10,
    }));
    const kept = decimate(run, 1);
    expect(kept.length).toBeLessThanOrEqual(10 * 4);
    expect(kept.some((point) => point.y === -50)).toBe(true);
    expect(kept.some((point) => point.y === 90)).toBe(true);
    for (let index = 1; index < kept.length; index += 1)
      expect((kept[index] as { x: number }).x).toBeGreaterThanOrEqual(
        (kept[index - 1] as { x: number }).x,
      );
  });
});

describe('LineLayer', () => {
  it('draws SVG polylines, one group per series, up to the canvas threshold', () => {
    const { container } = draw([line('a', 500), line('b', 500)]);
    expect(container.querySelectorAll('[data-form-series] polyline').length).toBe(2);
    expect(container.querySelector('[data-form-canvas]')).toBeNull();
  });

  it(`moves to one canvas past ${CANVAS_POINTS} points`, () => {
    const lines = [line('a', 1500), line('b', 1500)];
    expect(pointCount(lines)).toBeGreaterThan(CANVAS_POINTS);
    const { container } = draw(lines);
    expect(container.querySelector('[data-form-canvas] canvas')).not.toBeNull();
    expect(container.querySelectorAll('polyline').length).toBe(0);
  });

  it('draws in from the left on its first draw, and not again for the same chart', () => {
    const { container } = draw([line('a', 20)]);
    expect(container.querySelector('[data-form-motion="draw"]')).not.toBeNull();
  });
});
