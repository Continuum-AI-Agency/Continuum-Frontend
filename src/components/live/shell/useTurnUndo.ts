'use client';

// Takes back everything one Jaina turn did to a canvas: the ops come from composer/turnUndo.ts, go
// out as the person's own, and the canvas is read again after them so its order is the stored one.

import { LIVE_OP_VERSION, type LiveNowResponse } from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useChatCopy } from '@/components/live/composer/copy';
import { turnUndoOps } from '@/components/live/composer/turnUndo';
import { useToastContext } from '@/components/ui/ToastProvider';
import { foldModulesIntoCache, liveApi } from '@/lib/live/api';
import { liveQueryKeys } from '@/lib/live/cache';
import { chunkOps } from './startFresh';

export function useTurnUndo(brandId: string) {
  const queryClient = useQueryClient();
  const toast = useToastContext();
  const copy = useChatCopy();
  return useCallback(
    async (
      canvasId: string | null,
      before: LiveNowResponse,
      touched: ReadonlySet<string>,
    ): Promise<boolean> => {
      const queryKey = canvasId
        ? liveQueryKeys.canvas(brandId, canvasId)
        : liveQueryKeys.now(brandId);
      try {
        // The canvas as stored, not as held: realtime may still be bringing the turn's last write.
        const now = canvasId ? await liveApi.canvas(brandId, canvasId) : await liveApi.now(brandId);
        for (const ops of chunkOps(turnUndoOps({ before, now, touched }))) {
          const { modules } = await liveApi.ops({
            version: LIVE_OP_VERSION,
            brandId,
            canvasId: now.canvas.id,
            ops,
            origin: 'user',
          });
          foldModulesIntoCache(queryClient, brandId, modules);
        }
        return true;
      } catch {
        toast?.show({ title: copy.turnUndoFailed, variant: 'error' });
        return false;
      } finally {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
    [brandId, copy, queryClient, toast],
  );
}
