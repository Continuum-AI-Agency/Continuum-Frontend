'use client';

// metric_hero — one figure that matters, big: its value, its change, the goal it is read against,
// one sentence of meaning and a small trend. Not a chart: the number is the message.

import { cn } from '@/lib/utils';
import { useArchetypeCopy } from '../copy';
import { fitClass } from '../fit';
import {
  ArchetypeRoot,
  DeltaChip,
  FigureValue,
  figureValueClass,
  NotMeasuredNote,
  Sparkline,
  ToneBadge,
} from '../primitives';
import type { ArchetypeViewProps } from '../types';

export function MetricHeroView({ data, size }: ArchetypeViewProps<'metric_hero'>) {
  const copy = useArchetypeCopy();
  const { figure, target, context, spark, badge } = data;
  return (
    <ArchetypeRoot archetype="metric_hero" size={size}>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <p className="truncate text-muted-foreground text-xs">{figure.label}</p>
          {badge ? <ToneBadge badge={badge} /> : null}
        </div>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <FigureValue
            className={cn(figureValueClass('hero', size), fitClass.hero)}
            figure={figure}
          />
          {figure.delta ? <DeltaChip delta={figure.delta} figure={figure} /> : null}
        </div>
        {/* Its own line, clear of the dash above: a hero figure's glyphs reach past its line. */}
        <NotMeasuredNote className="mt-1.5" figure={figure} />
      </div>
      {target ? (
        <p
          className="flex flex-wrap items-baseline gap-1.5 text-muted-foreground text-xs"
          data-testid="live-target"
        >
          <span>{target.label || copy.target}</span>
          <FigureValue className="font-medium text-foreground text-xs" figure={target} />
        </p>
      ) : null}
      {size !== 'S' && spark && spark.length > 1 ? <Sparkline points={spark} /> : null}
      {context ? (
        <p className="text-muted-foreground text-xs leading-snug @md/archetype:text-sm">
          {context}
        </p>
      ) : null}
    </ArchetypeRoot>
  );
}
