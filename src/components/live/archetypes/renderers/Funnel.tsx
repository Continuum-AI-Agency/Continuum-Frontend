'use client';

// funnel — stages from first touch to result, each bar as wide as its volume against the first
// stage, with the conversion from the step before written between them. The stage where the most
// volume is lost (the read's `leakKey`) is named in words and marked.

import { liveNumberFormat } from '@continuum/contracts';
import { TrendingDown } from '@/components/icons';
import { funnelStageElement } from '@/components/live/ask/elements';
import { SelectableRow } from '@/components/live/ask/Selectable';
import { cn } from '@/lib/utils';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { barPercent, maxMeasured } from '../format';
import { ArchetypeRoot, FigureValue } from '../primitives';
import type { ArchetypeViewProps } from '../types';

function conversionLabel(fraction: number, locale: string): string {
  return liveNumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: fraction < 0.01 ? 2 : 1,
  }).format(fraction);
}

export function FunnelView({ module, data, size }: ArchetypeViewProps<'funnel'>) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const max = maxMeasured(data.stages.map((stage) => stage.figure.value));
  return (
    <ArchetypeRoot archetype="funnel" size={size}>
      <ol className="flex flex-col gap-1">
        {data.stages.map((stage, index) => {
          const leak = data.leakKey === stage.key;
          const width = barPercent(stage.figure.value, max);
          return (
            <SelectableRow
              className="flex min-w-0 flex-col gap-1"
              data-leak={leak ? 'true' : undefined}
              data-stage={stage.key}
              element={funnelStageElement(stage)}
              key={stage.key}
              module={module}
            >
              {index > 0 && stage.fromPrevious != null ? (
                <p
                  className={cn(
                    'flex items-center gap-1 pl-2 text-xs tabular-nums',
                    leak ? 'font-medium text-destructive-ink' : 'text-muted-foreground',
                  )}
                >
                  {leak ? (
                    <TrendingDown aria-hidden="true" className="size-3" />
                  ) : (
                    <span aria-hidden="true">↓</span>
                  )}
                  {conversionLabel(stage.fromPrevious, locale)}
                  <span className="sr-only">{copy.fromPrevious}</span>
                  {leak ? <span>· {copy.biggestDrop}</span> : null}
                </p>
              ) : null}
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative h-7 min-w-0 flex-1 overflow-hidden rounded-md bg-muted/60">
                  {width != null ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 rounded-md"
                      style={{
                        width: `${Math.max(width, 1.5)}%`,
                        background: leak ? 'var(--destructive)' : 'var(--live-series-1)',
                        // Light enough that the stage's label stays legible on top of it.
                        opacity: leak
                          ? 0.3
                          : 0.4 - 0.18 * (index / Math.max(data.stages.length - 1, 1)),
                      }}
                    />
                  ) : null}
                  <span className="relative flex h-full items-center truncate px-2 font-medium text-xs">
                    {stage.label}
                  </span>
                </div>
                <FigureValue
                  className={cn('w-20 shrink-0 text-right', size === 'S' ? 'text-sm' : 'text-base')}
                  compact
                  figure={stage.figure}
                />
              </div>
            </SelectableRow>
          );
        })}
      </ol>
    </ArchetypeRoot>
  );
}
