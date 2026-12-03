'use client';

// The knowledge map's reads and writes over the Backend `/api/live/knowledge*` routes (lane X).
// Every call goes through `src/lib/api/http.ts` (bearer attached there) and parses the answer
// against the contracts schema. Keys live under ['live', brandId, 'knowledge'] so invalidating the
// brand's Live cache refreshes the map too. An edit invalidates the whole brand's Live cache (the
// modules it recomputed re-read) and announces which modules recomputed, so they light up.

import {
  LIVE_KNOWLEDGE_PATHS,
  type LiveKnowledgeEditResponse,
  type LiveKnowledgeMapResponse,
  liveKnowledgeEditResponseSchema,
  liveKnowledgeMapResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import type { KnowledgeLocale } from './copy';
import { announceRecomputed } from './highlight';

/** A cold map reads the profile, the facts, the sales sources and two platform audiences. */
const KNOWLEDGE_READ_TIMEOUT_MS = 60_000;
/** The map answers once its fast sources are in; the slow ones get this long before it paints. */
const KNOWLEDGE_FIRST_PAINT_WAIT_MS = 1_500;
/** While a slow source is still reading, the map is asked again this often (it joins the read). */
const KNOWLEDGE_READING_POLL_MS = 1_500;

export const knowledgeQueryKeys = {
  map: (brandId: string, locale: KnowledgeLocale) =>
    ['live', brandId, 'knowledge', locale] as const,
};

const query = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;

export const knowledgeApi = {
  map: (brandId: string, locale: KnowledgeLocale) =>
    request<LiveKnowledgeMapResponse>({
      path: `${LIVE_KNOWLEDGE_PATHS.map}${query({ brandId, locale, wait: String(KNOWLEDGE_FIRST_PAINT_WAIT_MS) })}`,
      schema: liveKnowledgeMapResponseSchema,
      timeoutMs: KNOWLEDGE_READ_TIMEOUT_MS,
    }),
  edit: (brandId: string, key: string, value: string, locale: KnowledgeLocale) =>
    request<LiveKnowledgeEditResponse>({
      path: LIVE_KNOWLEDGE_PATHS.edit,
      method: 'POST',
      body: { brandId, key, value, locale },
      schema: liveKnowledgeEditResponseSchema,
      timeoutMs: KNOWLEDGE_READ_TIMEOUT_MS,
    }),
  confirm: (brandId: string, key: string, locale: KnowledgeLocale) =>
    request<LiveKnowledgeEditResponse>({
      path: LIVE_KNOWLEDGE_PATHS.confirm,
      method: 'POST',
      body: { brandId, key, locale },
      schema: liveKnowledgeEditResponseSchema,
    }),
};

export function useKnowledgeMap(brandId: string, locale: KnowledgeLocale, enabled = true) {
  return useQuery({
    queryKey: knowledgeQueryKeys.map(brandId, locale),
    queryFn: () => knowledgeApi.map(brandId, locale),
    staleTime: 60_000,
    enabled,
    retry: 1,
    // The cards paint with what is in; each slow source fills its own when it lands.
    refetchInterval: (held) =>
      (held.state.data?.map.reading?.length ?? 0) > 0 ? KNOWLEDGE_READING_POLL_MS : false,
  });
}

/** The item lands in the held map at once; the modules that read it light up and re-read. */
function useKnowledgeWrite<TInput>(
  brandId: string,
  locale: KnowledgeLocale,
  run: (input: TInput) => Promise<LiveKnowledgeEditResponse>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (data) => {
      queryClient.setQueryData<LiveKnowledgeMapResponse>(
        knowledgeQueryKeys.map(brandId, locale),
        (held) =>
          held && {
            map: {
              ...held.map,
              cards: held.map.cards.map((card) => ({
                ...card,
                items: card.items.map((item) => (item.key === data.item.key ? data.item : item)),
              })),
            },
          },
      );
      announceRecomputed(
        brandId,
        data.dependents.map((d) => d.moduleId),
      );
      void queryClient.invalidateQueries({ queryKey: ['live', brandId] });
    },
  });
}

export function useEditKnowledge(brandId: string, locale: KnowledgeLocale) {
  return useKnowledgeWrite(brandId, locale, (input: { key: string; value: string }) =>
    knowledgeApi.edit(brandId, input.key, input.value, locale),
  );
}

export function useConfirmKnowledge(brandId: string, locale: KnowledgeLocale) {
  return useKnowledgeWrite(brandId, locale, (input: { key: string }) =>
    knowledgeApi.confirm(brandId, input.key, locale),
  );
}
