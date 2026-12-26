'use client';

// A tab's board starts reading when the pointer rests on its tab (HOVER_INTENT_MS, so a pointer
// crossing the row reads nothing) or the tab takes keyboard focus: by the click the board is in the
// cache, or on its way. The copy this browser kept of it (persist.ts) is put back first, so even a
// board the Backend is slow to read opens drawn. The read is the canvas query's own (api.ts): a
// board read in the last 30 s is not read again, and the click shares a read in flight.

import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { prefetchLiveCanvas } from '@/lib/live/api';
import { livePersistStore, restoreLiveCanvas } from '@/lib/live/persist';
import { useLiveContext } from '../shell/LiveContext';

export const HOVER_INTENT_MS = 120;

type PrefetchProps = {
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onFocus: () => void;
};

/** Props that read a board ahead of its click; `canvasId` null is Now. */
export function useTabPrefetch(): (canvasId: string | null) => PrefetchProps {
  const queryClient = useQueryClient();
  const { brandId, readerId } = useLiveContext();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);

  const read = useCallback(
    async (canvasId: string | null) => {
      if (readerId) {
        await restoreLiveCanvas(queryClient, livePersistStore(), readerId, brandId, canvasId);
      }
      await prefetchLiveCanvas(queryClient, brandId, canvasId);
    },
    [brandId, queryClient, readerId],
  );

  return useCallback(
    (canvasId: string | null) => ({
      onPointerEnter: () => {
        cancel();
        timer.current = setTimeout(() => {
          timer.current = null;
          void read(canvasId);
        }, HOVER_INTENT_MS);
      },
      onPointerLeave: cancel,
      onFocus: () => {
        cancel();
        void read(canvasId);
      },
    }),
    [cancel, read],
  );
}
