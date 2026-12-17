'use client';

// The canvas's lede (stage 6): the quiet lines between Jaina's brief and the key-figure band. First
// the board filter (LiveFilterBar) — one bare line with a hairline, its applied chips in violet —
// then, only when Jaina has something open, her suggestions on one line with "+N more". No box: it
// reads as part of the page. On a phone the filter folds into its icon (a violet dot when a filter
// is applied) that opens the line; the suggestion keeps the rest of that row.
//
// It takes no props and is memoized: a realtime fold re-renders the canvas view, never this. With
// no Backend behind the page (`offline`: the gallery) nothing here fetches; it draws only what the
// cache was seeded with.

import { motion, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { memo, useId, useState } from 'react';
import { ListFilter } from '@/components/icons';
import { LiveFilterBar } from '@/components/live/filters/LiveFilterBar';
import { ScoutOvernight } from '@/components/live/scout/ScoutOvernight';
import { SuggestionsStrip } from '@/components/live/suggestions/SuggestionsStrip';
import { useHeldLiveFilter } from '@/lib/live/filters';
import { cn } from '@/lib/utils';
import { enterDelay, LIVE_DURATION, LIVE_EASE, LIVE_ENTER_RISE } from '../motion/tokens';
import { useLiveContext } from '../shell/LiveContext';

export const CanvasLede = memo(function CanvasLede() {
  const t = useTranslations('dashboard');
  const reduce = useReducedMotion();
  const { brandId, canvasId: openedCanvasId, shownCanvasId, offline } = useLiveContext();
  const canvasId = shownCanvasId ?? null;
  const held = useHeldLiveFilter(brandId, canvasId);
  const [open, setOpen] = useState(false);
  const barId = useId();
  // Offline, the filter draws only a seeded one: its own read would reach for the Backend.
  const filterShown = Boolean(canvasId) && (!offline || held.filter !== null);
  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2 empty:hidden"
      data-testid="live-canvas-lede"
      initial={reduce ? false : { opacity: 0, y: LIVE_ENTER_RISE }}
      transition={{ duration: LIVE_DURATION.enter, ease: LIVE_EASE.enter, delay: enterDelay(1) }}
    >
      {filterShown ? (
        <button
          type="button"
          aria-controls={barId}
          aria-expanded={open}
          aria-label={t('live_filter_label')}
          className={cn(
            'relative inline-flex size-8 pointer-coarse:size-[44px] shrink-0 items-center justify-center rounded-full text-[var(--live-ink-muted)] transition-colors hover:text-[var(--live-ink)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:hidden',
            open && 'text-[var(--live-primary)]',
          )}
          data-testid="live-filter-toggle"
          onClick={() => setOpen((was) => !was)}
        >
          <ListFilter aria-hidden="true" className="size-4" />
          {held.filter ? (
            <span
              aria-hidden="true"
              className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-[var(--live-primary)]"
            />
          ) : null}
        </button>
      ) : null}
      {filterShown ? (
        <div
          className={cn('order-last w-full min-w-0 sm:order-first sm:block', !open && 'hidden')}
          id={barId}
        >
          <LiveFilterBar brandId={brandId} canvasId={canvasId} />
        </div>
      ) : null}
      {/* Scout's "Qué cambió anoche" leads the Now canvas only (an opened canvas is a snapshot). */}
      {openedCanvasId === null && !offline ? (
        <ScoutOvernight brandId={brandId} className="order-first mb-4 basis-full" />
      ) : null}
      <SuggestionsStrip
        brandId={brandId}
        className="min-w-0 flex-1 sm:basis-full"
        enabled={!offline}
        line
      />
    </motion.div>
  );
});
