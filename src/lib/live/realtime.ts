'use client';

// Live — the realtime tail of a brand's canvases.
//
// `public.live_modules` and `public.live_canvases` broadcast every change on ONE private topic,
// `live:<brandId>` (contracts live/realtime.ts). A module row is a STUB (ids, owner, seq, state,
// layout; migration 20261216170000): its words reach the page only from the Backend's serve step,
// the one a board read runs (a client gets the base cleaned, every reader fresh media links and
// their own language; findings surfaces-2/3). So a module row is never folded as it came, even a
// whole one: its layout and a removal show at once on the module the page already holds, and the
// module itself is read through GET canvases/:id/modules (realtime.served.ts), the ids of one
// burst in one request per canvas, then folded into every canvas query that holds its canvas,
// under its id, so a Jaina turn that refreshes a module transforms it in place on screen. If that
// read fails, the canvas is refetched instead. A canvas row that went out truncated (over the
// realtime payload cap) or does not parse is never guessed at: the canvas is refetched. A rejoin
// after a drop refetches once, since broadcasts sent while the socket was away are not replayed,
// and never lets that refetch erase a row that came during it.
//
// Module rows never refetch a canvas: what the Backend serves is written straight into each
// canvas query's data (setQueryData), so one module changes and the others keep their identity.
// Any canvas read in flight when a row lands (a catch-up, a focus refetch, the first read) may
// answer with a snapshot older than the row, so the row is applied again once it settles.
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
  type LiveModule,
  liveCanvasFromRow,
  liveModuleRowVisibleTo,
  liveTopicOf,
} from '@continuum/contracts';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { callsQueryKeys } from '@/components/live/calls/api';
import { callLiveQueryKeys } from '@/components/live/calllive/api';
import { eventsQueryKeys } from '@/components/live/events/api';
import { SCOUT_REALTIME_TABLES, scoutRulesQueryKeys } from '@/components/live/scout/rules/api';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { type PostgresChangeMeta, subscribeToRowBroadcasts } from '@/lib/supabase/realtime';
import { foldCanvasIntoCache, foldModulesIntoCache } from './api';
import { isCanvasQueryKey, liveQueryKeys, missingModuleIds, removeModule } from './cache';
import { createServedModuleReads, type ServeLiveModules } from './realtime.served';
import { setLiveRealtimeJoined } from './realtimeJoined';

/** `served`: the module was asked of the Backend's serve step; it lands when that read answers. */
export type LiveRowOutcome = 'folded' | 'refetch' | 'ignored' | 'served';

/** Asks the serve step for one module of one canvas (batched by the tail). */
export type RequestServedModule = (canvasId: string, moduleId: string) => void;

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

/** Whether a canvas query holds this canvas now: only then is there a module to show. */
function holdsCanvas(queryClient: QueryClient, brandId: string, canvasId: string): boolean {
  return queryClient
    .getQueriesData<LiveNowResponse>({ queryKey: liveQueryKeys.all(brandId) })
    .some(([key, data]) => isCanvasQueryKey(key) && data?.canvas.id === canvasId);
}

const LAYOUT_ZONES = new Set(['focus', 'rail']);
const LAYOUT_SIZES = new Set(['S', 'M', 'L', 'XL']);

/**
 * A stub's layout on the module the page already holds (moved, resized, pinned, locked, removed),
 * so a move from another writer shows at once; its words wait for the served read. A stub older
 * than what is held changes nothing. A shelved zone reads as focus, as the Backend serves it.
 */
function applyStubLayout(
  queryClient: QueryClient,
  brandId: string,
  moduleId: string,
  row: Record<string, unknown>,
): void {
  const seq = typeof row.seq === 'number' ? row.seq : Number(row.seq);
  if (!Number.isFinite(seq)) return;
  const zone = row.zone === 'shelf' ? 'focus' : row.zone;
  const patch: Partial<Pick<LiveModule, 'zone' | 'size' | 'pinned' | 'locked'>> = {
    ...(typeof zone === 'string' && LAYOUT_ZONES.has(zone)
      ? { zone: zone as LiveModule['zone'] }
      : {}),
    ...(typeof row.size === 'string' && LAYOUT_SIZES.has(row.size)
      ? { size: row.size as LiveModule['size'] }
      : {}),
    ...(typeof row.pinned === 'boolean' ? { pinned: row.pinned } : {}),
    ...(typeof row.locked === 'boolean' ? { locked: row.locked } : {}),
  };
  for (const [key, data] of queryClient.getQueriesData<LiveNowResponse>({
    queryKey: liveQueryKeys.all(brandId),
  })) {
    if (!data || !isCanvasQueryKey(key)) continue;
    const index = data.modules.findIndex((held) => held.id === moduleId);
    const held = data.modules[index];
    if (!held || seq < held.seq) continue;
    if (row.state === 'removed') {
      queryClient.setQueryData(key, removeModule(data, moduleId));
      continue;
    }
    const changed = (Object.keys(patch) as (keyof typeof patch)[]).some(
      (field) => patch[field] !== held[field],
    );
    if (!changed) continue;
    const modules = data.modules.slice();
    modules[index] = { ...held, ...patch };
    queryClient.setQueryData(key, { ...data, modules });
  }
}

/**
 * What the serve step answered for the ids a batch asked of one canvas: the served modules are
 * folded (seq wins), and an id it did not serve leaves that canvas (the reader may not see it, or
 * it is gone), as it would be missing from a board read.
 */
export function foldServedModules(
  queryClient: QueryClient,
  brandId: string,
  canvasId: string,
  asked: readonly string[],
  served: readonly LiveModule[],
): void {
  foldModulesIntoCache(queryClient, brandId, served);
  const kept = new Set(served.map((module) => module.id));
  const gone = asked.filter((id) => !kept.has(id));
  if (gone.length === 0) return;
  for (const [key, data] of queryClient.getQueriesData<LiveNowResponse>({
    queryKey: liveQueryKeys.all(brandId),
  })) {
    if (!data || !isCanvasQueryKey(key) || data.canvas.id !== canvasId) continue;
    const next = gone.reduce(removeModule, data);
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
 * rows they may not see are dropped. `serve` asks the serve step for a module (the tail batches
 * it); without one, a module row refetches its canvas. Exported for the render bench and tests.
 */
export function applyLiveRow(
  queryClient: QueryClient,
  brandId: string,
  row: Record<string, unknown>,
  meta: PostgresChangeMeta,
  readerId: string | null = null,
  serve?: RequestServedModule,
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
    // A conversation's module: its list re-reads (the stub names the agent, not the session).
    if (typeof row.session_agent === 'string') {
      void queryClient.invalidateQueries({ queryKey: liveQueryKeys.sessions(brandId) });
    }
    // The row's words are never folded, stub or whole: only the serve step puts them on the page.
    const canvasId = canvasIdOf(row);
    if (typeof row.id !== 'string' || !canvasId) return 'ignored';
    if (!holdsCanvas(queryClient, brandId, canvasId)) return 'ignored';
    applyStubLayout(queryClient, brandId, row.id, row);
    if (row.state === 'removed') return 'folded';
    if (!serve) {
      void refetchCanvases(queryClient, brandId, canvasId);
      return 'refetch';
    }
    serve(canvasId, row.id);
    return 'served';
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
  // «Live escucha la llamada»: a card someone approved (first tap wins, everyone sees who), the
  // call starting or ending, a board kept: every view of the call re-reads.
  if (
    table === LIVE_REALTIME_TABLES.callCards ||
    table === LIVE_REALTIME_TABLES.callStreams ||
    table === LIVE_REALTIME_TABLES.callBoards
  ) {
    void queryClient.invalidateQueries({ queryKey: callLiveQueryKeys.all(brandId) });
    return 'refetch';
  }

  // Scout's paid rules, alerts and pins ride the same topic: re-read what the overlay shows.
  if (SCOUT_REALTIME_TABLES.some((watched) => watched === table)) {
    void queryClient.invalidateQueries({ queryKey: scoutRulesQueryKeys.all(brandId) });
    return 'refetch';
  }
  return 'ignored';
}

const DROPPED_STATUSES = new Set(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED']);

/** Rows a canvas read in flight can overwrite: the ones folded into the canvas queries. */
const isCanvasRow = (row: Record<string, unknown>): boolean =>
  row[LIVE_REALTIME_TABLE_KEY] === LIVE_REALTIME_TABLES.modules ||
  row[LIVE_REALTIME_TABLE_KEY] === LIVE_REALTIME_TABLES.canvases;

/** A row, or a served answer, a canvas read in flight could overwrite: applied again after it. */
type HeldRow =
  | { row: Record<string, unknown>; meta: PostgresChangeMeta }
  | { served: { canvasId: string; asked: readonly string[]; modules: readonly LiveModule[] } };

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
  /** The served read and its gathering window (tests, the render bench); the Backend by default. */
  served: { serve?: ServeLiveModules; gatherMs?: number } = {},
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
  const reads = createServedModuleReads({
    brandId,
    ...served,
    onServed: (canvasId, asked, modules) => {
      foldServedModules(queryClient, brandId, canvasId, asked, modules);
      if (canvasReadInFlight()) held.push({ served: { canvasId, asked, modules } });
    },
    onFailed: (canvasId) => void refetchCanvases(queryClient, brandId, canvasId),
  });
  const serve: RequestServedModule = (canvasId, moduleId) => reads.request(canvasId, moduleId);

  const settle = (): void => {
    if (held.length === 0 || canvasReadInFlight()) return;
    const rows = held;
    held = [];
    for (const entry of rows) {
      if ('served' in entry) {
        const { canvasId, asked, modules } = entry.served;
        foldServedModules(queryClient, brandId, canvasId, asked, modules);
      } else applyLiveRow(queryClient, brandId, entry.row, entry.meta, readerOf(), serve);
    }
  };

  /**
   * The modules the page holds still «Leyendo…» (a pending envelope), each asked of the serve step
   * once. Run at the first join: a read that landed between the page's own read and the join sent
   * its row while nobody listened, and the module read «Leyendo…» until a reload (cq W53 C4). A
   * page read still in flight is waited for, since it may answer with a frame that landed since.
   */
  let askWaitingDue = false;
  const askWaiting = (): void => {
    if (canvasReadInFlight()) {
      askWaitingDue = true;
      return;
    }
    askWaitingDue = false;
    for (const query of queryClient.getQueryCache().findAll({ queryKey: liveQueryKeys.all(brandId) })) {
      if (!isCanvasQueryKey(query.queryKey)) continue;
      const data = query.state.data as LiveNowResponse | undefined;
      if (!data?.canvas) continue;
      for (const module of data.modules)
        if (module.envelope.status === 'pending' && module.state !== 'removed')
          serve(data.canvas.id, module.id);
    }
  };

  const stopWatchingReads = queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || !isCanvasQueryKey(event.query.queryKey)) return;
    settle();
    if (askWaitingDue) askWaiting();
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
      applyLiveRow(queryClient, brandId, row, meta, readerOf(), serve);
    },
    onStatus(status: string): void {
      if (joinedOnce && DROPPED_STATUSES.has(status)) dropped = true;
    },
    /**
     * The first join follows the page's own read, so it refetches nothing, but a module that read
     * showed «Leyendo…» may have landed before the join: each one is asked again (askWaiting). Only
     * a rejoin after a drop can have missed anything else.
     */
    onSubscribed(): Promise<void> | undefined {
      if (!joinedOnce) {
        joinedOnce = true;
        askWaiting();
        return undefined;
      }
      if (!dropped) return undefined;
      dropped = false;
      return catchUp();
    },
    /** Stops watching the canvas reads; the subscription itself is the caller's. */
    dispose(): void {
      stopWatchingReads();
      reads.dispose();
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
      onStatus: (status) => {
        if (DROPPED_STATUSES.has(status)) setLiveRealtimeJoined(brandId, false);
        tail.onStatus(status);
      },
      onSubscribed: () => {
        setLiveRealtimeJoined(brandId, true);
        return tail.onSubscribed();
      },
    });
    return () => {
      unsubscribe();
      tail.dispose();
      setLiveRealtimeJoined(brandId, false);
    };
  }, [brandId, enabled, queryClient]);
}
