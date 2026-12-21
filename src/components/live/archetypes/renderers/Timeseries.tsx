'use client';

// timeseries — one or more series over time on one axis (never two scales), with an optional
// reference line (target CPA, daily budget) and the window's headline figure above. A gap in the
// data stays a gap: an unmeasured point is never drawn as zero. Two or more series get a legend
// that also names each series' last value; every chart carries a table view for screen readers.
// V2: the optional event_marks overlay draws dated events as thin vertical marks (the readout of
// an instant names them) and thresholds as dashed lines, and lists both under the chart. Stage 6:
// out-of-normal points (`anomalies`) wear a ring, their reason in the readout. The chart is the
// forms' own TrendPlot (forms/trend.tsx): SVG, or canvas past 2,000 points. Stage 6.7: a single
// daily series may carry the week ahead (`projection`), drawn after the last actual day.

import type { LiveFigure, TimeseriesData } from '@continuum/contracts';
import { useMemo, useRef } from 'react';
import { timeseriesInstantElements } from '@/components/live/ask/elements';
import { SelectableMark } from '@/components/live/ask/Selectable';
import { cn } from '@/lib/utils';
import { ChartMotionKey } from '../../forms/motion';
import { useFormPointing } from '../../forms/pointing';
import { metricOf, type SeriesShape } from '../../forms/shape';
import { FittedSlot } from '../../forms/slot';
import { TrendPlot } from '../../forms/trend';
import { LiveEmpty } from '../../states/LiveStates';
import { type ArchetypeLocale, useArchetypeCopy, useArchetypeLocale } from '../copy';
import { fitClass } from '../fit';
import { formatInUnit, formatTick } from '../format';
import {
  ArchetypeRoot,
  DeltaChip,
  FigureValue,
  figureValueClass,
  seriesColor,
} from '../primitives';
import { type ArchetypeViewProps, ROWS_BY_SIZE } from '../types';
import { EventMarksList, eventStroke, snapEventsToInstants, thresholdsInUnit } from './EventMarks';

type ChartRow = { t: string } & Record<string, number | string | null>;

/** One row per instant, one column per series; an instant a series did not measure is null. */
export function timeseriesRows(data: TimeseriesData): ChartRow[] {
  const order: string[] = [];
  const rows = new Map<string, ChartRow>();
  data.series.forEach((series, index) => {
    for (const point of series.points) {
      let row = rows.get(point.t);
      if (!row) {
        row = { t: point.t };
        rows.set(point.t, row);
        order.push(point.t);
      }
      row[`s${index}`] = point.value;
    }
  });
  const sortable = order.every((t) => !Number.isNaN(Date.parse(t)));
  if (sortable && data.granularity !== 'cycle') order.sort((a, b) => Date.parse(a) - Date.parse(b));
  return order.map((t) => {
    const row = rows.get(t) as ChartRow;
    data.series.forEach((_, index) => {
      if (!(`s${index}` in row)) row[`s${index}`] = null;
    });
    return row;
  });
}

function lastMeasured(points: TimeseriesData['series'][number]['points']): number | null {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    const value = points[index]?.value;
    if (value != null) return value;
  }
  return null;
}

function unitFigure(data: TimeseriesData, label: string, value: number | null): LiveFigure {
  return { label, value, unit: data.unit, ...(data.currency ? { currency: data.currency } : {}) };
}

function numberOrNull(value: number | string | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function format(data: TimeseriesData, value: number, locale: ArchetypeLocale): string {
  return formatInUnit(value, data.unit, data.currency, locale);
}

export function TimeseriesView({ module, data, size }: ArchetypeViewProps<'timeseries'>) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const rows = useMemo(() => timeseriesRows(data), [data]);
  const measured = data.series.some((series) => series.points.some((point) => point.value != null));
  const chartRef = useRef<HTMLDivElement>(null);
  // The instants as the forms read them, so each one is askable like a form's day (pointing.ts).
  const shape = useMemo<SeriesShape>(
    () => ({
      kind: 'series',
      metric: metricOf({
        label: data.summary?.label ?? data.series[0]?.label ?? '',
        unit: data.unit,
        ...(data.currency ? { currency: data.currency } : {}),
      }),
      granularity: data.granularity,
      series: data.series.map((series, index) => ({
        key: series.key,
        label: series.label,
        points: rows.map((row) => ({ t: row.t, value: numberOrNull(row[`s${index}`]) })),
      })),
      events: [],
      anomalies: data.anomalies ?? [],
    }),
    [data, rows],
  );
  useFormPointing(chartRef, module, shape, measured);
  const multi = data.series.length > 1;
  const placedEvents = useMemo(
    () =>
      snapEventsToInstants(
        data.eventMarks?.events ?? [],
        rows.map((row) => row.t),
        data.granularity,
      ),
    [data.eventMarks, data.granularity, rows],
  );
  const thresholds = useMemo(
    () => thresholdsInUnit(data.eventMarks, data.unit, data.currency),
    [data.eventMarks, data.unit, data.currency],
  );
  return (
    <ArchetypeRoot archetype="timeseries" size={size}>
      {data.summary ? (
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-muted-foreground text-xs">{data.summary.label}</span>
          <FigureValue
            className={cn(figureValueClass('strip', size), fitClass.figure)}
            figure={data.summary}
          />
          {data.summary.delta ? (
            <DeltaChip delta={data.summary.delta} figure={data.summary} />
          ) : null}
        </div>
      ) : null}
      {measured ? (
        <div className={cn('min-w-0', fitClass.chart)} ref={chartRef}>
          <FittedSlot className="h-full" testId="live-timeseries-chart">
            <ChartMotionKey value={`${module.id}:data`}>
              <TrendPlot
                anomalies={data.anomalies ?? []}
                axes={size !== 'S'}
                eventStroke={(event) => eventStroke(event.type)}
                events={placedEvents}
                granularity={data.granularity}
                instants={rows.map((row) => row.t)}
                label={shape.metric.label}
                lines={data.series.map((series, index) => ({
                  key: series.key,
                  label: series.label,
                  values: shape.series[index]?.points.map((point) => point.value) ?? [],
                  color: seriesColor(index),
                }))}
                locale={locale}
                projection={data.projection ?? null}
                {...(data.reference?.value != null
                  ? { reference: { value: data.reference.value, label: data.reference.label } }
                  : {})}
                size={size}
                thresholds={thresholds}
                unit={data.unit}
                {...(data.currency ? { currency: data.currency } : {})}
              />
            </ChartMotionKey>
          </FittedSlot>
        </div>
      ) : (
        <LiveEmpty data-not-measured="" inline message={copy.noPoints} />
      )}
      {multi || data.reference ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" data-testid="live-timeseries-legend">
          {multi
            ? data.series.map((series, index) => (
                <li className="inline-flex items-center gap-1.5" key={series.key}>
                  <span
                    aria-hidden="true"
                    className="h-0.5 w-3 rounded-full"
                    style={{ background: seriesColor(index) }}
                  />
                  <span className="text-muted-foreground">{series.label}</span>
                  <FigureValue
                    className="font-medium"
                    compact
                    figure={unitFigure(data, series.label, lastMeasured(series.points))}
                  />
                </li>
              ))
            : null}
          {data.reference ? (
            <li className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="w-3 border-muted-foreground border-t border-dashed"
              />
              <span className="text-muted-foreground">{data.reference.label}</span>
              <FigureValue className="font-medium" compact figure={data.reference} />
            </li>
          ) : null}
        </ul>
      ) : null}
      {data.eventMarks ? (
        <EventMarksList limit={ROWS_BY_SIZE[size]} marks={data.eventMarks} module={module} />
      ) : null}
      <table className="sr-only">
        <caption>{copy.dataTable}</caption>
        <thead>
          <tr>
            <th scope="col">{copy.dataTable}</th>
            {data.series.map((series) => (
              <th key={series.key} scope="col">
                {series.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.t}>
              <th scope="row">
                <SelectableMark
                  as="span"
                  element={timeseriesInstantElements(data, row.t)}
                  module={module}
                >
                  {formatTick(row.t, data.granularity, locale)}
                </SelectableMark>
              </th>
              {data.series.map((series, index) => {
                const value = row[`s${index}`];
                return (
                  <td key={series.key}>
                    {typeof value === 'number'
                      ? format(data, value, locale)
                      : copy.notMeasuredShort}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </ArchetypeRoot>
  );
}
