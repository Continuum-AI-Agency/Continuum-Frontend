'use client';

// The agency views' reads and writes over the Backend /api/live/agency routes, through
// src/lib/api/http.ts (bearer attached there), every answer parsed against its contracts schema.
//
// The rule backtest answers a Live envelope whose data draws as a timeseries, and arming answers
// the inbox's own list response: both are contracts schemas composed here, no shape of our own.

import {
  type HandoffCreateRequest,
  type HandoffResponse,
  handoffResponseSchema,
  type LiveActionsListResponse,
  type LiveEnvelope,
  liveActionsListResponseSchema,
  liveEnvelopeSchema,
  liveHttpPath,
  type PortfolioResponse,
  portfolioResponseSchema,
  type SpokenRule,
  type SpokenRuleParseResponse,
  spokenRuleParseResponseSchema,
  type TimeseriesData,
  timeseriesDataSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import type { AgencyLocale } from './copy';

/** Sub-paths of LIVE_HTTP_PATHS.agencyRules the Backend mounts beside the parse route. */
export const agencyRulesBacktestPath = () => `${liveHttpPath('agencyRules')}/backtest`;
export const agencyRulesArmPath = () => `${liveHttpPath('agencyRules')}/arm`;

export const agencyQueryKeys = {
  portfolio: (locale: AgencyLocale) => ['live', 'agency', 'portfolio', locale] as const,
};

/** A backtest answer: an envelope whose ready data is a timeseries. */
export type RuleBacktest = LiveEnvelope<TimeseriesData>;

function parseBacktest(raw: unknown): RuleBacktest {
  const envelope = liveEnvelopeSchema.parse(raw);
  if (envelope.status !== 'ready') return envelope as RuleBacktest;
  return { ...envelope, data: timeseriesDataSchema.parse(envelope.data) } as RuleBacktest;
}

export const agencyApi = {
  portfolio: (locale: AgencyLocale) =>
    request<PortfolioResponse>({
      path: `${liveHttpPath('agencyPortfolio')}?locale=${locale}`,
      schema: portfolioResponseSchema,
    }),
  handoff: (body: HandoffCreateRequest & { locale: AgencyLocale }) =>
    request<HandoffResponse>({
      path: liveHttpPath('agencyHandoff'),
      method: 'POST',
      body,
      schema: handoffResponseSchema,
    }),
  parseRule: (body: { brandId: string; text: string; locale: AgencyLocale }) =>
    request<SpokenRuleParseResponse>({
      path: liveHttpPath('agencyRules'),
      method: 'POST',
      body,
      schema: spokenRuleParseResponseSchema,
    }),
  backtest: async (body: { brandId: string; rule: SpokenRule; locale: AgencyLocale }) =>
    parseBacktest(
      await request<unknown>({ path: agencyRulesBacktestPath(), method: 'POST', body }),
    ),
  arm: (body: { brandId: string; rule: SpokenRule; approve: boolean; locale: AgencyLocale }) =>
    request<LiveActionsListResponse>({
      path: agencyRulesArmPath(),
      method: 'POST',
      body,
      schema: liveActionsListResponseSchema,
    }),
};

export function usePortfolio(locale: AgencyLocale, enabled = true) {
  return useQuery({
    queryKey: agencyQueryKeys.portfolio(locale),
    queryFn: () => agencyApi.portfolio(locale),
    enabled,
    staleTime: 60_000,
    retry: 1,
  });
}

export function useHandoff() {
  return useMutation({ mutationFn: agencyApi.handoff });
}

export function useParseRule() {
  return useMutation({ mutationFn: agencyApi.parseRule });
}

export function useBacktestRule() {
  return useMutation({ mutationFn: agencyApi.backtest });
}

export function useArmRule(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: agencyApi.arm,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['live', 'inbox', brandId] });
      void queryClient.invalidateQueries({ queryKey: ['live', 'scout-rules', brandId] });
    },
  });
}
