'use client';

// Live money (V2, lane M) — the scenario's "apply" and the threshold drag, over the Backend routes
// App/live/money/routes.ts. Both go through src/lib/api/http.ts (bearer attached there) and parse
// the answer against contracts schemas.
//
//   POST  /api/live/scenario/apply                ScenarioInput → LiveActionsListResponse
//   PATCH /api/live/watchman/rules/:id/threshold  {brandId, threshold} → rule + previous + chatNote
//                                                 + action (the inbox Action the move went through:
//                                                 executed, or proposed when it waits for a decider)

import {
  LIVE_HTTP_PATHS,
  type LiveActionsListResponse,
  type LiveInboxAction,
  type LiveLocalized,
  liveActionsListResponseSchema,
  liveHttpPath,
  liveInboxActionSchema,
  liveLocalizedSchema,
  liveWatchRuleResponseSchema,
  type PaidWatchRule,
  type ScenarioInput,
} from '@continuum/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '@/lib/api/http';
import { inboxQueryKeys } from '../inbox/api';

export const LIVE_SCENARIO_APPLY_PATH = `${LIVE_HTTP_PATHS.scenario}/apply`;

export const liveThresholdDragPath = (ruleId: string): string =>
  `${liveHttpPath('watchmanRule', ruleId)}/threshold`;

/** The drag answer: the rule as Watchman holds it now, the value it had, the chat's line, and the
 *  inbox Action the move went through. */
export const liveThresholdDragResponseSchema = liveWatchRuleResponseSchema.extend({
  previous: z.number(),
  chatNote: liveLocalizedSchema,
  action: liveInboxActionSchema,
});
export type LiveThresholdDragResponse = {
  rule: PaidWatchRule;
  previous: number;
  chatNote: LiveLocalized;
  action: LiveInboxAction;
};

export const moneyApi = {
  applyScenario: (input: ScenarioInput) =>
    request<LiveActionsListResponse>({
      path: LIVE_SCENARIO_APPLY_PATH,
      method: 'POST',
      body: input,
      schema: liveActionsListResponseSchema,
    }),
  dragThreshold: (brandId: string, ruleId: string, threshold: number) =>
    request<LiveThresholdDragResponse>({
      path: liveThresholdDragPath(ruleId),
      method: 'PATCH',
      body: { brandId, threshold },
      schema: liveThresholdDragResponseSchema,
    }),
};

/** "Aplicar este escenario": files the proposals, then the inbox re-reads its counter and list. */
export function useApplyScenario(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<ScenarioInput, 'brandId'>) =>
      moneyApi.applyScenario({ ...input, brandId }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all(brandId) }),
  });
}

/** A threshold drop: the move goes through the inbox, which then re-reads its counter and list. */
export function useDragThreshold(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ruleId, threshold }: { ruleId: string; threshold: number }) =>
      moneyApi.dragThreshold(brandId, ruleId, threshold),
    onSettled: () => queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all(brandId) }),
  });
}
