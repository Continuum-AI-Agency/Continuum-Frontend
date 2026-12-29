'use client';

// feed — what happened, newest first: who did it, to what, when, and the figure it moved (with its
// before/after as the figure's delta). A dot carries the tone; the words carry the meaning.
// A feed of posts or ads draws each one's picture beside its row, as a ranking does (cq 2026-W53
// B36): a fixed box, so a picture that loads late moves nothing, and an empty box for a row the
// platform gave no picture for, so the column stays straight. A feed with no picture draws none.

import type { LiveFeedItem } from '@continuum/contracts';
import { useRef } from 'react';
import { ImageOff } from '@/components/icons';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { LiveThumbnail } from '../../media/LiveThumbnail';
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
import { useOverflows } from '../useOverflows';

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

function FeedPicture({ src }: { src: string | undefined }) {
  const copy = useArchetypeCopy();
  return (
    <div
      className="relative size-9 shrink-0 overflow-hidden rounded-md bg-muted"
      data-feed-picture=""
    >
      <LiveThumbnail
        className="size-full object-cover"
        decoding="async"
        fallback={
          <div
            aria-hidden="true"
            className="flex size-full items-center justify-center text-muted-foreground"
            data-no-thumbnail=""
            title={copy.noThumbnail}
          >
            <ImageOff className="size-4" />
          </div>
        }
        src={src}
      />
    </div>
  );
}

export function FeedView({ module, data, size }: ArchetypeViewProps<'feed'>) {
  const copy = useArchetypeCopy();
  // The feed takes its card's height: rows the card cannot hold scroll inside the list, and the
  // "N more" line stays whole under them instead of past the card's edge. A list that scrolls is a
  // tab stop, so a keyboard reaches its last rows too.
  const list = useRef<HTMLOListElement>(null);
  const listScrolls = useOverflows(list);
  const shown: LiveFeedItem[] = data.items.slice(0, ROWS_BY_SIZE[size]);
  const hidden = data.items.length - shown.length + (data.more ?? 0);
  const showPictures = size !== 'S' && shown.some((item) => item.thumbnailUrl);
  return (
    <ArchetypeRoot archetype="feed" className="h-full" size={size}>
      {shown.length === 0 ? (
        <LiveEmpty inline message={copy.noItems} />
      ) : (
        <ol
          className="relative flex min-h-0 flex-col overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-[var(--live-primary)] focus-visible:-outline-offset-2"
          ref={list}
          {...(listScrolls ? { tabIndex: 0 } : {})}
        >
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
              {showPictures ? <FeedPicture src={item.thumbnailUrl} /> : null}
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
      <MoreLine className="shrink-0" count={hidden} />
    </ArchetypeRoot>
  );
}
