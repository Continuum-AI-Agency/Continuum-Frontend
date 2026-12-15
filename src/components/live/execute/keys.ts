// Ejecutar's React Query keys: every read sits under ['live', 'execute', brandId], so one
// invalidation after a write refreshes the views, the detail and the tab's count together.

import type { ExecutionListView } from '@continuum/contracts';

export const executeQueryKeys = {
  all: (brandId: string) => ['live', 'execute', brandId] as const,
  list: (brandId: string, view: ExecutionListView) => ['live', 'execute', brandId, view] as const,
  one: (brandId: string, id: string) => ['live', 'execute', brandId, 'one', id] as const,
  count: (brandId: string) => ['live', 'execute', brandId, 'count'] as const,
};
