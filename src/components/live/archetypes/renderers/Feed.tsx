'use client';

// feed — what happened, newest first: who did it, to what, when, and the figure it moved (with its
// before/after as the figure's delta). A dot carries the tone; the words carry the meaning.

import type { LiveFeedItem } from '@continuum/contracts';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { LiveEmpty } from '../../states/LiveStates';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { formatLiveDate } from '../format';
import {
  ActionButton,
  ArchetypeRoot,
  DeltaChip,
  EntityLabel,
  FigureValue,
  MoreLine,
  ToneDot,
} from '../primitives';
import { type ArchetypeViewProps, ROWS_BY_SIZE } from '../types';

function FeedTime({ at }: { at: string }) {
  const locale = useArchetypeLocale();
  const time = Date.parse(at);
  if (Number.isNaN(time)) return <span className="text-muted-foreground text-xs">{at}</span>;
  return (
    <time
      className="shrink-0 text-muted-foreground text-xs tabular-nums"
      dateTime={at}
      title={formatLiveDate(at, locale, { withTime: true, withYear: true })}
    >
      {formatRelativeTime(at, Date.now(), locale)}
    </time>
  );
}

export function FeedView({ module, data, size }: ArchetypeViewProps<'feed'>) {
  const copy = useArchetypeCopy();
  const shown: LiveFeedItem[] = data.items.slice(0, ROWS_BY_SIZE[size]);
  const hidden = data.items.length - shown.length + (data.more ?? 0);
  return (
    <ArchetypeRoot archetype="feed" size={size}>
      {shown.length === 0 ? (
        <LiveEmpty inline message={copy.noItems} />
      ) : (
        <ol className="relative flex flex-col">
          {shown.map((item, index) => (
            <li
              className="relative flex min-w-0 gap-3 pb-3 last:pb-0"
              data-feed-kind={item.kind}
              key={item.id}
            >
              {index < shown.length - 1 ? (
                <span
                  aria-hidden="true"
                  className="absolute top-3.5 bottom-0 left-[3px] w-px bg-border"
                />
              ) : null}
              <ToneDot className="mt-1.5" tone={item.tone ?? 'neutral'} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex min-w-0 items-baseline justify-between gap-2">
                  <p className="min-w-0 font-medium leading-snug">{item.title}</p>
                  <FeedTime at={item.at} />
                </div>
                {item.body && size !== 'S' ? (
                  <p
                    className="line-clamp-1 text-muted-foreground text-xs leading-snug"
                    data-feed-body=""
                    title={item.body}
                  >
                    {item.body}
                  </p>
                ) : null}
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {item.actor ? <span className="text-muted-foreground">{item.actor}</span> : null}
                  {/* The entity's tag only when the title does not already name it. */}
                  {item.entity && size !== 'S' && !item.title.includes(item.entity.name) ? (
                    <EntityLabel className="text-xs" entity={item.entity} />
                  ) : null}
                  {item.figure ? (
                    <span className="inline-flex items-baseline gap-1.5">
                      <span className="text-muted-foreground">{item.figure.label}</span>
                      <FigureValue compact figure={item.figure} />
                      {item.figure.delta ? (
                        <DeltaChip delta={item.figure.delta} figure={item.figure} />
                      ) : null}
                    </span>
                  ) : null}
                  {item.action && size !== 'S' ? (
                    <ActionButton action={item.action} module={module} variant="ghost" />
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <MoreLine count={hidden} />
    </ArchetypeRoot>
  );
}
