'use client';

// The recommended actions waiting for a decision, in their sheet, opened from anywhere on the
// Live page: Ejecutar's "N por decidir", the canvas's "Acciones recomendadas" module, a "since your
// last visit" line and the organic calendar (LIVE_OPEN_INBOX_EVENT). Bar 2's "Acciones" chip that
// used to hold it left with Ejecutar (2026-12-15). The sheet is a chunk of its own, loaded on the
// first open (or when idle), never with the canvas.

import type { LiveSessionRef } from '@continuum/contracts';
import { Suspense } from 'react';
import { lazyPart, preloadWhenIdle } from '../now/lazyPart';
import { useInboxRealtime } from './api';

const ActionInboxPart = lazyPart('ActionInbox', () =>
  import('./ActionInbox').then((loaded) => loaded.ActionInbox),
);
preloadWhenIdle([ActionInboxPart]);

export function InboxSheet({
  brandId,
  currentUserId,
  open,
  onOpenChange,
  onOpenSession,
}: {
  brandId: string;
  currentUserId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenSession?: (sessionRef: LiveSessionRef) => void;
}) {
  useInboxRealtime(brandId);
  if (!open && !ActionInboxPart.loaded()) return null;
  return (
    <Suspense fallback={null}>
      <ActionInboxPart.Component
        brandId={brandId}
        open={open}
        onOpenChange={onOpenChange}
        {...(currentUserId ? { currentUserId } : {})}
        {...(onOpenSession
          ? {
              onOpenSession: (ref: LiveSessionRef) => {
                onOpenChange(false);
                onOpenSession(ref);
              },
            }
          : {})}
      />
    </Suspense>
  );
}
