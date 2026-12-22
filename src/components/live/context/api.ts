'use client';

// The context drawer's reads and writes over the Backend `/api/live/context/*` routes (lane I's).
// Every call goes through `src/lib/api/http.ts` (bearer attached there) and parses the answer
// against the contracts schema. Keys live under ['live', brandId, 'context'] so invalidating the
// brand's Live cache refreshes context too.

import {
  type LearnedFact,
  type LiveContextAnswerResponse,
  type LiveContextMeterResponse,
  type LiveContextQuestionsResponse,
  type LiveFactResponse,
  type LiveFactsResponse,
  liveContextAnswerResponseSchema,
  liveContextMeterResponseSchema,
  liveContextQuestionsResponseSchema,
  liveFactResponseSchema,
  liveFactsResponseSchema,
  liveHttpPath,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import type { ContextLocale } from './copy';

export type FactScope = 'today' | 'all';

export const contextQueryKeys = {
  all: (brandId: string) => ['live', brandId, 'context'] as const,
  meter: (brandId: string, locale: ContextLocale) =>
    ['live', brandId, 'context', 'meter', locale] as const,
  questions: (brandId: string, locale: ContextLocale) =>
    ['live', brandId, 'context', 'questions', locale] as const,
  facts: (brandId: string, scope: FactScope) =>
    ['live', brandId, 'context', 'facts', scope] as const,
};

const query = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;

export const contextApi = {
  meter: (brandId: string, locale: ContextLocale) =>
    request<LiveContextMeterResponse>({
      path: `${liveHttpPath('contextMeter')}${query({ brandId, locale })}`,
      schema: liveContextMeterResponseSchema,
    }),
  questions: (brandId: string, locale: ContextLocale) =>
    request<LiveContextQuestionsResponse>({
      path: `${liveHttpPath('contextQuestions')}${query({ brandId, locale })}`,
      schema: liveContextQuestionsResponseSchema,
    }),
  answer: (
    brandId: string,
    questionKey: string,
    answer: string,
    locale: ContextLocale,
    skip = false,
  ) =>
    request<LiveContextAnswerResponse>({
      path: liveHttpPath('contextAnswers'),
      method: 'POST',
      body: { brandId, questionKey, answer, locale, ...(skip ? { skip: true } : {}) },
      schema: liveContextAnswerResponseSchema,
    }),
  facts: (brandId: string, scope: FactScope) =>
    request<LiveFactsResponse>({
      path: `${liveHttpPath('contextFacts')}${query({ brandId, scope })}`,
      schema: liveFactsResponseSchema,
    }),
  patchFact: (brandId: string, factId: string, patch: { text?: string; archived?: boolean }) =>
    request<LiveFactResponse>({
      path: liveHttpPath('contextFact', factId),
      method: 'PATCH',
      body: { brandId, ...patch },
      schema: liveFactResponseSchema,
    }),
  archiveFact: (brandId: string, factId: string) =>
    request<LiveFactResponse>({
      path: `${liveHttpPath('contextFact', factId)}${query({ brandId })}`,
      method: 'DELETE',
      schema: liveFactResponseSchema,
    }),
};

const READ_STALE_MS = 60_000;

export function useContextMeter(brandId: string, locale: ContextLocale) {
  return useQuery({
    queryKey: contextQueryKeys.meter(brandId, locale),
    queryFn: () => contextApi.meter(brandId, locale),
    staleTime: READ_STALE_MS,
    retry: 1,
  });
}

export function useContextQuestions(brandId: string, locale: ContextLocale, enabled: boolean) {
  return useQuery({
    queryKey: contextQueryKeys.questions(brandId, locale),
    queryFn: () => contextApi.questions(brandId, locale),
    staleTime: READ_STALE_MS,
    enabled,
    retry: 1,
  });
}

export function useLearnedFacts(brandId: string, scope: FactScope, enabled: boolean) {
  return useQuery({
    queryKey: contextQueryKeys.facts(brandId, scope),
    queryFn: () => contextApi.facts(brandId, scope),
    enabled,
    retry: 1,
  });
}

/** Answers a question: the meter it returns lands at once; questions and facts re-read. */
export function useAnswerContextQuestion(brandId: string, locale: ContextLocale) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { questionKey: string; answer: string; skip?: boolean }) =>
      contextApi.answer(brandId, input.questionKey, input.answer, locale, input.skip),
    onSuccess: (data) => {
      queryClient.setQueryData<LiveContextMeterResponse>(contextQueryKeys.meter(brandId, locale), {
        meter: data.meter,
      });
      queryClient.setQueryData<LiveContextQuestionsResponse>(
        contextQueryKeys.questions(brandId, locale),
        (held) => (held ? { ...held, meter: data.meter } : held),
      );
      void queryClient.invalidateQueries({ queryKey: contextQueryKeys.all(brandId) });
    },
  });
}

function replaceFact(
  held: LiveFactsResponse | undefined,
  fact: LearnedFact,
): LiveFactsResponse | undefined {
  if (!held) return held;
  const facts = fact.archived
    ? held.facts.filter((f) => f.id !== fact.id)
    : held.facts.map((f) => (f.id === fact.id ? fact : f));
  return { facts };
}

function useFactMutation<TInput>(
  brandId: string,
  run: (input: TInput) => Promise<LiveFactResponse>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: ({ fact }) => {
      for (const scope of ['today', 'all'] as const) {
        queryClient.setQueryData<LiveFactsResponse>(
          contextQueryKeys.facts(brandId, scope),
          (held) => replaceFact(held, fact),
        );
      }
      void queryClient.invalidateQueries({ queryKey: contextQueryKeys.all(brandId) });
    },
  });
}

export function useEditFact(brandId: string) {
  return useFactMutation(brandId, (input: { factId: string; text: string }) =>
    contextApi.patchFact(brandId, input.factId, { text: input.text }),
  );
}

export function useArchiveFact(brandId: string) {
  return useFactMutation(brandId, (input: { factId: string }) =>
    contextApi.archiveFact(brandId, input.factId),
  );
}
