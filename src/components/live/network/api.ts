'use client';

// The network benchmarks' read and the rubro write over the Backend /api/live/network routes,
// through src/lib/api/http.ts (bearer attached there), every answer parsed against its contracts
// schema. The answer never carries another brand's id, name or figure: only the brand's own figure,
// p25/p50/p75 and the group as a bucket.

import {
  LIVE_NETWORK_HTTP_PATHS,
  type LiveNetworkBenchmarksResponse,
  type LiveNetworkIndustry,
  type LiveNetworkSegmentResponse,
  type LiveNetworkWindow,
  liveNetworkBenchmarksResponseSchema,
  liveNetworkSegmentResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import type { NetworkLocale } from './copy';

export const networkQueryKeys = {
  all: (brandId: string) => ['live', 'network', brandId] as const,
  benchmarks: (brandId: string, window: LiveNetworkWindow, locale: NetworkLocale) =>
    ['live', 'network', brandId, window, locale] as const,
};

export const networkApi = {
  benchmarks: (brandId: string, window: LiveNetworkWindow, locale: NetworkLocale) =>
    request<LiveNetworkBenchmarksResponse>({
      path: `${LIVE_NETWORK_HTTP_PATHS.benchmarks}?brandId=${encodeURIComponent(brandId)}&window=${window}&locale=${locale}`,
      schema: liveNetworkBenchmarksResponseSchema,
    }),
  setIndustry: (body: {
    brandId: string;
    industry: LiveNetworkIndustry | null;
    locale: NetworkLocale;
  }) =>
    request<LiveNetworkSegmentResponse>({
      path: LIVE_NETWORK_HTTP_PATHS.industry,
      method: 'PUT',
      body,
      schema: liveNetworkSegmentResponseSchema,
    }),
};

export function useNetworkBenchmarks(
  brandId: string,
  window: LiveNetworkWindow,
  locale: NetworkLocale,
) {
  return useQuery({
    queryKey: networkQueryKeys.benchmarks(brandId, window, locale),
    queryFn: () => networkApi.benchmarks(brandId, window, locale),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

export function useSetNetworkIndustry(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: networkApi.setIndustry,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: networkQueryKeys.all(brandId) });
    },
  });
}
