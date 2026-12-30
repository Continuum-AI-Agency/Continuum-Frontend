'use client';

// Live — the served read behind a realtime module stub.
//
// The brand's topic carries a module row as a STUB: its ids, owner, sequence, state and layout,
// never its words (migration 20261216170000_live_broadcast_module_stubs.sql). A module's title,
// reason and envelope reach the page only from the Backend's serve step, the same one a board read
// runs (a client gets the base cleaned, every reader fresh media links and their own language). So
// a stub asks for its module here: the ids that land within a short window are read together, one
// request per canvas, and the page's tail folds what the Backend served.

import { type LiveModule, type LiveOpsResponse, liveOpsResponseSchema } from '@continuum/contracts';
import { request } from '@/lib/api/http';
import { withClientView } from './clientView';

/**
 * GET ?brandId=&ids=<module id>,… → LiveOpsResponse: the modules a stub named, served. `:id` is
 * the canvas. Mirrors the Backend's LIVE_SERVED_MODULES_PATH (App/live/routes.ts); a contracts
 * LIVE_HTTP_PATHS entry is the follow-up that makes it one name.
 */
export const LIVE_SERVED_MODULES_PATH = '/api/live/canvases/:id/modules';

/** Most ids one served read asks for (the Backend's LIVE_SERVED_MODULES_MAX). */
export const LIVE_SERVED_MODULES_MAX = 50;

/** How long stubs gather before their read goes out: one Jaina turn's burst is one request. */
export const LIVE_SERVED_GATHER_MS = 120;

/** Reads the named modules of one canvas, as the Backend serves them to this reader. */
export type ServeLiveModules = (
  brandId: string,
  canvasId: string,
  moduleIds: readonly string[],
) => Promise<LiveModule[]>;

export const fetchServedModules: ServeLiveModules = async (brandId, canvasId, moduleIds) => {
  const path = LIVE_SERVED_MODULES_PATH.replace(':id', encodeURIComponent(canvasId));
  const query = `brandId=${encodeURIComponent(brandId)}&ids=${moduleIds.map(encodeURIComponent).join(',')}`;
  const answer = await request<LiveOpsResponse>({
    path: withClientView(`${path}?${query}`, brandId),
    schema: liveOpsResponseSchema,
  });
  return answer.modules;
};

export type ServedModuleReads = {
  /** Asks for one module of one canvas; it goes out with the others that land in the window. */
  request(canvasId: string, moduleId: string): void;
  /** Drops what is waiting and ignores answers still in flight. */
  dispose(): void;
};

/**
 * Gathers stub ids per canvas and reads them in batches. `onServed` gets the ids asked and the
 * modules served (an id missing from the answer is one this reader may not see, or that is gone);
 * `onFailed` gets the canvas whose read failed, so the caller can fall back to reading the board.
 */
export function createServedModuleReads(options: {
  brandId: string;
  serve?: ServeLiveModules;
  gatherMs?: number;
  onServed: (canvasId: string, asked: readonly string[], served: readonly LiveModule[]) => void;
  onFailed: (canvasId: string) => void;
}): ServedModuleReads {
  const serve = options.serve ?? fetchServedModules;
  const gatherMs = options.gatherMs ?? LIVE_SERVED_GATHER_MS;
  let waiting = new Map<string, Set<string>>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const read = (canvasId: string, ids: string[]): void => {
    serve(options.brandId, canvasId, ids).then(
      (served) => {
        if (!disposed) options.onServed(canvasId, ids, served);
      },
      () => {
        if (!disposed) options.onFailed(canvasId);
      },
    );
  };

  const flush = (): void => {
    timer = null;
    const batches = waiting;
    waiting = new Map();
    for (const [canvasId, ids] of batches) {
      const all = [...ids];
      for (let start = 0; start < all.length; start += LIVE_SERVED_MODULES_MAX) {
        read(canvasId, all.slice(start, start + LIVE_SERVED_MODULES_MAX));
      }
    }
  };

  return {
    request(canvasId, moduleId) {
      if (disposed) return;
      const ids = waiting.get(canvasId) ?? new Set<string>();
      ids.add(moduleId);
      waiting.set(canvasId, ids);
      timer ??= setTimeout(flush, gatherMs);
    },
    dispose() {
      disposed = true;
      if (timer) clearTimeout(timer);
      timer = null;
      waiting = new Map();
    },
  };
}
