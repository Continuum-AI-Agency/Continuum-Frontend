// Continuum Live — the whole catalog, aggregated from each lane's file.
//
// Lanes own their file (performance-core: F1, performance-ops: F2, organic: G1, creative and
// account: G2, live: A; V2: money M, creatives-v2 C, competition K, organic-v2 O, knowledge X,
// agency A, and the share helpers client-copy/compare/present S). A `type` must be unique across all of them; live:contract:bench fails
// on a duplicate, an unknown archetype, or a source that names a tool/action that does not exist.

import type { LiveCatalogEntry } from '../catalog';
import type { LiveRetiredNote } from '../http';
import { LIVE_ACCOUNT_CATALOG } from './account';
import { LIVE_ACTIONS_CATALOG } from './actions';
import { LIVE_AGENCY_CATALOG } from './agency';
import { LIVE_BOARD_CATALOG } from './board';
import { LIVE_CALLLIVE_CATALOG } from './calllive';
import { LIVE_COMPETITION_CATALOG } from './competition';
import { LIVE_COMPOSED_CATALOG } from './composed';
import { LIVE_CREATIVE_CATALOG } from './creative';
import { LIVE_CREATIVES_V2_CATALOG } from './creatives-v2';
import { LIVE_GOALS_CATALOG } from './goals';
import { LIVE_KNOWLEDGE_CATALOG } from './knowledge';
import { LIVE_LISTENING_CATALOG } from './listening';
import { LIVE_HOME_CATALOG } from './live';
import { LIVE_MONEY_CATALOG } from './money';
import { LIVE_NETWORK_CATALOG } from './network';
import { LIVE_ORGANIC_CATALOG } from './organic';
import { LIVE_ORGANIC_V2_CATALOG } from './organic-v2';
import { LIVE_PAID_CHANNELS_CATALOG } from './paid-channels';
import { LIVE_PERFORMANCE_CORE_CATALOG } from './performance-core';
import { LIVE_PERFORMANCE_OPS_CATALOG } from './performance-ops';
import { LIVE_PRODUCTION_CATALOG } from './production';
import { LIVE_REMAKE_CATALOG } from './remake';
import { LIVE_TRACKING_CATALOG } from './tracking';
import { LIVE_TRENDS_CATALOG } from './trends';

export { LIVE_ACCOUNT_CATALOG } from './account';
export { LIVE_ACTIONS_CATALOG, LIVE_RECOMMENDED_ACTIONS_TYPE } from './actions';
export { LIVE_AGENCY_CATALOG } from './agency';
export { LIVE_BOARD_CATALOG } from './board';
export { LIVE_CALLLIVE_CATALOG } from './calllive';
export * from './client-copy';
export * from './compare';
export * from './competition';
export { LIVE_CREATIVE_CATALOG } from './creative';
export * from './creatives-v2';
export { LIVE_GOALS_CATALOG } from './goals';
export * from './knowledge';
export { LIVE_LISTENING_CATALOG } from './listening';
export { LIVE_DEFAULT_NOW_TYPES, LIVE_HOME_CATALOG, LIVE_HOME_TILE_TYPES } from './live';
export {
  LIVE_COST_WATCH_TYPE,
  LIVE_MONEY_CATALOG,
  LIVE_MONEY_FLOW_TYPE,
  LIVE_SCENARIO_TYPE,
} from './money';
export { LIVE_NETWORK_CATALOG } from './network';
export { LIVE_ORGANIC_CATALOG } from './organic';
export * from './organic-v2';
export { LIVE_PAID_CHANNELS_CATALOG } from './paid-channels';
export { LIVE_PERFORMANCE_CORE_CATALOG } from './performance-core';
export { LIVE_PERFORMANCE_OPS_CATALOG } from './performance-ops';
export * from './present';
export { LIVE_PRODUCTION_CATALOG } from './production';
export { LIVE_REMAKE_CATALOG } from './remake';
export { LIVE_TRACKING_CATALOG } from './tracking';
export { LIVE_TRENDS_CATALOG } from './trends';

/** Every catalog file by owner key, for benches that check one lane. */
export const LIVE_CATALOG_PARTS = {
  'performance-core': LIVE_PERFORMANCE_CORE_CATALOG,
  'performance-ops': LIVE_PERFORMANCE_OPS_CATALOG,
  organic: LIVE_ORGANIC_CATALOG,
  creative: LIVE_CREATIVE_CATALOG,
  account: LIVE_ACCOUNT_CATALOG,
  live: LIVE_HOME_CATALOG,
  money: LIVE_MONEY_CATALOG,
  'creatives-v2': LIVE_CREATIVES_V2_CATALOG,
  competition: LIVE_COMPETITION_CATALOG,
  'organic-v2': LIVE_ORGANIC_V2_CATALOG,
  knowledge: LIVE_KNOWLEDGE_CATALOG,
  agency: LIVE_AGENCY_CATALOG,
  network: LIVE_NETWORK_CATALOG,
  calllive: LIVE_CALLLIVE_CATALOG,
  listening: LIVE_LISTENING_CATALOG,
  trends: LIVE_TRENDS_CATALOG,
  remake: LIVE_REMAKE_CATALOG,
  board: LIVE_BOARD_CATALOG,
  'paid-channels': LIVE_PAID_CHANNELS_CATALOG,
  production: LIVE_PRODUCTION_CATALOG,
  tracking: LIVE_TRACKING_CATALOG,
  goals: LIVE_GOALS_CATALOG,
  composed: LIVE_COMPOSED_CATALOG,
  actions: LIVE_ACTIONS_CATALOG,
} as const satisfies Record<string, readonly LiveCatalogEntry[]>;
export type LiveCatalogPart = keyof typeof LIVE_CATALOG_PARTS;

/**
 * Types no longer offered (owner decision 2026-12-11, one catalog): copies of another type's
 * figures, or of an Optimizer board card. Each names the offered type that draws its figures now,
 * or null when none does. A module already on a board keeps reading and drawing where it is; a new
 * place of a retired type lands as its replacement, or places nothing and says so
 * (liveRetiredNote). Each line is a decision: change it and the places follow.
 */
export const LIVE_RETIRED_REPLACEMENTS: Readonly<Record<string, string | null>> = {
  // The account's figures from the Optimizer's account frame, each a slice of what «Canales de un
  // vistazo» shows per connected platform (spend, its leading result and that result's cost,
  // against the window before), the one summary of every account (owner, 2026-12-17).
  'paid-result-hero': 'paid-channels-glance',
  'paid-cost-per-result': 'paid-channels-glance',
  'paid-account-kpis': 'paid-channels-glance',
  'paid-period-compare': 'paid-channels-glance',
  'paid-platforms-overview': 'paid-channels-glance',
  'paid-platform-comparison': 'paid-channels-glance',
  'paid-spend-share': 'paid-channels-glance',
  'paid-results-by-kind': 'paid-channels-glance',
  // A count of the Optimizer decisions waiting; «Decisiones» lists them, by money.
  'paid-decisions-waiting': 'paid-decisions-queue',
  // Which ad accounts the Optimizer reads: nothing offered lists them.
  'paid-account-coverage': null,
  // The Optimizer board's cards: each but the last three runs an offered module's own mapper
  // (Backend optimizerBoard.ts `twin`), so that module draws the same figures.
  'opt-result': 'paid-channels-glance',
  'opt-decisions': 'paid-decisions-queue',
  'opt-portfolios': 'paid-portfolio-lanes',
  'opt-google-terms': 'paid-google-wasted-terms',
  'opt-google-quality': 'paid-google-quality',
  'opt-meta-events': 'paid-campaign-results-mix',
  'opt-meta-structure': 'paid-campaign-hierarchy',
  'opt-google-pmax': null,
  'opt-google-signal': null,
};

export const LIVE_RETIRED_TYPES: ReadonlySet<string> = new Set(
  Object.keys(LIVE_RETIRED_REPLACEMENTS),
);

/** Whether a person or an agent may still pick this entry from the catalog. */
export function liveCatalogOffers(entry: Pick<LiveCatalogEntry, 'type'>): boolean {
  return !LIVE_RETIRED_TYPES.has(entry.type);
}

/**
 * What a new place of `type` lands as: `type` itself when it is not retired, the offered type the
 * catalog names for a retired one, or null for a retired type nothing offered replaces.
 */
export function liveOfferedTypeOf(type: string): string | null {
  if (!Object.hasOwn(LIVE_RETIRED_REPLACEMENTS, type)) return type;
  return LIVE_RETIRED_REPLACEMENTS[type] ?? null;
}

/** The note (http.ts liveRetiredNoteSchema) for a place of `type`, or null when `type` is not
 *  retired: one line, English, for agents and logs (a page says it in its own words). */
export function liveRetiredNote(type: string): LiveRetiredNote | null {
  if (!Object.hasOwn(LIVE_RETIRED_REPLACEMENTS, type)) return null;
  const replacedBy = LIVE_RETIRED_REPLACEMENTS[type] ?? null;
  return {
    type,
    replacedBy,
    note: replacedBy
      ? `${type} is retired from the Live catalog; ${replacedBy} was placed instead, with the same figures.`
      : `${type} is retired from the Live catalog and no offered module draws its figures, so nothing was placed.`,
  };
}

export const LIVE_CATALOG: readonly LiveCatalogEntry[] = [
  ...LIVE_HOME_CATALOG,
  ...LIVE_ACTIONS_CATALOG,
  ...LIVE_PERFORMANCE_CORE_CATALOG,
  ...LIVE_PERFORMANCE_OPS_CATALOG,
  ...LIVE_ORGANIC_CATALOG,
  ...LIVE_CREATIVE_CATALOG,
  ...LIVE_ACCOUNT_CATALOG,
  ...LIVE_MONEY_CATALOG,
  ...LIVE_CREATIVES_V2_CATALOG,
  ...LIVE_COMPETITION_CATALOG,
  ...LIVE_ORGANIC_V2_CATALOG,
  ...LIVE_KNOWLEDGE_CATALOG,
  ...LIVE_AGENCY_CATALOG,
  ...LIVE_BOARD_CATALOG,
  ...LIVE_TRENDS_CATALOG,
  ...LIVE_LISTENING_CATALOG,
  ...LIVE_PAID_CHANNELS_CATALOG,
  ...LIVE_PRODUCTION_CATALOG,
  ...LIVE_TRACKING_CATALOG,
  ...LIVE_GOALS_CATALOG,
  ...LIVE_COMPOSED_CATALOG,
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
