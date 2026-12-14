'use client';

// ranked_list — items in the order the read ranked them, each with the figure it is ranked by and
// a bar against the first measured one, so the gaps between ranks are visible at a glance.

import { rankedItemElement } from '@/components/live/ask/elements';
import { SelectableRow } from '@/components/live/ask/Selectable';
import { LiveEmpty } from '../../states/LiveStates';
import { useArchetypeCopy } from '../copy';
import { barPercent, maxMeasured } from '../format';
import {
  ActionButton,
  ArchetypeRoot,
  DeltaChip,
  EntityLabel,
  FigureValue,
  MoreLine,
  ReadContext,
  ToneBadge,
  ValueBar,
} from '../primitives';
import { type ArchetypeViewProps, ROWS_BY_SIZE } from '../types';

export function RankedListView({ module, data, size }: ArchetypeViewProps<'ranked_list'>) {
  const copy = useArchetypeCopy();
  const shown = data.items.slice(0, ROWS_BY_SIZE[size]);
  const hidden = data.items.length - shown.length + (data.more ?? 0);
  const sameUnit =
    new Set(data.items.map((item) => `${item.figure.unit}:${item.figure.currency ?? ''}`)).size ===
    1;
  const max = sameUnit ? maxMeasured(data.items.map((item) => item.figure.value)) : null;
  const showThumbs = size !== 'S';
  // The ranked figure's name heads its column once; rows ranked by different figures keep theirs.
  const oneFigure = new Set(shown.map((item) => item.figure.label)).size === 1;
  return (
    <ArchetypeRoot archetype="ranked_list" size={size}>
      <ReadContext>{data.rankedBy}</ReadContext>
      {shown.length === 0 ? (
        <LiveEmpty inline message={copy.noItems} />
      ) : (
        <ol className="flex flex-col divide-y">
          {shown.map((item, index) => (
            <SelectableRow
              className="flex min-w-0 flex-col gap-1.5 py-2 first:pt-0"
              data-rank={index + 1}
              element={rankedItemElement(item)}
              key={item.key}
              module={module}
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="w-4 shrink-0 pt-0.5 text-right text-muted-foreground text-xs tabular-nums"
                >
                  {index + 1}
                </span>
                {showThumbs && item.thumbnailUrl ? (
                  // biome-ignore lint/performance/noImgElement: platform thumbnails are signed, unoptimisable URLs
                  <img
                    alt=""
                    className="size-9 shrink-0 rounded-md object-cover"
                    loading="lazy"
                    src={item.thumbnailUrl}
                  />
                ) : null}
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex min-w-0 items-center gap-2">
                    {item.entity ? (
                      <EntityLabel entity={{ ...item.entity, name: item.label }} />
                    ) : (
                      <span className="truncate font-medium">{item.label}</span>
                    )}
                    {item.badge && size !== 'S' ? <ToneBadge badge={item.badge} /> : null}
                  </div>
                  {item.sublabel ? (
                    <span
                      className="truncate text-muted-foreground text-xs"
                      data-ranked-sublabel=""
                      title={item.sublabel}
                    >
                      {item.sublabel}
                    </span>
                  ) : null}
                  {item.secondary && size !== 'S' ? (
                    <span className="flex flex-wrap gap-x-3 text-muted-foreground text-xs">
                      {item.secondary.map((figure) => (
                        <span className="inline-flex items-baseline gap-1" key={figure.label}>
                          {figure.label}
                          <FigureValue
                            className="font-medium text-foreground"
                            compact
                            figure={figure}
                          />
                        </span>
                      ))}
                    </span>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <FigureValue compact figure={item.figure} />
                  {item.figure.delta ? (
                    <DeltaChip delta={item.figure.delta} figure={item.figure} />
                  ) : null}
                  {size !== 'S' && (index === 0 || !oneFigure) ? (
                    <span className="text-muted-foreground text-xs">{item.figure.label}</span>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center gap-2 pl-6">
                <ValueBar className="flex-1" percent={barPercent(item.figure.value, max)} />
                {item.action && size !== 'S' ? (
                  <ActionButton action={item.action} module={module} variant="ghost" />
                ) : null}
              </div>
              {item.figure.value == null && item.figure.note ? (
                <p className="pl-6 text-muted-foreground text-xs">{item.figure.note}</p>
              ) : null}
            </SelectableRow>
          ))}
        </ol>
      )}
      <MoreLine count={hidden} />
    </ArchetypeRoot>
  );
}
