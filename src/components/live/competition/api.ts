'use client';

// The wall's reads and writes over the Backend competition routes (LIVE_COMPETITION_HTTP_PATHS).
// Every call goes through `src/lib/api/http.ts` (bearer attached there) and parses the answer
// against the contracts schema. The wall is filtered on the Backend, so a filter is part of the
// query key. Opening the wall also asks the Backend to record each competitor's launches as events
// (one idempotent write to the brand's own live_events): the alert on the Live chart marks.

import { useMutation, useQuery } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import {
  type CompetitionAlertsResponse,
  type CompetitionWallResponse,
  competitionAlertsResponseSchema,
  competitionWallResponseSchema,
  LIVE_COMPETITION_HTTP_PATHS,
} from './contract';
import type { CompetitionLocale } from './copy';

export type CompetitionFilters = { competitorId?: string; format?: string; angle?: string };

export const competitionQueryKeys = {
  all: (brandId: string) => ['live', brandId, 'competition'] as const,
  wall: (brandId: string, filters: CompetitionFilters, locale: CompetitionLocale) =>
    ['live', brandId, 'competition', 'wall', filters, locale] as const,
};

const OPEN_REFRESH_MS = 5 * 60_000;

export const competitionApi = {
  wall: (brandId: string, filters: CompetitionFilters, locale: CompetitionLocale) => {
    const params = new URLSearchParams({ brandId, locale });
    if (filters.competitorId) params.set('competitorId', filters.competitorId);
    if (filters.format) params.set('format', filters.format);
    if (filters.angle) params.set('angle', filters.angle);
    return request<CompetitionWallResponse>({
      path: `${LIVE_COMPETITION_HTTP_PATHS.wall}?${params.toString()}`,
      schema: competitionWallResponseSchema,
    });
  },
  recordLaunches: (brandId: string) =>
    request<CompetitionAlertsResponse>({
      path: LIVE_COMPETITION_HTTP_PATHS.alerts,
      method: 'POST',
      body: { brandId },
      schema: competitionAlertsResponseSchema,
    }),
};

export function useCompetitionWall(
  brandId: string,
  filters: CompetitionFilters,
  locale: CompetitionLocale,
  enabled = true,
) {
  return useQuery({
    queryKey: competitionQueryKeys.wall(brandId, filters, locale),
    queryFn: () => competitionApi.wall(brandId, filters, locale),
    enabled: enabled && Boolean(brandId),
    refetchInterval: enabled ? OPEN_REFRESH_MS : false,
    staleTime: 60_000,
    retry: 1,
  });
}

/** The new rows reach the chart marks through the brand's realtime topic; nothing to invalidate. */
export function useRecordLaunches(brandId: string) {
  return useMutation({ mutationFn: () => competitionApi.recordLaunches(brandId) });
}
