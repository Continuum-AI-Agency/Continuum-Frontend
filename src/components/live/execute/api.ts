'use client';

// Ejecutar — reads and writes over the Backend's /api/live/execute/executions routes
// (LIVE_EXECUTIONS_HTTP_PATHS), every answer parsed against the contracts schema.
//
// There is no realtime for Executions: a list polls every 10s while something in it is running,
// and otherwise re-reads when the window regains focus and after every write. Until the
// migration is applied every route answers 503 not_deployed; that is a state the tab draws
// calmly, never retried. The reads name the opt-in plan kinds this Frontend draws (planKinds.ts):
// a server that files them leaves them out of a reader that does not.

import {
  type Execution,
  type ExecutionApproveRequest,
  type ExecutionEditRequest,
  type ExecutionListResponse,
  type ExecutionListView,
  type ExecutionProposal,
  type ExecutionResponse,
  type ExecutionTeamResponse,
  executionListResponseSchema,
  executionResponseSchema,
  executionTeamResponseSchema,
  liveExecutionsHttpPath,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import { inboxQueryKeys } from '../inbox/keys';
import { executeQueryKeys } from './keys';
import { drawnPlanKindsParam } from './planKinds';

export { executeQueryKeys };

const RUNNING_POLL_MS = 10_000;

const withQuery = (path: string, params: Record<string, string>) =>
  `${path}?${new URLSearchParams(params).toString()}`;

/** What the Backend answered a refused call with, as the tab tells it apart. */
export type ExecuteErrorCode =
  | 'not_deployed'
  | 'needs_exception'
  | 'insufficient_credits'
  | 'not_yet'
  | 'invalid_transition'
  | 'cannot_approve'
  | 'waiting_for_team'
  | 'needs_own_session'
  | 'waiting_for_admin'
  // The brand's ad writes are an admin's (perms, 2027-01-01): a member is refused with `needs_admin`.
  | 'needs_admin'
  | 'paid_budget_short'
  | 'task_needs_owner'
  | 'discarded'
  // Withdrawing a change that waits for an admin (the card's «Descartar»): only its approver or an
  // admin, and only before any step ran.
  | 'cannot_withdraw'
  | 'already_started'
  // A card no longer today's (owner 2027-01-01): it expired, a newer one replaced it, or it no
  // longer applies. The server's own sentence says which (executeErrorDetail).
  | 'expired'
  | 'replaced'
  | 'no_longer_applies'
  | 'failed';

const KNOWN: readonly ExecuteErrorCode[] = [
  'not_deployed',
  'needs_exception',
  'insufficient_credits',
  'not_yet',
  'invalid_transition',
  'cannot_approve',
  'waiting_for_team',
  'needs_own_session',
  'waiting_for_admin',
  'needs_admin',
  'paid_budget_short',
  'task_needs_owner',
  'discarded',
  'cannot_withdraw',
  'already_started',
  'expired',
  'replaced',
  'no_longer_applies',
];

export function executeErrorOf(error: unknown): ExecuteErrorCode {
  if (!(error instanceof ApiError)) return 'failed';
  const said = error.payload?.error;
  const code = typeof said === 'string' ? said : error.code;
  return KNOWN.find((known) => known === code) ?? 'failed';
}

/** The Backend's own sentence for a refusal (the credits short by how much, the scheduled time). */
export function executeErrorDetail(error: unknown): string | null {
  return error instanceof ApiError && typeof error.payload?.message === 'string'
    ? error.payload.message
    : null;
}

export const isNotDeployed = (error: unknown) => executeErrorOf(error) === 'not_deployed';

export const executeApi = {
  list: (brandId: string, view: ExecutionListView) =>
    request<ExecutionListResponse>({
      // History also asks for the plans that expired, were replaced or no longer apply, each with
      // its reason (`settled=1`); a server that does not know the flag ignores it.
      path: withQuery(liveExecutionsHttpPath('list'), {
        brandId,
        view,
        planKinds: drawnPlanKindsParam(),
        ...(view === 'history' ? { settled: '1' } : {}),
      }),
      schema: executionListResponseSchema,
    }),
  get: (brandId: string, id: string) =>
    request<ExecutionResponse>({
      path: withQuery(liveExecutionsHttpPath('one', id), {
        brandId,
        planKinds: drawnPlanKindsParam(),
      }),
      schema: executionResponseSchema,
    }),
  create: (brandId: string, proposal: ExecutionProposal, submit = true) =>
    request<ExecutionResponse>({
      path: liveExecutionsHttpPath('list'),
      method: 'POST',
      body: { brandId, proposal, submit },
      schema: executionResponseSchema,
    }),
  edit: (brandId: string, id: string, patch: Omit<ExecutionEditRequest, 'brandId'>) =>
    request<ExecutionResponse>({
      path: liveExecutionsHttpPath('one', id),
      method: 'PATCH',
      body: { brandId, ...patch },
      schema: executionResponseSchema,
    }),
  submit: (brandId: string, id: string) =>
    request<ExecutionResponse>({
      path: liveExecutionsHttpPath('submit', id),
      method: 'POST',
      body: { brandId },
      schema: executionResponseSchema,
    }),
  approve: (brandId: string, id: string, body: Omit<ExecutionApproveRequest, 'brandId'>) =>
    request<ExecutionResponse>({
      path: liveExecutionsHttpPath('approve', id),
      method: 'POST',
      body: { brandId, ...body },
      schema: executionResponseSchema,
    }),
  execute: (brandId: string, id: string) =>
    request<ExecutionResponse>({
      path: liveExecutionsHttpPath('execute', id),
      method: 'POST',
      body: { brandId, dryRun: false },
      schema: executionResponseSchema,
    }),
  undo: (brandId: string, id: string, stepIds?: string[]) =>
    request<ExecutionResponse>({
      path: liveExecutionsHttpPath('undo', id),
      method: 'POST',
      body: { brandId, ...(stepIds ? { stepIds } : {}) },
      schema: executionResponseSchema,
    }),
  measure: (brandId: string, id: string) =>
    request<ExecutionResponse>({
      path: liveExecutionsHttpPath('measure', id),
      method: 'POST',
      body: { brandId },
      schema: executionResponseSchema,
    }),
  retry: (brandId: string, id: string, stepId: string) =>
    request<ExecutionResponse>({
      path: liveExecutionsHttpPath('retry', id, stepId),
      method: 'POST',
      body: { brandId, dryRun: false },
      schema: executionResponseSchema,
    }),
  discard: (brandId: string, id: string) =>
    request<ExecutionResponse>({
      path: liveExecutionsHttpPath('discard', id),
      method: 'POST',
      body: { brandId },
      schema: executionResponseSchema,
    }),
  team: (brandId: string) =>
    request<ExecutionTeamResponse>({
      path: withQuery(liveExecutionsHttpPath('team'), { brandId }),
      schema: executionTeamResponseSchema,
    }),
  complete: (brandId: string, id: string, stepId: string) =>
    request<ExecutionResponse>({
      path: liveExecutionsHttpPath('complete', id, stepId),
      method: 'POST',
      body: { brandId },
      schema: executionResponseSchema,
    }),
};

const somethingRuns = (executions: readonly Execution[] | undefined) =>
  (executions ?? []).some(
    (execution) =>
      execution.status === 'running' || execution.steps.some((step) => step.status === 'running'),
  );

/** One view of the tab: polled while something in it runs, re-read on focus otherwise. */
export function useExecutions(brandId: string, view: ExecutionListView, enabled = true) {
  return useQuery({
    queryKey: executeQueryKeys.list(brandId, view),
    queryFn: () => executeApi.list(brandId, view),
    enabled: enabled && Boolean(brandId),
    staleTime: 5_000,
    refetchOnWindowFocus: true,
    refetchInterval: (query) =>
      somethingRuns(query.state.data?.executions) ? RUNNING_POLL_MS : false,
    retry: (failures, error) => !isNotDeployed(error) && failures < 2,
  });
}

/** One Execution with its log, for the detail sheet. */
export function useExecution(brandId: string, id: string | null) {
  return useQuery({
    queryKey: executeQueryKeys.one(brandId, id ?? ''),
    queryFn: () => executeApi.get(brandId, id ?? ''),
    enabled: Boolean(brandId && id),
    refetchOnWindowFocus: true,
    refetchInterval: (query) =>
      query.state.data?.execution && somethingRuns([query.state.data.execution])
        ? RUNNING_POLL_MS
        : false,
    retry: (failures, error) => !isNotDeployed(error) && failures < 2,
  });
}

export type ExecuteAction =
  | { kind: 'approve'; id: string; execute: boolean; exceptionNote?: string }
  | { kind: 'submit'; id: string }
  | { kind: 'execute'; id: string }
  | { kind: 'undo'; id: string; stepIds?: string[] }
  | { kind: 'measure'; id: string }
  | { kind: 'retry'; id: string; stepId: string }
  | { kind: 'complete'; id: string; stepId: string }
  | { kind: 'edit'; id: string; patch: Omit<ExecutionEditRequest, 'brandId'> }
  | { kind: 'discard'; id: string }
  // A new plan filed from a card (the portfolio card's «Ajustar» after «No se aplicó», PC2).
  | { kind: 'create'; proposal: ExecutionProposal };

export function runExecuteAction(brandId: string, action: ExecuteAction) {
  switch (action.kind) {
    case 'approve':
      return executeApi.approve(brandId, action.id, {
        execute: action.execute,
        ...(action.exceptionNote ? { exceptionNote: action.exceptionNote } : {}),
      });
    case 'submit':
      return executeApi.submit(brandId, action.id);
    case 'execute':
      return executeApi.execute(brandId, action.id);
    case 'undo':
      return executeApi.undo(brandId, action.id, action.stepIds);
    case 'measure':
      return executeApi.measure(brandId, action.id);
    case 'retry':
      return executeApi.retry(brandId, action.id, action.stepId);
    case 'complete':
      return executeApi.complete(brandId, action.id, action.stepId);
    case 'edit':
      return executeApi.edit(brandId, action.id, action.patch);
    case 'discard':
      return executeApi.discard(brandId, action.id);
    case 'create':
      return executeApi.create(brandId, action.proposal, true);
  }
}

/** Who a task can go to ("Crear tarea"): the brand's people, the asker first. */
export function useTaskOwners(brandId: string, enabled = true) {
  return useQuery({
    queryKey: [...executeQueryKeys.all(brandId), 'team'],
    queryFn: () => executeApi.team(brandId),
    enabled: enabled && Boolean(brandId),
    staleTime: 5 * 60_000,
    retry: (failures, error) => !isNotDeployed(error) && failures < 2,
  });
}

/** Every write: the tab's views and the one Execution are read again afterwards, also on a refusal
 *  (an invalid_transition means the screen is behind). */
export function useExecuteAction(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: ExecuteAction) => runExecuteAction(brandId, action),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: executeQueryKeys.all(brandId) }),
        // Approving here moves the one "waits for your approval" total the inbox counts too.
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.count(brandId) }),
      ]),
  });
}

export function useCreateExecution(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (proposal: ExecutionProposal) => executeApi.create(brandId, proposal, true),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: executeQueryKeys.all(brandId) }),
        // Approving here moves the one "waits for your approval" total the inbox counts too.
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.count(brandId) }),
      ]),
  });
}
