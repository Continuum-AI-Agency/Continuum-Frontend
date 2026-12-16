'use client';

// "Empezar de cero" on the canvas side: the chat drawer clears its own conversation, and this
// takes every live module that is neither pinned nor locked off the canvas being viewed, in one
// click, with a toast that offers Undo. A locked canvas is left as it is and the toast says so.
// What is sent, and why it is `remove` rather than a shelve, is in ./startFresh.ts.

import {
  LIVE_OP_VERSION,
  type LiveModule,
  type LiveNowResponse,
  type LiveOp,
} from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useChatCopy } from '@/components/live/composer/copy';
import { useToastContext } from '@/components/ui/ToastProvider';
import { foldModulesIntoCache, liveApi } from '@/lib/live/api';
import { liveQueryKeys, removeModule } from '@/lib/live/cache';
import { useLiveContext } from './LiveContext';
import { chunkOps, clearOps, modulesToClear, restoreOps } from './startFresh';

export function useStartFresh(): () => void {
  const { brandId, canvasId, canvasLocked } = useLiveContext();
  const queryClient = useQueryClient();
  const toast = useToastContext();
  const copy = useChatCopy();

  const send = useCallback(
    async (ops: readonly LiveOp[]) => {
      // One envelope after another: each one's answer is folded before the next is sent.
      for (const chunk of chunkOps(ops)) {
        const response = await liveApi.ops({
          version: LIVE_OP_VERSION,
          brandId,
          ...(canvasId ? { canvasId } : {}),
          ops: chunk,
          origin: 'user',
        });
        foldModulesIntoCache(queryClient, brandId, response.modules);
      }
    },
    [brandId, canvasId, queryClient],
  );

  const resync = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: liveQueryKeys.all(brandId) }),
    [brandId, queryClient],
  );

  return useCallback(() => {
    const key = canvasId ? liveQueryKeys.canvas(brandId, canvasId) : liveQueryKeys.now(brandId);
    const held = queryClient.getQueryData<LiveNowResponse>(key);
    if (canvasLocked || held?.canvas.locked) {
      toast?.show({ title: copy.freshLocked, variant: 'info' });
      return;
    }
    if (!held) return;
    const cleared = modulesToClear(held.modules, held.canvas.moduleIds, held.canvas.kind);
    if (cleared.length === 0) return;
    const stayed =
      held.modules.filter((module) => module.state !== 'removed').length - cleared.length;
    queryClient.setQueryData(
      key,
      cleared.reduce<LiveNowResponse>(
        (response, module) => removeModule(response, module.id),
        held,
      ),
    );
    const undo = (modules: readonly LiveModule[]) =>
      send(restoreOps(modules, held.canvas.moduleIds, stayed)).catch(() => {
        resync();
        toast?.show({ title: copy.freshUndoFailed, variant: 'error' });
      });
    send(clearOps(cleared)).then(
      () =>
        toast?.show({
          title: copy.freshCleared(cleared.length),
          variant: 'success',
          durationMs: 8000,
          action: { label: copy.freshUndo, onClick: () => void undo(cleared) },
        }),
      () => {
        queryClient.setQueryData(key, held);
        resync();
        toast?.show({ title: copy.freshFailed, variant: 'error' });
      },
    );
  }, [brandId, canvasId, canvasLocked, copy, queryClient, resync, send, toast]);
}
