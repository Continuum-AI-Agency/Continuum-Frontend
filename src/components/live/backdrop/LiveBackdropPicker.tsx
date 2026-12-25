'use client';

// The "Fondo" section of the Live header's "⋯" menu: the person picks the Live canvas background
// from four (plain, fine dots, fine grain, stars). A radio group, so the current one reads as
// checked and arrow keys move the choice; picking leaves the menu open so the canvas can be judged
// behind it. The choice is theirs only, kept in this browser, and applies the moment it is made.

import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useRef } from 'react';
import { Check } from '@/components/icons';
import { cn } from '@/lib/utils';
import {
  chooseLiveBackdrop,
  LIVE_BACKDROPS,
  type LiveBackdrop,
  readLiveBackdrop,
  useLiveBackdrop,
} from './liveBackdrop';

const STEP: Readonly<Record<string, number>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

export function LiveBackdropPicker({ className }: { className?: string }) {
  const t = useTranslations('dashboard');
  const current = useLiveBackdrop();
  const options = useRef<Partial<Record<LiveBackdrop, HTMLButtonElement | null>>>({});

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = STEP[event.key];
    if (!step) return;
    event.preventDefault();
    // The store, not this render: several keys can land before React repaints.
    const index = LIVE_BACKDROPS.indexOf(readLiveBackdrop());
    const next = LIVE_BACKDROPS[(index + step + LIVE_BACKDROPS.length) % LIVE_BACKDROPS.length];
    if (!next) return;
    chooseLiveBackdrop(next);
    options.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={t('live_backdrop_title')}
      className={cn('flex w-full flex-col', className)}
      onKeyDown={onKeyDown}
      data-testid="live-backdrop-picker"
    >
      {LIVE_BACKDROPS.map((option) => {
        const checked = option === current;
        return (
          // biome-ignore lint/a11y/useSemanticElements: a menu row with the menu's own look; the group handles the arrow keys a native radio would
          <button
            key={option}
            ref={(element) => {
              options.current[option] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => chooseLiveBackdrop(option)}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            data-testid={`live-backdrop-option-${option}`}
          >
            <span className="flex-1">{t(`live_backdrop_${option}`)}</span>
            <Check
              aria-hidden="true"
              className={cn('size-3.5 text-primary', checked ? 'opacity-100' : 'opacity-0')}
            />
          </button>
        );
      })}
    </div>
  );
}
