'use client';

// The board the Live speed budget is measured on (scripts/live-perf.ts): the real Now panel — React
// Query cache, canvas view, frames, archetype bodies, motion — over a 50-module invented canvas
// (perfCanvas.ts). The canvas is unlocked, so the window chips are live and a click goes through
// the real op mutation (the speed run answers its POST). `window.__livePerf.refreshAll()` folds
// every module at once through foldModulesIntoCache, the path the realtime tail takes, which is
// the "everything refreshes" event. Offline: pieces that read on their own draw from the cache.
// Drawn in the browser only: the invented canvas is dated in the past and relative times read the
// clock, so a server render would disagree with the first client paint and re-render the tree.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { useEffect, useState } from 'react';
import { galleryLede } from '@/components/live/__gallery__/canvas';
import { NowPanel } from '@/components/live/now/NowPanel';
import { LiveContextProvider } from '@/components/live/shell/LiveContext';
import { foldModulesIntoCache } from '@/lib/live/api';
import { liveQueryKeys } from '@/lib/live/cache';
import { liveFilterQueryKeys } from '@/lib/live/filters';
import { liveSuggestionsQueryKeys } from '@/lib/live/suggestions';
import { PERF_BRAND_ID, PERF_CANVAS_ID, perfNow, refreshedModules } from './perfCanvas';
import '@/components/live/tokens.generated.css';

type LivePerfHandle = { refreshAll: () => number };

declare global {
  interface Window {
    __livePerf?: LivePerfHandle;
  }
}

const CONTEXT = { brandId: PERF_BRAND_ID, canvasId: null, canvasLocked: false, offline: true };

function seededClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false },
      mutations: { retry: false },
    },
  });
  const now = perfNow();
  const lede = galleryLede('en', now.modules);
  // Held as never stale: the lede's own reads must not reach for a Backend this page lacks.
  const updatedAt = Date.now() + 365 * 24 * 60 * 60_000;
  client.setQueryData(liveQueryKeys.now(PERF_BRAND_ID), now, { updatedAt });
  client.setQueryData(liveFilterQueryKeys.state(PERF_BRAND_ID, PERF_CANVAS_ID), lede.filter, {
    updatedAt,
  });
  client.setQueryData(liveSuggestionsQueryKeys.list(PERF_BRAND_ID, 'en'), lede.suggestions, {
    updatedAt,
  });
  return client;
}

export function LivePerfBoard({ messages }: { messages: AbstractIntlMessages }) {
  const [client] = useState(seededClient);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    window.__livePerf = {
      refreshAll: () => {
        const held = client.getQueryData<ReturnType<typeof perfNow>>(
          liveQueryKeys.now(PERF_BRAND_ID),
        );
        if (!held) return 0;
        foldModulesIntoCache(
          client,
          PERF_BRAND_ID,
          refreshedModules(held.modules, new Date().toISOString()),
        );
        const after = client.getQueryData<ReturnType<typeof perfNow>>(
          liveQueryKeys.now(PERF_BRAND_ID),
        );
        // How many modules the fold really replaced: the speed run refuses a refresh that missed.
        return after?.modules.filter((module, index) => module !== held.modules[index]).length ?? 0;
      },
    };
    return () => {
      window.__livePerf = undefined;
    };
  }, [client]);
  if (!mounted) return null;
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <LiveContextProvider value={CONTEXT}>
          <main className="h-dvh bg-background text-foreground" data-testid="live-perf">
            <NowPanel />
          </main>
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}
