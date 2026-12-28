'use client';

// Scout paid — the overlay's reads and writes over the Backend /api/live/watchman routes.
// Every call goes through src/lib/api/http.ts (bearer attached there) and parses the answer against
// the contracts schema. The rule, alert and pin tables broadcast on `live:<brandId>` (record._table
// watchman_*), and the Live realtime subscriber re-reads `scoutRulesQueryKeys.all(brandId)` when one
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

export const scoutRulesQueryKeys = {
  all: (brandId: string) => ['live', 'scout-rules', brandId] as const,
  rules: (brandId: string) => ['live', 'scout-rules', brandId, 'rules'] as const,
  alerts: (brandId: string) => ['live', 'scout-rules', brandId, 'alerts'] as const,
  pins: (brandId: string) => ['live', 'scout-rules', brandId, 'pins'] as const,
  scopes: (brandId: string) => ['live', 'scout-rules', brandId, 'scopes'] as const,
};

/** The tables whose broadcasts should refresh the Scout queries. */
export const SCOUT_REALTIME_TABLES = [
  'watchman_paid_rules',
  'watchman_paid_alerts',
  'watchman_pins',
] as const;

export const scoutRulesApi = {
  rules: (brandId: string) =>
    request<LiveWatchRulesResponse>({
      path: withBrand(liveHttpPath('scoutRules'), brandId),
      schema: liveWatchRulesResponseSchema,
    }),
  alerts: (brandId: string) =>
    request<LiveWatchAlertsResponse>({
      path: withBrand(liveHttpPath('scoutAlerts'), brandId),
      schema: liveWatchAlertsResponseSchema,
    }),
  pins: (brandId: string) =>
    request<LiveWatchPinsResponse>({
      path: withBrand(liveHttpPath('scoutPins'), brandId),
      schema: liveWatchPinsResponseSchema,
    }),
  scopes: (brandId: string) =>
    request<LiveWatchScopesResponse>({
      path: withBrand(liveHttpPath('scoutScopes'), brandId),
      schema: liveWatchScopesResponseSchema,
    }),
  createRule: (body: LiveWatchRuleCreateRequest) =>
    request<LiveWatchRuleResponse>({
      path: liveHttpPath('scoutRules'),
      method: 'POST',
      body,
      schema: liveWatchRuleResponseSchema,
    }),
  updateRule: (ruleId: string, body: LiveWatchRulePatchRequest) =>
    request<LiveWatchRuleResponse>({
      path: liveHttpPath('scoutRule', ruleId),
      method: 'PATCH',
      body,
      schema: liveWatchRuleResponseSchema,
    }),
  removeRule: (brandId: string, ruleId: string) =>
    request<LiveWatchRuleResponse>({
      path: withBrand(liveHttpPath('scoutRule', ruleId), brandId),
      method: 'DELETE',
      schema: liveWatchRuleResponseSchema,
    }),
  removePin: (brandId: string, pinId: string) =>
    request<{ deleted: boolean }>({
      path: withBrand(liveHttpPath('scoutPin', pinId), brandId),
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
    queryKey: scoutRulesQueryKeys.rules(brandId),
    queryFn: () => scoutRulesApi.rules(brandId),
    enabled: Boolean(brandId),
    refetchInterval,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useWatchAlerts(brandId: string, open: boolean) {
  const refetchInterval = useOpenRefresh(brandId, open);
  return useQuery({
    queryKey: scoutRulesQueryKeys.alerts(brandId),
    queryFn: () => scoutRulesApi.alerts(brandId),
    enabled: Boolean(brandId),
    refetchInterval,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useWatchPins(brandId: string, open: boolean) {
  return useQuery({
    queryKey: scoutRulesQueryKeys.pins(brandId),
    queryFn: () => scoutRulesApi.pins(brandId),
    enabled: Boolean(brandId) && open,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useWatchScopes(brandId: string, enabled: boolean) {
  return useQuery({
    queryKey: scoutRulesQueryKeys.scopes(brandId),
    queryFn: () => scoutRulesApi.scopes(brandId),
    enabled: Boolean(brandId) && enabled,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

function useInvalidateScout(brandId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: scoutRulesQueryKeys.all(brandId) });
}

export function useCreateRule(brandId: string) {
  const invalidate = useInvalidateScout(brandId);
  return useMutation({
    mutationFn: (body: Omit<LiveWatchRuleCreateRequest, 'brandId'>) =>
      scoutRulesApi.createRule({ ...body, brandId }),
    onSuccess: invalidate,
  });
}

export function useUpdateRule(brandId: string) {
  const invalidate = useInvalidateScout(brandId);
  return useMutation({
    mutationFn: ({
      ruleId,
      patch,
    }: {
      ruleId: string;
      patch: Omit<LiveWatchRulePatchRequest, 'brandId'>;
    }) => scoutRulesApi.updateRule(ruleId, { ...patch, brandId }),
    onSuccess: invalidate,
  });
}

export function useRemoveRule(brandId: string) {
  const invalidate = useInvalidateScout(brandId);
  return useMutation({
    mutationFn: (ruleId: string) => scoutRulesApi.removeRule(brandId, ruleId),
    onSuccess: invalidate,
  });
}

export function useRemovePin(brandId: string) {
  const invalidate = useInvalidateScout(brandId);
  return useMutation({
    mutationFn: (pinId: string) => scoutRulesApi.removePin(brandId, pinId),
    onSuccess: invalidate,
  });
}
