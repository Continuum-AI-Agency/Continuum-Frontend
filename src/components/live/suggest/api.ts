'use client';

// The suggest surfaces' reads and writes over the Backend `/api/live/suggest/*` routes. Every call
// goes through `src/lib/api/http.ts` (bearer attached there) and parses the answer against the
// contracts schema. Keys live under ['live', brandId, 'suggest'] so invalidating the brand's Live
// cache refreshes these too. The reads sit on the Optimizer's account frame, which can take a few
// seconds cold: they carry the platform-read bound instead of the 8 s default.

import {
  LIVE_SUGGEST_PATHS,
  type LiveSuggestHealthResponse,
  type LiveSuggestModulesResponse,
  type LiveSuggestQuestionsResponse,
  type LiveSuggestSummaryResponse,
  type LiveSuggestVisitResponse,
  liveSuggestHealthResponseSchema,
  liveSuggestModulesResponseSchema,
  liveSuggestQuestionsResponseSchema,
  liveSuggestSummaryResponseSchema,
  liveSuggestVisitResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { request } from '@/lib/api/http';
import { PLATFORM_READ_TIMEOUT_MS } from '@/lib/api/timeout';
import type { SuggestLocale } from './copy';

export const suggestQueryKeys = {
  all: (brandId: string) => ['live', brandId, 'suggest'] as const,
  summary: (brandId: string, locale: SuggestLocale) =>
    ['live', brandId, 'suggest', 'summary', locale] as const,
  questions: (brandId: string) => ['live', brandId, 'suggest', 'questions'] as const,
  modules: (brandId: string) => ['live', brandId, 'suggest', 'modules'] as const,
  health: (brandId: string) => ['live', brandId, 'suggest', 'health'] as const,
};

const query = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;

export const suggestApi = {
  summary: (brandId: string, locale: SuggestLocale) =>
    request<LiveSuggestSummaryResponse>({
      path: `${LIVE_SUGGEST_PATHS.summary}${query({ brandId, locale })}`,
      schema: liveSuggestSummaryResponseSchema,
      timeoutMs: PLATFORM_READ_TIMEOUT_MS,
    }),
  visit: (brandId: string) =>
    request<LiveSuggestVisitResponse>({
      path: LIVE_SUGGEST_PATHS.visit,
      method: 'POST',
      body: { brandId },
      schema: liveSuggestVisitResponseSchema,
    }),
  questions: (brandId: string) =>
    request<LiveSuggestQuestionsResponse>({
      path: `${LIVE_SUGGEST_PATHS.questions}${query({ brandId })}`,
      schema: liveSuggestQuestionsResponseSchema,
      timeoutMs: PLATFORM_READ_TIMEOUT_MS,
    }),
  modules: (brandId: string) =>
    request<LiveSuggestModulesResponse>({
      path: `${LIVE_SUGGEST_PATHS.modules}${query({ brandId })}`,
      schema: liveSuggestModulesResponseSchema,
      timeoutMs: PLATFORM_READ_TIMEOUT_MS,
    }),
  health: (brandId: string) =>
    request<LiveSuggestHealthResponse>({
      path: `${LIVE_SUGGEST_PATHS.health}${query({ brandId })}`,
      schema: liveSuggestHealthResponseSchema,
    }),
};

const READ_STALE_MS = 60_000;
/** A visit ends after 30 quiet minutes on the Backend; a heartbeat well inside that keeps it open. */
const HEARTBEAT_MS = 10 * 60_000;

export function useSinceLastVisit(brandId: string, locale: SuggestLocale) {
  return useQuery({
    queryKey: suggestQueryKeys.summary(brandId, locale),
    queryFn: () => suggestApi.summary(brandId, locale),
    staleTime: Number.POSITIVE_INFINITY,
    retry: 1,
  });
}

/**
 * Stamps the visit once the summary is on screen, then keeps it open while the page is. The
 * summary itself never re-reads on a stamp: its window is the visit's, held by the Backend.
 */
export function useVisitStamp(brandId: string, enabled: boolean) {
  const stamp = useMutation({ mutationFn: () => suggestApi.visit(brandId) });
  const send = useRef(stamp.mutate);
  send.current = stamp.mutate;
  useEffect(() => {
    if (!enabled) return;
    send.current();
    const timer = setInterval(() => send.current(), HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [enabled]);
}

/** The suggested questions and the brief's three prompts (one read serves the chat and the brief). */
export function useSuggestedQuestions(brandId: string, enabled = true) {
  return useQuery({
    queryKey: suggestQueryKeys.questions(brandId),
    queryFn: () => suggestApi.questions(brandId),
    staleTime: READ_STALE_MS,
    retry: 1,
    enabled,
  });
}

export function useModuleSuggestions(brandId: string) {
  return useQuery({
    queryKey: suggestQueryKeys.modules(brandId),
    queryFn: () => suggestApi.modules(brandId),
    staleTime: READ_STALE_MS,
    retry: 1,
  });
}

export function useConnectionHealth(brandId: string, enabled = true) {
  return useQuery({
    queryKey: suggestQueryKeys.health(brandId),
    queryFn: () => suggestApi.health(brandId),
    enabled,
    staleTime: READ_STALE_MS,
    retry: 1,
  });
}
