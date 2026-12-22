// Live — a board read the server started, handed to the browser as a promise (speed lever 4).
//
// The page no longer waits for the Backend's board read before it sends the Live shell: it starts
// the read, streams the shell at once and passes the read's promise down (React streams it to the
// client and resolves it there). The canvas query's first fetch then awaits that promise instead of
// sending a request of its own after hydration, so the read starts with the request, not after the
// JavaScript loads, and the Backend is asked once. Each primed read is taken once: the next fetch
// (a refetch, a realtime catch-up) reads the Backend itself.
//
// Browser-only state. On the server a module map would be shared between requests, so priming is
// a no-op there.

import type { LiveCanvasesResponse, LiveNowResponse } from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';

/** What the server's board read settled on (now.server.ts). */
export type LiveServerRead<T = LiveNowResponse> =
  | { kind: 'ready'; now: T }
  | { kind: 'not_enabled' }
  | { kind: 'not_deployed' }
  /** The read did not settle (timeout, 5xx, drifted shape): the client reads the board itself. */
  | { kind: 'deferred'; reason: string };

/** A primed read of the brand's Now board, or of its saved-canvas list. */
export type LiveServerReads = {
  now?: PromiseLike<LiveServerRead<LiveNowResponse>> | null;
  canvases?: PromiseLike<LiveServerRead<LiveCanvasesResponse>> | null;
};

type Slot = keyof LiveServerReads;

const primed = new Map<string, PromiseLike<LiveServerRead<unknown>>>();
const seen = new WeakSet<object>();
const slotKey = (brandId: string, slot: Slot) => `${brandId}\n${slot}`;

/**
 * Holds the server's reads for the brand until the first fetch of each takes it. A promise already
 * primed once (a re-render, Strict Mode's second pass) is never primed again after it was taken.
 */
export function primeLiveServerReads(brandId: string, reads: LiveServerReads): void {
  if (typeof window === 'undefined') return;
  for (const slot of ['now', 'canvases'] as const) {
    const read = reads[slot];
    if (!read || seen.has(read)) continue;
    seen.add(read);
    primed.set(slotKey(brandId, slot), read as PromiseLike<LiveServerRead<unknown>>);
  }
}

/** Takes the primed read (once), or null when none is held. */
export function takeLiveServerRead<T>(
  brandId: string,
  slot: Slot,
): PromiseLike<LiveServerRead<T>> | null {
  const key = slotKey(brandId, slot);
  const read = primed.get(key);
  if (!read) return null;
  primed.delete(key);
  return read as PromiseLike<LiveServerRead<T>>;
}

/**
 * The board a primed read answered, or null when the client must read it itself (nothing primed,
 * or the server's read did not settle). A refusal throws the same error the Backend's own answer
 * would, so the page's refusal handling (useRefreshOnLiveRefusal) runs unchanged.
 */
export async function answerFromServerRead<T>(
  read: PromiseLike<LiveServerRead<T>> | null,
): Promise<T | null> {
  if (!read) return null;
  let settled: LiveServerRead<T>;
  try {
    settled = await read;
  } catch {
    return null;
  }
  if (settled.kind === 'ready') return settled.now;
  if (settled.kind === 'not_enabled') {
    throw new ApiError('live_not_enabled', 403, 'live_not_enabled', { error: 'live_not_enabled' });
  }
  if (settled.kind === 'not_deployed') throw new ApiError('Not Found', 404);
  return null;
}

/** Forgets every primed read (tests). */
export function resetLiveServerReads(): void {
  primed.clear();
}
