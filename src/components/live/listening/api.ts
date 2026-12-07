'use client';

// The listening feed's read and its reply proposal over the Backend routes
// (LIVE_LISTENING_HTTP_PATHS). Every call goes through `src/lib/api/http.ts` (bearer attached
// there) and parses the answer against the contracts schema. The existing Live refresh pattern: an
// open feed re-reads every minute and when the window regains focus; a reply files a proposed
// Action, so the inbox's queries are invalidated.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import { inboxQueryKeys } from '../inbox/api';
import {
  LIVE_LISTENING_HTTP_PATHS,
  LIVE_LISTENING_REFRESH_MS,
  type LiveListeningFeedResponse,
  type LiveListeningReplyKind,
  type LiveListeningReplyResponse,
  type LiveListeningScope,
  liveListeningFeedResponseSchema,
  liveListeningReplyResponseSchema,
} from './contract';
import type { ListeningLocale } from './copy';

export type ListeningFilters = {
  sentiment?: 'positive' | 'neutral' | 'negative';
  scope?: LiveListeningScope;
};

export const listeningQueryKeys = {
  all: (brandId: string) => ['live', brandId, 'listening'] as const,
  feed: (brandId: string, filters: ListeningFilters, locale: ListeningLocale) =>
    ['live', brandId, 'listening', 'feed', filters, locale] as const,
};

export const listeningApi = {
  feed: (brandId: string, filters: ListeningFilters, locale: ListeningLocale) => {
    const params = new URLSearchParams({ brandId, locale });
    if (filters.sentiment) params.set('sentiment', filters.sentiment);
    if (filters.scope) params.set('scope', filters.scope);
    return request<LiveListeningFeedResponse>({
      path: `${LIVE_LISTENING_HTTP_PATHS.feed}?${params.toString()}`,
      schema: liveListeningFeedResponseSchema,
    });
  },
  reply: (
    brandId: string,
    body: { inboxId: string; kind: LiveListeningReplyKind; message: string },
    locale: ListeningLocale,
  ) =>
    request<LiveListeningReplyResponse>({
      path: LIVE_LISTENING_HTTP_PATHS.reply,
      method: 'POST',
      body: { brandId, locale, ...body },
      schema: liveListeningReplyResponseSchema,
    }),
};

export function useListeningFeed(
  brandId: string,
  filters: ListeningFilters,
  locale: ListeningLocale,
  enabled = true,
) {
  return useQuery({
    queryKey: listeningQueryKeys.feed(brandId, filters, locale),
    queryFn: () => listeningApi.feed(brandId, filters, locale),
    enabled: enabled && Boolean(brandId),
    refetchInterval: enabled ? LIVE_LISTENING_REFRESH_MS : false,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
    retry: 1,
  });
}

/** Files the proposed reply. Nothing is sent; the proposal waits in the inbox. */
export function useProposeReply(brandId: string, locale: ListeningLocale) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { inboxId: string; kind: LiveListeningReplyKind; message: string }) =>
      listeningApi.reply(brandId, body, locale),
    onSuccess: () => client.invalidateQueries({ queryKey: inboxQueryKeys.all(brandId) }),
  });
}
