'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { localizeOptimizationMetricDefinition } from '@/lib/paid-media/optimizationMetricPresentation';
import { createOptimizerDisplayTranslate } from '@/lib/paid-media/optimizerTranslator';
import { uiDateFormat } from '@/lib/paid-media/uiDateFormat';

// The Portfolio-detail HERO: an objective-cost-over-cycles timeline that carries
// the whole story in one interaction. The cost line is engine-derived from
// spend/results; a dashed ProjectionLine continues it toward the target (or
// the recent trend) with a hollow terminal marker at the actual→projected hand-off;
// a ReferenceArea goldilocks band (0 → cpa_target) marks the engine's meetsTarget
// zone when the portfolio has an explicit target — drawn quietly (P1, "Lectura continua"):
// the target as a dashed line, the zone under it a 5% wash, so the cost line is the one
// thing the eye follows; pins on the axis mark cycles
// where the optimizer acted; and hovering any cycle opens a rich card with that
// cycle's cost + spend + results AND the actions taken — metrics and pinned
// events in one panel, the reference-screenshot pattern.
//
// There is deliberately NO spend bar layer. Spend and cost-per-result are different
// units, and ComposedChart cannot separate them: tryAppendSeriesBar (composed-chart.tsx)
// drops `yAxisId`, so a bar always lands on the default axis — the one this chart
// labels with formatCpa. A bar drawn there has no readable height, so spend lives
// in the tooltip, at its real value, instead.

import {
  type CpaSeriesPoint,
  getOptimizationMetricDefinition,
  type TimelineEvent,
} from '@continuum/contracts';
import { useChartStable } from '@/components/charts/chart-context';
import { ComposedChart } from '@/components/charts/composed-chart';
import { Grid } from '@/components/charts/grid';
import { Line } from '@/components/charts/line';
import { LineSeriesTerminalMarker } from '@/components/charts/line-series-terminal-marker';
import { ProjectionLine } from '@/components/charts/projection-line';
import { ReferenceArea } from '@/components/charts/reference-area';
import { ChartTooltip } from '@/components/charts/tooltip';
import { XAxis } from '@/components/charts/x-axis';
import { YAxis } from '@/components/charts/y-axis';
import { type IconComponent, Pause, Settings, Wallet, Zap } from '@/components/icons';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import {
  currencyColumnSuffix,
  figureProps,
  formatCpa,
  formatCurrency,
  formatCurrencyInColumn,
} from '../format';
import { confidenceBand as bandMeta } from '../reportModel';
import * as typeScale from '../typeScale';
import { ChartEmpty } from './ChartStates';
import {
  buildCpaHeroPoints,
  buildCpaProjection,
  type CpaHeroPoint,
  goldilocksZone,
  projectionEndpoint,
  summarizeTimelineEvents,
  timelineEventSummary,
} from './vizData';

type CpaHeroTimelineProps = {
  series: CpaSeriesPoint[];
  eventsByTs?: Record<string, TimelineEvent[]>;
  targetCpa?: number | null;
  currency?: string | null;
  confidenceBand?: string | null;
  objective?: string | null;
};

export function CpaHeroTimeline({
  series,
  eventsByTs = {},
  targetCpa,
  currency,
  confidenceBand,
  objective,
}: CpaHeroTimelineProps) {
  const uiText = useTranslations('scale');
  const uiLocale = useLocale();
  const optimizerText = useMemo(() => createOptimizerDisplayTranslate(uiText), [uiText]);
  const metric = localizeOptimizationMetricDefinition(
    getOptimizationMetricDefinition(objective),
    optimizerText,
  );
  const points = buildCpaHeroPoints(series, eventsByTs, metric.denominatorMultiplier);

  if (points.length < 2) {
    return <ChartEmpty message={uiText('chartCostTimelineEmpty', { metric: metric.costLabel })} />;
  }

  const projection = buildCpaProjection(
    points.map((point) => ({ date: point.date, cpa: point.cpa })),
    { targetCpa },
  );
  const hasProjection = projection.length >= 2;
  const last = points.at(-1)?.cpaExact ?? null;
  const projectedEnd = projectionEndpoint(projection);
  const band = bandMeta(confidenceBand, optimizerText);
  // Goldilocks only when the portfolio set an explicit target — same gate the
  // engine uses for meetsTarget. Silent engine default ($50) is never drawn.
  const zone = goldilocksZone(targetCpa);

  return (
    <div className="space-y-2" data-slot="cpa-hero-timeline">
      {hasProjection && last != null && projectedEnd != null ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {uiText.rich('sentence_73a349d2f741', {
              v0: metric.costLabel,
              v1: () => (
                <span className="font-data font-medium text-foreground tabular-nums">
                  <span {...figureProps('timeline.projected.last', last, currency, 'd7')}>
                    {formatCpa(last, currency, uiLocale)}
                  </span>{' '}
                  →{' '}
                  <span {...figureProps('timeline.projected.next', projectedEnd, currency)}>
                    {formatCpa(projectedEnd, currency, uiLocale)}
                  </span>
                </span>
              ),
            })}
          </span>
          <span className={`${typeScale.label} text-muted-foreground`}>
            {uiText.rich('sentence_01cabaa82058', { v0: band.label.toLowerCase() })}
          </span>
        </div>
      ) : null}

      <div className="relative">
        {/* The y-axis measures the objective cost — name it so the reader never has
            to infer whether $28 is CPL or CPM. */}
        <span
          aria-hidden="true"
          className={`${typeScale.label} -translate-y-1/2 -rotate-90 pointer-events-none absolute top-1/2 left-0 origin-left whitespace-nowrap text-muted-foreground`}
        >
          {metric.costLabel}
          {currencyColumnSuffix(currency)}
        </span>
        <ComposedChart
          // aspect-ratio yields to max-height in CSS: about 130px on a 390px panel and capped
          // at 190px on a desktop one, a line to read the trend off rather than a monolith.
          aspectRatio="3 / 1"
          className="max-h-[190px]"
          data={points}
          margin={{ top: 16, right: 18, bottom: 26, left: 56 }}
          xDataKey="date"
        >
          <Grid horizontal />
          {zone ? (
            <ReferenceArea
              fill="var(--success)"
              fillOpacity={0.05}
              stroke="color-mix(in oklch, var(--muted-foreground) 70%, transparent)"
              strokeStyle="dashed"
              y1={zone.y1}
              y2={zone.y2}
            />
          ) : null}
          <Line dataKey="cpa" stroke="var(--chart-1)" strokeWidth={2} />
          {hasProjection ? (
            <>
              <ProjectionLine
                curveKind="bezier"
                data={projection}
                showEndMarker
                stroke="var(--chart-4)"
                strokeDasharray="6,4"
              />
              <LineSeriesTerminalMarker dataKey="cpa" radius={4} stroke="var(--chart-1)" />
            </>
          ) : null}
          <CycleActionPins points={points} />
          <XAxis />
          {/* M1: the ticks print "$80" and the axis title carries the code, as a column header does. */}
          <YAxis
            formatValue={(value) => formatCurrencyInColumn(value, currency, uiLocale)}
            numTicks={4}
          />
          <ChartTooltip
            content={({ point }) => (
              <HeroTooltip
                costLabel={metric.costLabel}
                currency={currency}
                point={point as unknown as CpaHeroPoint}
                resultLabel={metric.resultLabel}
              />
            )}
            indicatorColor="var(--chart-1)"
            matchCrosshair
          />
        </ComposedChart>
      </div>

      <HeroLegend
        costLabel={metric.costLabel}
        hasProjection={hasProjection}
        hasZone={zone != null}
      />
    </div>
  );
}

/** Axis pins at cycles where the optimizer acted — a custom indicator drawn in the
 *  plot coordinate space via the chart's own xScale (so it stays aligned under any
 *  resize). The details live in the hover card; the pin is the affordance. */
function CycleActionPins({ points }: { points: CpaHeroPoint[] }) {
  const { xScale, innerHeight } = useChartStable();

  return (
    <g>
      {points.map((point) => {
        if (point.events.length === 0) return null;
        const x = xScale(point.date) ?? 0;
        // A cycle can carry several kinds at once; the pin takes the colour of the most
        // consequential one present. Money moving outranks a setting being changed.
        const kinds = new Set(point.events.map((event) => event.kind));
        const dominant = (['applied', 'status', 'config', 'cycle'] as const).find((kind) =>
          kinds.has(kind),
        );
        const color = eventStyle(dominant ?? 'cycle').color;
        return (
          <g key={point.ts} transform={`translate(${x}, 0)`}>
            {/* Native hover: a keyboard/screen-reader path to the same list the card shows. */}
            <title>{timelineEventSummary(point.events)}</title>
            <line
              stroke={color}
              strokeDasharray="2,3"
              strokeOpacity={0.45}
              x1={0}
              x2={0}
              y1={0}
              y2={innerHeight}
            />
            <circle
              cx={0}
              cy={innerHeight}
              fill="var(--chart-marker-background)"
              r={5}
              stroke={color}
              strokeWidth={2.5}
            />
            {point.events.length > 1 ? (
              <>
                <circle cx={7} cy={innerHeight - 9} fill={color} r={6.5} />
                <text
                  dominantBaseline="central"
                  fill="var(--chart-marker-background)"
                  fontSize={9}
                  fontWeight={600}
                  textAnchor="middle"
                  x={7}
                  y={innerHeight - 9}
                >
                  {point.events.length}
                </text>
              </>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}

/** Per-kind glyph + accent. The pin and the tooltip row use the SAME pair, so a mark on the
 *  axis and its line in the card are recognizably the same event. */
const EVENT_STYLE: Record<string, { Icon: IconComponent; color: string; label: string }> = {
  cycle: { Icon: Zap, color: 'var(--chart-4)', label: 'Cycle' },
  applied: { Icon: Wallet, color: 'var(--success)', label: 'Applied' },
  status: { Icon: Pause, color: 'var(--warning)', label: 'Status' },
  config: { Icon: Settings, color: 'var(--chart-3)', label: 'Setting' },
};

function eventStyle(kind: string) {
  return EVENT_STYLE[kind] ?? EVENT_STYLE.cycle;
}

function HeroTooltip({
  point,
  currency,
  costLabel,
  resultLabel,
}: {
  point: CpaHeroPoint;
  currency?: string | null;
  costLabel: string;
  resultLabel: string;
}) {
  const uiText = useTranslations('scale');
  const uiLocale = useLocale();
  // The panel carries its own --chart-tooltip-* palette (popover-derived, per theme) rather
  // than the page's text-foreground: the tooltip is a chart surface, and a chart may set a
  // custom panel background, at which point the page's foreground is no longer guaranteed
  // to contrast against it.
  const delta = point.deltaCpa;
  return (
    <div className="min-w-[196px] max-w-[260px] space-y-2 p-1">
      <div className={`${typeScale.label} text-chart-tooltip-muted`}>
        {point.date instanceof Date
          ? uiDateFormat(uiLocale, { month: 'short', day: 'numeric' }).format(point.date)
          : ''}
      </div>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-xs text-chart-tooltip-muted">{costLabel}</span>
        <span className="flex items-baseline gap-1.5">
          <span className="font-data font-semibold text-base text-chart-tooltip-foreground tabular-nums">
            {formatCpa(point.cpa, currency, uiLocale)}
          </span>
          {delta != null && delta !== 0 ? (
            <span
              className="font-data text-xs tabular-nums"
              style={{ color: delta < 0 ? 'var(--success)' : 'var(--warning)' }}
            >
              {delta < 0 ? '↓' : '↑'}
              {formatCpa(Math.abs(delta), currency, uiLocale)}
            </span>
          ) : null}
        </span>
      </div>
      <div className="flex items-center justify-between text-xs text-chart-tooltip-muted tabular-nums">
        <span>
          {uiText.rich('sentence_b9d7f4c7e6b8', {
            v0: formatCurrency(point.spend, currency, uiLocale),
          })}
        </span>
        <span>
          {new Intl.NumberFormat(intlNumberLocale(uiLocale), { maximumFractionDigits: 0 }).format(
            Math.round(point.conv),
          )}{' '}
          {resultLabel.toLowerCase()}
        </span>
      </div>
      {point.events.length > 0 ? (
        // Capped + scrollable: a busy cycle can carry a dozen events, and an uncapped card
        // grows past the plot and gets clipped by the chart container.
        <div className="max-h-32 space-y-1 overflow-y-auto border-chart-tooltip-border border-t pt-1.5">
          {summarizeTimelineEvents(point.events).map((group) => {
            const { Icon, color } = eventStyle(group.kind);
            const at = Date.parse(group.ts);
            return (
              <div
                className="flex items-start gap-1.5 text-xs"
                key={`${group.kind}:${group.label}:${group.detail ?? ''}`}
              >
                <Icon aria-hidden="true" className="mt-0.5 size-3 shrink-0" style={{ color }} />
                <span className="min-w-0 flex-1">
                  <span className="text-chart-tooltip-foreground">{group.label}</span>
                  {group.count > 1 ? (
                    <span className="ml-1 rounded-sm bg-chart-tooltip-border px-1 text-xs text-chart-tooltip-foreground tabular-nums">
                      ×
                      {new Intl.NumberFormat(intlNumberLocale(uiLocale), {
                        maximumFractionDigits: 0,
                      }).format(group.count)}
                    </span>
                  ) : null}
                  {group.detail ? (
                    <span className="text-chart-tooltip-muted"> · {group.detail}</span>
                  ) : null}
                </span>
                {Number.isNaN(at) ? null : (
                  <span className="shrink-0 text-xs text-chart-tooltip-muted tabular-nums">
                    {uiDateFormat(uiLocale, { hour: 'numeric', minute: '2-digit' }).format(
                      new Date(at),
                    )}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function HeroLegend({
  hasProjection,
  hasZone,
  costLabel,
}: {
  hasProjection: boolean;
  hasZone: boolean;
  costLabel: string;
}) {
  const uiText = useTranslations('scale');
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        {uiText.rich('sentence_4da380f70b7c', {
          v0: () => (
            <span className="h-0.5 w-4 rounded-full" style={{ background: 'var(--chart-1)' }} />
          ),
          v1: costLabel,
        })}
      </span>
      {hasProjection ? (
        <span className="inline-flex items-center gap-1.5">
          {uiText.rich('sentence_eb3c409f9df7', {
            v0: () => (
              <span
                className="h-0 w-4 border-t-2 border-dashed"
                style={{ borderColor: 'var(--chart-4)' }}
              />
            ),
          })}
        </span>
      ) : null}
      {hasZone ? (
        <span className="inline-flex items-center gap-1.5">
          {uiText.rich('sentence_95de8a1f0851', {
            v0: () => (
              <span
                className="h-0 w-4 border-t border-dashed"
                style={{
                  borderColor: 'color-mix(in oklch, var(--muted-foreground) 70%, transparent)',
                }}
              />
            ),
          })}
        </span>
      ) : null}
      {(['cycle', 'applied', 'status', 'config'] as const).map((kind) => {
        const { color, label } = eventStyle(kind);
        return (
          <span className="inline-flex items-center gap-1.5" key={kind}>
            <span className="size-2 rounded-full border" style={{ borderColor: color }} />
            {label}
          </span>
        );
      })}
    </div>
  );
}
