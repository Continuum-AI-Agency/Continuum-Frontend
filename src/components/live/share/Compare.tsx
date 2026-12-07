'use client';

// F10 — "Duplicar cualquier Module cambiando un solo ingrediente (rango, plataforma o cuenta). Los
// dos quedan juntos con la misma escala."
//
// CompareMenu lists what the module's Recipe can change — its range, and its account / platform
// filter — and asks the Backend for the copy (the copy is a real statement its own mapper re-reads).
// ComparePair draws a linked pair together: both modules' figures on ONE scale (contracts
// `liveSharedScale`, computed from both payloads), with each module's own body a click away. Two
// payloads with no common unit say so instead of pretending to share a scale.

import {
  type LiveCompareLink,
  type LiveModule,
  type LiveSharedScale,
  type LiveUnit,
  liveScalePosition,
  liveSharedScale,
  parseArchetypeData,
} from '@continuum/contracts';
import { ChevronDown, ChevronUp, Columns2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts';
import { formatFigureValue } from '@/components/live/archetypes';
import { formatAxisValue } from '@/components/live/archetypes/format';
import { seriesColor } from '@/components/live/archetypes/primitives';
import { useRecipe } from '@/components/live/recipe';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToastContext } from '@/components/ui/ToastProvider';
import { cn } from '@/lib/utils';
import { useCompareModule } from './api';
import { say, useShareCopy, useShareLocale } from './copy';
import { ExplainedModule } from './ExplainLevel';

// --- the menu ------------------------------------------------------------------------------------

export function CompareMenu({
  brandId,
  module,
  className,
}: {
  brandId: string;
  module: LiveModule;
  className?: string;
}) {
  const copy = useShareCopy();
  const locale = useShareLocale();
  const toast = useToastContext();
  const [open, setOpen] = useState(false);
  const recipe = useRecipe(brandId, module.id, locale, open);
  const compare = useCompareModule(brandId);
  const chips = (recipe.data?.ingredients ?? []).filter(
    (chip) => chip.kind === 'range' || chip.kind === 'filter',
  );
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className={cn('h-7 gap-1 px-2 text-xs text-muted-foreground', className)}
            disabled={compare.isPending}
            data-testid="live-compare-trigger"
          />
        }
      >
        <Columns2 className="size-3.5" aria-hidden="true" />
        {copy.compare}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60" data-testid="live-compare-menu">
        {recipe.isPending ? (
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            …
          </DropdownMenuLabel>
        ) : chips.length === 0 ? (
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            {copy.compareNothing}
          </DropdownMenuLabel>
        ) : (
          chips.map((chip) => (
            <DropdownMenuGroup key={chip.kind}>
              <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground">
                {chip.kind === 'range' ? copy.compareRange : copy.compareFilter}
              </DropdownMenuLabel>
              {chip.alternatives.map((alternative) => (
                <DropdownMenuItem
                  key={`${chip.kind}:${alternative.value}`}
                  data-testid="live-compare-option"
                  data-ingredient={chip.kind}
                  data-value={alternative.value}
                  onClick={() =>
                    compare.mutate(
                      {
                        moduleId: module.id,
                        ingredient: chip.kind === 'range' ? 'range' : 'filter',
                        value: alternative.value,
                      },
                      {
                        onError: () => toast?.show({ title: copy.compareFailed, variant: 'error' }),
                      },
                    )
                  }
                >
                  {copy.compareVersus(
                    say(chip.current.label, locale),
                    say(alternative.label, locale),
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// --- the shared scale ----------------------------------------------------------------------------

type ScaleRow = { key: string; label: string; value: number | null };

/** The values a module draws against its scale, as labelled rows (one per figure / item / slice). */
export function scaleRows(module: LiveModule): ScaleRow[] {
  if (module.envelope.status !== 'ready') return [];
  const parsed = parseArchetypeData(module.archetype, module.envelope.data);
  if (!parsed.ok) return [];
  const data = parsed.data as Record<string, unknown>;
  const figureRow = (
    key: string,
    figure: { label: string; value: number | null },
    label = figure.label,
  ): ScaleRow => ({
    key,
    label,
    value: figure.value,
  });
  switch (module.archetype) {
    case 'metric_hero':
    case 'gauge': {
      const figure = data.figure as { label: string; value: number | null };
      return [figureRow('figure', figure)];
    }
    case 'kpi_strip': {
      const figures = data.figures as Array<{
        label: string;
        value: number | null;
        unit: LiveUnit;
        currency?: string;
      }>;
      const first = figures[0];
      return figures
        .filter(
          (figure) => first && figure.unit === first.unit && figure.currency === first.currency,
        )
        .map((figure, index) => figureRow(`f${index}`, figure));
    }
    case 'comparison': {
      const subjects = data.subjects as Array<{
        key: string;
        label: string;
        figures: Array<{ label: string; value: number | null }>;
      }>;
      const label = subjects[0]?.figures[0]?.label;
      return subjects.flatMap((subject) => {
        const figure = subject.figures.find((candidate) => candidate.label === label);
        return figure ? [figureRow(subject.key, figure, subject.label)] : [];
      });
    }
    case 'ranked_list':
      return (
        data.items as Array<{
          key: string;
          label: string;
          figure: { label: string; value: number | null };
        }>
      )
        .slice(0, 6)
        .map((item) => figureRow(item.key, item.figure, item.label));
    case 'breakdown':
      return (
        data.slices as Array<{
          key: string;
          label: string;
          figure: { label: string; value: number | null };
        }>
      )
        .slice(0, 6)
        .map((slice) => figureRow(slice.key, slice.figure, slice.label));
    case 'funnel':
      return (
        data.stages as Array<{
          key: string;
          label: string;
          figure: { label: string; value: number | null };
        }>
      ).map((stage) => figureRow(stage.key, stage.figure, stage.label));
    default:
      return [];
  }
}

type SeriesPoint = { t: string; value: number | null };

function firstSeries(module: LiveModule): { label: string; points: SeriesPoint[] } | null {
  if (module.archetype !== 'timeseries' || module.envelope.status !== 'ready') return null;
  const parsed = parseArchetypeData('timeseries', module.envelope.data);
  if (!parsed.ok) return null;
  const series = parsed.data.series[0];
  return series ? { label: series.label, points: series.points } : null;
}

/** Both series on one axis: by date when only the account / platform changed, by position (day 1…n)
 *  when the range changed (two windows overlaid from their start). */
export function pairChartRows(original: LiveModule, copy: LiveModule, byDate: boolean) {
  const a = firstSeries(original);
  const b = firstSeries(copy);
  if (!a || !b) return [];
  if (byDate) {
    const order: string[] = [];
    const rows = new Map<string, { t: string; a: number | null; b: number | null }>();
    for (const [side, points] of [
      ['a', a.points],
      ['b', b.points],
    ] as const) {
      for (const point of points) {
        let row = rows.get(point.t);
        if (!row) {
          row = { t: point.t, a: null, b: null };
          rows.set(point.t, row);
          order.push(point.t);
        }
        row[side] = point.value;
      }
    }
    return order
      .sort()
      .map((t) => rows.get(t) as { t: string; a: number | null; b: number | null });
  }
  const length = Math.max(a.points.length, b.points.length);
  return Array.from({ length }, (_, index) => ({
    t: String(index + 1),
    a: a.points[index]?.value ?? null,
    b: b.points[index]?.value ?? null,
  }));
}

function ScaleBars({
  module,
  scale,
  tone,
}: {
  module: LiveModule;
  scale: LiveSharedScale;
  tone: number;
}) {
  const copy = useShareCopy();
  const locale = useShareLocale();
  const rows = scaleRows(module);
  return (
    <ul className="flex flex-col gap-1.5" data-testid="live-compare-bars">
      {rows.map((row) => (
        <li
          key={row.key}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 text-xs"
        >
          <span className="truncate text-muted-foreground">{row.label}</span>
          <span className="tabular-nums font-medium" data-value={row.value ?? ''}>
            {row.value === null
              ? copy.notMeasured
              : formatFigureValue(
                  { value: row.value, unit: scale.unit, currency: scale.currency },
                  locale,
                )}
          </span>
          <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted">
            {row.value !== null ? (
              <span
                className="block h-full rounded-full"
                data-scale-position={liveScalePosition(scale, row.value).toFixed(4)}
                style={{
                  width: `${liveScalePosition(scale, row.value) * 100}%`,
                  background: seriesColor(tone),
                }}
              />
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

function PairChart({
  original,
  copy: copyModule,
  link,
  scale,
}: {
  original: LiveModule;
  copy: LiveModule;
  link: LiveCompareLink;
  scale: LiveSharedScale;
}) {
  const locale = useShareLocale();
  const rows = useMemo(
    () => pairChartRows(original, copyModule, link.ingredient === 'filter'),
    [original, copyModule, link.ingredient],
  );
  const config = {
    a: { label: say(link.from, locale), color: seriesColor(0) },
    b: { label: say(link.to, locale), color: seriesColor(1) },
  } satisfies ChartConfig;
  return (
    <ChartContainer
      className="aspect-auto h-48 w-full"
      config={config}
      data-testid="live-compare-chart"
    >
      <LineChart data={rows} margin={{ left: 0, right: 8, top: 6, bottom: 0 }}>
        <CartesianGrid strokeDasharray="2 4" vertical={false} />
        <XAxis dataKey="t" axisLine={false} tickLine={false} minTickGap={24} />
        <YAxis
          axisLine={false}
          tickLine={false}
          width={56}
          domain={[scale.min, scale.max]}
          tickFormatter={(value: number) =>
            formatAxisValue(value, scale.unit, scale.currency, locale)
          }
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Line
          dataKey="a"
          type="monotone"
          stroke="var(--color-a)"
          strokeWidth={2}
          dot={false}
          connectNulls={false}
          isAnimationActive={false}
        />
        <Line
          dataKey="b"
          type="monotone"
          stroke="var(--color-b)"
          strokeWidth={2}
          dot={false}
          connectNulls={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartContainer>
  );
}

export type ComparePairProps = {
  original: LiveModule;
  copy: LiveModule;
  link: LiveCompareLink;
  className?: string;
};

/** A compare pair drawn together, on one scale. */
export function ComparePair({ original, copy: copyModule, link, className }: ComparePairProps) {
  const copy = useShareCopy();
  const locale = useShareLocale();
  const [open, setOpen] = useState(false);
  const scale = useMemo(() => liveSharedScale(original, copyModule), [original, copyModule]);
  const sides = [
    { module: original, label: say(link.from, locale), tone: 0 },
    { module: copyModule, label: say(link.to, locale), tone: 1 },
  ];
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-xl border border-border/70 bg-card p-4',
        className,
      )}
      data-testid="live-compare-pair"
      data-original-id={original.id}
      data-copy-id={copyModule.id}
      data-scale-min={scale?.min ?? ''}
      data-scale-max={scale?.max ?? ''}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium tracking-tight">{original.title}</h3>
        {scale ? (
          <Badge variant="outline" className="h-5 text-[11px]" data-testid="live-compare-shared">
            {copy.sharedScale}
          </Badge>
        ) : (
          <span className="text-[11px] text-muted-foreground">{copy.ownScales}</span>
        )}
      </header>
      {scale && original.archetype === 'timeseries' ? (
        <PairChart original={original} copy={copyModule} link={link} scale={scale} />
      ) : scale ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {sides.map((side) => (
            <div key={side.module.id} className="min-w-0 space-y-2">
              <p className="text-xs font-medium" style={{ color: seriesColor(side.tone) }}>
                {side.label}
              </p>
              <ScaleBars module={side.module} scale={scale} tone={side.tone} />
            </div>
          ))}
        </div>
      ) : null}
      {scale ? (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 self-start px-2 text-xs"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          {open ? copy.hideModules : copy.showModules}
        </Button>
      ) : null}
      {open || !scale ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {sides.map((side) => (
            <div key={side.module.id} className="min-w-0 space-y-1">
              <p className="text-xs font-medium" style={{ color: seriesColor(side.tone) }}>
                {side.label}
              </p>
              <ExplainedModule module={side.module} size="M" showHeader={false} />
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
