'use client';

// kpi_strip — a row of figures read over one window. Columns follow the container's width (two on
// a rail, up to four across the focus), never the module's size alone. Each figure's cell is its
// own container, so on the fitted canvas a figure grows with its cell and the piece (fitClass);
// there the strip also spreads over the piece's height, and a wide piece with height to spare
// wraps it into balanced rows (kpiFitColumns) so the figures grow instead of the empty card.

import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { fitClass } from '../fit';
import {
  ArchetypeRoot,
  DeltaChip,
  FigureValue,
  figureValueClass,
  ReadContext,
} from '../primitives';
import type { ArchetypeViewProps } from '../types';

/**
 * Columns a KPI strip takes in a wide piece with height to spare (archetypes.module.css): rows of
 * at most three, balanced (four as two by two, five as three and two), so no figure sits alone
 * under a full row and each figure gets a cell wide enough to grow into the piece's height.
 */
export function kpiFitColumns(count: number): number {
  if (count <= 3) return Math.max(1, count);
  if (count === 4) return 2;
  if (count <= 6) return 3;
  return 4;
}

export function KpiStripView({ data, size }: ArchetypeViewProps<'kpi_strip'>) {
  const shown = size === 'S' ? data.figures.slice(0, 4) : data.figures;
  return (
    <ArchetypeRoot archetype="kpi_strip" size={size}>
      <dl
        style={{ '--kpi-fit-columns': kpiFitColumns(shown.length) } as CSSProperties}
        className={cn(
          'grid grid-cols-2 gap-x-4 gap-y-3',
          fitClass.strip,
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
      {data.window ? <ReadContext>{data.window}</ReadContext> : null}
    </ArchetypeRoot>
  );
}
