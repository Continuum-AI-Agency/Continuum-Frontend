'use client';

// bubble_map (V2, F26) — angles placed on two named axes, a bubble's area a third figure: the
// brand's own angles in one colour, competitors' in another, with a word for each in the legend.
// A bubble with an unmeasured x or y cannot be placed and is listed as such instead of being
// drawn at zero. The four corners can carry a reading ("Espacio libre"). Under the map the bubbles
// are listed largest first with their figures — the list is what a small module and a screen
// reader read.

import type { BubbleMapData, LiveBubble, LiveSelectionElement } from '@continuum/contracts';
import { useMemo } from 'react';
import { CartesianGrid, Scatter, ScatterChart, XAxis, YAxis, ZAxis } from 'recharts';
import { SelectableRow } from '@/components/live/ask';
import { Badge } from '@/components/ui/badge';
import { type ChartConfig, ChartContainer, ChartTooltip } from '@/components/ui/chart';
import { cn } from '@/lib/utils';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { fitClass } from '../fit';
import { formatAxisValue, formatFigureValue } from '../format';
import { ArchetypeRoot, Caption, FigureValue, MoreLine, seriesColor } from '../primitives';
import { type ArchetypeSize, type ArchetypeViewProps, ROWS_BY_SIZE } from '../types';

const CHART_HEIGHT: Record<ArchetypeSize, string> = { S: 'h-0', M: 'h-48', L: 'h-64', XL: 'h-72' };
const OWNER_SLOT = { own: 0, competitor: 2 } as const;

type Placed = { x: number; y: number; z: number; bubble: LiveBubble };

/** Bubbles that can be placed (x and y measured); size falls back to the smallest mark. */
export function placeBubbles(data: BubbleMapData): {
  own: Placed[];
  competitor: Placed[];
  unplaced: LiveBubble[];
} {
  const own: Placed[] = [];
  const competitor: Placed[] = [];
  const unplaced: LiveBubble[] = [];
  for (const bubble of data.bubbles) {
    if (bubble.x.value == null || bubble.y.value == null) {
      unplaced.push(bubble);
      continue;
    }
    const placed = {
      x: bubble.x.value,
      y: bubble.y.value,
      z: Math.max(0, bubble.size.value ?? 0),
      bubble,
    };
    (bubble.owner === 'own' ? own : competitor).push(placed);
  }
  return { own, competitor, unplaced };
}

function BubbleTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: readonly { payload?: Placed }[];
}) {
  const locale = useArchetypeLocale();
  const copy = useArchetypeCopy();
  const placed = payload?.[0]?.payload;
  if (!active || !placed) return null;
  const { bubble } = placed;
  return (
    <div className="grid min-w-40 gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <span className="font-medium">{bubble.label}</span>
      <span className="text-muted-foreground">
        {bubble.owner === 'own' ? copy.own : (bubble.ownerName ?? copy.competitor)}
        {bubble.angle ? ` · ${bubble.angle}` : ''}
      </span>
      {[bubble.x, bubble.y, bubble.size].map((figure) => (
        <span className="flex justify-between gap-3" key={figure.label}>
          <span className="text-muted-foreground">{figure.label}</span>
          <span className="font-medium tabular-nums">
            {formatFigureValue(figure, locale, { compact: true })}
          </span>
        </span>
      ))}
    </div>
  );
}

const CORNERS = [
  ['topLeft', 'top-1 left-14'],
  ['topRight', 'top-1 right-2 text-right'],
  ['bottomLeft', 'bottom-9 left-14'],
  ['bottomRight', 'bottom-9 right-2 text-right'],
] as const;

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
  const { own, competitor, unplaced } = useMemo(() => placeBubbles(data), [data]);
  const drawChart = size !== 'S' && own.length + competitor.length > 0;
  const ranked = useMemo(
    () => [...data.bubbles].sort((a, b) => (b.size.value ?? -1) - (a.size.value ?? -1)),
    [data.bubbles],
  );
  const shown = ranked.slice(0, ROWS_BY_SIZE[size]);
  const config = {
    own: { label: copy.own, color: seriesColor(OWNER_SLOT.own) },
    competitor: { label: copy.competitor, color: seriesColor(OWNER_SLOT.competitor) },
  } satisfies ChartConfig;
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
        <div>
          {/* The quadrant names sit on the chart's own box, so axis labels that wrap below a
              narrow chart never run into them. */}
          <div className="relative">
            <ChartContainer
              aria-hidden="true"
              className={cn('aspect-auto w-full', CHART_HEIGHT[size], fitClass.chart)}
              config={config}
              data-testid="live-bubble-chart"
            >
              <ScatterChart
                accessibilityLayer={false}
                margin={{ left: 0, right: 8, top: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="2 4" />
                <XAxis
                  axisLine={false}
                  dataKey="x"
                  name={data.x.label}
                  tickFormatter={(value: number) =>
                    formatAxisValue(value, data.x.unit, data.x.currency, locale)
                  }
                  tickLine={false}
                  type="number"
                />
                <YAxis
                  axisLine={false}
                  dataKey="y"
                  name={data.y.label}
                  tickFormatter={(value: number) =>
                    formatAxisValue(value, data.y.unit, data.y.currency, locale)
                  }
                  tickLine={false}
                  type="number"
                  width={56}
                />
                <ZAxis dataKey="z" range={size === 'M' ? [40, 400] : [60, 900]} type="number" />
                <ChartTooltip content={<BubbleTooltip />} cursor={false} />
                <Scatter
                  data={competitor}
                  fill="var(--color-competitor)"
                  fillOpacity={0.55}
                  isAnimationActive={false}
                  name="competitor"
                  stroke="var(--color-competitor)"
                />
                <Scatter
                  data={own}
                  fill="var(--color-own)"
                  fillOpacity={0.7}
                  isAnimationActive={false}
                  name="own"
                  stroke="var(--color-own)"
                />
              </ScatterChart>
            </ChartContainer>
            {data.quadrants
              ? CORNERS.map(([corner, position]) =>
                  data.quadrants?.[corner] ? (
                    <span
                      className={cn(
                        'pointer-events-none absolute max-w-[40%] truncate text-[11px] text-muted-foreground',
                        position,
                      )}
                      data-quadrant={corner}
                      key={corner}
                    >
                      {data.quadrants[corner]}
                    </span>
                  ) : null,
                )
              : null}
          </div>
          <div className="mt-1 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)_minmax(0,auto)] gap-2 text-[11px] text-muted-foreground">
            <span>{data.x.lowLabel ?? ''}</span>
            <span className="text-center font-medium">{data.x.label}</span>
            <span className="text-right">{data.x.highLabel ?? ''}</span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {data.y.label}
            {data.y.lowLabel || data.y.highLabel
              ? ` (${data.y.lowLabel ?? ''} → ${data.y.highLabel ?? ''})`
              : ''}
          </p>
        </div>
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
