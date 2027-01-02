'use client';

import { useLocale, useTranslations } from 'next-intl';

// Choosing which posts a rule watches, by looking at them.
//
// The field this replaces asked for platform post ids pasted by hand — strings
// like 17912345678901234, which nobody recognises, nobody remembers, and which
// fail silently when one digit is wrong: the rule simply never fires and nothing
// says why.
//
// Decisions worth knowing before changing this file:
// - A thumbnail grid, following AdSnapshotGrid in Brand Spy. Posts are things
//   people recognise by sight, which is why Instagram shows a grid and not a
//   list of titles.
// - The id is never displayed. It is the machine's handle on a post, not a
//   person's.
// - A chosen post that is no longer in the fetched window still counts and is
//   still removable. Dropping ids the picker cannot show would silently change
//   a rule just by opening it.
// - History loads a window at a time, because the route returns at most 25 posts
//   per request. A client who posts daily would otherwise be unable to point a
//   rule at anything older than a couple of weeks.
// - The empty state still offers to look further back. Short-circuiting to "no
//   posts" hid the only way out of a window that happened to be empty, which is
//   exactly what a recent-but-not-this-week post produced.

import React from 'react';
import { Check, ImageOff, RefreshCw } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { OrganicPost } from '@/lib/schemas/organicMetrics';
import { cn } from '@/lib/utils';

const SKELETON_KEYS = ['a', 'b', 'c', 'd', 'e', 'f'];

function postDay(post: OrganicPost, locale: string): string {
  if (post.timestamp === undefined) return '';
  const at = new Date(post.timestamp);
  return Number.isNaN(at.getTime())
    ? ''
    : at.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

function postKind(post: OrganicPost): string | null {
  const kind = post.mediaProductType ?? post.mediaType;
  if (kind === undefined || kind === null) return null;
  const word = kind.toLowerCase();
  if (word.includes('reel')) return 'Reel';
  if (word.includes('carousel')) return 'Carousel';
  if (word.includes('story')) return 'Story';
  if (word.includes('video')) return 'Video';
  return null;
}

function RefreshButton({
  isRefreshing,
  onRefresh,
}: {
  isRefreshing: boolean;
  onRefresh: () => void;
}) {
  const uiText = useTranslations('organic');
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-5 shrink-0 gap-1 px-1.5 text-2xs"
      disabled={isRefreshing}
      onClick={onRefresh}
    >
      <RefreshCw className={cn('h-3 w-3', isRefreshing && 'animate-spin')} />
      {isRefreshing ? uiText('reading_874bfa5') : uiText('refresh_0e91610')}
    </Button>
  );
}

function PostTile({
  post,
  selected,
  onToggle,
}: {
  post: OrganicPost;
  selected: boolean;
  onToggle: () => void;
}) {
  const uiText = useTranslations('organic');
  const uiLocale = useLocale();
  const thumbnail = post.thumbnailUrl ?? post.mediaUrl ?? null;
  const kind = postKind(post);
  const day = postDay(post, uiLocale);

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      className={cn(
        'group flex flex-col overflow-hidden rounded-lg border text-left transition-colors',
        'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
        selected ? 'border-primary bg-primary/5' : 'hover:bg-muted/40',
      )}
    >
      <span className="relative block aspect-[4/5] w-full bg-muted">
        {thumbnail === null ? (
          <span className="grid h-full w-full place-items-center text-muted-foreground">
            <ImageOff className="h-4 w-4" />
          </span>
        ) : (
          // Instagram serves these from a CDN that rejects Next's optimiser, and
          // they are short-lived signed URLs, so a plain img is the honest choice.
          // biome-ignore lint/performance/noImgElement: see the note above
          <img src={thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" />
        )}
        <span
          aria-hidden
          className={cn(
            'absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full border text-background transition-colors',
            selected ? 'border-primary bg-primary' : 'border-white/70 bg-black/30',
          )}
        >
          {selected ? <Check className="h-2.5 w-2.5" /> : null}
        </span>
        {kind === null ? null : (
          <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 py-0.5 text-2xs text-white">
            {kind}
          </span>
        )}
      </span>
      <span className="flex flex-col gap-0.5 p-1.5">
        {day === '' ? null : <span className="text-2xs text-muted-foreground">{day}</span>}
        <span className="line-clamp-2 text-2xs leading-snug">
          {post.caption?.trim() === '' || post.caption === undefined ? (
            <span className="text-muted-foreground italic">{uiText('no_caption_b7e50ba')}</span>
          ) : (
            post.caption
          )}
        </span>
      </span>
    </button>
  );
}

export function PostPicker({
  posts,
  selectedIds,
  isLoading,
  error,
  hasAccount = true,
  isRefreshing = false,
  onRefresh,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  onChange,
}: {
  posts: OrganicPost[];
  selectedIds: string[];
  isLoading: boolean;
  error: boolean;
  hasAccount?: boolean;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  onChange: (next: string[]) => void;
}) {
  const uiText = useTranslations('organic');
  // Null shows every loaded post. An array narrows the grid to the posts that were
  // chosen at the moment the view was opened — a snapshot, not the live
  // selection, so a post unchosen by a stray click stays on screen, unticked, and
  // can be ticked again in place. Tracking the live selection would make it
  // vanish, and send the person back to searching the whole list for it.
  const [chosenView, setChosenView] = React.useState<string[] | null>(null);

  const shown = new Set(posts.map((post) => post.id));
  const missing = selectedIds.filter((id) => !shown.has(id));
  const visible =
    chosenView === null ? posts : posts.filter((post) => chosenView.includes(post.id));

  const toggle = (id: string) => {
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((chosen) => chosen !== id)
        : [...selectedIds, id],
    );
  };

  // Named before the empty grid, because "no account" and "no posts" produced the
  // same sentence and the wrong one sent us looking for missing posts twice.
  if (!hasAccount) {
    return (
      <p className="rounded-md border bg-muted/30 px-2.5 py-2 text-2xs text-muted-foreground">
        {uiText('no_instagram_account_is_connected_to_this_bra_b293ead')}
      </p>
    );
  }

  if (isLoading) {
    return (
      <div className="grid grid-cols-3 gap-2">
        {SKELETON_KEYS.map((key) => (
          <Skeleton key={key} className="aspect-[4/5] rounded-lg" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <p className="rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-2 text-2xs text-destructive">
        {uiText('could_not_load_your_posts_the_rule_keeps_whic_2e5df7f')}
      </p>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="flex flex-col gap-2 rounded-md border bg-muted/30 px-2.5 py-2">
        <p className="text-2xs text-muted-foreground">
          {hasMore
            ? uiText('no_posts_in_this_stretch_of_history_fc30f68')
            : uiText('no_published_posts_found_on_this_account_7ccd024')}
        </p>
        <div className="flex items-center gap-1.5">
          {hasMore && onLoadMore !== undefined ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-2xs"
              disabled={isLoadingMore}
              onClick={onLoadMore}
            >
              {isLoadingMore ? uiText('loading_ba3bbbe') : uiText('look_further_back_55decdb')}
            </Button>
          ) : null}
          {onRefresh === undefined ? null : (
            <RefreshButton isRefreshing={isRefreshing} onRefresh={onRefresh} />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-2xs text-muted-foreground">
          {selectedIds.length === 0
            ? uiText('none_chosen_yet_ac66660')
            : uiText('postsChosenOf', { chosen: selectedIds.length, total: posts.length })}
        </span>
        <div className="flex items-center gap-1">
          {onRefresh === undefined ? null : (
            <RefreshButton isRefreshing={isRefreshing} onRefresh={onRefresh} />
          )}
          {selectedIds.length === 0 && chosenView === null ? null : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-5 px-1.5 text-2xs"
              onClick={() => setChosenView(chosenView === null ? [...selectedIds] : null)}
            >
              {chosenView === null
                ? uiText('showChosenCount', { count: selectedIds.length })
                : uiText('show_all_2150d8d')}
            </Button>
          )}
          {selectedIds.length === 0 ? null : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-5 px-1.5 text-2xs"
              onClick={() => onChange([])}
            >
              {uiText('clear_83b12c2')}
            </Button>
          )}
        </div>
      </div>

      {/* No inner scroll, on purpose. This grid had `max-h-72` and its own
          scrollbar, and 288px is SHORTER than one row: a tile is a 4:5 thumbnail
          over a date and two lines of caption, which comes to about 300px at this
          panel's width. So the first row was always cut across the caption — the
          one part of a tile a person picks a post BY — and the scrollbar only moved
          the cut somewhere else. Any fixed height has that failure mode here,
          because the row height follows the column width and the panel is
          resizable. The form body (`min-h-0 flex-1 overflow-y-auto`) is already a
          scroll container, so this grows and that one scrolls. */}
      <div className="grid grid-cols-3 gap-2">
        {visible.map((post) => (
          <PostTile
            key={post.id}
            post={post}
            selected={selectedIds.includes(post.id)}
            onToggle={() => toggle(post.id)}
          />
        ))}
      </div>

      {hasMore && onLoadMore !== undefined && chosenView === null ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 self-start text-2xs"
          disabled={isLoadingMore}
          onClick={onLoadMore}
        >
          {isLoadingMore ? uiText('loading_ba3bbbe') : uiText('load_older_posts_cddb751')}
        </Button>
      ) : null}

      {missing.length === 0 ? null : (
        <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5">
          <span className="text-2xs text-muted-foreground">
            {uiText('count_plural_one_chosen_post_outside_this_lis_bb9c81b', {
              count: missing.length,
            })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-5 shrink-0 px-1.5 text-2xs"
            onClick={() => onChange(selectedIds.filter((id) => shown.has(id)))}
          >
            {uiText('remove_c3812fc')}
          </Button>
        </div>
      )}
    </div>
  );
}
