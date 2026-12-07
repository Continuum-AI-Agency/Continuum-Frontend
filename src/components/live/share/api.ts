'use client';

// Lane S's reads and writes over the Backend: compare (F10), visibility (F40), snapshots and the
// email report (F39). Every call goes through `src/lib/api/http.ts` (bearer attached there) and
// parses the answer against its contracts schema. Modules and canvases that come back are folded
// into the Live canvas cache the way a broadcast would be, so the page changes in place.

import {
  type LiveCanvasPulseRequest,
  type LiveCanvasPulseResponse,
  type LiveCanvasResponse,
  type LiveCompareIngredient,
  type LiveCompareResponse,
  type LiveExplainLevel,
  type LiveModuleResponse,
  type LiveSnapshotResponse,
  type LiveSnapshotsResponse,
  type LiveVisibility,
  liveCanvasPulseResponseSchema,
  liveCanvasResponseSchema,
  liveCompareResponseSchema,
  liveHttpPath,
  liveModuleResponseSchema,
  liveShareHttpPath,
  liveSnapshotResponseSchema,
  liveSnapshotsResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import { foldCanvasIntoCache, foldModulesIntoCache } from '@/lib/live/api';

export const shareQueryKeys = {
  snapshots: (brandId: string) => ['live', brandId, 'snapshots'] as const,
  pulse: (brandId: string, canvasId: string) => ['live', brandId, 'pulse', canvasId] as const,
};

const query = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;

export const shareApi = {
  compare: (brandId: string, moduleId: string, ingredient: LiveCompareIngredient, value: string) =>
    request<LiveCompareResponse>({
      path: liveShareHttpPath('compare', moduleId),
      method: 'POST',
      body: { brandId, ingredient, value },
      schema: liveCompareResponseSchema,
    }),
  moduleVisibility: (brandId: string, moduleId: string, visibility: LiveVisibility) =>
    request<LiveModuleResponse>({
      path: liveHttpPath('moduleVisibility', moduleId),
      method: 'PATCH',
      body: { brandId, visibility },
      schema: liveModuleResponseSchema,
    }),
  canvasVisibility: (brandId: string, canvasId: string, visibility: LiveVisibility) =>
    request<LiveCanvasResponse>({
      path: liveHttpPath('canvasVisibility', canvasId),
      method: 'PATCH',
      body: { brandId, visibility },
      schema: liveCanvasResponseSchema,
    }),
  snapshots: (brandId: string) =>
    request<LiveSnapshotsResponse>({
      path: `${liveHttpPath('snapshots')}${query({ brandId })}`,
      schema: liveSnapshotsResponseSchema,
    }),
  createSnapshot: (input: {
    brandId: string;
    canvasId: string;
    visibility: LiveVisibility;
    explain: LiveExplainLevel;
    expiresInDays?: number;
  }) =>
    request<LiveSnapshotResponse>({
      path: liveHttpPath('snapshots'),
      method: 'POST',
      body: input,
      schema: liveSnapshotResponseSchema,
    }),
  revokeSnapshot: (brandId: string, snapshotId: string) =>
    request<LiveSnapshotResponse>({
      path: `${liveHttpPath('snapshot', snapshotId)}${query({ brandId })}`,
      method: 'DELETE',
      schema: liveSnapshotResponseSchema,
    }),
  pulse: (brandId: string, canvasId: string) =>
    request<LiveCanvasPulseResponse>({
      path: `${liveShareHttpPath('canvasPulse', canvasId)}${query({ brandId })}`,
      schema: liveCanvasPulseResponseSchema,
    }),
  setPulse: (canvasId: string, body: LiveCanvasPulseRequest) =>
    request<LiveCanvasPulseResponse>({
      path: liveShareHttpPath('canvasPulse', canvasId),
      method: 'PUT',
      body,
      schema: liveCanvasPulseResponseSchema,
    }),
  cancelPulse: (brandId: string, canvasId: string) =>
    request<LiveCanvasPulseResponse>({
      path: `${liveShareHttpPath('canvasPulse', canvasId)}${query({ brandId })}`,
      method: 'DELETE',
      schema: liveCanvasPulseResponseSchema,
    }),
};

export function useCompareModule(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { moduleId: string; ingredient: LiveCompareIngredient; value: string }) =>
      shareApi.compare(brandId, input.moduleId, input.ingredient, input.value),
    onSuccess: (response) =>
      foldModulesIntoCache(queryClient, brandId, [response.original, response.copy]),
  });
}

export function useModuleVisibility(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { moduleId: string; visibility: LiveVisibility }) =>
      shareApi.moduleVisibility(brandId, input.moduleId, input.visibility),
    onSuccess: (response) => foldModulesIntoCache(queryClient, brandId, [response.module]),
  });
}

export function useCanvasVisibility(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { canvasId: string; visibility: LiveVisibility }) =>
      shareApi.canvasVisibility(brandId, input.canvasId, input.visibility),
    onSuccess: (response) => foldCanvasIntoCache(queryClient, brandId, response.canvas),
  });
}

export function useSnapshots(brandId: string, enabled = true) {
  return useQuery({
    queryKey: shareQueryKeys.snapshots(brandId),
    queryFn: () => shareApi.snapshots(brandId),
    select: (response) => response.snapshots,
    enabled,
    staleTime: 15_000,
  });
}

export function useCreateSnapshot(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      canvasId: string;
      visibility: LiveVisibility;
      explain: LiveExplainLevel;
      expiresInDays?: number;
    }) => shareApi.createSnapshot({ brandId, ...input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shareQueryKeys.snapshots(brandId) }),
  });
}

export function useRevokeSnapshot(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (snapshotId: string) => shareApi.revokeSnapshot(brandId, snapshotId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shareQueryKeys.snapshots(brandId) }),
  });
}

export function useCanvasPulse(brandId: string, canvasId: string, enabled = true) {
  return useQuery({
    queryKey: shareQueryKeys.pulse(brandId, canvasId),
    queryFn: () => shareApi.pulse(brandId, canvasId),
    enabled,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useSetCanvasPulse(brandId: string, canvasId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Omit<LiveCanvasPulseRequest, 'brandId'>) =>
      shareApi.setPulse(canvasId, { ...body, brandId }),
    onSuccess: (response) =>
      queryClient.setQueryData(shareQueryKeys.pulse(brandId, canvasId), response),
  });
}

export function useCancelCanvasPulse(brandId: string, canvasId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => shareApi.cancelPulse(brandId, canvasId),
    onSuccess: (response) =>
      queryClient.setQueryData(shareQueryKeys.pulse(brandId, canvasId), response),
  });
}
