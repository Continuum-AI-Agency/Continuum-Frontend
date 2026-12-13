'use client';

// The inbox button in the Live header — the demo's bell: how many changes wait for a decision, live
// (it follows the `live_actions` broadcasts on the brand's topic), as a badge on the bell. Pressing
// it opens the inbox. When Live is not enabled for the brand the count answers 403 and the bell
// shows no number.

import type { LiveSessionRef } from '@continuum/contracts';
import { Bell } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { COARSE_TAP } from '../now/touchTarget';
import { ActionInbox } from './ActionInbox';
import { useInboxCount, useInboxRealtime } from './api';
import { useInboxCopy } from './copy';

export type InboxCounterProps = {
  brandId: string;
  currentUserId?: string;
  onOpenSession?: (sessionRef: LiveSessionRef) => void;
  /** Controlled open state, for a page that opens the inbox from elsewhere too. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function InboxCounter({
  brandId,
  currentUserId,
  onOpenSession,
  open: controlledOpen,
  onOpenChange,
}: InboxCounterProps) {
  const copy = useInboxCopy();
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
      <Button
        size="icon-sm"
        variant="outline"
        className={cn('relative', COARSE_TAP)}
        onClick={() => setOpen(true)}
        aria-label={copy.buttonAria(pending ?? 0)}
        title={copy.button}
        data-testid="inbox-counter"
        data-pending={pending ?? undefined}
      >
        <Bell className="size-4" aria-hidden="true" />
        {pending !== null && pending > 0 ? (
          <span
            className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold tabular-nums leading-4 text-primary-foreground"
            data-testid="inbox-counter-badge"
          >
            {pending > 99 ? '99+' : pending}
          </span>
        ) : null}
      </Button>
      <ActionInbox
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
    </>
  );
}
