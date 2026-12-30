'use client';

// «Esta semana en el planner» on Ahora, as the approved S1/S2 draw it: one cell per day (today
// ringed in violet, a day with nothing dashed and saying so), each post with its picture (or its
// network's mark when the planner sends none), its title and its time or where it stands, and a
// sentence under the week on the days ahead that hold nothing and the next drafts waiting for
// approval. To read only: each post opens the planner on it, and «Abrir el planner» opens the week.
// Nothing here moves a post (owner, 28 Dec).

import type { LiveLocale } from '@continuum/contracts';
import { type ReactNode, useState } from 'react';
import { SquareArrowUpRight } from '@/components/icons';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { ahoraPlaceCopy } from './copy';
import { PlaceHead, PlaceMark } from './kit';
import type { PlannerPost, PlannerPostTone, PlannerWeekRead } from './placeReads';

const SUB_TONE: Record<PlannerPostTone, string> = {
  muted: 'text-[var(--live-ink-muted)]',
  bad: 'text-[var(--live-bad-ink)]',
  warn: 'text-[var(--live-warn-ink)]',
};

function Post({ post }: { post: PlannerPost }) {
  // A stored picture can have expired: one that does not load gives way to the network's mark.
  const [broken, setBroken] = useState(false);
  const picture = broken ? null : post.thumbnailUrl;
  return (
    <Link
      className={cn(
        'grid min-w-0 grid-cols-[26px_minmax(0,1fr)] items-center gap-1.5 rounded-md text-[11px] text-[var(--live-ink)] leading-[1.25] hover:underline focus-visible:outline-2 focus-visible:outline-ring',
        // A post that did not go out reads heavier, as on the approved screens.
        post.tone === 'bad' && 'font-semibold',
      )}
      data-event-id={post.id}
      data-testid="live-ahora-planner-post"
      href={post.href}
    >
      <span
        aria-hidden="true"
        className="relative grid h-8 w-[26px] place-items-center overflow-hidden rounded-[5px] bg-[var(--live-line-soft)]"
      >
        {picture ? (
          <>
            {/* biome-ignore lint/performance/noImgElement: a planner picture from any host, 26px. */}
            <img
              alt=""
              className="absolute inset-0 size-full object-cover"
              onError={() => setBroken(true)}
              src={picture}
            />
            <PlaceMark
              className="absolute right-0.5 bottom-0.5 size-2 ring-[1.5px] ring-[white]"
              mark={post.mark}
            />
          </>
        ) : (
          <PlaceMark mark={post.mark} />
        )}
      </span>
      <span className="min-w-0 truncate">
        {post.title}
        <small className={cn('block truncate text-[10.5px]', SUB_TONE[post.tone])}>
          {post.sub}
          {post.badge ? <span className="text-[var(--live-info-ink)]"> · {post.badge}</span> : null}
        </small>
      </span>
    </Link>
  );
}

export function AhoraPlanner({
  title,
  week,
  locale,
  tools,
}: {
  title: string;
  week: PlannerWeekRead;
  locale: LiveLocale;
  tools?: ReactNode;
}) {
  const copy = ahoraPlaceCopy(locale).planner;
  return (
    <div className="group/place relative min-w-0" data-testid="live-ahora-planner">
      <PlaceHead
        end={
          <Link
            className="inline-flex shrink-0 items-center gap-1 font-medium text-[12.5px] text-[var(--live-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-[13px]"
            data-open-planner=""
            href={week.href}
          >
            {copy.open}
            <SquareArrowUpRight aria-hidden="true" />
          </Link>
        }
        sub={week.span}
        title={title}
        tools={tools}
      />
      <ol className="mt-2.5 grid grid-cols-7 gap-2 max-md:grid-cols-2">
        {week.days.map((day) => (
          <li
            aria-current={day.today ? 'date' : undefined}
            className={cn(
              'flex min-h-[118px] min-w-0 flex-col gap-[5px] rounded-[10px] border p-[7px_7px_8px]',
              day.posts.length === 0
                ? 'border-[var(--live-line)] border-dashed'
                : 'border-[var(--live-line)] bg-[var(--live-raised)]',
              day.today &&
                'border-[var(--live-primary)] shadow-[0_0_0_2px_color-mix(in_srgb,var(--live-primary)_18%,transparent)]',
            )}
            data-day={day.day}
            data-testid="live-ahora-planner-day"
            key={day.day}
          >
            <span className="flex justify-between text-[11.5px] text-[var(--live-ink-muted)]">
              <b className="font-semibold text-[var(--live-ink)]">{day.label}</b>
              {day.today ? (
                <span className="font-semibold text-[var(--live-primary)]">{copy.today}</span>
              ) : null}
            </span>
            {day.posts.map((post) => (
              <Post key={post.id} post={post} />
            ))}
            {day.posts.length === 0 ? (
              <span className="mt-auto text-[11px] text-[var(--live-ink-faint)]">{copy.empty}</span>
            ) : null}
          </li>
        ))}
      </ol>
      {week.caption ? (
        <p
          className="mt-2 text-[13.5px] text-[var(--live-ink)]"
          data-testid="live-ahora-planner-caption"
        >
          {week.caption}
        </p>
      ) : null}
    </div>
  );
}
