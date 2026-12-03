'use client';

// Offline sales over the Backend `/api/live/offline-sales` route (lane X, F37): upload a CSV, list
// what is stored, take an upload back out. The upload invalidates the brand's Live cache so the
// funnel modules re-read with the sales in them.

import {
  LIVE_HTTP_PATHS,
  type LiveOfflineSalesDeleteResponse,
  liveOfflineSalesDeleteResponseSchema,
  type OfflineSalesListResponse,
  type OfflineSalesUploadResponse,
  offlineSalesListResponseSchema,
  offlineSalesUploadResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';

const query = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;

export const offlineSalesApi = {
  upload: (brandId: string, filename: string, csv: string, defaultCurrency: string) =>
    request<OfflineSalesUploadResponse>({
      path: LIVE_HTTP_PATHS.offlineSales,
      method: 'POST',
      body: { brandId, filename, csv, defaultCurrency },
      schema: offlineSalesUploadResponseSchema,
    }),
  list: (brandId: string, from: string, to: string) =>
    request<OfflineSalesListResponse>({
      path: `${LIVE_HTTP_PATHS.offlineSales}${query({ brandId, from, to })}`,
      schema: offlineSalesListResponseSchema,
    }),
  remove: (brandId: string, filename: string) =>
    request<LiveOfflineSalesDeleteResponse>({
      path: `${LIVE_HTTP_PATHS.offlineSales}${query({ brandId, filename })}`,
      method: 'DELETE',
      schema: liveOfflineSalesDeleteResponseSchema,
    }),
};

export function useUploadOfflineSales(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { filename: string; csv: string; defaultCurrency: string }) =>
      offlineSalesApi.upload(brandId, input.filename, input.csv, input.defaultCurrency),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['live', brandId] });
    },
  });
}
