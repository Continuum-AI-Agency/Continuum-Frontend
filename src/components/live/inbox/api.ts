'use client';

// Continuum Live inbox — reads and decisions over the Backend /api/live/actions routes.
//
// Every call goes through src/lib/api/http.ts (bearer attached there) and parses the answer against
// the contracts schema. The pending view re-reads every source on the Backend (Optimizer, Watchman,
// organic drafts, executable previews); the counter reads the store only. Changes broadcast on the
// brand's `live:<brandId>` topic with `record._table = 'live_actions'`, which invalidates both.

import {
  LIVE_ACTIONS_REALTIME_TABLE,
  type LiveActionBulkResponse,
  type LiveActionDecisionResponse,
  type LiveActionResponse,
  type LiveActionsCountResponse,
  type LiveActionsListResponse,
  type LiveActionsSyncResponse,
  type LiveActionsView,
  liveActionBulkResponseSchema,
  liveActionDecisionResponseSchema,
  liveActionResponseSchema,
  liveActionsCountResponseSchema,
  liveActionsHttpPath,
  liveActionsListResponseSchema,
  liveActionsSyncResponseSchema,
  liveTopicOf,
  type PrelaunchTarget,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { request } from '@/lib/api/http';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';

const withQuery = (path: string, params: Record<string, string>) =>
  `${path}?${new URLSearchParams(params).toString()}`;

export const inboxQueryKeys = {
  all: (brandId: string) => ['live', 'inbox', brandId] as const,
  list: (brandId: string, view: LiveActionsView) => ['live', 'inbox', brandId, view] as const,
  count: (brandId: string) => ['live', 'inbox', brandId, 'count'] as const,
};

/** The pre-launch review a write ran before it was sent: what was reviewed and the note that let reds through. */
export type ProposalReview = { target: PrelaunchTarget; exceptionNote: string | null };

export const inboxApi = {
  list: (brandId: string, view: LiveActionsView) =>
    request<LiveActionsListResponse>({
      path: withQuery(liveActionsHttpPath('list'), { brandId, view }),
      schema: liveActionsListResponseSchema,
    }),
  count: (brandId: string) =>
    request<LiveActionsCountResponse>({
      path: withQuery(liveActionsHttpPath('count'), { brandId }),
      schema: liveActionsCountResponseSchema,
    }),
  fromExecute: (brandId: string, moduleId: string, review?: ProposalReview) =>
    request<LiveActionResponse>({
      path: liveActionsHttpPath('fromExecute'),
      method: 'POST',
      body: {
        brandId,
        moduleId,
        ...(review
          ? {
              prelaunch: {
                target: review.target,
                ...(review.exceptionNote ? { exception: { note: review.exceptionNote } } : {}),
              },
            }
          : {}),
      },
      schema: liveActionResponseSchema,
    }),
  approve: (brandId: string, id: string, note?: string) =>
    request<LiveActionDecisionResponse>({
      path: liveActionsHttpPath('approve', id),
      method: 'POST',
      body: { brandId, ...(note ? { note } : {}) },
      schema: liveActionDecisionResponseSchema,
    }),
  reject: (brandId: string, id: string, note?: string) =>
    request<LiveActionDecisionResponse>({
      path: liveActionsHttpPath('reject', id),
      method: 'POST',
      body: { brandId, ...(note ? { note } : {}) },
      schema: liveActionDecisionResponseSchema,
    }),
  bulk: (brandId: string, ids: string[], decision: 'approve' | 'reject', note?: string) =>
    request<LiveActionBulkResponse>({
      path: liveActionsHttpPath('bulk'),
      method: 'POST',
      body: { brandId, ids, decision, ...(note ? { note } : {}) },
      schema: liveActionBulkResponseSchema,
    }),
  revert: (brandId: string, id: string) =>
    request<LiveActionResponse>({
      path: liveActionsHttpPath('revert', id),
      method: 'POST',
      body: { brandId },
      schema: liveActionResponseSchema,
    }),
};

export function useInboxList(brandId: string, view: LiveActionsView, enabled: boolean) {
  // Only opening the pending view reconciles sources. Broadcasts invalidate stored reads.
  const pending = view === 'pending';
  const sync = useQuery({
    queryKey: ['live-inbox-sync', brandId],
    queryFn: () =>
      request<LiveActionsSyncResponse>({
        path: liveActionsHttpPath('sync'),
        method: 'POST',
        body: { brandId },
        schema: liveActionsSyncResponseSchema,
      }),
    enabled: Boolean(brandId) && enabled && pending,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const list = useQuery({
    queryKey: inboxQueryKeys.list(brandId, view),
    queryFn: () => inboxApi.list(brandId, view),
    enabled: Boolean(brandId) && enabled && (!pending || (sync.isSuccess && !sync.isFetching)),
    staleTime: pending ? 0 : 15_000,
    retry: 1,
  });
  return {
    data:
      pending && list.data && sync.data ? { ...list.data, sources: sync.data.sources } : list.data,
    isLoading: list.isLoading || (pending && sync.isFetching),
    error: (pending && sync.error) || list.error,
    refetch: pending && sync.error ? sync.refetch : list.refetch,
  };
}

export function useInboxCount(brandId: string) {
  return useQuery({
    queryKey: inboxQueryKeys.count(brandId),
    queryFn: () => inboxApi.count(brandId),
    enabled: Boolean(brandId),
    staleTime: 30_000,
    retry: 1,
  });
}

/** Keeps the inbox queries in step with `live_actions` broadcasts while mounted. */
export function useInboxRealtime(brandId: string): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!brandId) return;
    return subscribeToRowBroadcasts({
      topic: liveTopicOf(brandId),
      bindings: [
        {
          event: '*',
          onRow: (row) => {
            if (row._table !== LIVE_ACTIONS_REALTIME_TABLE) return;
            if (row.brand_id !== undefined && row.brand_id !== brandId) return;
            void queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all(brandId) });
          },
        },
      ],
    });
  }, [brandId, queryClient]);
}

function useInvalidateInbox(brandId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all(brandId) });
}

export function useApproveAction(brandId: string) {
  const invalidate = useInvalidateInbox(brandId);
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) =>
      inboxApi.approve(brandId, id, note),
    onSettled: invalidate,
  });
}

export function useRejectAction(brandId: string) {
  const invalidate = useInvalidateInbox(brandId);
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) => inboxApi.reject(brandId, id, note),
    onSettled: invalidate,
  });
}

export function useBulkDecide(brandId: string) {
  const invalidate = useInvalidateInbox(brandId);
  return useMutation({
    mutationFn: ({
      ids,
      decision,
      note,
    }: {
      ids: string[];
      decision: 'approve' | 'reject';
      note?: string;
    }) => inboxApi.bulk(brandId, ids, decision, note),
    onSettled: invalidate,
  });
}

export function useRevertAction(brandId: string) {
  const invalidate = useInvalidateInbox(brandId);
  return useMutation({
    mutationFn: (id: string) => inboxApi.revert(brandId, id),
    onSettled: invalidate,
  });
}

/**
 * An executable module's preview → a proposal in the inbox (replaces the form's direct confirm).
 * A write that ran the pre-launch review sends it along: the Backend repeats the review, and the
 * exception note and the reds it covers stay on the proposed Action.
 */
export function useProposeFromExecute(brandId: string) {
  const invalidate = useInvalidateInbox(brandId);
  return useMutation({
    mutationFn: ({ moduleId, review }: { moduleId: string; review?: ProposalReview }) =>
      inboxApi.fromExecute(brandId, moduleId, review),
    onSettled: invalidate,
  });
}
