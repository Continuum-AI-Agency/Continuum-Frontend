'use client';

// Watchman paid — the overlay's reads and writes over the Backend /api/live/watchman routes.
// Every call goes through src/lib/api/http.ts (bearer attached there) and parses the answer against
// the contracts schema. The rule, alert and pin tables broadcast on `live:<brandId>` (record._table
// watchman_*), and the Live realtime subscriber re-reads `watchmanQueryKeys.all(brandId)` when one
// lands. So while the overlay is open its reads poll on an interval only as the fallback: while the
// brand's tail is not joined (before it joins, after a drop, a refused join).

import {
  type LiveWatchAlertsResponse,
  type LiveWatchPinsResponse,
  type LiveWatchRuleCreateRequest,
  type LiveWatchRulePatchRequest,
  type LiveWatchRuleResponse,
  type LiveWatchRulesResponse,
  type LiveWatchScopesResponse,
  liveHttpPath,
  liveWatchAlertsResponseSchema,
  liveWatchPinsResponseSchema,
  liveWatchRuleResponseSchema,
  liveWatchRulesResponseSchema,
  liveWatchScopesResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '@/lib/api/http';
import { useLiveRealtimeJoined } from '@/lib/live/realtimeJoined';

const withBrand = (path: string, brandId: string) =>
  `${path}?brandId=${encodeURIComponent(brandId)}`;
const OPEN_REFRESH_MS = 60_000;

export const watchmanQueryKeys = {
  all: (brandId: string) => ['live', 'watchman', brandId] as const,
  rules: (brandId: string) => ['live', 'watchman', brandId, 'rules'] as const,
  alerts: (brandId: string) => ['live', 'watchman', brandId, 'alerts'] as const,
  pins: (brandId: string) => ['live', 'watchman', brandId, 'pins'] as const,
  scopes: (brandId: string) => ['live', 'watchman', brandId, 'scopes'] as const,
};

/** The tables whose broadcasts should refresh the Watchman queries. */
export const WATCHMAN_REALTIME_TABLES = [
  'watchman_paid_rules',
  'watchman_paid_alerts',
  'watchman_pins',
] as const;

export const watchmanApi = {
  rules: (brandId: string) =>
    request<LiveWatchRulesResponse>({
      path: withBrand(liveHttpPath('watchmanRules'), brandId),
      schema: liveWatchRulesResponseSchema,
    }),
  alerts: (brandId: string) =>
    request<LiveWatchAlertsResponse>({
      path: withBrand(liveHttpPath('watchmanAlerts'), brandId),
      schema: liveWatchAlertsResponseSchema,
    }),
  pins: (brandId: string) =>
    request<LiveWatchPinsResponse>({
      path: withBrand(liveHttpPath('watchmanPins'), brandId),
      schema: liveWatchPinsResponseSchema,
    }),
  scopes: (brandId: string) =>
    request<LiveWatchScopesResponse>({
      path: withBrand(liveHttpPath('watchmanScopes'), brandId),
      schema: liveWatchScopesResponseSchema,
    }),
  createRule: (body: LiveWatchRuleCreateRequest) =>
    request<LiveWatchRuleResponse>({
      path: liveHttpPath('watchmanRules'),
      method: 'POST',
      body,
      schema: liveWatchRuleResponseSchema,
    }),
  updateRule: (ruleId: string, body: LiveWatchRulePatchRequest) =>
    request<LiveWatchRuleResponse>({
      path: liveHttpPath('watchmanRule', ruleId),
      method: 'PATCH',
      body,
      schema: liveWatchRuleResponseSchema,
    }),
  removeRule: (brandId: string, ruleId: string) =>
    request<LiveWatchRuleResponse>({
      path: withBrand(liveHttpPath('watchmanRule', ruleId), brandId),
      method: 'DELETE',
      schema: liveWatchRuleResponseSchema,
    }),
  removePin: (brandId: string, pinId: string) =>
    request<{ deleted: boolean }>({
      path: withBrand(liveHttpPath('watchmanPin', pinId), brandId),
      method: 'DELETE',
      schema: z.object({ deleted: z.boolean() }),
    }),
};

/** The open overlay's poll: only while realtime cannot tell the page a row changed. */
function useOpenRefresh(brandId: string, open: boolean): number | false {
  const joined = useLiveRealtimeJoined(brandId);
  return open && !joined ? OPEN_REFRESH_MS : false;
}

export function useWatchRules(brandId: string, open: boolean) {
  const refetchInterval = useOpenRefresh(brandId, open);
  return useQuery({
    queryKey: watchmanQueryKeys.rules(brandId),
    queryFn: () => watchmanApi.rules(brandId),
    enabled: Boolean(brandId),
    refetchInterval,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useWatchAlerts(brandId: string, open: boolean) {
  const refetchInterval = useOpenRefresh(brandId, open);
  return useQuery({
    queryKey: watchmanQueryKeys.alerts(brandId),
    queryFn: () => watchmanApi.alerts(brandId),
    enabled: Boolean(brandId),
    refetchInterval,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useWatchPins(brandId: string, open: boolean) {
  return useQuery({
    queryKey: watchmanQueryKeys.pins(brandId),
    queryFn: () => watchmanApi.pins(brandId),
    enabled: Boolean(brandId) && open,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useWatchScopes(brandId: string, enabled: boolean) {
  return useQuery({
    queryKey: watchmanQueryKeys.scopes(brandId),
    queryFn: () => watchmanApi.scopes(brandId),
    enabled: Boolean(brandId) && enabled,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

function useInvalidateWatchman(brandId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: watchmanQueryKeys.all(brandId) });
}

export function useCreateRule(brandId: string) {
  const invalidate = useInvalidateWatchman(brandId);
  return useMutation({
    mutationFn: (body: Omit<LiveWatchRuleCreateRequest, 'brandId'>) =>
      watchmanApi.createRule({ ...body, brandId }),
    onSuccess: invalidate,
  });
}

export function useUpdateRule(brandId: string) {
  const invalidate = useInvalidateWatchman(brandId);
  return useMutation({
    mutationFn: ({
      ruleId,
      patch,
    }: {
      ruleId: string;
      patch: Omit<LiveWatchRulePatchRequest, 'brandId'>;
    }) => watchmanApi.updateRule(ruleId, { ...patch, brandId }),
    onSuccess: invalidate,
  });
}

export function useRemoveRule(brandId: string) {
  const invalidate = useInvalidateWatchman(brandId);
  return useMutation({
    mutationFn: (ruleId: string) => watchmanApi.removeRule(brandId, ruleId),
    onSuccess: invalidate,
  });
}

export function useRemovePin(brandId: string) {
  const invalidate = useInvalidateWatchman(brandId);
  return useMutation({
    mutationFn: (pinId: string) => watchmanApi.removePin(brandId, pinId),
    onSuccess: invalidate,
  });
}
