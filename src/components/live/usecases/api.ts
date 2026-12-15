'use client';

// Live — the use-case panels' reads and writes (contracts: live/usecases.ts). Opening a panel may
// make it (the Backend reads its modules first, so it takes a few seconds); the rail's list and
// the opened canvas are folded into the cache so its tab shows at once. The fatigue action files a
// DRAFT in Ejecutar: Ejecutar's views are refreshed so it shows there.

import {
  type LiveFatigueProposeRequest,
  type LiveFatigueProposeResponse,
  type LiveFatigueSignalsResponse,
  type LiveUseCaseKey,
  type LiveUseCaseOpenResponse,
  type LiveUseCasesResponse,
  liveFatigueProposeResponseSchema,
  liveFatigueSignalsResponseSchema,
  liveUseCaseHttpPath,
  liveUseCaseOpenResponseSchema,
  liveUseCasesResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import { foldCanvasIntoCache } from '@/lib/live/api';
import { liveQueryKeys } from '@/lib/live/cache';
import { executeQueryKeys } from '../execute/keys';

export const useCaseQueryKeys = {
  list: (brandId: string) => ['live', brandId, 'usecases'] as const,
  signals: (brandId: string, canvasId: string) =>
    ['live', brandId, 'usecases', 'fatigue', canvasId] as const,
};

const brandQuery = (brandId: string) => `brandId=${encodeURIComponent(brandId)}`;

export const useCaseApi = {
  list: (brandId: string) =>
    request<LiveUseCasesResponse>({
      path: `${liveUseCaseHttpPath('list')}?${brandQuery(brandId)}`,
      schema: liveUseCasesResponseSchema,
    }),
  open: (brandId: string, key: LiveUseCaseKey) =>
    request<LiveUseCaseOpenResponse>({
      path: liveUseCaseHttpPath('open', key),
      method: 'POST',
      body: { brandId },
      schema: liveUseCaseOpenResponseSchema,
    }),
  signals: (brandId: string, canvasId: string) =>
    request<LiveFatigueSignalsResponse>({
      path: `${liveUseCaseHttpPath('fatigueSignals')}?${brandQuery(brandId)}&canvasId=${encodeURIComponent(canvasId)}`,
      schema: liveFatigueSignalsResponseSchema,
    }),
  propose: (body: LiveFatigueProposeRequest) =>
    request<LiveFatigueProposeResponse>({
      path: liveUseCaseHttpPath('fatiguePropose'),
      method: 'POST',
      body,
      schema: liveFatigueProposeResponseSchema,
    }),
};

export function useLiveUseCases(brandId: string, enabled = true) {
  return useQuery({
    queryKey: useCaseQueryKeys.list(brandId),
    queryFn: () => useCaseApi.list(brandId),
    select: (response: LiveUseCasesResponse) => response.usecases,
    staleTime: 30_000,
    enabled,
  });
}

export function useOpenUseCase(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (key: LiveUseCaseKey) => useCaseApi.open(brandId, key),
    onSuccess: (response) => {
      foldCanvasIntoCache(queryClient, brandId, response.canvas);
      queryClient.setQueryData(liveQueryKeys.canvas(brandId, response.canvas.id), {
        canvas: response.canvas,
        modules: response.modules,
      });
      void queryClient.invalidateQueries({ queryKey: liveQueryKeys.canvases(brandId) });
      void queryClient.invalidateQueries({ queryKey: useCaseQueryKeys.list(brandId) });
    },
  });
}

export function useFatigueSignals(brandId: string, canvasId: string | null, enabled = true) {
  return useQuery({
    queryKey: useCaseQueryKeys.signals(brandId, canvasId ?? ''),
    queryFn: () => useCaseApi.signals(brandId, canvasId ?? ''),
    select: (response: LiveFatigueSignalsResponse) => response.signals,
    staleTime: 60_000,
    enabled: enabled && !!canvasId,
  });
}

export function useProposeFatigue(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<LiveFatigueProposeRequest, 'brandId'>) =>
      useCaseApi.propose({ brandId, ...input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: executeQueryKeys.all(brandId) });
    },
  });
}
