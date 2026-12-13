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
//
// Module rows never refetch a canvas: an insert, update or removal is written straight into each
// canvas query's data (setQueryData), so one module changes and the others keep their identity.
// Only a row that cannot be read (truncated, drifted) refetches, and then only the canvas it sits
// on. Any canvas read in flight when a row lands (a catch-up, a focus refetch, the first read)
// may answer with a snapshot older than the row, so the row is applied again once it settles.
//
// The topic carries every row of the brand, while a reader may see only part of it (owner
// decision 2026-12-13): a module on another person's PERSONAL layer of Now, and another person's
// PRIVATE saved board, are dropped here before they reach the cache. Until the reader is known
// (the session is read once, locally) every personal row is dropped; the reader's own answers
// still land through the op that placed them.

import type { LiveCanvasesResponse, LiveNowResponse } from '@continuum/contracts';
import {
  LIVE_REALTIME_TABLE_KEY,
  LIVE_REALTIME_TABLES,
  LIVE_REALTIME_TRUNCATED_KEY,
  liveCanvasFromRow,
  liveModuleFromRow,
  liveModuleRowVisibleTo,
  liveTopicOf,
} from '@continuum/contracts';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { callsQueryKeys } from '@/components/live/calls/api';
import { eventsQueryKeys } from '@/components/live/events/api';
import { WATCHMAN_REALTIME_TABLES, watchmanQueryKeys } from '@/components/live/watchman/api';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { type PostgresChangeMeta, subscribeToRowBroadcasts } from '@/lib/supabase/realtime';
import { foldCanvasIntoCache, foldModulesIntoCache } from './api';
import { isCanvasQueryKey, liveQueryKeys, missingModuleIds, removeModule } from './cache';

export type LiveRowOutcome = 'folded' | 'refetch' | 'ignored';

/** Refetches the brand's canvas queries: all of them, or only those showing `canvasId`. */
const refetchCanvases = (queryClient: QueryClient, brandId: string, canvasId?: string) =>
  queryClient.invalidateQueries({
    queryKey: liveQueryKeys.all(brandId),
    predicate: (query) => {
      if (canvasId === undefined) {
        return isCanvasQueryKey(query.queryKey) || query.queryKey[2] === 'canvases';
      }
      if (!isCanvasQueryKey(query.queryKey)) return false;
      const held = query.state.data as LiveNowResponse | undefined;
      // A canvas query not read yet cannot be told apart: it refetches too.
      return !held || held.canvas.id === canvasId;
    },
  });

const canvasIdOf = (row: Record<string, unknown>): string | undefined =>
  typeof row.canvas_id === 'string' ? row.canvas_id : undefined;

function dropModule(queryClient: QueryClient, brandId: string, moduleId: string): void {
  for (const [key, data] of queryClient.getQueriesData<LiveNowResponse>({
    queryKey: liveQueryKeys.all(brandId),
  })) {
    if (!data || !isCanvasQueryKey(key)) continue;
    const next = removeModule(data, moduleId);
    if (next !== data) queryClient.setQueryData(key, next);
  }
}

/** Another person's private saved board: never the reader's to see. */
const isSomeoneElsesPrivateBoard = (row: Record<string, unknown>, readerId: string | null) =>
  row.board_visibility === 'private' && (readerId === null || row.created_by !== readerId);

/** Takes a board the reader can no longer see (it went private) off the saved-canvas list. */
function dropSavedCanvas(queryClient: QueryClient, brandId: string, canvasId: unknown): void {
  queryClient.setQueryData<LiveCanvasesResponse>(liveQueryKeys.canvases(brandId), (held) =>
    held?.canvases.some((canvas) => canvas.id === canvasId)
      ? { canvases: held.canvases.filter((canvas) => canvas.id !== canvasId) }
      : held,
  );
}

/**
 * Applies one broadcast row to the cache. `readerId` is the signed-in person (null while unknown):
 * rows they may not see are dropped. Exported for the render bench and tests.
 */
export function applyLiveRow(
  queryClient: QueryClient,
  brandId: string,
  row: Record<string, unknown>,
  meta: PostgresChangeMeta,
  readerId: string | null = null,
): LiveRowOutcome {
  const table = row[LIVE_REALTIME_TABLE_KEY];
  if (row.brand_id !== undefined && row.brand_id !== brandId) return 'ignored';

  if (table === LIVE_REALTIME_TABLES.modules) {
    if (meta.eventType === 'DELETE') {
      if (typeof row.id !== 'string') return 'ignored';
      dropModule(queryClient, brandId, row.id);
      return 'folded';
    }
    if (!liveModuleRowVisibleTo(row, readerId ?? '')) return 'ignored';
    if (row[LIVE_REALTIME_TRUNCATED_KEY]) {
      void refetchCanvases(queryClient, brandId, canvasIdOf(row));
      return 'refetch';
    }
    const parsed = liveModuleFromRow(row);
    if (!parsed.ok) {
      void refetchCanvases(queryClient, brandId, canvasIdOf(row));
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
    if (isSomeoneElsesPrivateBoard(row, readerId)) {
      dropSavedCanvas(queryClient, brandId, row.id);
      return 'ignored';
    }
    const parsed = liveCanvasFromRow(row, readerId ?? undefined);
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

/** Rows a canvas read in flight can overwrite: the ones folded into the canvas queries. */
const isCanvasRow = (row: Record<string, unknown>): boolean =>
  row[LIVE_REALTIME_TABLE_KEY] === LIVE_REALTIME_TABLES.modules ||
  row[LIVE_REALTIME_TABLE_KEY] === LIVE_REALTIME_TABLES.canvases;

type HeldRow = { row: Record<string, unknown>; meta: PostgresChangeMeta };

/**
 * One brand's tail, without React: what a row, a status and a join do to the cache.
 *
 * A rejoin after a drop refetches the canvases ONCE (several statuses and joins can arrive for
 * one drop; a refetch already running absorbs the next). A module or canvas row that lands while
 * any canvas read is in flight (that catch-up, a focus refetch, the page's first read) is applied
 * at once AND again after the reads settle: the read may predate the row, and without the second
 * pass its older snapshot would overwrite a module Jaina just placed. The second pass is safe to
 * repeat: a fold never steps a module back (seq wins).
 */
export function createLiveRealtimeTail(
  queryClient: QueryClient,
  brandId: string,
  /** The signed-in person, read at each row: it becomes known after the tail starts. */
  readerOf: () => string | null = () => null,
) {
  let joinedOnce = false;
  let dropped = false;
  let refetching: Promise<void> | null = null;
  let held: HeldRow[] = [];

  const canvasReadInFlight = (): boolean =>
    queryClient
      .getQueryCache()
      .findAll({ queryKey: liveQueryKeys.all(brandId) })
      .some((query) => isCanvasQueryKey(query.queryKey) && query.state.fetchStatus === 'fetching');

  /** Applies the held rows again once no canvas read can overwrite them any more. */
  const settle = (): void => {
    if (held.length === 0 || canvasReadInFlight()) return;
    const rows = held;
    held = [];
    for (const { row, meta } of rows) applyLiveRow(queryClient, brandId, row, meta, readerOf());
  };

  const stopWatchingReads = queryClient.getQueryCache().subscribe((event) => {
    if (event.type === 'updated' && isCanvasQueryKey(event.query.queryKey)) settle();
  });

  const catchUp = (): Promise<void> => {
    if (refetching) return refetching;
    refetching = refetchCanvases(queryClient, brandId)
      .catch(() => undefined)
      .then(() => {
        refetching = null;
        settle();
      });
    return refetching;
  };

  return {
    onRow(row: Record<string, unknown>, meta: PostgresChangeMeta): void {
      if (isCanvasRow(row) && canvasReadInFlight()) held.push({ row, meta });
      applyLiveRow(queryClient, brandId, row, meta, readerOf());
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
    /** Stops watching the canvas reads; the subscription itself is the caller's. */
    dispose(): void {
      stopWatchingReads();
      held = [];
    },
  };
}

/** The signed-in person's id, read once from the local session; null until it is known. */
function useReaderId(): string | null {
  const [readerId, setReaderId] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void createSupabaseBrowserClient()
      .auth.getSession()
      .then(({ data }) => {
        if (!cancelled) setReaderId(data.session?.user.id ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return readerId;
}

/** Tails `live:<brandId>` while mounted and keeps the Live queries in step with it. */
export function useLiveRealtime(brandId: string, enabled = true): void {
  const queryClient = useQueryClient();
  // Read through a ref: learning who reads must not tear down and rejoin the subscription.
  const readerId = useReaderId();
  const reader = useRef<string | null>(readerId);
  useEffect(() => {
    reader.current = readerId;
  }, [readerId]);
  useEffect(() => {
    if (!enabled || !brandId) return;
    const tail = createLiveRealtimeTail(queryClient, brandId, () => reader.current);
    const unsubscribe = subscribeToRowBroadcasts({
      topic: liveTopicOf(brandId),
      bindings: [{ event: '*', onRow: tail.onRow }],
      onStatus: tail.onStatus,
      onSubscribed: tail.onSubscribed,
    });
    return () => {
      unsubscribe();
      tail.dispose();
    };
  }, [brandId, enabled, queryClient]);
}
