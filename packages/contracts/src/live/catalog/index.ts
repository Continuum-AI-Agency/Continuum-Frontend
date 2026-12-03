// Continuum Live — the whole catalog, aggregated from each lane's file.
//
// Lanes own their file (performance-core: F1, performance-ops: F2, organic: G1, creative and
// account: G2, live: A). A `type` must be unique across all of them; live:contract:bench fails
// on a duplicate, an unknown archetype, or a source that names a tool/action that does not exist.

import type { LiveCatalogEntry } from '../catalog';
import { LIVE_ACCOUNT_CATALOG } from './account';
import { LIVE_CREATIVE_CATALOG } from './creative';
import { LIVE_HOME_CATALOG } from './live';
import { LIVE_ORGANIC_CATALOG } from './organic';
import { LIVE_PERFORMANCE_CORE_CATALOG } from './performance-core';
import { LIVE_PERFORMANCE_OPS_CATALOG } from './performance-ops';

export { LIVE_ACCOUNT_CATALOG } from './account';
export { LIVE_CREATIVE_CATALOG } from './creative';
export { LIVE_DEFAULT_NOW_TYPES, LIVE_HOME_CATALOG, LIVE_HOME_TILE_TYPES } from './live';
export { LIVE_ORGANIC_CATALOG } from './organic';
export { LIVE_PERFORMANCE_CORE_CATALOG } from './performance-core';
export { LIVE_PERFORMANCE_OPS_CATALOG } from './performance-ops';

/** Every catalog file by owner key, for benches that check one lane. */
export const LIVE_CATALOG_PARTS = {
  'performance-core': LIVE_PERFORMANCE_CORE_CATALOG,
  'performance-ops': LIVE_PERFORMANCE_OPS_CATALOG,
  organic: LIVE_ORGANIC_CATALOG,
  creative: LIVE_CREATIVE_CATALOG,
  account: LIVE_ACCOUNT_CATALOG,
  live: LIVE_HOME_CATALOG,
} as const satisfies Record<string, readonly LiveCatalogEntry[]>;
export type LiveCatalogPart = keyof typeof LIVE_CATALOG_PARTS;

export const LIVE_CATALOG: readonly LiveCatalogEntry[] = [
  ...LIVE_HOME_CATALOG,
  ...LIVE_PERFORMANCE_CORE_CATALOG,
  ...LIVE_PERFORMANCE_OPS_CATALOG,
  ...LIVE_ORGANIC_CATALOG,
  ...LIVE_CREATIVE_CATALOG,
  ...LIVE_ACCOUNT_CATALOG,
];

const BY_TYPE: ReadonlyMap<string, LiveCatalogEntry> = new Map(
  LIVE_CATALOG.map((entry) => [entry.type, entry]),
);

export function getLiveCatalogEntry(type: string): LiveCatalogEntry | undefined {
  return BY_TYPE.get(type);
}

/** Entries whose source is this MCP tool (and action, when given) — how a tool call that just
 *  completed finds the module type(s) it can place or transform. */
export function liveCatalogEntriesForTool(tool: string, action?: string): LiveCatalogEntry[] {
  return LIVE_CATALOG.filter(
    (entry) =>
      entry.source.tool === tool &&
      (action === undefined || entry.source.action === undefined || entry.source.action === action),
  );
}
