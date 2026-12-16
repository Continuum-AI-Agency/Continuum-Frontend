'use client';

// Jaina's canvas suggestions (stage 6, "Proactividad con aprobación"): the brand's open
// suggestions, and the accept / dismiss that decide one. Calls go through `src/lib/api/http.ts`
// (bearer attached there; the Live language rides as Accept-Language, requestLocale.ts) and parse
// the answer against the contracts schema. A decision leaves the list at once and comes back if
// the Backend refuses it; an accept folds the modules its op wrote into the canvas queries, the
// way the op's broadcast would.

import {
  LIVE_SUGGESTIONS_HTTP_PATHS,
  type LiveCanvasSuggestion,
  type LiveCanvasSuggestionAcceptResponse,
  type LiveCanvasSuggestionDecisionResponse,
  type LiveCanvasSuggestionsResponse,
  type LiveLocale,
  liveCanvasSuggestionAcceptResponseSchema,
  liveCanvasSuggestionDecisionResponseSchema,
  liveCanvasSuggestionsResponseSchema,
  liveSuggestionPath,
} from '@continuum/contracts';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import { foldModulesIntoCache } from './api';

export type LiveSuggestionDecision = 'accept' | 'dismiss';

export const liveSuggestionsQueryKeys = {
  /** Every suggestions read of the brand, in any language (under the brand's Live cache). */
  all: (brandId: string) => ['live', brandId, 'suggestions'] as const,
  list: (brandId: string, locale: LiveLocale) => ['live', brandId, 'suggestions', locale] as const,
};

export const liveSuggestionsApi = {
  list: (brandId: string, locale: LiveLocale) =>
    request<LiveCanvasSuggestionsResponse>({
      path: `${LIVE_SUGGESTIONS_HTTP_PATHS.list}?${new URLSearchParams({ brandId, locale })}`,
      schema: liveCanvasSuggestionsResponseSchema,
    }),
  accept: (brandId: string, id: string) =>
    request<LiveCanvasSuggestionAcceptResponse>({
      path: liveSuggestionPath('accept', id),
      method: 'POST',
      body: { brandId },
      schema: liveCanvasSuggestionAcceptResponseSchema,
    }),
  dismiss: (brandId: string, id: string) =>
    request<LiveCanvasSuggestionDecisionResponse>({
      path: liveSuggestionPath('dismiss', id),
      method: 'POST',
      body: { brandId },
      schema: liveCanvasSuggestionDecisionResponseSchema,
    }),
};

/** The suggestions still open, newest first (the Backend's order). */
export function openSuggestions(response: LiveCanvasSuggestionsResponse): LiveCanvasSuggestion[] {
  return response.suggestions.filter((suggestion) => suggestion.status === 'suggested');
}

/** The open suggestion that acts on (or was found on) a module, if any. */
export function suggestionForModule(
  suggestions: readonly LiveCanvasSuggestion[],
  moduleId: string,
): LiveCanvasSuggestion | null {
  return suggestions.find((suggestion) => suggestion.moduleId === moduleId) ?? null;
}

export function useLiveSuggestions(brandId: string, locale: LiveLocale, enabled = true) {
  return useQuery({
    queryKey: liveSuggestionsQueryKeys.list(brandId, locale),
    queryFn: () => liveSuggestionsApi.list(brandId, locale),
    select: openSuggestions,
    staleTime: 5 * 60_000,
    enabled: enabled && brandId.length > 0,
    retry: (failures) => failures < 1,
  });
}

/** Takes a suggestion out of every held list of the brand; returns what was there to restore. */
function removeLocally(
  queryClient: QueryClient,
  brandId: string,
  id: string,
): Array<[readonly unknown[], LiveCanvasSuggestionsResponse | undefined]> {
  const held = queryClient.getQueriesData<LiveCanvasSuggestionsResponse>({
    queryKey: liveSuggestionsQueryKeys.all(brandId),
  });
  for (const [key, data] of held) {
    if (!data) continue;
    queryClient.setQueryData<LiveCanvasSuggestionsResponse>(key, {
      suggestions: data.suggestions.filter((suggestion) => suggestion.id !== id),
    });
  }
  return held;
}

/** Accept or dismiss one suggestion: it leaves the list at once, and returns if the call fails. */
export function useDecideLiveSuggestion(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      decision,
    }: {
      id: string;
      decision: LiveSuggestionDecision;
    }): Promise<LiveCanvasSuggestionAcceptResponse> =>
      decision === 'accept'
        ? liveSuggestionsApi.accept(brandId, id)
        : { ...(await liveSuggestionsApi.dismiss(brandId, id)), modules: [] },
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: liveSuggestionsQueryKeys.all(brandId) });
      return { held: removeLocally(queryClient, brandId, id) };
    },
    onError: (_error, _input, context) => {
      for (const [key, data] of context?.held ?? []) queryClient.setQueryData(key, data);
    },
    onSuccess: (response) => {
      foldModulesIntoCache(queryClient, brandId, response.modules);
    },
  });
}
