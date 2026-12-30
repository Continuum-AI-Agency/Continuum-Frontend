// Paused for non-payment (S5, owner decisions 2026-12-29): while the brand's paid features wait for
// it to pay, the Live frame says so on every tab, a paid button says «En pausa» and does nothing,
// Jaina's chat waits, and what is free (reconnect, read, undo) keeps working.
//
// The frame reads the pause on its own (GET /api/live/pause), so a project tab or Jaina's page says
// it too; Now's answer carries the same pause and seeds that read when it lands. A client reads
// none: the Backend serves no billing words to a client view.

import type { LiveNowPause } from '@continuum/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect } from 'react';
import { liveApi } from '@/lib/live/api';
import { liveQueryKeys } from '@/lib/live/cache';

/** `undefined`: no Live frame around (a gallery frame, a test); `null`: the brand pays. */
const LivePauseContext = createContext<LiveNowPause | null | undefined>(undefined);
export const LivePauseProvider = LivePauseContext.Provider;

/** The frame's pause; `undefined` when nothing above provides one. */
export const useFramePause = () => useContext(LivePauseContext);
/** Whether a paid button waits for the brand to pay. */
export const useLivePaused = () => Boolean(useContext(LivePauseContext));

/** The brand's pause as this reader sees it, kept a minute; none while it has not answered. */
export function useBrandPause(brandId: string | null): LiveNowPause | null {
  const query = useQuery({
    queryKey: liveQueryKeys.pause(brandId ?? ''),
    queryFn: () => liveApi.pause(brandId ?? ''),
    enabled: Boolean(brandId),
    staleTime: 60_000,
  });
  return query.data?.pause ?? null;
}

/** Now's answer holds the pause too, read with it: it replaces the frame's when it lands. */
export function useSeedBrandPause(brandId: string, pause: LiveNowPause | null | undefined): void {
  const client = useQueryClient();
  useEffect(() => {
    if (pause === undefined) return;
    const key = liveQueryKeys.pause(brandId);
    const held = client.getQueryData<{ pause: LiveNowPause | null }>(key);
    if (JSON.stringify(held?.pause ?? null) === JSON.stringify(pause)) return;
    client.setQueryData(key, { pause });
  }, [client, brandId, pause]);
}
