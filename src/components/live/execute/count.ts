'use client';

// The "Ejecutar" tab's count: what waits for a person's approval — the same total the brief, the
// chat's summary and "Acciones recomendadas" say: the open proposals plus the Executions waiting for
// approval, the same for every role. A role the inbox refuses (403) counts the Executions. It rides
// in bar 1 on every Live page, so it reads once the page is idle, takes only the fields it counts
// and never loads the tab's schemas; the tab body's own reads are a chunk of their own.
// Not deployed (503) or unreadable: no count, the tab stays.

import { LIVE_ACTIONS_HTTP_PATHS, liveExecutionsHttpPath } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import { inboxQueryKeys } from '../inbox/keys';
import { useInboxSync } from '../inbox/sync';
import { executeQueryKeys } from './keys';
import { drawnPlanKindsParam } from './planKinds';

type CountedItem = { status: string; source: string };

function itemsOf(raw: unknown): CountedItem[] {
  if (typeof raw !== 'object' || raw === null) return [];
  const list = (raw as { executions?: unknown }).executions;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item: unknown) => {
    if (typeof item !== 'object' || item === null) return [];
    const { status, source } = item as Record<string, unknown>;
    return typeof status === 'string' && typeof source === 'string' ? [{ status, source }] : [];
  });
}

/** The Executions waiting for approval. */
export function countWaiting(items: readonly CountedItem[]): number {
  return items.filter((item) => item.status === 'pending_approval').length;
}

/** The inbox is not this reader's (their role is refused it): its proposals are no part of the count. */
const inboxRefused = (error: unknown) => error instanceof ApiError && error.status === 403;

/**
 * `sync: false` (the left menu's Ejecutar entry, on every page): reads the stored counts only; the
 * approval queue's sync stays with Live's own pages.
 */
export function useExecuteTabCount(
  brandId: string,
  enabled: boolean,
  { sync = true }: { sync?: boolean } = {},
): number | null {
  const on = enabled && Boolean(brandId);
  const executions = useQuery({
    queryKey: executeQueryKeys.count(brandId),
    queryFn: async () =>
      itemsOf(
        await request<unknown>({
          path: `${liveExecutionsHttpPath('list')}?${new URLSearchParams({
            brandId,
            view: 'active',
            planKinds: drawnPlanKindsParam(),
          })}`,
        }),
      ),
    enabled: on,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  useInboxSync(brandId, on && sync);
  const proposals = useQuery({
    queryKey: inboxQueryKeys.count(brandId),
    queryFn: () =>
      request<{ pending: number }>({
        path: `${LIVE_ACTIONS_HTTP_PATHS.count}?${new URLSearchParams({ brandId })}`,
      }),
    enabled: on,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  if (!executions.data) return null;
  const waiting = countWaiting(executions.data);
  if (inboxRefused(proposals.error)) return waiting;
  // A total that misses half of itself would be a different wrong number: no count instead.
  return proposals.data ? waiting + proposals.data.pending : null;
}
