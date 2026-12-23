'use client';

import {
  type BulkContentPlan,
  type CalendarPlanDecision,
  type CalendarPlanDecisionResponse,
  type CalendarPlanProposeRequest,
  calendarPlanDecisionResponseSchema,
  calendarPlanProposeResponseSchema,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { http } from '@/lib/api/http';

export type CalendarPlanState =
  | { phase: 'idle' }
  | { phase: 'proposing' }
  | { phase: 'proposed'; plan: BulkContentPlan }
  | { phase: 'approved'; plan: BulkContentPlan; runId: string };

/**
 * The calendar's plan → human approval → generate flow. Propose enqueues nothing;
 * only an approve mints the run BulkRunPanel then follows.
 */
export function useCalendarPlan() {
  const uiText = useTranslations('organic');
  const formatUiError = useUiErrorMessage();
  const [state, setState] = useState<CalendarPlanState>({ phase: 'idle' });
  const { show } = useToast();

  const fail = useCallback(
    (title: string, error: unknown) => {
      setState({ phase: 'idle' });
      show({
        title,
        description: formatUiError(error),
        variant: 'error',
      });
    },
    [show, formatUiError],
  );

  const propose = useCallback(
    async (request: CalendarPlanProposeRequest) => {
      setState({ phase: 'proposing' });
      try {
        const plan = await http.request<BulkContentPlan>({
          path: '/api/organic/agent/plans/from-placements',
          method: 'POST',
          body: request,
          schema: calendarPlanProposeResponseSchema,
        });
        setState({ phase: 'proposed', plan });
      } catch (error) {
        fail(uiText('could_not_propose_a_plan_12dbe53'), error);
      }
    },
    [fail, uiText],
  );

  const decide = useCallback(
    async (decision: CalendarPlanDecision) => {
      if (state.phase !== 'proposed') return;
      const { plan } = state;
      try {
        const result = await http.request<CalendarPlanDecisionResponse>({
          path: `/api/organic/agent/plans/${plan.planId}/${decision}`,
          method: 'POST',
          body: { decision },
          schema: calendarPlanDecisionResponseSchema,
        });
        if (decision === 'reject') {
          setState({ phase: 'idle' });
          return;
        }
        if (!result.runId)
          throw new Error(uiText('approval_did_not_start_a_generation_run_b908e1a'));
        setState({ phase: 'approved', plan, runId: result.runId });
      } catch (error) {
        fail(
          decision === 'approve'
            ? uiText('could_not_approve_the_plan_8ebcc24')
            : uiText('could_not_reject_the_plan_5c89842'),
          error,
        );
      }
    },
    [state, fail, uiText],
  );

  return { state, propose, decide };
}
