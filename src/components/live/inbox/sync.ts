'use client';

// Brings the approval queue in step with where its proposals come from. The Backend's list and
// count read only what is stored, so without this the queue keeps proposals the Optimizer already
// expired and misses the new ones. Every Live page asks once it is open, at most every five
// minutes (the Backend shares one sync per brand a minute); what is stored shows meanwhile, and is
// read again only when the sync changed something. A sync that fails leaves the stored queue.

import { LIVE_ACTIONS_HTTP_PATHS } from '@continuum/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import { suggestQueryKeys } from '../suggest/keys';
import { inboxQueryKeys } from './keys';

const SYNC_EVERY_MS = 5 * 60_000;

export type InboxSync = {
  sources?: { origin: string; status: string; count: number; reason?: string }[];
  changed?: number;
};

export function useInboxSync(brandId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: inboxQueryKeys.sync(brandId),
    queryFn: async () => {
      const synced = await request<InboxSync>({
        path: LIVE_ACTIONS_HTTP_PATHS.sync,
        method: 'POST',
        body: { brandId },
      });
      if (synced.changed !== 0) {
        // The brief and the summary say the same total, so they are read again with the queue.
        const behind = [
          inboxQueryKeys.all(brandId),
          suggestQueryKeys.questions(brandId),
          [...suggestQueryKeys.all(brandId), 'summary'],
        ];
        for (const queryKey of behind) {
          // A first read still on its way may predate the sync: invalidating alone would keep it.
          await queryClient.cancelQueries({ queryKey });
          void queryClient.invalidateQueries({ queryKey });
        }
      }
      return synced;
    },
    enabled: Boolean(brandId) && enabled,
    staleTime: SYNC_EVERY_MS,
    gcTime: SYNC_EVERY_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}
