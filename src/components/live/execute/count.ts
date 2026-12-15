'use client';

// The "Ejecutar" tab's count: the open items the chosen view sees. It rides in bar 1 on every Live
// page, so it reads once the page is idle, takes only the two fields it counts (status, source)
// and never loads the tab's schemas; the tab body's own reads are a chunk of their own.
// Not deployed (503) or unreadable: no count, the tab stays.

import { EXECUTION_ACTIVE_STATUSES, liveExecutionsHttpPath } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import { executeQueryKeys } from './keys';
import type { Audience } from './model';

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

export function countOpen(items: readonly CountedItem[], audience: Audience): number {
  return items.filter(
    (item) =>
      (EXECUTION_ACTIVE_STATUSES as readonly string[]).includes(item.status) &&
      (audience === 'agency' || item.source !== 'optimizer'),
  ).length;
}

export function useExecuteTabCount(
  brandId: string,
  audience: Audience,
  enabled: boolean,
): number | null {
  const read = useQuery({
    queryKey: executeQueryKeys.count(brandId),
    queryFn: async () =>
      itemsOf(
        await request<unknown>({
          path: `${liveExecutionsHttpPath('list')}?${new URLSearchParams({ brandId, view: 'active' })}`,
        }),
      ),
    enabled: enabled && Boolean(brandId),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return read.data ? countOpen(read.data, audience) : null;
}
