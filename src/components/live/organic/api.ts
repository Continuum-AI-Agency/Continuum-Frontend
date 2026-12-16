'use client';

// The organic calendar's two writes over the Backend /api/live/organic routes. Neither writes to a
// calendar or a network: each files a proposed Action in the inbox, so both invalidate the inbox
// queries (the header counter and the list follow). Every call goes through src/lib/api/http.ts
// (bearer attached there) and parses the answer against the contracts schema.

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { inboxQueryKeys } from '@/components/live/inbox/api';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import {
  LIVE_ORGANIC_V2_HTTP_PATHS,
  type LiveOrganicMove,
  type LiveOrganicPlacement,
  type LiveOrganicPlanWeekResponse,
  type LiveOrganicRescheduleResponse,
  liveOrganicPlanWeekResponseSchema,
  liveOrganicRescheduleResponseSchema,
} from './contracts';

export const organicApi = {
  reschedule: (brandId: string, moves: LiveOrganicMove[]) =>
    request<LiveOrganicRescheduleResponse>({
      path: LIVE_ORGANIC_V2_HTTP_PATHS.reschedule,
      method: 'POST',
      body: { brandId, moves },
      schema: liveOrganicRescheduleResponseSchema,
    }),
  planWeek: (brandId: string, weekStart: string, moduleId?: string) =>
    request<LiveOrganicPlanWeekResponse>({
      path: LIVE_ORGANIC_V2_HTTP_PATHS.planWeek,
      method: 'POST',
      body: { brandId, weekStart, ...(moduleId ? { moduleId } : {}) },
      schema: liveOrganicPlanWeekResponseSchema,
    }),
};

/** The Backend's refusal code (`day_in_past`, `cannot_move`…) out of a failed request, when it sent one. */
export function refusalCodeOf(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const said = error.payload?.error;
  return typeof said === 'string' && /^[a-z][a-z0-9_]*$/.test(said) ? said : null;
}

/** Files one proposed move per drag. Resolves to the Action the inbox now holds. */
export function useProposeMove(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (moves: LiveOrganicMove[]) => organicApi.reschedule(brandId, moves),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all(brandId) }),
  });
}

export type PlanWeekState =
  | { status: 'idle' }
  | { status: 'planning' }
  | { status: 'proposed'; placements: LiveOrganicPlacement[]; actionId: string }
  | { status: 'failed'; error: unknown };

/** Pause between the Backend's `planning` answers, as it asks for (seconds), never under 2 s. */
const retryDelayMs = (seconds: number) => Math.max(2_000, seconds * 1_000);
/** The agent plans in about a minute; this long without a plan is a failure, not a wait. */
const PLAN_DEADLINE_MS = 6 * 60_000;

/**
 * "Plan the week": asks the Backend for the week and keeps asking (with the module it named) while
 * the Organic agent works, until the week waits in the inbox as one Action. Closing the surface
 * stops asking; the plan already running is not planned twice when asked for again.
 */
export function usePlanWeek(brandId: string) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<PlanWeekState>({ status: 'idle' });
  const running = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const start = useCallback(
    async (weekStart: string) => {
      if (running.current) return;
      running.current = true;
      setState({ status: 'planning' });
      const startedAt = Date.now();
      try {
        let moduleId: string | undefined;
        while (alive.current) {
          const answer = await organicApi.planWeek(brandId, weekStart, moduleId);
          moduleId = answer.moduleId;
          if (answer.status === 'proposed') {
            if (alive.current)
              setState({
                status: 'proposed',
                placements: answer.placements,
                actionId: answer.action.id,
              });
            await queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all(brandId) });
            return;
          }
          if (Date.now() - startedAt > PLAN_DEADLINE_MS) throw new Error('plan_timeout');
          await new Promise((resolve) =>
            setTimeout(resolve, retryDelayMs(answer.retryAfterSeconds)),
          );
        }
      } catch (error) {
        if (alive.current) setState({ status: 'failed', error });
      } finally {
        running.current = false;
      }
    },
    [brandId, queryClient],
  );

  return { state, start, reset: useCallback(() => setState({ status: 'idle' }), []) };
}

/** The window event the Live shell listens for to open the inbox (see `openInbox`). */
export const LIVE_OPEN_INBOX_EVENT = 'live:open-inbox';

/** Asks the shell to open the inbox: the calendar does not own the sheet. */
export function openInbox(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(LIVE_OPEN_INBOX_EVENT));
}
