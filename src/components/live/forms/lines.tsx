'use client';

// The lines of a trend, drawn once for every chart that has them (the time forms, the timeseries
// data view, a scenario, a compare pair). Up to CANVAS_POINTS points they are SVG polylines that
// draw in from the left; past it the same lines go to one <canvas> under the SVG's own coordinates
// (a foreignObject the viewBox scales like any mark), decimated to a min and a max per pixel column
// the way uPlot does, so a 20,000-point series costs about as much as its width in pixels. The
// look is the same either way: colour, width, dash, area fill and the lit/dimmed series.

import { useLayoutEffect, useRef } from 'react';
import { DrawIn, useHotSeries } from './motion';
import { n1 } from './svg';

/** Past this many points across a chart's lines, the lines are drawn on a canvas. */
export const CANVAS_POINTS = 2000;

export type XY = { x: number; y: number };

export type DrawnLine = {
  key: string;
  color: string;
  /** Runs of measured points; a gap (an unmeasured point) ends a run. */
  runs: XY[][];
  width?: number;
  dash?: readonly number[];
  /** Fill down to this row under the line (an area). */
  fillTo?: number;
  fillOpacity?: number;
  /** A dot on the last point (where the line ends today). */
  end?: boolean;
};

/** A series as runs of drawn points: an unmeasured point (null) breaks the line. */
export function runsOf<T>(
  points: readonly T[],
  read: (point: T) => number | null | undefined,
  x: (index: number) => number,
  y: (value: number) => number,
): XY[][] {
  const runs: XY[][] = [];
  let run: XY[] = [];
  points.forEach((point, index) => {
    const value = read(point);
    if (value == null || !Number.isFinite(value)) {
      if (run.length) runs.push(run);
      run = [];
      return;
    }
    run.push({ x: x(index), y: y(value) });
  });
  if (run.length) runs.push(run);
  return runs;
}

/** Measured points joined across gaps (a form that draws the shape of the measured values). */
export function joinedRuns(runs: XY[][]): XY[][] {
  const all = runs.flat();
  return all.length ? [all] : [];
}

export function pointCount(lines: readonly DrawnLine[]): number {
  return lines.reduce((sum, line) => sum + line.runs.reduce((n, run) => n + run.length, 0), 0);
}

/**
 * A run reduced to at most four points per pixel column (first, lowest, highest, last), in order:
 * the drawn line is pixel-identical to the full one, as uPlot draws dense series.
 */
export function decimate(run: readonly XY[], pxPerUnit: number): XY[] {
  if (run.length <= 4) return [...run];
  const out: XY[] = [];
  let column = Number.NaN;
  let bucket: XY[] = [];
  const flush = () => {
    if (!bucket.length) return;
    const first = bucket[0] as XY;
    const last = bucket[bucket.length - 1] as XY;
    let low = first;
    let high = first;
    for (const point of bucket) {
      if (point.y < low.y) low = point;
      if (point.y > high.y) high = point;
    }
    const kept = [first, low, high, last].filter(
      (point, index, list) => list.indexOf(point) === index,
    );
    kept.sort((a, b) => bucket.indexOf(a) - bucket.indexOf(b));
    out.push(...kept);
    bucket = [];
  };
  for (const point of run) {
    const at = Math.floor(point.x * pxPerUnit);
    if (at !== column) {
      flush();
      column = at;
    }
    bucket.push(point);
  }
  flush();
  return out;
}

const pointsOf = (run: readonly XY[]) =>
  run.map((point) => `${n1(point.x)},${n1(point.y)}`).join(' ');

/** The lines of a chart, as SVG or (past CANVAS_POINTS) as one canvas. */
export function LineLayer({
  lines,
  width,
  height,
}: {
  lines: readonly DrawnLine[];
  width: number;
  height: number;
}) {
  const { hot } = useHotSeries();
  if (pointCount(lines) > CANVAS_POINTS) {
    return <CanvasLines height={height} hot={hot} lines={lines} width={width} />;
  }
  return (
    <DrawIn>
      {lines.map((line) => (
        <g data-form-series={line.key} data-hot={hot === line.key ? '' : undefined} key={line.key}>
          {line.fillTo !== undefined
            ? line.runs.map((run) => {
                const first = run[0];
                const last = run[run.length - 1];
                if (!first || !last || run.length < 2) return null;
                return (
                  <polygon
                    fill={line.color}
                    fillOpacity={line.fillOpacity ?? 0.14}
                    key={`fill:${first.x}`}
                    points={`${n1(first.x)},${n1(line.fillTo as number)} ${pointsOf(run)} ${n1(last.x)},${n1(line.fillTo as number)}`}
                  />
                );
              })
            : null}
          {line.runs.map((run) =>
            run.length === 1 ? (
              <circle
                cx={n1((run[0] as XY).x)}
                cy={n1((run[0] as XY).y)}
                fill={line.color}
                key={`dot:${(run[0] as XY).x}`}
                r={(line.width ?? 2) * 0.9}
              />
            ) : (
              <polyline
                fill="none"
                key={`run:${(run[0] as XY).x}`}
                points={pointsOf(run)}
                stroke={line.color}
                strokeDasharray={line.dash?.join(' ')}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={line.width ?? 2}
              />
            ),
          )}
          {line.end ? <EndDot line={line} /> : null}
        </g>
      ))}
    </DrawIn>
  );
}

function EndDot({ line }: { line: DrawnLine }) {
  const run = line.runs[line.runs.length - 1];
  const last = run?.[run.length - 1];
  return last ? <circle cx={n1(last.x)} cy={n1(last.y)} fill={line.color} r={3.5} /> : null;
}

/** A CSS colour (a token, a color-mix) as the canvas can paint it. */
function resolveColor(probe: HTMLElement, css: string): string {
  probe.style.color = css;
  const resolved = getComputedStyle(probe).color;
  probe.style.color = '';
  return resolved || css;
}

function CanvasLines({
  lines,
  width,
  height,
  hot,
}: {
  lines: readonly DrawnLine[];
  width: number;
  height: number;
  hot: string | null;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext?.('2d');
    if (!canvas || !context) return;
    const draw = () => {
      const ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
      const cssWidth = canvas.clientWidth || width;
      const cssHeight = canvas.clientHeight || height;
      canvas.width = Math.max(1, Math.round(cssWidth * ratio));
      canvas.height = Math.max(1, Math.round(cssHeight * ratio));
      const scale = (cssWidth / width) * ratio;
      context.setTransform(scale, 0, 0, (cssHeight / height) * ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      for (const line of lines) {
        const color = resolveColor(canvas, line.color);
        const runs = line.runs.map((run) => decimate(run, scale));
        context.globalAlpha = hot !== null && hot !== line.key ? 0.25 : 1;
        if (line.fillTo !== undefined) {
          context.fillStyle = color;
          const alpha = context.globalAlpha;
          context.globalAlpha = alpha * (line.fillOpacity ?? 0.14);
          for (const run of runs) {
            const first = run[0];
            const last = run[run.length - 1];
            if (!first || !last || run.length < 2) continue;
            context.beginPath();
            context.moveTo(first.x, line.fillTo);
            for (const point of run) context.lineTo(point.x, point.y);
            context.lineTo(last.x, line.fillTo);
            context.closePath();
            context.fill();
          }
          context.globalAlpha = alpha;
        }
        context.strokeStyle = color;
        context.lineWidth = line.width ?? 2;
        context.lineJoin = 'round';
        context.lineCap = 'round';
        context.setLineDash(line.dash ? [...line.dash] : []);
        for (const run of runs) {
          context.beginPath();
          for (const [index, point] of run.entries()) {
            if (index === 0) context.moveTo(point.x, point.y);
            else context.lineTo(point.x, point.y);
          }
          context.stroke();
        }
        const lastRun = runs[runs.length - 1];
        const last = lastRun?.[lastRun.length - 1];
        if (line.end && last) {
          context.beginPath();
          context.arc(last.x, last.y, 3.5, 0, Math.PI * 2);
          context.fillStyle = color;
          context.fill();
        }
      }
      context.globalAlpha = 1;
    };
    draw();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [lines, width, height, hot]);
  return (
    <DrawIn>
      <foreignObject data-form-canvas="" height={height} width={width} x={0} y={0}>
        <canvas ref={ref} style={{ display: 'block', width: '100%', height: '100%' }} />
      </foreignObject>
    </DrawIn>
  );
}
