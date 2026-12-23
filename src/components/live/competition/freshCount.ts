'use client';

// The competition button's badge read, apart from the wall: how many competitor ads were first
// seen since the person's last visit (GET /api/live/competition/fresh-count → {count, since}), one
// count the Backend holds a minute. The Live header's "…" menu reads it without loading the wall.

import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '@/lib/api/http';

// Held here until it joins LIVE_COMPETITION_HTTP_PATHS in @continuum/contracts (the Backend
// holds the same shape in App/live/competition/routes.ts).
export const COMPETITION_FRESH_COUNT_PATH = '/api/live/competition/fresh-count';
export const competitionFreshCountSchema = z.object({
  count: z.number().int().nonnegative(),
  since: z.string(),
});
export type CompetitionFreshCount = z.infer<typeof competitionFreshCountSchema>;

const POLL_MS = 60_000;

export const competitionFreshCountKey = (brandId: string) =>
  ['live', brandId, 'competition', 'fresh-count'] as const;

export function useCompetitionFreshCount(brandId: string, enabled = true) {
  return useQuery({
    queryKey: competitionFreshCountKey(brandId),
    queryFn: () =>
      request<CompetitionFreshCount>({
        path: `${COMPETITION_FRESH_COUNT_PATH}?${new URLSearchParams({ brandId })}`,
        schema: competitionFreshCountSchema,
      }),
    enabled: Boolean(brandId) && enabled,
    staleTime: POLL_MS,
    refetchInterval: POLL_MS,
    retry: 1,
  });
}
