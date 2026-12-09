// happy-dom has no layout engine, so recharts' ResponsiveContainer measures 0×0, warns, and draws
// no line at all. A test that wants the chart actually laid out reports a real size for the
// recharts container element only — the size a module body gets on the Live canvas — while every
// other element (text measurement included) keeps happy-dom's defaults. Install in beforeAll,
// restore in afterAll: tests share one process.

import { spyOn } from 'bun:test';

export const MEASURED_CHART = { width: 480, height: 160 } as const;

export function measureChartContainers(): () => void {
  const original = HTMLElement.prototype.getBoundingClientRect;
  const spy = spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function measure(this: HTMLElement): DOMRect {
      if (!this.classList.contains('recharts-responsive-container')) return original.call(this);
      const { width, height } = MEASURED_CHART;
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: width,
        bottom: height,
        width,
        height,
        toJSON: () => ({ width, height }),
      };
    },
  );
  return () => spy.mockRestore();
}
