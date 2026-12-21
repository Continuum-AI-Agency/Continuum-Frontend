// The inbox's React Query keys, on their own so the header's tab count shares the cache without
// loading the Live contracts with every page.

import type { LiveActionsView } from '@continuum/contracts';

export const inboxQueryKeys = {
  all: (brandId: string) => ['live', 'inbox', brandId] as const,
  list: (brandId: string, view: LiveActionsView) => ['live', 'inbox', brandId, view] as const,
  count: (brandId: string) => ['live', 'inbox', brandId, 'count'] as const,
  /** Not under `all`: a broadcast re-reads the stored queue, it never asks for another sync. */
  sync: (brandId: string) => ['live', 'inbox-sync', brandId] as const,
};
