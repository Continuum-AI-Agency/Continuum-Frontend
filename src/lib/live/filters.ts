'use client';

// Live — the board filter's reads and writes (stage 6): parse a sentence into a filter, apply it to
// the canvas, undo it, and read the one already applied. Calls go through `src/lib/api/http.ts`
// (bearer and Live's language header attached there) and parse against the contracts schemas.
//
// What the canvas is filtered by lives in the query cache under `liveFilterQueryKeys.state`: the
// active read fills it on load, and every apply / undo writes its answer there, with the modules
// the filter skipped and why. Module frames read that same entry (never fetching it themselves),
// so a frame can say "this module cannot be filtered by campaign" without a provider above it.

import {
  LIVE_FILTER_HTTP_PATHS,
  type LiveCanvasFilter,
  type LiveFilterActiveResponse,
  type LiveFilterApplyResponse,
  type LiveFilterParseResponse,
  type LiveFilterSkippedModule,
  type LiveFilterUndoResponse,
  type LiveLocale,
  liveFilterActiveResponseSchema,
  liveFilterApplyResponseSchema,
  liveFilterIsEmpty,
  liveFilterParseResponseSchema,
  liveFilterUndoResponseSchema,
} from '@continuum/contracts';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { request } from '@/lib/api/http';
import { foldModulesIntoCache } from './api';

/** What the page knows about the filter on one canvas. */
export type LiveFilterState = {
  filter: LiveCanvasFilter | null;
  undoToken: string | null;
  appliedAt: string | null;
  /** Modules the last apply did not (fully) reach; empty after a reload (the active read has none). */
  skipped: LiveFilterSkippedModule[];
};

export const EMPTY_FILTER_STATE: LiveFilterState = {
  filter: null,
  undoToken: null,
  appliedAt: null,
  skipped: [],
};

export const liveFilterQueryKeys = {
  state: (brandId: string, canvasId: string) => ['live', brandId, 'filters', canvasId] as const,
};

/** The reader's calendar day and time zone, so "el mes pasado" is their month. */
export function readerDay(now: Date = new Date()): { today: string; timeZone?: string } {
  let timeZone: string | undefined;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    timeZone = undefined;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return timeZone ? { today, timeZone } : { today };
}

export const liveFiltersApi = {
  parse: (input: { brandId: string; canvasId: string; text: string; locale: LiveLocale }) =>
    request<LiveFilterParseResponse>({
      path: LIVE_FILTER_HTTP_PATHS.parse,
      method: 'POST',
      body: { ...input, ...readerDay() },
      schema: liveFilterParseResponseSchema,
    }),
  apply: (input: {
    brandId: string;
    canvasId: string;
    filter: LiveCanvasFilter;
    locale: LiveLocale;
  }) =>
    request<LiveFilterApplyResponse>({
      path: LIVE_FILTER_HTTP_PATHS.apply,
      method: 'POST',
      body: { ...input, ...readerDay() },
      schema: liveFilterApplyResponseSchema,
    }),
  undo: (input: { brandId: string; canvasId: string; undoToken: string; locale: LiveLocale }) =>
    request<LiveFilterUndoResponse>({
      path: LIVE_FILTER_HTTP_PATHS.undo,
      method: 'POST',
      body: input,
      schema: liveFilterUndoResponseSchema,
    }),
  active: (brandId: string, canvasId: string) =>
    request<LiveFilterActiveResponse>({
      path: `${LIVE_FILTER_HTTP_PATHS.active}?${new URLSearchParams({ brandId, canvasId })}`,
      schema: liveFilterActiveResponseSchema,
    }),
};

export function stateOfActive(response: LiveFilterActiveResponse): LiveFilterState {
  return {
    filter: response.filter && !liveFilterIsEmpty(response.filter) ? response.filter : null,
    undoToken: response.undoToken,
    appliedAt: response.appliedAt,
    skipped: [],
  };
}

export function stateOfApply(
  response: LiveFilterApplyResponse,
  now: Date = new Date(),
): LiveFilterState {
  const empty = liveFilterIsEmpty(response.filter);
  return {
    filter: empty ? null : response.filter,
    undoToken: response.undoToken,
    appliedAt: empty ? null : now.toISOString(),
    skipped: empty ? [] : response.skipped,
  };
}

/** The filter applied on a canvas, restored from the Backend on load. */
export function useActiveLiveFilter(brandId: string, canvasId: string | null) {
  return useQuery({
    queryKey: liveFilterQueryKeys.state(brandId, canvasId ?? ''),
    queryFn: async () => stateOfActive(await liveFiltersApi.active(brandId, canvasId ?? '')),
    enabled: Boolean(brandId && canvasId),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/** Reads the held filter state without ever fetching it (module frames). */
export function useHeldLiveFilter(brandId: string, canvasId: string | null): LiveFilterState {
  const queryClient = useQueryClient();
  const key = liveFilterQueryKeys.state(brandId, canvasId ?? '');
  const read = () => queryClient.getQueryData<LiveFilterState>(key) ?? EMPTY_FILTER_STATE;
  return useSyncExternalStore(
    (notify) => queryClient.getQueryCache().subscribe(notify),
    read,
    () => EMPTY_FILTER_STATE,
  );
}

/** Why the last apply skipped this module, or null when it reached it (or nothing is applied). */
export function useLiveFilterSkip(
  brandId: string,
  canvasId: string | null,
  moduleId: string,
): LiveFilterSkippedModule | null {
  const state = useHeldLiveFilter(brandId, canvasId);
  if (!state.filter) return null;
  return state.skipped.find((row) => row.moduleId === moduleId) ?? null;
}

export function useParseLiveFilter(brandId: string, canvasId: string, locale: LiveLocale) {
  return useMutation({
    mutationFn: (text: string) => liveFiltersApi.parse({ brandId, canvasId, text, locale }),
  });
}

function writeState(
  queryClient: QueryClient,
  brandId: string,
  canvasId: string,
  state: LiveFilterState,
) {
  queryClient.setQueryData(liveFilterQueryKeys.state(brandId, canvasId), state);
}

export function useApplyLiveFilter(brandId: string, canvasId: string, locale: LiveLocale) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (filter: LiveCanvasFilter) =>
      liveFiltersApi.apply({ brandId, canvasId, filter, locale }),
    onSuccess: (response) => {
      foldModulesIntoCache(queryClient, brandId, response.modules);
      writeState(queryClient, brandId, canvasId, stateOfApply(response));
    },
  });
}

export function useUndoLiveFilter(brandId: string, canvasId: string, locale: LiveLocale) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (undoToken: string) =>
      liveFiltersApi.undo({ brandId, canvasId, undoToken, locale }),
    onSuccess: (response) => {
      foldModulesIntoCache(queryClient, brandId, response.modules);
      writeState(queryClient, brandId, canvasId, EMPTY_FILTER_STATE);
      // An undo of a re-apply may leave an earlier filter in force: ask what is applied now.
      void queryClient.invalidateQueries({
        queryKey: liveFilterQueryKeys.state(brandId, canvasId),
      });
    },
  });
}
