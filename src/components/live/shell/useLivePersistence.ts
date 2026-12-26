'use client';

// The Live page's side of the browser-kept canvas (src/lib/live/persist.ts): on mount, and on every
// tab the person opens, the kept copy of that board and of the tab row is put back into any query
// still empty, so the canvas paints from this browser while its read is on the way; from then on
// every change to the brand's boards is kept again. A refusal (Live off for the brand, no Live
// routes) forgets the brand, so the next visit asks the Backend before drawing Live.

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { isLiveNotDeployed, isLiveNotEnabled } from '@/lib/live/api';
import { forgetLiveBrand, rememberLiveBrand } from '@/lib/live/canvasHint';
import {
  type LivePersistStore,
  livePersistStore,
  persistedPartOf,
  persistLiveQueries,
  restoreLiveCanvas,
} from '@/lib/live/persist';

export function useLivePersistence({
  brandId,
  userId,
  canvasId,
  store,
}: {
  brandId: string;
  /** Nothing is kept or read back without a known person. */
  userId: string | null;
  canvasId: string | null;
  /** The store (tests); IndexedDB by default. */
  store?: LivePersistStore;
}): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) return;
    void restoreLiveCanvas(queryClient, store ?? livePersistStore(), userId, brandId, canvasId);
  }, [brandId, canvasId, queryClient, store, userId]);

  useEffect(() => {
    if (!userId) return;
    const stopKeeping = persistLiveQueries(
      queryClient,
      store ?? livePersistStore(),
      userId,
      brandId,
      {
        onWritten: (part) => {
          if (part === 'now') rememberLiveBrand(brandId);
        },
      },
    );
    const stopListening = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error') return;
      const key = event.query.queryKey;
      // Now and the tab row speak for the brand; a saved board's 404 is that board's alone.
      const part = persistedPartOf(key)?.part;
      if (key[1] !== brandId || (part !== 'now' && part !== 'canvases')) return;
      const error = event.action.error;
      if (isLiveNotEnabled(error) || isLiveNotDeployed(error)) forgetLiveBrand(brandId);
    });
    return () => {
      stopKeeping();
      stopListening();
    };
  }, [brandId, queryClient, store, userId]);
}
