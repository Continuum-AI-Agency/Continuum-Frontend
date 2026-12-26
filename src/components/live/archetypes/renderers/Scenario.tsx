'use client';

// scenario (V2, F18) — "what if": one slider per entity's daily spend over an explainable model
// (each entity's cost per result is a straight line in its spend, never below today's CPA; the
// payload carries the coefficients and the sentence that says so). The chart draws what happened
// (solid), the projection (dashed) and its band. Moving a slider re-projects in the browser with
// projectLinearScenario — the same function the Backend projects with — by scaling the payload's
// own projected points by the projected-to-today ratio, so the shape stays the read's and only the
// level moves. Until a slider moves, every number on screen is one the payload carried. The chart
// is the forms' TrendPlot; a moved slider re-projects it (the person's change, so its lines glide).

import {
  type LiveScenarioSlider,
  projectLinearScenario,
  type ScenarioData,
} from '@continuum/contracts';
import { useId, useMemo, useState } from 'react';
import { RotateCcw } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { ChartMotionKey } from '../../forms/motion';
import { FittedSlot } from '../../forms/slot';
import { TrendPlot } from '../../forms/trend';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { fitClass } from '../fit';
import { formatInUnit } from '../format';
import { ArchetypeRoot, Caption, FigureValue, seriesColor } from '../primitives';
import type { ArchetypeViewProps } from '../types';

type Row = {
  t: string;
  observed: number | null;
  projected: number | null;
  band: [number, number] | null;
};

/** Daily spend per entity at these slider values (a percent slider moves today's spend). */
export function spendBySlider(
  data: ScenarioData,
  values: Readonly<Record<string, number>>,
): Record<string, number> {
  const spend: Record<string, number> = {};
  for (const slider of data.sliders) {
    const model = data.models.find((candidate) => candidate.entityKey === slider.entityKey);
    if (!model) continue;
    const value = values[slider.key] ?? slider.current;
    spend[slider.entityKey] =
      slider.unit === 'percent'
        ? Math.max(0, model.currentSpend * (1 + value / 100))
        : Math.max(0, value);
  }
  return spend;
}

/** The ratio a moved setting scales the read's projection by; null when the model cannot say. */
export function scenarioRatios(
  data: ScenarioData,
  values: Readonly<Record<string, number>>,
): { value: number; low: number; high: number } | null {
  const today = projectLinearScenario(data.models);
  const moved = projectLinearScenario(data.models, spendBySlider(data, values));
  if (data.metric === 'cost_per_result') {
    if (today.costPerResult == null || moved.costPerResult == null || today.costPerResult === 0)
      return null;
    const ratio = moved.costPerResult / today.costPerResult;
    return { value: ratio, low: ratio, high: ratio };
  }
  if (!today.results || moved.results == null) return null;
  return {
    value: moved.results / today.results,
    low: moved.low != null && today.low ? moved.low / today.low : moved.results / today.results,
    high:
      moved.high != null && today.high ? moved.high / today.high : moved.results / today.results,
  };
}

export function scenarioRows(
  data: ScenarioData,
  ratios: { value: number; low: number; high: number } | null,
  moved: boolean,
): Row[] {
  const rows = new Map<string, Row>();
  for (const point of data.observed.points) {
    rows.set(point.t, { t: point.t, observed: point.value, projected: null, band: null });
  }
  const scale = (value: number | null, ratio: number) =>
    value == null ? null : moved ? (ratios ? value * ratio : null) : value;
  for (const point of data.projected.points) {
    const value = scale(point.value, ratios?.value ?? 1);
    const low = scale(point.low, ratios?.low ?? 1);
    const high = scale(point.high, ratios?.high ?? 1);
    const row = rows.get(point.t) ?? { t: point.t, observed: null, projected: null, band: null };
    rows.set(point.t, {
      ...row,
      projected: value,
      band: low != null && high != null ? [Math.min(low, high), Math.max(low, high)] : null,
    });
  }
  const ordered = [...rows.values()];
  if (ordered.every((row) => !Number.isNaN(Date.parse(row.t)))) {
    ordered.sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  }
  return ordered;
}

function SliderRow({
  slider,
  value,
  onChange,
}: {
  slider: LiveScenarioSlider;
  value: number;
  onChange: (value: number) => void;
}) {
  const locale = useArchetypeLocale();
  const id = useId();
  // A setting, not a measured figure: written in its unit, never tagged as a figure.
  const setting = formatInUnit(value, slider.unit, slider.currency, locale, false);
  return (
    <div className="flex min-w-0 flex-col gap-1" data-slider={slider.key}>
      <div className="flex min-w-0 items-baseline justify-between gap-2 text-xs">
        <label className="min-w-0 truncate text-muted-foreground" htmlFor={id}>
          {slider.label}
        </label>
        <span className="font-medium tabular-nums" data-slider-value={value}>
          {setting}
        </span>
      </div>
      <input
        aria-valuetext={setting}
        className="h-1.5 w-full cursor-pointer accent-[var(--live-series-1)]"
        id={id}
        max={slider.max}
        min={slider.min}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
        step={slider.step}
        type="range"
        value={value}
      />
    </div>
  );
}

export function ScenarioView({ module, data, size }: ArchetypeViewProps<'scenario'>) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const initial = useMemo(
    () => Object.fromEntries(data.sliders.map((slider) => [slider.key, slider.current])),
    [data.sliders],
  );
  const [values, setValues] = useState<Record<string, number>>(initial);
  const moved = data.sliders.some(
    (slider) => (values[slider.key] ?? slider.current) !== slider.current,
  );
  const ratios = useMemo(
    () => (moved ? scenarioRatios(data, values) : null),
    [data, moved, values],
  );
  const rows = useMemo(() => scenarioRows(data, ratios, moved), [data, ratios, moved]);
  const projection = useMemo(
    () => (moved ? projectLinearScenario(data.models, spendBySlider(data, values)) : null),
    [data, moved, values],
  );
  const currency = data.currency ?? data.models[0]?.currency;
  const measured = rows.some((row) => row.observed != null || row.projected != null);

  return (
    <ArchetypeRoot archetype="scenario" size={size}>
      {data.outcomes && data.outcomes.length > 0 ? (
        <dl
          className="grid @md/archetype:grid-cols-4 grid-cols-2 gap-x-4 gap-y-2"
          data-outcomes="today"
        >
          {data.outcomes.map((figure) => (
            <div className="flex min-w-0 flex-col" key={figure.label}>
              <dt className="truncate text-muted-foreground text-xs">{figure.label}</dt>
              <dd>
                <FigureValue className="text-lg" compact figure={figure} />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {size !== 'S' && measured ? (
        <div aria-hidden="true" className={fitClass.chart} data-testid="live-scenario-chart">
          <FittedSlot className="h-full">
            <ChartMotionKey value={`${module.id}:scenario`}>
              <TrendPlot
                band={{
                  low: rows.map((row) => row.band?.[0] ?? null),
                  high: rows.map((row) => row.band?.[1] ?? null),
                  color: seriesColor(1),
                }}
                decorative
                granularity={data.granularity}
                instants={rows.map((row) => row.t)}
                label={copy.range}
                lines={[
                  {
                    key: 'observed',
                    label: data.observed.label,
                    values: rows.map((row) => row.observed),
                    color: seriesColor(0),
                  },
                  {
                    key: 'projected',
                    label: data.projected.label,
                    values: rows.map((row) => row.projected),
                    color: seriesColor(1),
                    dash: [5, 4],
                  },
                ]}
                locale={locale}
                size={size}
                unit={data.unit}
                {...(data.currency ? { currency: data.currency } : {})}
              />
            </ChartMotionKey>
          </FittedSlot>
        </div>
      ) : null}
      <div className="flex flex-col gap-2.5" data-testid="live-scenario-sliders">
        {data.sliders.map((slider) => (
          <SliderRow
            key={slider.key}
            onChange={(value) => setValues((previous) => ({ ...previous, [slider.key]: value }))}
            slider={slider}
            value={values[slider.key] ?? slider.current}
          />
        ))}
      </div>
      {moved ? (
        <div
          aria-live="polite"
          className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-2 py-1.5"
          data-testid="live-scenario-projection"
        >
          {projection && projection.results != null ? (
            <span className="inline-flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
              <span className="text-muted-foreground">{copy.atTheseSettings}</span>
              <FigureValue
                compact
                figure={{ label: copy.resultsPerDay, value: projection.results, unit: 'count' }}
              />
              {projection.costPerResult != null && currency ? (
                <FigureValue
                  compact
                  figure={{
                    label: copy.costPerResult,
                    value: projection.costPerResult,
                    unit: 'currency',
                    currency,
                  }}
                />
              ) : null}
            </span>
          ) : (
            <span className="text-muted-foreground text-xs">{copy.cannotProject}</span>
          )}
          <Button onClick={() => setValues(initial)} size="xs" type="button" variant="ghost">
            <RotateCcw aria-hidden="true" />
            {copy.reset}
          </Button>
        </div>
      ) : null}
      <Caption>{data.method}</Caption>
    </ArchetypeRoot>
  );
}
