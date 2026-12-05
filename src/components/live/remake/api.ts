'use client';

// The remake gesture's reads and writes over the Backend routes (LIVE_REMAKE_HTTP_PATHS). Every call
// goes through `src/lib/api/http.ts` (bearer attached there) and parses the answer against the
// contracts schema. Reading a reference takes a while on the Backend, so the inspection is polled
// while it is `running`; the confirm is the one call that spends, and it carries the credits the
// person saw so the Backend can refuse when the figure moved.

import { useMutation, useQuery } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import {
  LIVE_REMAKE_HTTP_PATHS,
  type RemakeConfirmResponse,
  type RemakeInspectionResponse,
  remakeConfirmResponseSchema,
  remakeInspectionResponseSchema,
} from './contract';
import type { RemakeLocale } from './copy';

export type RemakeSource = { url: string } | { libraryAssetId: string };

export const POLL_MS = 2_000;

export const remakeQueryKeys = {
  inspection: (brandId: string, inspectionId: string | null, locale: RemakeLocale) =>
    ['live', brandId, 'remake', 'inspection', inspectionId, locale] as const,
};

export const remakeApi = {
  inspect: (brandId: string, source: RemakeSource, locale: RemakeLocale) =>
    request<RemakeInspectionResponse>({
      path: LIVE_REMAKE_HTTP_PATHS.inspect,
      method: 'POST',
      body: { brandId, locale, ...source },
      schema: remakeInspectionResponseSchema,
    }),
  inspection: (brandId: string, inspectionId: string, locale: RemakeLocale) => {
    const params = new URLSearchParams({ brandId, inspectionId, locale });
    return request<RemakeInspectionResponse>({
      path: `${LIVE_REMAKE_HTTP_PATHS.inspection}?${params.toString()}`,
      schema: remakeInspectionResponseSchema,
    });
  },
  confirm: (
    brandId: string,
    inspectionId: string,
    acknowledgedCredits: number,
    locale: RemakeLocale,
  ) =>
    request<RemakeConfirmResponse>({
      path: LIVE_REMAKE_HTTP_PATHS.confirm,
      method: 'POST',
      body: { brandId, inspectionId, acknowledgedCredits, locale },
      schema: remakeConfirmResponseSchema,
    }),
};

export function useStartInspection(brandId: string, locale: RemakeLocale) {
  return useMutation({
    mutationFn: (source: RemakeSource) => remakeApi.inspect(brandId, source, locale),
  });
}

/** The inspection, polled every POLL_MS while it is running. */
export function useInspection(brandId: string, inspectionId: string | null, locale: RemakeLocale) {
  return useQuery({
    queryKey: remakeQueryKeys.inspection(brandId, inspectionId, locale),
    queryFn: () => remakeApi.inspection(brandId, inspectionId as string, locale),
    enabled: Boolean(brandId) && inspectionId !== null,
    refetchInterval: (query) => (query.state.data?.status === 'running' ? POLL_MS : false),
    staleTime: 0,
    retry: 1,
  });
}

export function useConfirmRemake(brandId: string, locale: RemakeLocale) {
  return useMutation({
    mutationFn: (input: { inspectionId: string; acknowledgedCredits: number }) =>
      remakeApi.confirm(brandId, input.inspectionId, input.acknowledgedCredits, locale),
  });
}
