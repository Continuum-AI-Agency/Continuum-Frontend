'use client';

// The canvas's lede (stage 6): the quiet lines between Jaina's brief and the key-figure band. First
// the board filter (LiveFilterBar) — one bare line with a hairline, its applied chips in violet —
// then, only when Jaina has something open, her suggestions on one line with "+N more". No box: it
// reads as part of the page. On a phone the filter folds into its icon (a violet dot when a filter
// is applied) that opens the line; the suggestion keeps the rest of that row. In the client view
// (F40) the filter shows only what is applied, read-only, and the suggestions are the team's.
//
// It takes no props and is memoized: a realtime fold re-renders the canvas view, never this. With
// no Backend behind the page (`offline`: the gallery) nothing here fetches; it draws only what the
// cache was seeded with.

import { ListFilter } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { memo, useId, useState } from 'react';
import { LiveFilterBar } from '@/components/live/filters';
import { useExplainLevels } from '@/components/live/share';
import { SuggestionsStrip } from '@/components/live/suggestions';
import { useHeldLiveFilter } from '@/lib/live/filters';
import { cn } from '@/lib/utils';
import { enterDelay, LIVE_DURATION, LIVE_EASE, LIVE_ENTER_RISE } from '../motion';
import { useLiveContext } from '../shell/LiveContext';

export const CanvasLede = memo(function CanvasLede() {
  const t = useTranslations('dashboard');
  const reduce = useReducedMotion();
  const { brandId, shownCanvasId, offline } = useLiveContext();
  const { clientView } = useExplainLevels();
  const canvasId = shownCanvasId ?? null;
  const held = useHeldLiveFilter(brandId, canvasId);
  const [open, setOpen] = useState(false);
  const barId = useId();
  // Offline, the filter draws only a seeded one: its own read would reach for the Backend.
  const filterShown = Boolean(canvasId) && (!offline || held.filter !== null);
  const toggle = filterShown && !clientView;
  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2 empty:hidden"
      data-testid="live-canvas-lede"
      initial={reduce ? false : { opacity: 0, y: LIVE_ENTER_RISE }}
      transition={{ duration: LIVE_DURATION.enter, ease: LIVE_EASE.enter, delay: enterDelay(1) }}
    >
      {toggle ? (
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
          className={cn(
            'order-last w-full min-w-0 sm:order-first sm:block',
            // The client view's chips are small enough for a phone; the team's line folds.
            toggle && !open && 'hidden',
          )}
          id={barId}
        >
          <LiveFilterBar brandId={brandId} canvasId={canvasId} readOnly={clientView} />
        </div>
      ) : null}
      {clientView ? null : (
        <SuggestionsStrip
          brandId={brandId}
          className="min-w-0 flex-1 sm:basis-full"
          enabled={!offline}
          line
        />
      )}
    </motion.div>
  );
});
