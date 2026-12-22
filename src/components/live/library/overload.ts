// Module overload: many MCP calls of the same kind leave many modules of the same type on a
// person's layer (each Claude conversation places its own; nothing ages them off). Drawn one by
// one they bury what matters. This folds them for DISPLAY only — the stored modules are untouched:
// of the MCP modules of one type, the newest stays on the canvas and the rest are counted under
// it, one click away. A module someone pinned or locked is never folded, and only MCP modules
// fold: what Jaina, a person or Setup placed is always drawn.

import {
  LIVE_ORIGIN_TAGS,
  type LiveModule,
  type LiveOriginTag,
  liveOriginTag,
} from '@continuum/contracts';

export type FoldedModules = {
  /** What the canvas draws, in the order given. */
  visible: LiveModule[];
  /** Per drawn module id, the older MCP modules of its type folded under it (newest first). */
  folded: ReadonlyMap<string, LiveModule[]>;
  /** How many modules were folded away in total. */
  hidden: number;
};

const foldable = (module: LiveModule) =>
  module.origin === 'mcp' && !module.pinned && !module.locked && module.state !== 'removed';

const newestFirst = (a: LiveModule, b: LiveModule) =>
  b.updatedAt.localeCompare(a.updatedAt) || b.seq - a.seq;

/** Folds repeated MCP modules of one type into their newest. */
export function groupRepeatedModules(modules: readonly LiveModule[]): FoldedModules {
  const byType = new Map<string, LiveModule[]>();
  for (const module of modules) {
    if (!foldable(module)) continue;
    const list = byType.get(module.type) ?? [];
    list.push(module);
    byType.set(module.type, list);
  }
  const keep = new Set<string>();
  const folded = new Map<string, LiveModule[]>();
  let hidden = 0;
  for (const list of byType.values()) {
    const [newest, ...older] = [...list].sort(newestFirst);
    if (!newest) continue;
    keep.add(newest.id);
    if (older.length > 0) {
      folded.set(newest.id, older);
      hidden += older.length;
    }
  }
  const visible = modules.filter((module) => !foldable(module) || keep.has(module.id));
  return { visible, folded, hidden };
}

/** How many live modules each origin tag placed, in tag order, zeros left out. */
export function originTally(
  modules: readonly LiveModule[],
): Array<{ tag: LiveOriginTag; count: number }> {
  const counts = new Map<LiveOriginTag, number>();
  for (const module of modules) {
    if (module.state === 'removed') continue;
    const tag = liveOriginTag(module.origin);
    counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return LIVE_ORIGIN_TAGS.flatMap((tag) => {
    const count = counts.get(tag) ?? 0;
    return count > 0 ? [{ tag, count }] : [];
  });
}
