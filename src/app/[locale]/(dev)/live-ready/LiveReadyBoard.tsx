'use client';

// The canvas side of the canvas-ready harness (page.dev.tsx): NowPanel, as LiveShell mounts it on
// the Now tab, with LiveShell's canvas-path hooks (the server's reads primed before the query
// mounts; the browser-kept canvas restored and kept). The query client takes the app's defaults
// (react-query/provider.tsx). Every request to the Backend is answered by the bench's stand-in.

import type { LiveNowResponse } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { NowPanel } from '@/components/live/now/NowPanel';
import { LiveContextProvider } from '@/components/live/shell/LiveContext';
import { useLivePersistence } from '@/components/live/shell/useLivePersistence';
import { type LiveServerReads, primeLiveServerReads } from '@/lib/live/serverRead';
import { PERF_BRAND_ID } from '../live-perf/perfCanvas';
import '@/components/live/tokens.generated.css';

/** An invented reader id: the kept canvas is per person. */
const READER = '00000000-0000-4000-8000-0000000000a1';
const CONTEXT = {
  brandId: PERF_BRAND_ID,
  canvasId: null,
  canvasLocked: false,
  offline: true,
  readerId: READER,
};

function Canvas({
  initialNow,
  serverReads,
}: {
  initialNow: LiveNowResponse | null;
  serverReads?: LiveServerReads;
}) {
  useState(() => {
    if (serverReads) primeLiveServerReads(PERF_BRAND_ID, serverReads);
    return null;
  });
  useLivePersistence({ brandId: PERF_BRAND_ID, userId: READER, canvasId: null });
  return <NowPanel initialNow={initialNow} />;
}

export function LiveReadyBoard({
  messages,
  initialNow,
  serverReads,
}: {
  messages: AbstractIntlMessages;
  initialNow: LiveNowResponse | null;
  serverReads?: LiveServerReads;
}) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 5 * 60_000, retry: 1, refetchOnWindowFocus: false },
          mutations: { retry: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <LiveContextProvider value={CONTEXT}>
          <main className="h-dvh bg-background text-foreground" data-testid="live-ready">
            <Canvas initialNow={initialNow} serverReads={serverReads} />
          </main>
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}
