'use client';

// Scout on the Now canvas — reads and writes over /api/live/scout (SCOUT_HTTP_PATHS). Removing a
// module watch is the paid rule's own DELETE (scoutRulesApi.removeRule). Both caches are refreshed
// together, so the Scout overlay and the module badges never disagree.

import {
  SCOUT_HTTP_PATHS,
  type ScoutOvernightResponse,
  type ScoutWatchCreateRequest,
  type ScoutWatchesResponse,
  type ScoutWatchResponse,
  scoutOvernightResponseSchema,
  scoutWatchesResponseSchema,
  scoutWatchResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import { scoutRulesApi, scoutRulesQueryKeys } from './rules/api';

export const scoutQueryKeys = {
  all: (brandId: string) => ['live', 'scout', brandId] as const,
  overnight: (brandId: string, locale: string) =>
    ['live', 'scout', brandId, 'overnight', locale] as const,
  watches: (brandId: string) => ['live', 'scout', brandId, 'watches'] as const,
};

const query = (brandId: string, extra: Record<string, string> = {}) =>
  `?${new URLSearchParams({ brandId, ...extra }).toString()}`;

export const scoutApi = {
  overnight: (brandId: string, locale: 'es' | 'en') =>
    request<ScoutOvernightResponse>({
      path: `${SCOUT_HTTP_PATHS.overnight}${query(brandId, { locale })}`,
      schema: scoutOvernightResponseSchema,
    }),
  watches: (brandId: string) =>
    request<ScoutWatchesResponse>({
      path: `${SCOUT_HTTP_PATHS.watches}${query(brandId)}`,
      schema: scoutWatchesResponseSchema,
    }),
  createWatch: (body: ScoutWatchCreateRequest) =>
    request<ScoutWatchResponse>({
      path: SCOUT_HTTP_PATHS.watches,
      method: 'POST',
      body,
      schema: scoutWatchResponseSchema,
    }),
};

export function useScoutOvernight(brandId: string, locale: 'es' | 'en', enabled = true) {
  return useQuery({
    queryKey: scoutQueryKeys.overnight(brandId, locale),
    queryFn: () => scoutApi.overnight(brandId, locale),
    enabled: Boolean(brandId) && enabled,
    // Read once per visit: the list is "since you were last here", it does not tick while open.
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

export function useScoutWatches(brandId: string, enabled = true) {
  return useQuery({
    queryKey: scoutQueryKeys.watches(brandId),
    queryFn: () => scoutApi.watches(brandId),
    enabled: Boolean(brandId) && enabled,
    staleTime: 60_000,
    retry: 1,
  });
}

function useInvalidateScout(brandId: string) {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: scoutQueryKeys.all(brandId) }),
      client.invalidateQueries({ queryKey: scoutRulesQueryKeys.all(brandId) }),
    ]);
}

export function useCreateScoutWatch(brandId: string) {
  const invalidate = useInvalidateScout(brandId);
  return useMutation({
    mutationFn: (body: Omit<ScoutWatchCreateRequest, 'brandId'>) =>
      scoutApi.createWatch({ ...body, brandId }),
    onSuccess: invalidate,
  });
}

export function useRemoveScoutWatch(brandId: string) {
  const invalidate = useInvalidateScout(brandId);
  return useMutation({
    mutationFn: (ruleId: string) => scoutRulesApi.removeRule(brandId, ruleId),
    onSuccess: invalidate,
  });
}
