'use client';

// Lane S's reads and writes over the Backend: compare (F10), snapshots and the email report (F39). Every call goes through `src/lib/api/http.ts` (bearer attached there) and
// parses the answer against its contracts schema. Modules and canvases that come back are folded
// into the Live canvas cache the way a broadcast would be, so the page changes in place.

import {
  LIVE_CLIENT_LINK_HTTP_PATHS,
  type LiveCanvasPulseRequest,
  type LiveCanvasPulseResponse,
  type LiveClientLinksResponse,
  type LiveCompareIngredient,
  type LiveCompareResponse,
  type LiveSnapshotCreateRequest,
  type LiveSnapshotResponse,
  type LiveSnapshotsResponse,
  liveCanvasPulseResponseSchema,
  liveClientLinksResponseSchema,
  liveCompareResponseSchema,
  liveHttpPath,
  liveShareHttpPath,
  liveSnapshotResponseSchema,
  liveSnapshotsResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import { foldModulesIntoCache } from '@/lib/live/api';

export const shareQueryKeys = {
  snapshots: (brandId: string) => ['live', brandId, 'snapshots'] as const,
  pulse: (brandId: string, canvasId: string) => ['live', brandId, 'pulse', canvasId] as const,
  clientLinks: (brandId: string, canvasId: string) =>
    ['live', brandId, 'client-links', canvasId] as const,
};

/** The revoke path of one client link (`/api/live/client-links/:id`). */
export function clientLinkPath(id: string): string {
  return LIVE_CLIENT_LINK_HTTP_PATHS.link.replace(':id', encodeURIComponent(id));
}

const query = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;

export const shareApi = {
  compare: (brandId: string, moduleId: string, ingredient: LiveCompareIngredient, value: string) =>
    request<LiveCompareResponse>({
      path: liveShareHttpPath('compare', moduleId),
      method: 'POST',
      body: { brandId, ingredient, value },
      schema: liveCompareResponseSchema,
    }),
  snapshots: (brandId: string) =>
    request<LiveSnapshotsResponse>({
      path: `${liveHttpPath('snapshots')}${query({ brandId })}`,
      schema: liveSnapshotsResponseSchema,
    }),
  createSnapshot: (input: Omit<LiveSnapshotCreateRequest, 'visibility' | 'explain'>) =>
    request<LiveSnapshotResponse>({
      path: liveHttpPath('snapshots'),
      method: 'POST',
      // The contract still requires both fields; one way of writing for everyone means every link
      // carries every module (`agency`) drawn as written (`expert`).
      body: {
        ...input,
        visibility: 'agency',
        explain: 'expert',
      } satisfies LiveSnapshotCreateRequest,
      schema: liveSnapshotResponseSchema,
    }),
  revokeSnapshot: (brandId: string, snapshotId: string) =>
    request<LiveSnapshotResponse>({
      path: `${liveHttpPath('snapshot', snapshotId)}${query({ brandId })}`,
      method: 'DELETE',
      schema: liveSnapshotResponseSchema,
    }),
  clientLinks: (brandId: string, canvasId: string) =>
    request<LiveClientLinksResponse>({
      path: `${LIVE_CLIENT_LINK_HTTP_PATHS.links}${query({ brandId, canvasId })}`,
      schema: liveClientLinksResponseSchema,
    }),
  createClientLink: (input: { brandId: string; canvasId: string; expiresInDays: number }) =>
    request<LiveSnapshotResponse>({
      path: LIVE_CLIENT_LINK_HTTP_PATHS.links,
      method: 'POST',
      body: input,
      schema: liveSnapshotResponseSchema,
    }),
  revokeClientLink: (brandId: string, id: string) =>
    request<LiveSnapshotResponse>({
      path: `${clientLinkPath(id)}${query({ brandId })}`,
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
    mutationFn: (input: { canvasId: string; expiresInDays?: number }) =>
      shareApi.createSnapshot({ brandId, ...input }),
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

// Client links (stage 7, "Enlace para el cliente"): operator or above; a viewer's list read is
// refused with 403 `read_only`, which the dialog reads as "you can look, not share".

export function useClientLinks(brandId: string, canvasId: string, enabled = true) {
  return useQuery({
    queryKey: shareQueryKeys.clientLinks(brandId, canvasId),
    queryFn: () => shareApi.clientLinks(brandId, canvasId),
    select: (response) => response.links,
    enabled,
    staleTime: 15_000,
    retry: false,
  });
}

export function useCreateClientLink(brandId: string, canvasId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (expiresInDays: number) =>
      shareApi.createClientLink({ brandId, canvasId, expiresInDays }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: shareQueryKeys.clientLinks(brandId, canvasId) }),
  });
}

export function useRevokeClientLink(brandId: string, canvasId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => shareApi.revokeClientLink(brandId, id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: shareQueryKeys.clientLinks(brandId, canvasId) }),
  });
}
