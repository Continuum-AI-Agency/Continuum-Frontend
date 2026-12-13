'use client';

// Live — the realtime tail of a brand's canvases.
//
// `public.live_modules` and `public.live_canvases` broadcast every change on ONE private topic,
// `live:<brandId>` (contracts live/realtime.ts). A module row is parsed with the shared
// `liveModuleFromRow` and folded into every canvas query that holds its canvas, under its id, so
// a Jaina turn that refreshes a module transforms it in place on screen. A row that went out
// truncated (`_truncated`, over the realtime payload cap) or does not parse is never guessed at:
// the canvas is refetched instead. A rejoin after a drop refetches once, since broadcasts sent while
// the socket was away are not replayed, and never lets that refetch erase a row that came during it.

import type { LiveNowResponse } from '@continuum/contracts';
import {
  LIVE_REALTIME_TABLE_KEY,
  LIVE_REALTIME_TABLES,
  LIVE_REALTIME_TRUNCATED_KEY,
  liveCanvasFromRow,
  liveModuleFromRow,
  liveTopicOf,
} from '@continuum/contracts';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { callsQueryKeys } from '@/components/live/calls/api';
import { eventsQueryKeys } from '@/components/live/events/api';
import { WATCHMAN_REALTIME_TABLES, watchmanQueryKeys } from '@/components/live/watchman/api';
import { type PostgresChangeMeta, subscribeToRowBroadcasts } from '@/lib/supabase/realtime';
import { foldCanvasIntoCache, foldModulesIntoCache } from './api';
import { isCanvasQueryKey, liveQueryKeys, missingModuleIds, removeModule } from './cache';

export type LiveRowOutcome = 'folded' | 'refetch' | 'ignored';

const refetchCanvases = (queryClient: QueryClient, brandId: string) =>
  queryClient.invalidateQueries({
    queryKey: liveQueryKeys.all(brandId),
    predicate: (query) => isCanvasQueryKey(query.queryKey) || query.queryKey[2] === 'canvases',
  });

function dropModule(queryClient: QueryClient, brandId: string, moduleId: string): void {
  for (const [key, data] of queryClient.getQueriesData<LiveNowResponse>({
    queryKey: liveQueryKeys.all(brandId),
  })) {
    if (!data || !isCanvasQueryKey(key)) continue;
    const next = removeModule(data, moduleId);
    if (next !== data) queryClient.setQueryData(key, next);
  }
}

/** Applies one broadcast row to the cache. Exported for the render bench and tests. */
export function applyLiveRow(
  queryClient: QueryClient,
  brandId: string,
  row: Record<string, unknown>,
  meta: PostgresChangeMeta,
): LiveRowOutcome {
  const table = row[LIVE_REALTIME_TABLE_KEY];
  if (row.brand_id !== undefined && row.brand_id !== brandId) return 'ignored';

  if (table === LIVE_REALTIME_TABLES.modules) {
    if (meta.eventType === 'DELETE') {
      if (typeof row.id !== 'string') return 'ignored';
      dropModule(queryClient, brandId, row.id);
      return 'folded';
    }
    if (row[LIVE_REALTIME_TRUNCATED_KEY]) {
      void refetchCanvases(queryClient, brandId);
      return 'refetch';
    }
    const parsed = liveModuleFromRow(row);
    if (!parsed.ok) {
      void refetchCanvases(queryClient, brandId);
      return 'refetch';
    }
    foldModulesIntoCache(queryClient, brandId, [parsed.value]);
    if (parsed.value.sessionRef) {
      void queryClient.invalidateQueries({ queryKey: liveQueryKeys.sessions(brandId) });
    }
    return 'folded';
  }

  if (table === LIVE_REALTIME_TABLES.canvases) {
    if (meta.eventType === 'DELETE') {
      void refetchCanvases(queryClient, brandId);
      return 'refetch';
    }
    const parsed = liveCanvasFromRow(row);
    if (!parsed.ok) {
      void refetchCanvases(queryClient, brandId);
      return 'refetch';
    }
    foldCanvasIntoCache(queryClient, brandId, parsed.value);
    // A canvas that now lists a module the page does not hold yet: fetch it rather than wait.
    const key =
      parsed.value.kind === 'now'
        ? liveQueryKeys.now(brandId)
        : liveQueryKeys.canvas(brandId, parsed.value.id);
    const held = queryClient.getQueryData<LiveNowResponse>(key);
    if (held && missingModuleIds(held).length > 0) {
      void queryClient.invalidateQueries({ queryKey: key });
      return 'refetch';
    }
    return 'folded';
  }

  // V2: a dated event (a decision, a custom date, a competitor launch) or a call that finished
  // reading. Marks on stored modules refresh with the module; the brand's own lists re-read now.
  if (table === LIVE_REALTIME_TABLES.events) {
    void queryClient.invalidateQueries({ queryKey: eventsQueryKeys.all(brandId) });
    return 'refetch';
  }
  if (table === LIVE_REALTIME_TABLES.calls) {
    void queryClient.invalidateQueries({ queryKey: callsQueryKeys.all(brandId) });
    return 'refetch';
  }

  // Watchman's paid rules, alerts and pins ride the same topic: re-read what the overlay shows.
  if (WATCHMAN_REALTIME_TABLES.some((watched) => watched === table)) {
    void queryClient.invalidateQueries({ queryKey: watchmanQueryKeys.all(brandId) });
    return 'refetch';
  }
  return 'ignored';
}

const DROPPED_STATUSES = new Set(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED']);

/**
 * One brand's tail, without React: what a row, a status and a join do to the cache.
 *
 * A rejoin after a drop refetches the canvases ONCE (several statuses and joins can arrive for
 * one drop; a refetch already running absorbs the next). Rows that land while that refetch is in
 * flight are applied at once AND again after it settles: the refetch's read may predate them, and
 * without the second pass its older snapshot would overwrite a module Jaina just placed.
 */
export function createLiveRealtimeTail(queryClient: QueryClient, brandId: string) {
  let joinedOnce = false;
  let dropped = false;
  let refetching: Promise<void> | null = null;
  let heldDuringRefetch: { row: Record<string, unknown>; meta: PostgresChangeMeta }[] = [];

  const catchUp = (): Promise<void> => {
    if (refetching) return refetching;
    heldDuringRefetch = [];
    refetching = refetchCanvases(queryClient, brandId)
      .catch(() => undefined)
      .then(() => {
        const held = heldDuringRefetch;
        heldDuringRefetch = [];
        refetching = null;
        for (const { row, meta } of held) applyLiveRow(queryClient, brandId, row, meta);
      });
    return refetching;
  };

  return {
    onRow(row: Record<string, unknown>, meta: PostgresChangeMeta): void {
      if (refetching) heldDuringRefetch.push({ row, meta });
      applyLiveRow(queryClient, brandId, row, meta);
    },
    onStatus(status: string): void {
      if (joinedOnce && DROPPED_STATUSES.has(status)) dropped = true;
    },
    /** The first join follows the page's own read; only a rejoin after a drop can have missed rows. */
    onSubscribed(): Promise<void> | undefined {
      if (!joinedOnce) {
        joinedOnce = true;
        return undefined;
      }
      if (!dropped) return undefined;
      dropped = false;
      return catchUp();
    },
  };
}

/** Tails `live:<brandId>` while mounted and keeps the Live queries in step with it. */
export function useLiveRealtime(brandId: string, enabled = true): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled || !brandId) return;
    const tail = createLiveRealtimeTail(queryClient, brandId);
    return subscribeToRowBroadcasts({
      topic: liveTopicOf(brandId),
      bindings: [{ event: '*', onRow: tail.onRow }],
      onStatus: tail.onStatus,
      onSubscribed: tail.onSubscribed,
    });
  }, [brandId, enabled, queryClient]);
}
