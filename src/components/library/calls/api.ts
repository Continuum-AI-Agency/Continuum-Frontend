'use client';

// «Llamadas» over the Backend's /api/live/calls library routes (src/lib/api/http.ts attaches the
// bearer), every answer parsed against its contracts schema. The Backend refuses the brand's client
// on every one of them; the panel never asks for one it cannot show.
//
// The API is a context so the dev harness and the render tests draw the real components on an
// invented brand without a Backend (CallLibraryApiProvider); the page uses `httpCallLibraryApi`.

import {
  CALL_LIBRARY_PATHS,
  type CallDeleteResponse,
  type CallExpireScope,
  type CallLibraryResponse,
  type CallPageResponse,
  type CallRetentionInput,
  type CallRetentionResponse,
  type CallSearchQuery,
  type CallSearchResponse,
  callDeleteResponseSchema,
  callLibraryPath,
  callLibraryResponseSchema,
  callPageResponseSchema,
  callRetentionResponseSchema,
  callSearchResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { getApiBaseUrl } from '@/lib/api/config';
import { assertOk } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';

export type CallLibraryApi = {
  library: (brandId: string) => Promise<CallLibraryResponse>;
  search: (query: CallSearchQuery) => Promise<CallSearchResponse>;
  page: (brandId: string, callId: string) => Promise<CallPageResponse>;
  setRetention: (input: CallRetentionInput) => Promise<CallRetentionResponse>;
  remove: (brandId: string, callId: string, scope: CallExpireScope) => Promise<CallDeleteResponse>;
  /** The .txt file the Backend writes (and audits): its name and text. */
  transcript: (brandId: string, callId: string) => Promise<{ name: string; text: string }>;
};

const brandQuery = (brandId: string) => `brandId=${encodeURIComponent(brandId)}`;

export const httpCallLibraryApi: CallLibraryApi = {
  library: (brandId) =>
    request<CallLibraryResponse>({
      path: `${CALL_LIBRARY_PATHS.library}?${brandQuery(brandId)}`,
      schema: callLibraryResponseSchema,
    }),
  search: (query) => {
    const params = new URLSearchParams({ brandId: query.brandId, q: query.q });
    if (query.only) params.set('only', query.only);
    if (query.since) params.set('since', query.since);
    if (query.locale) params.set('locale', query.locale);
    return request<CallSearchResponse>({
      path: `${CALL_LIBRARY_PATHS.search}?${params.toString()}`,
      schema: callSearchResponseSchema,
    });
  },
  page: (brandId, callId) =>
    request<CallPageResponse>({
      path: `${callLibraryPath('page', callId)}?${brandQuery(brandId)}`,
      schema: callPageResponseSchema,
    }),
  setRetention: (input) =>
    request<CallRetentionResponse>({
      path: CALL_LIBRARY_PATHS.retention,
      method: 'PUT',
      body: input,
      schema: callRetentionResponseSchema,
    }),
  remove: (brandId, callId, scope) =>
    request<CallDeleteResponse>({
      path: `${callLibraryPath('call', callId)}?${brandQuery(brandId)}&scope=${scope}`,
      method: 'DELETE',
      schema: callDeleteResponseSchema,
    }),
  transcript: async (brandId, callId) => {
    // A file, not JSON: the bearer by hand, the name from the Backend's Content-Disposition.
    const token = await getBrowserAccessToken();
    const response = await fetch(
      `${getApiBaseUrl()}${callLibraryPath('transcriptTxt', callId)}?${brandQuery(brandId)}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    );
    await assertOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? 'llamada.txt';
    return { name, text: await response.text() };
  },
};

const CallLibraryApiContext = createContext<CallLibraryApi>(httpCallLibraryApi);
export const CallLibraryApiProvider = CallLibraryApiContext.Provider;
export const useCallLibraryApi = () => useContext(CallLibraryApiContext);

export const callLibraryKeys = {
  all: (brandId: string) => ['live', 'call-library', brandId] as const,
  list: (brandId: string) => ['live', 'call-library', brandId, 'list'] as const,
  search: (brandId: string, q: string, only: string) =>
    ['live', 'call-library', brandId, 'search', q, only] as const,
  page: (brandId: string, callId: string) =>
    ['live', 'call-library', brandId, 'page', callId] as const,
};

export function useCallLibrary(brandId: string, enabled = true) {
  const api = useCallLibraryApi();
  return useQuery({
    queryKey: callLibraryKeys.list(brandId),
    queryFn: () => api.library(brandId),
    enabled: Boolean(brandId) && enabled,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useCallSearch(
  brandId: string,
  q: string,
  only: CallSearchQuery['only'] | undefined,
  locale: 'es' | 'en',
) {
  const api = useCallLibraryApi();
  return useQuery({
    queryKey: callLibraryKeys.search(brandId, q, only ?? 'all'),
    queryFn: () => api.search({ brandId, q, locale, ...(only ? { only } : {}) }),
    enabled: Boolean(brandId) && q.trim().length >= 3,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useCallPage(brandId: string, callId: string | null) {
  const api = useCallLibraryApi();
  return useQuery({
    queryKey: callLibraryKeys.page(brandId, callId ?? ''),
    queryFn: () => api.page(brandId, callId as string),
    enabled: Boolean(brandId && callId),
    staleTime: 30_000,
    retry: 1,
  });
}

export function useSetCallRetention(brandId: string) {
  const api = useCallLibraryApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.setRetention,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: callLibraryKeys.all(brandId) });
    },
  });
}

export function useDeleteCall(brandId: string) {
  const api = useCallLibraryApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ callId, scope }: { callId: string; scope: CallExpireScope }) =>
      api.remove(brandId, callId, scope),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: callLibraryKeys.all(brandId) });
    },
  });
}
