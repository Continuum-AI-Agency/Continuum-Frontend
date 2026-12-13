'use client';

// bubble_map (V2, F26) — angles placed on two named axes, a bubble's area a third figure: the
// brand's own angles in one colour, competitors' in another, with a word for each in the legend.
// The map is the map form's own drawing (forms/families/map.tsx).
// A bubble with an unmeasured x or y cannot be placed and is listed as such instead of being
// drawn at zero. The four corners can carry a reading ("Espacio libre"). Under the map the bubbles
// are listed largest first with their figures — the list is what a small module and a screen
// reader read.

import type { LiveBubble, LiveSelectionElement } from '@continuum/contracts';
import { useMemo } from 'react';
import { SelectableRow } from '@/components/live/ask';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { BubbleChart, OWNER_SLOT } from '../../forms/families/map';
import { bubblesShape } from '../../forms/shape';
import { FittedSlot } from '../../forms/slot';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { fitClass } from '../fit';
import { ArchetypeRoot, Caption, FigureValue, MoreLine, seriesColor } from '../primitives';
import { type ArchetypeViewProps, ROWS_BY_SIZE } from '../types';

export { placeBubbles } from '../../forms/shape';

/**
 * A competitor's name in the list. The Backend folds the other owners of a shared angle into a
 * trailing "+N"; the name truncates, the count never does, and the whole name is the title.
 */
function OwnerBadge({ name }: { name: string }) {
  const folded = /^(.*\S)\s(\+\d+)$/.exec(name);
  const head = folded?.[1] ?? name;
  const more = folded?.[2] ?? null;
  return (
    <Badge className="min-w-0 max-w-44 shrink" title={name} variant="outline">
      <span className="min-w-0 truncate">{head}</span>
      {more ? <span className="shrink-0 tabular-nums">{more}</span> : null}
    </Badge>
  );
}

export function BubbleMapView({ module, data, size }: ArchetypeViewProps<'bubble_map'>) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const shape = useMemo(() => bubblesShape(data), [data]);
  const unplaced = shape.unplaced;
  const drawChart = size !== 'S' && shape.placed.length > 0;
  const ranked = useMemo(
    () => [...data.bubbles].sort((a, b) => (b.size.value ?? -1) - (a.size.value ?? -1)),
    [data.bubbles],
  );
  const shown = ranked.slice(0, ROWS_BY_SIZE[size]);
  const element = (bubble: LiveBubble): LiveSelectionElement => ({
    kind: 'point',
    label: bubble.label,
    key: bubble.key,
    ...(bubble.size.value == null
      ? {}
      : { value: bubble.size.value, unit: bubble.size.currency ?? bubble.size.unit }),
  });
  return (
    <ArchetypeRoot archetype="bubble_map" size={size}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs">
        <Caption>{copy.bubbleSize(data.sizeLabel)}</Caption>
        <ul className="flex gap-3" data-testid="live-bubble-legend">
          {(['own', 'competitor'] as const).map((owner) => (
            <li className="inline-flex items-center gap-1.5" key={owner}>
              <span
                aria-hidden="true"
                className="size-2.5 rounded-full"
                style={{ background: seriesColor(OWNER_SLOT[owner]) }}
              />
              <span className="text-muted-foreground">
                {owner === 'own' ? copy.own : copy.competitor}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {drawChart ? (
        <FittedSlot className={cn('w-full', fitClass.chart)}>
          <div aria-hidden="true" data-testid="live-bubble-chart">
            <BubbleChart decorative locale={locale} shape={shape} size={size} />
          </div>
        </FittedSlot>
      ) : null}
      <ul className="flex flex-col gap-1.5" data-testid="live-bubble-list">
        {shown.map((bubble) => (
          <SelectableRow
            className="flex min-w-0 items-center gap-2"
            data-owner={bubble.owner}
            element={element(bubble)}
            key={bubble.key}
            module={module}
          >
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full"
              style={{ background: seriesColor(OWNER_SLOT[bubble.owner]) }}
            />
            <span className="min-w-0 flex-1 truncate">
              {bubble.label}
              {bubble.angle && bubble.angle !== bubble.label ? (
                <span className="ml-1.5 text-muted-foreground text-xs">{bubble.angle}</span>
              ) : null}
            </span>
            {bubble.owner === 'competitor' && bubble.ownerName ? (
              <OwnerBadge name={bubble.ownerName} />
            ) : null}
            <FigureValue compact figure={bubble.size} />
          </SelectableRow>
        ))}
      </ul>
      <MoreLine count={ranked.length - shown.length} />
      {unplaced.length > 0 && size !== 'S' ? (
        <p className="text-muted-foreground text-xs" data-unplaced={unplaced.length}>
          {copy.notPlaced}: {unplaced.map((bubble) => bubble.label).join(', ')}
        </p>
      ) : null}
    </ArchetypeRoot>
  );
}
