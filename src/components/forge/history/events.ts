'use client';

// History follows forge-store's events (Backend `/forge/events`) instead of asking on a timer: one
// long-poll per open History tab, and each answer refreshes the reads it can have changed.
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { type ForgeEvent, readForgeEvents } from '@/lib/library/templateSources';
import { forgeQueryKeys } from '../queryKeys';
import type { ForgeUpstream } from './fork';
import type { HistoryScope } from './shared';
import { stillPending } from './visual';

/** How long forge-store holds a request open while nothing happens (its cap). */
export const EVENTS_WAIT_S = 25;
/** The pause after each failure in a row, the last one repeating. */
export const EVENTS_BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
// While the events call keeps failing, the views still refresh now and then.
const FALLBACK_AFTER_FAILURES = 3;
const FALLBACK_EVERY_MS = 60_000;

// A ref move can change every region that lists versions or refs; search and blame read the graph.
const REF_READS = [
  'graph',
  'branches',
  'proposals',
  'upstream',
  'merge-base',
  'releases',
  'reflog',
  'stashes',
  'blame',
  'search',
  'protection',
  'comments',
];
const PROPOSAL_READS = ['proposals', 'graph', 'comments'];
const UPSTREAM_READS = ['upstream', 'merge-base', 'graph'];
const PARENT_READS = ['upstream', 'merge-base'];

/**
 * The History reads (forgeQueryKeys.forgeHistory actions) an event can have changed. The web app
 * does not know its template's forge id, so an event is read as this template's unless it is the
 * fork parent's, whose new versions only change the inbox and the upstream compare.
 */
export function affectedReads(event: ForgeEvent, parent: string | null): string[] {
  if (parent && event.template === parent) return PARENT_READS;
  const ref = event.ref ?? '';
  if (ref.startsWith('proposal') || event.kind === 'proposal' || event.kind === 'review') {
    return PROPOSAL_READS;
  }
  if (ref.startsWith('upstream') || event.kind?.startsWith('upstream')) return UPSTREAM_READS;
  return REF_READS;
}

/** Refetches the scope's open reads `events` touched, and any compare still waiting on a still. */
export function refreshForEvents(
  queryClient: QueryClient,
  { brandId, assetId }: HistoryScope,
  events: ForgeEvent[] | 'all',
) {
  const key = (action: string) => forgeQueryKeys.forgeHistory(brandId, assetId, action);
  const parent = queryClient.getQueryData<ForgeUpstream>(key('upstream'))?.parent ?? null;
  const reads = new Set(
    events === 'all' ? REF_READS : events.flatMap((event) => affectedReads(event, parent)),
  );
  for (const action of reads) void queryClient.invalidateQueries({ queryKey: key(action) });
  // forge-store records a still without an event, so each answer is the moment to ask again.
  void queryClient.invalidateQueries(
    {
      queryKey: key('diff'),
      predicate: (query) => stillPending(query.state.data as Parameters<typeof stillPending>[0]),
    },
    { cancelRefetch: false },
  );
}

const pauseFor = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });

/**
 * The events loop until `signal` aborts: start at the newest cursor, then ask from the last one,
 * holding up to EVENTS_WAIT_S. A failure backs off (EVENTS_BACKOFF_MS) and resumes from the same
 * cursor, so no event is lost; after a few in a row the views refresh at most once a minute.
 */
export async function followForgeEvents(
  queryClient: QueryClient,
  scope: HistoryScope,
  signal: AbortSignal,
  pause: (ms: number, signal: AbortSignal) => Promise<void> = pauseFor,
) {
  let cursor: string | null = null;
  let failures = 0;
  let fellBackAt = Date.now();
  while (!signal.aborted) {
    try {
      const page = await readForgeEvents(scope.brandId, {
        since: cursor,
        wait: cursor ? EVENTS_WAIT_S : 0,
        signal,
      });
      if (signal.aborted) return;
      if (cursor) refreshForEvents(queryClient, scope, page.events);
      cursor = page.next;
      failures = 0;
    } catch {
      if (signal.aborted) return;
      failures += 1;
      if (failures >= FALLBACK_AFTER_FAILURES && Date.now() - fellBackAt >= FALLBACK_EVERY_MS) {
        fellBackAt = Date.now();
        refreshForEvents(queryClient, scope, 'all');
      }
      const step = Math.min(failures, EVENTS_BACKOFF_MS.length) - 1;
      await pause(EVENTS_BACKOFF_MS[step] as number, signal);
    }
  }
}

/** Follows the template's events while the History tab is open (`enabled`), stopping when it closes. */
export function useForgeEvents({ brandId, assetId }: HistoryScope, enabled: boolean) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const stop = new AbortController();
    void followForgeEvents(queryClient, { brandId, assetId }, stop.signal);
    return () => stop.abort();
  }, [queryClient, brandId, assetId, enabled]);
}
