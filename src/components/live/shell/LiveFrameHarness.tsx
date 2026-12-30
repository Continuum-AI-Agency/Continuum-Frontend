'use client';

// A Live module frame (or a whole canvas view) drawn without the Live page around it: the dev
// gallery, a preview or a test. It gives what the frame reads from the page — a React Query client
// and the Live context — as a read-only canvas: the canvas is locked, so no write is offered, and
// queries do not fetch on their own (a hook that asks explicitly, such as the Recipe on hover,
// still may). Pieces that read on their own (suggestions, the board filter) see `offline` and only
// draw what a caller seeded into the cache. Inside a page that already has a QueryClientProvider, pass `client` to share it.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';
import { LiveContextProvider, type LiveContextValue } from './LiveContext';

/** A nil-style brand id: the harness never reaches a real brand. */
export const LIVE_HARNESS_BRAND_ID = '00000000-0000-4000-8000-000000000000';

/** A client whose queries wait to be asked: a drawn frame reads nothing from the network. */
export function createHarnessQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { enabled: false, retry: false, staleTime: Number.POSITIVE_INFINITY },
      mutations: { retry: false },
    },
  });
}

export function LiveFrameHarness({
  children,
  brandId = LIVE_HARNESS_BRAND_ID,
  canvasTurn,
  shownCanvasId,
  client,
  onOpenSession,
}: {
  children: ReactNode;
  brandId?: string;
  /** The canvas's latest turn, so what it placed draws as the latest answer. */
  canvasTurn?: number;
  /** The drawn canvas's id, so a seeded board filter (and its skipped modules) applies to it. */
  shownCanvasId?: string;
  client?: QueryClient;
  /** Opens a conversation (the shell opens the Sessions tab), for a view that links to one. */
  onOpenSession?: LiveContextValue['onOpenSession'];
}) {
  const [own] = useState(() => client ?? createHarnessQueryClient());
  const value = useMemo<LiveContextValue>(
    () => ({
      brandId,
      canvasId: null,
      canvasLocked: true,
      offline: true,
      ...(canvasTurn === undefined ? {} : { canvasTurn }),
      ...(shownCanvasId === undefined ? {} : { shownCanvasId }),
      ...(onOpenSession ? { onOpenSession } : {}),
    }),
    [brandId, canvasTurn, shownCanvasId, onOpenSession],
  );
  return (
    <QueryClientProvider client={client ?? own}>
      <LiveContextProvider value={value}>{children}</LiveContextProvider>
    </QueryClientProvider>
  );
}
