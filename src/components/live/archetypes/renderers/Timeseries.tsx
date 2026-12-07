'use client';

// timeseries — one or more series over time on one axis (never two scales), with an optional
// reference line (target CPA, daily budget) and the window's headline figure above. A gap in the
// data stays a gap: an unmeasured point is never drawn as zero. Two or more series get a legend
// that also names each series' last value; every chart carries a table view for screen readers.
// V2: the optional event_marks overlay draws dated events as thin vertical marks (the tooltip of
// an instant names them) and thresholds as dashed lines, and lists both under the chart.

import type { LiveEventMark, LiveFigure, TimeseriesData } from '@continuum/contracts';
import { useMemo } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from 'recharts';
import {
  SelectableMark,
  timeseriesInstantElements,
  useSelectTimeseriesPoint,
} from '@/components/live/ask';
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import { cn } from '@/lib/utils';
import { type ArchetypeLocale, useArchetypeCopy, useArchetypeLocale } from '../copy';
import { fitClass } from '../fit';
import { formatAxisValue, formatInUnit, formatTick } from '../format';
import {
  ArchetypeRoot,
  DeltaChip,
  FigureValue,
  figureValueClass,
  seriesColor,
  TONE_STROKE,
} from '../primitives';
import { type ArchetypeSize, type ArchetypeViewProps, ROWS_BY_SIZE } from '../types';
import { EventMarksList, eventStroke, snapEventsToInstants, thresholdsInUnit } from './EventMarks';

const CHART_HEIGHT: Record<ArchetypeSize, string> = { S: 'h-20', M: 'h-36', L: 'h-56', XL: 'h-64' };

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

function format(data: TimeseriesData, value: number, locale: ArchetypeLocale): string {
  return formatInUnit(value, data.unit, data.currency, locale);
}

/** The dot an event mark wears at the top of its line; its title names the events. */
function EventMarkLabel({
  viewBox,
  events,
}: {
  viewBox?: { x?: number; y?: number };
  events: readonly LiveEventMark[];
}) {
  const x = viewBox?.x ?? 0;
  const y = (viewBox?.y ?? 0) + 3;
  const first = events[0];
  if (!first) return null;
  return (
    <g data-event-mark={first.type}>
      <circle
        cx={x}
        cy={y}
        fill="var(--background)"
        r={3.5}
        stroke={eventStroke(first.type)}
        strokeWidth={1.5}
      />
      <title>{events.map((event) => `${event.label} · ${event.source}`).join('\n')}</title>
    </g>
  );
}

export function TimeseriesView({ module, data, size }: ArchetypeViewProps<'timeseries'>) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const rows = useMemo(() => timeseriesRows(data), [data]);
  const onChartClick = useSelectTimeseriesPoint(module, data);
  const measured = data.series.some((series) => series.points.some((point) => point.value != null));
  const config = useMemo(
    () =>
      Object.fromEntries(
        data.series.map((series, index) => [
          `s${index}`,
          { label: series.label, color: seriesColor(index) },
        ]),
      ) satisfies ChartConfig,
    [data.series],
  );
  const axes = size !== 'S';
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
        <ChartContainer
          aria-hidden="true"
          className={cn('aspect-auto w-full', CHART_HEIGHT[size], fitClass.chart)}
          config={config}
          data-testid="live-timeseries-chart"
        >
          <LineChart
            data={rows}
            margin={{ left: axes ? 0 : 2, right: 8, top: 6, bottom: 0 }}
            onClick={onChartClick}
          >
            {axes ? <CartesianGrid strokeDasharray="2 4" vertical={false} /> : null}
            <XAxis
              axisLine={false}
              dataKey="t"
              hide={!axes}
              minTickGap={24}
              tickFormatter={(t: string) => formatTick(t, data.granularity, locale)}
              tickLine={false}
              tickMargin={6}
            />
            <YAxis
              axisLine={false}
              hide={!axes}
              tickFormatter={(value: number) =>
                formatAxisValue(value, data.unit, data.currency, locale)
              }
              tickLine={false}
              width={56}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  formatter={(value, name) => (
                    <span className="flex w-full justify-between gap-3">
                      <span className="text-muted-foreground">
                        {config[name as string]?.label ?? name}
                      </span>
                      <span className="font-medium tabular-nums">
                        {typeof value === 'number'
                          ? format(data, value, locale)
                          : copy.notMeasuredShort}
                      </span>
                    </span>
                  )}
                  labelFormatter={(_, payload) => {
                    const t = payload?.[0]?.payload?.t;
                    if (typeof t !== 'string') return null;
                    const events = placedEvents.get(t) ?? [];
                    return (
                      <span className="flex flex-col gap-0.5">
                        <span>{formatTick(t, data.granularity, locale)}</span>
                        {events.map((event, index) => (
                          <span
                            className="font-normal text-muted-foreground"
                            data-tooltip-event=""
                            key={`${event.ref ?? event.date}:${index}`}
                          >
                            {event.label} · {event.source}
                          </span>
                        ))}
                      </span>
                    );
                  }}
                />
              }
            />
            {data.reference?.value != null ? (
              <ReferenceLine
                ifOverflow="extendDomain"
                stroke="var(--muted-foreground)"
                strokeDasharray="4 4"
                y={data.reference.value}
              />
            ) : null}
            {thresholds.map((threshold) => (
              <ReferenceLine
                ifOverflow="extendDomain"
                key={`threshold:${threshold.label}:${threshold.value}`}
                stroke={TONE_STROKE[threshold.tone ?? 'warning']}
                strokeDasharray="6 3"
                y={threshold.value}
              />
            ))}
            {[...placedEvents.entries()].map(([t, events]) => (
              <ReferenceLine
                key={`event:${t}`}
                label={<EventMarkLabel events={events} />}
                stroke={eventStroke(events[0]?.type ?? 'decision')}
                strokeDasharray="2 3"
                strokeOpacity={0.6}
                x={t}
              />
            ))}
            {data.series.map((series, index) => (
              <Line
                connectNulls={false}
                dataKey={`s${index}`}
                dot={false}
                isAnimationActive={false}
                key={series.key}
                name={`s${index}`}
                stroke={`var(--color-s${index})`}
                strokeLinecap="round"
                strokeWidth={2}
                type="monotone"
              />
            ))}
          </LineChart>
        </ChartContainer>
      ) : (
        <p className="text-muted-foreground text-xs" data-not-measured="">
          {copy.noPoints}
        </p>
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
