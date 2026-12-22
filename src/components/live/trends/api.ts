'use client';

// The radar's read and the button's write over the Backend trends routes (LIVE_TRENDS_HTTP_PATHS).
// Every call goes through `src/lib/api/http.ts` (bearer attached there) and parses the answer
// against the contracts schema. The button files ONE proposed Action in the inbox; nothing is
// drafted, generated or published until a person approves it there.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inboxQueryKeys } from '@/components/live/inbox/api';
import { request } from '@/lib/api/http';
import {
  LIVE_TRENDS_HTTP_PATHS,
  type LiveTrendsCreativeRequest,
  type LiveTrendsCreativeResponse,
  type LiveTrendsRadarResponse,
  liveTrendsCreativeResponseSchema,
  liveTrendsRadarResponseSchema,
} from './contract';
import type { TrendsLocale } from './copy';

export const trendsQueryKeys = {
  all: (brandId: string) => ['live', brandId, 'trends'] as const,
  radar: (brandId: string, locale: TrendsLocale) =>
    ['live', brandId, 'trends', 'radar', locale] as const,
};

const OPEN_REFRESH_MS = 5 * 60_000;

export const trendsApi = {
  radar: (brandId: string, locale: TrendsLocale) =>
    request<LiveTrendsRadarResponse>({
      path: `${LIVE_TRENDS_HTTP_PATHS.radar}?${new URLSearchParams({ brandId, locale }).toString()}`,
      schema: liveTrendsRadarResponseSchema,
    }),
  creative: (body: LiveTrendsCreativeRequest) =>
    request<LiveTrendsCreativeResponse>({
      path: LIVE_TRENDS_HTTP_PATHS.creative,
      method: 'POST',
      body,
      schema: liveTrendsCreativeResponseSchema,
    }),
};

export function useTrendsRadar(brandId: string, locale: TrendsLocale, enabled = true) {
  return useQuery({
    queryKey: trendsQueryKeys.radar(brandId, locale),
    queryFn: () => trendsApi.radar(brandId, locale),
    enabled: enabled && Boolean(brandId),
    refetchInterval: enabled ? OPEN_REFRESH_MS : false,
    staleTime: 60_000,
    retry: 1,
  });
}

/** Files one proposed Action; the inbox's counter and list follow. */
export function useRequestCreative(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: trendsApi.creative,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all(brandId) }),
  });
}
