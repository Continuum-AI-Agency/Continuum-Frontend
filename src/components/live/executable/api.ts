'use client';

// Executable module — preview and confirm over the Backend /api/live/execute routes.
//
// Both answer with the module transformed in place (its preview, then its receipt), which folds
// into every canvas query that holds it through the same `mergeModule` the realtime subscriber
// uses, so the route's answer and its broadcast land as one change.

import {
  type LiveExecuteConfirmResponse,
  type LiveExecutePreviewResponse,
  type LiveModule,
  type LiveNowResponse,
  liveExecuteConfirmResponseSchema,
  liveExecutePreviewResponseSchema,
  liveHttpPath,
} from '@continuum/contracts';
import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import { isCanvasQueryKey, liveQueryKeys, mergeModule } from '@/lib/live/cache';
import type { FormValues } from './model';

export const executeApi = {
  preview: (brandId: string, moduleId: string, values: FormValues) =>
    request<LiveExecutePreviewResponse>({
      path: liveHttpPath('executePreview'),
      method: 'POST',
      body: { brandId, moduleId, values },
      schema: liveExecutePreviewResponseSchema,
    }),
  confirm: (brandId: string, moduleId: string, token: string) =>
    request<LiveExecuteConfirmResponse>({
      path: liveHttpPath('executeConfirm'),
      method: 'POST',
      body: { brandId, moduleId, token },
      schema: liveExecuteConfirmResponseSchema,
    }),
};

function foldModule(queryClient: QueryClient, module: LiveModule): void {
  queryClient.setQueriesData<LiveNowResponse>(
    {
      queryKey: liveQueryKeys.all(module.brandId),
      predicate: (query) => isCanvasQueryKey(query.queryKey),
    },
    (held) => (held ? mergeModule(held, module) : held),
  );
}

export function useExecutePreview(module: LiveModule) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: FormValues) => executeApi.preview(module.brandId, module.id, values),
    onSuccess: (data) => foldModule(queryClient, data.module),
  });
}

export function useExecuteConfirm(module: LiveModule) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => executeApi.confirm(module.brandId, module.id, token),
    onSuccess: (data) => foldModule(queryClient, data.module),
  });
}
