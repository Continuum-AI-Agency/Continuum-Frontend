'use client';

// The inbox button in the Live header: how many changes wait for a decision, live (it follows the
// `live_actions` broadcasts on the brand's topic). Pressing it opens the inbox. When Live is not
// enabled for the brand the count answers 403 and the button shows no number.

import type { LiveSessionRef } from '@continuum/contracts';
import { InboxIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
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
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
        aria-label={copy.buttonAria(pending ?? 0)}
        data-testid="inbox-counter"
        data-pending={pending ?? undefined}
      >
        <InboxIcon className="size-4" />
        <span>{copy.button}</span>
        {pending !== null && pending > 0 ? (
          <span
            className="min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] font-semibold tabular-nums leading-5 text-primary-foreground"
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
