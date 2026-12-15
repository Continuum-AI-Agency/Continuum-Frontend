'use client';

// The connection lights (GET /api/live/suggest/health) for a page outside Live, e.g. Settings'
// connections board. Same key, freshness and retry as Live's useConnectionHealth (one cache), but
// the read's code — the suggest schemas and the Live module catalog they parse against — loads
// with the read instead of with the page's first-load JS.

import { useQuery } from '@tanstack/react-query';
import { SUGGEST_READ_STALE_MS, suggestQueryKeys } from './keys';

export function useConnectionHealth(brandId: string, enabled = true) {
  return useQuery({
    queryKey: suggestQueryKeys.health(brandId),
    queryFn: () => import('./api').then((loaded) => loaded.suggestApi.health(brandId)),
    enabled,
    staleTime: SUGGEST_READ_STALE_MS,
    retry: 1,
  });
}
