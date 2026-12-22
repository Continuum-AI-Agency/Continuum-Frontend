'use client';

// Removing a module, with Undo (Wave 1.6). The module leaves the canvas at once (the cache is
// patched before the Backend answers, rolled back if it refuses), and a toast offers Undo for a
// few seconds: Undo sends the revive-by-`place` that "Empezar de cero" uses, then puts the module
// back where it stood (startFresh.ts `undoRemoveOps`).

import { LIVE_OP_VERSION, type LiveModule, type LiveNowResponse } from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { useToastContext } from '@/components/ui/ToastProvider';
import { foldModulesIntoCache, liveApi } from '@/lib/live/api';
import { liveQueryKeys, removeModule } from '@/lib/live/cache';
import { useLiveContext } from './LiveContext';
import { undoRemoveOps } from './startFresh';

/** How long the Undo stays offered. */
export const REMOVE_UNDO_MS = 8000;

export function useRemoveModule(): (module: LiveModule) => void {
  const t = useTranslations('dashboard');
  const { brandId, canvasId } = useLiveContext();
  const queryClient = useQueryClient();
  const toast = useToastContext();

  const sendOps = useCallback(
    (ops: Parameters<typeof liveApi.ops>[0]['ops']) =>
      liveApi.ops({
        version: LIVE_OP_VERSION,
        brandId,
        ...(canvasId ? { canvasId } : {}),
        ops,
        origin: 'user',
      }),
    [brandId, canvasId],
  );
  const resync = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: liveQueryKeys.all(brandId) }),
    [brandId, queryClient],
  );

  return useCallback(
    (module: LiveModule) => {
      const key = canvasId ? liveQueryKeys.canvas(brandId, canvasId) : liveQueryKeys.now(brandId);
      const held = queryClient.getQueryData<LiveNowResponse>(key);
      const order = held?.canvas.moduleIds ?? [];
      if (held) queryClient.setQueryData(key, removeModule(held, module.id));
      const undo = () =>
        sendOps(undoRemoveOps(module, order)).then(
          (response) => foldModulesIntoCache(queryClient, brandId, response.modules),
          () => {
            resync();
            toast?.show({ title: t('live_module_remove_undo_failed'), variant: 'error' });
          },
        );
      sendOps([{ op: 'remove', moduleId: module.id }]).then(
        (response) => {
          foldModulesIntoCache(queryClient, brandId, response.modules);
          toast?.show({
            title: t('live_module_removed', { title: module.title }),
            variant: 'success',
            durationMs: REMOVE_UNDO_MS,
            action: { label: t('live_module_remove_undo'), onClick: () => void undo() },
          });
        },
        () => {
          if (held) queryClient.setQueryData(key, held);
          resync();
          toast?.show({ title: t('live_module_failed'), variant: 'error' });
        },
      );
    },
    [brandId, canvasId, queryClient, resync, sendOps, t, toast],
  );
}
