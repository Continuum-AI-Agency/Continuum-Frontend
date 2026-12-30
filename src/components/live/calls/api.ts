'use client';

// Calls over the Backend /api/live/calls routes (src/lib/api/http.ts attaches the bearer), every
// answer parsed against its contracts schema. The call row also broadcasts on `live:<brandId>`
// (record._table live_calls); the realtime subscriber can invalidate `callsQueryKeys.all`.

import {
  type CallTranscriptInput,
  type LiveCallResponse,
  type LiveCallsResponse,
  liveCallResponseSchema,
  liveCallsResponseSchema,
  liveHttpPath,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { callLibraryKeys } from '@/components/library/calls/api';
import { request } from '@/lib/api/http';

export const callsQueryKeys = {
  all: (brandId: string) => ['live', 'calls', brandId] as const,
  list: (brandId: string) => ['live', 'calls', brandId, 'list'] as const,
};

export const callsApi = {
  list: (brandId: string) =>
    request<LiveCallsResponse>({
      path: `${liveHttpPath('calls')}?brandId=${encodeURIComponent(brandId)}`,
      schema: liveCallsResponseSchema,
    }),
  get: (brandId: string, callId: string) =>
    request<LiveCallResponse>({
      path: `${liveHttpPath('call', callId)}?brandId=${encodeURIComponent(brandId)}`,
      schema: liveCallResponseSchema,
    }),
  create: (body: CallTranscriptInput) =>
    request<LiveCallResponse>({
      path: liveHttpPath('calls'),
      method: 'POST',
      body,
      schema: liveCallResponseSchema,
    }),
};

export function useCalls(brandId: string, enabled = true) {
  return useQuery({
    queryKey: callsQueryKeys.list(brandId),
    queryFn: () => callsApi.list(brandId),
    enabled: Boolean(brandId) && enabled,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useCreateCall(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: callsApi.create,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: callsQueryKeys.all(brandId) });
      void queryClient.invalidateQueries({ queryKey: ['live', 'inbox', brandId] });
      void queryClient.invalidateQueries({ queryKey: callLibraryKeys.all(brandId) });
    },
  });
}
