'use client';

// "Acciones" in the Live header's second bar (owner-approved mockup, 2026-12-14): the recommended
// actions waiting for a decision, as a count beside the word, live (it follows the `live_actions`
// broadcasts on the brand's topic). Pressing it opens the approval queue — the same queue the
// canvas's "Acciones recomendadas" module and the MCP list — in its sheet. When Live is not
// enabled for the brand the count answers 403 and the chip shows no number.
//
// The sheet is a chunk of its own, loaded on the first open (or when idle), never with the canvas.

import type { LiveSessionRef } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { Suspense, useState } from 'react';
import { ListChecks } from '@/components/icons';
import { TOPBAR_CHIP_COUNT, topbarChip } from '../header/topbarStyles';
import { lazyPart, preloadWhenIdle } from '../now/lazyPart';
import { useInboxCount, useInboxRealtime } from './api';

const ActionInboxPart = lazyPart('ActionInbox', () =>
  import('./ActionInbox').then((loaded) => loaded.ActionInbox),
);
preloadWhenIdle([ActionInboxPart]);

export type InboxCounterProps = {
  brandId: string;
  currentUserId?: string;
  onOpenSession?: (sessionRef: LiveSessionRef) => void;
  /** Controlled open state, for a page that opens the queue from elsewhere too. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

export function InboxCounter({
  brandId,
  currentUserId,
  onOpenSession,
  open: controlledOpen,
  onOpenChange,
  className,
}: InboxCounterProps) {
  const t = useTranslations('dashboard');
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  const count = useInboxCount(brandId);
  useInboxRealtime(brandId);
  const pending = count.data?.pending ?? null;

  return (
    <>
      <button
        type="button"
        className={topbarChip('solid', className)}
        onClick={() => setOpen(true)}
        aria-label={t('live_topbar_actions_aria', { count: pending ?? 0 })}
        data-testid="inbox-counter"
        data-pending={pending ?? undefined}
      >
        <ListChecks aria-hidden="true" />
        {t('live_topbar_actions')}
        {pending !== null && pending > 0 ? (
          <span className={TOPBAR_CHIP_COUNT} data-testid="inbox-counter-badge">
            {pending > 99 ? '99+' : pending}
          </span>
        ) : null}
      </button>
      {open || ActionInboxPart.loaded() ? (
        <Suspense fallback={null}>
          <ActionInboxPart.Component
            brandId={brandId}
            open={open}
            onOpenChange={setOpen}
            {...(currentUserId ? { currentUserId } : {})}
            {...(onOpenSession
              ? {
                  onOpenSession: (ref: LiveSessionRef) => {
                    setOpen(false);
                    onOpenSession(ref);
                  },
                }
              : {})}
          />
        </Suspense>
      ) : null}
    </>
  );
}
