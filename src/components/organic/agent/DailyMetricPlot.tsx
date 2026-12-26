'use client';

import type { OrganicChatPresentation } from '@continuum/contracts';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Metric = NonNullable<OrganicChatPresentation['metrics']>[number];
type DailyMetric = Metric & { points: NonNullable<Metric['points']> };

export function formatMetric(
  format: ReturnType<typeof useFormatter>,
  { value, unit }: Pick<Metric, 'value' | 'unit'>,
) {
  if (unit === 'percent' || unit === 'ratio')
    return format.number(unit === 'percent' ? value / 100 : value, {
      style: 'percent',
      maximumFractionDigits: 2,
    });
  if (unit === 'seconds')
    return format.number(value, { style: 'unit', unit: 'second', maximumFractionDigits: 1 });
  return format.number(value);
}

// Daily bars leave unobserved dates blank.
// Keep the interactive state here so scrubbing never updates the transcript.
function Plot({ metric }: { metric: DailyMetric }) {
  const [cursor, setCursor] = useState<number | null>(null);
  const t = useTranslations('organic');
  const format = useFormatter();
  const { points, unit } = metric;
  const start = Date.parse(points[0]!.day);
  const offset = (day: string) => (Date.parse(day) - start) / 86_400_000;
  const count = offset(points.at(-1)!.day) + 1;
  const index = cursor === null ? count - 1 : Math.min(cursor, count - 1);
  const day = new Date(start + index * 86_400_000).toISOString().slice(0, 10);
  const point = points.find((p) => p.day === day);
  const max = Math.max(0, ...points.map((p) => p.value));
  const min = Math.min(0, ...points.map((p) => p.value));
  const span = max - min || 1;
  const date = (day: string) =>
    format.dateTime(new Date(day), { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const label = t('chatResultMetric', { metric: metric.key });
  const value = point ? formatMetric(format, { value: point.value, unit }) : '—';
  const left = (day: string) => ((offset(day) + 0.5) / count) * 100 + '%';
  return (
    <div className="mt-3" data-daily-metric={metric.key}>
      <div className="flex items-center justify-between text-sm tabular-nums">
        <span className="text-muted-foreground">
          {date(points[0]!.day)} – {date(points.at(-1)!.day)}
        </span>
        <span className="flex items-baseline gap-2">
          <time dateTime={day} className="text-muted-foreground">
            {date(day)}
          </time>
          <strong>{value}</strong>
        </span>
      </div>
      <div
        className="relative mt-2 h-24 rounded-md focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
        dir="ltr"
      >
        <div
          className="absolute inset-x-0 border-t border-dashed border-foreground/10"
          style={{ top: '50%' }}
        />
        <div
          className="absolute inset-x-0 border-t border-foreground/15"
          style={{ bottom: (-min / span) * 100 + '%' }}
        />
        {points.map((p) => (
          <div
            key={p.day}
            aria-hidden="true"
            className={cn(
              'absolute min-h-0.5 -translate-x-1/2 rounded-xs',
              p.day === day ? 'bg-primary' : 'bg-primary/30',
            )}
            style={{
              left: left(p.day),
              width: 'min(2.25rem, ' + 72 / count + '%)',
              height: (Math.abs(p.value) * 100) / span + '%',
              bottom: ((Math.min(0, p.value) - min) / span) * 100 + '%',
            }}
          />
        ))}
        <input
          type="range"
          min={0}
          max={count - 1}
          step={1}
          value={index}
          aria-label={label}
          aria-valuetext={date(day) + ' · ' + value}
          className="absolute inset-0 m-0 size-full cursor-crosshair opacity-0"
          onChange={(event) => setCursor(event.currentTarget.valueAsNumber)}
          onPointerMove={(event) => {
            if (event.pointerType !== 'mouse') return;
            const box = event.currentTarget.getBoundingClientRect();
            const day = Math.floor(((event.clientX - box.left) * count) / box.width);
            setCursor(Math.max(0, Math.min(day, count - 1)));
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse' && !event.currentTarget.matches(':focus-visible'))
              setCursor(null);
          }}
          onBlur={() => setCursor(null)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setCursor(null);
          }}
        />
      </div>
    </div>
  );
}

export function DailyMetricPlot({ items }: { items: Metric[] }) {
  const t = useTranslations('organic');
  const format = useFormatter();
  const [key, setKey] = useState<string>();
  const series = items.filter((metric): metric is DailyMetric => !!metric.points?.length);
  const selected = series.find((metric) => metric.key === key) ?? series[0];
  if (!selected) return null;
  return (
    <>
      <div className="flex flex-wrap gap-x-3 gap-y-2 border-b border-foreground/10">
        {items.map((metric) => {
          const label = t('chatResultMetric', { metric: metric.key });
          const active = metric === selected;
          const content = (
            <>
              <span className="text-[23px] font-semibold leading-tight tracking-tight tabular-nums @lg:text-[28px]">
                {formatMetric(format, metric)}
              </span>
              <span
                className={cn('text-[13px]', active ? 'text-primary' : 'text-muted-foreground')}
              >
                {label}
              </span>
            </>
          );
          const style =
            'flex h-auto grow flex-col items-start gap-1 rounded-none border-b-2 border-transparent px-0 pb-2 pt-0';
          return metric.points?.length && series.length > 1 ? (
            <Button
              type="button"
              key={metric.key}
              aria-label={label}
              aria-pressed={active}
              variant="ghost"
              className={cn(style, active && 'border-b-primary')}
              onClick={() => setKey(metric.key)}
            >
              {content}
            </Button>
          ) : (
            <div className={style} key={metric.key}>
              {content}
            </div>
          );
        })}
      </div>
      <Plot key={selected.key} metric={selected} />
    </>
  );
}
