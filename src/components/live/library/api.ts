'use client';

// The library's reads over the Backend library routes (LIVE_LIBRARY_HTTP_PATHS). Every call goes
// through `src/lib/api/http.ts` (bearer attached there) and parses the answer against the contracts
// schema. Adding a module is NOT here: it is the ordinary place op (useLiveOp).

import {
  type LiveLibraryConfigResponse,
  type LiveLibraryResponse,
  type LiveLocale,
  liveLibraryConfigResponseSchema,
  liveLibraryHttpPath,
  liveLibraryResponseSchema,
} from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { request } from '@/lib/api/http';

export const libraryQueryKeys = {
  list: (brandId: string) => ['live', brandId, 'library'] as const,
  config: (brandId: string, type: string) => ['live', brandId, 'library', type] as const,
};

const query = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;

export const libraryApi = {
  list: (brandId: string, locale: LiveLocale) =>
    request<LiveLibraryResponse>({
      path: `${liveLibraryHttpPath('list')}${query({ brandId, locale })}`,
      schema: liveLibraryResponseSchema,
    }),
  config: (brandId: string, type: string, locale: LiveLocale) =>
    request<LiveLibraryConfigResponse>({
      path: `${liveLibraryHttpPath('config', type)}${query({ brandId, locale })}`,
      schema: liveLibraryConfigResponseSchema,
    }),
};

export function useLiveLibrary(brandId: string, locale: LiveLocale) {
  return useQuery({
    queryKey: libraryQueryKeys.list(brandId),
    queryFn: () => libraryApi.list(brandId, locale),
    staleTime: 5 * 60_000,
  });
}

export function useLibraryConfig(brandId: string, type: string | null, locale: LiveLocale) {
  return useQuery({
    queryKey: libraryQueryKeys.config(brandId, type ?? ''),
    queryFn: () => libraryApi.config(brandId, type ?? '', locale),
    enabled: type !== null,
    staleTime: 5 * 60_000,
  });
}
