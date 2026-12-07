'use client';

// kpi_strip — a row of figures read over one window. Columns follow the container's width (two on
// a rail, up to four across the focus), never the module's size alone. Each figure's cell is its
// own container, so on the fitted canvas a figure grows with its cell and the piece (fitClass).

import { cn } from '@/lib/utils';
import { fitClass } from '../fit';
import { ArchetypeRoot, Caption, DeltaChip, FigureValue, figureValueClass } from '../primitives';
import type { ArchetypeViewProps } from '../types';

export function KpiStripView({ data, size }: ArchetypeViewProps<'kpi_strip'>) {
  const shown = size === 'S' ? data.figures.slice(0, 4) : data.figures;
  return (
    <ArchetypeRoot archetype="kpi_strip" size={size}>
      <dl
        className={cn(
          'grid grid-cols-2 gap-x-4 gap-y-3',
          shown.length >= 3 && '@md/archetype:grid-cols-3',
          // Rows stay balanced: five figures sit on one row, six on two rows of three, never a
          // full row with one figure orphaned under it.
          shown.length === 4 && '@2xl/archetype:grid-cols-4',
          shown.length === 5 && '@2xl/archetype:grid-cols-5',
          shown.length >= 7 && '@2xl/archetype:grid-cols-4',
        )}
      >
        {shown.map((figure) => (
          <div
            className="@container/kpi flex min-w-0 flex-col gap-0.5 border-l-2 border-border pl-2.5"
            key={figure.label}
          >
            <dt className="truncate text-muted-foreground text-xs" title={figure.label}>
              {figure.label}
            </dt>
            <dd className="flex min-w-0 flex-col gap-0.5">
              <FigureValue
                className={cn(figureValueClass('strip', size), fitClass.figure)}
                compact
                figure={figure}
              />
              {figure.delta ? <DeltaChip delta={figure.delta} figure={figure} /> : null}
              {figure.value == null && figure.note ? (
                <span className="text-muted-foreground text-xs leading-snug">{figure.note}</span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      {data.window ? <Caption>{data.window}</Caption> : null}
    </ArchetypeRoot>
  );
}
