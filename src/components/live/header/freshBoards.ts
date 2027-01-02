'use client';

// A board a Claude conversation opened, still new to this person (navigation v2, mockups 08/12):
// its tab is outlined with a dot until they open it here, and the page says so once («Claude abrió
// un tablero»). Claude's boards carry the Backend's name «Claude · <día> · <primer módulo>»
// (App/mcp/shared/liveConversation.ts). One made only by reads leaves after 48 h unless someone
// opens or saves it (App/live/claudeBoards.ts), so an older one is not new. What this device has
// opened and announced is kept in localStorage, per brand: a convenience, nothing depends on it.

import type { LiveCanvas } from '@continuum/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';

const CLAUDE_BOARD = /^Claude · /;
const NEW_FOR_MS = 48 * 60 * 60 * 1000;

/** The Claude boards not opened here yet, newest first. */
export function freshClaudeBoards(
  canvases: readonly Pick<LiveCanvas, 'id' | 'name' | 'createdAt'>[],
  seen: ReadonlySet<string>,
  now: Date,
): string[] {
  return canvases
    .filter((canvas) => {
      if (!CLAUDE_BOARD.test(canvas.name) || seen.has(canvas.id)) return false;
      const age = now.getTime() - Date.parse(canvas.createdAt);
      return Number.isFinite(age) && age < NEW_FOR_MS;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((canvas) => canvas.id);
}

const storageKey = (brandId: string, list: 'seen' | 'announced') =>
  `continuum:live:claude-boards:${list}:${brandId}`;

function readIds(key: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function writeIds(key: string, ids: ReadonlySet<string>): void {
  try {
    // The newest few are enough: a board older than 48 h is never new again.
    window.localStorage.setItem(key, JSON.stringify([...ids].slice(-50)));
  } catch {
    // Storage can be unavailable (private windows); the marks then last as long as the page.
  }
}

/**
 * The new Claude boards among `canvases`, and the ones still to announce. Opening one (`openId`)
 * marks it seen; `announced` records that the page said so.
 */
export function useFreshBoards(
  brandId: string,
  canvases: readonly LiveCanvas[],
  openId: string | null,
): { fresh: ReadonlySet<string>; toAnnounce: string[]; announced: (id: string) => void } {
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  const [told, setTold] = useState<Set<string>>(() => new Set());
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setSeen(readIds(storageKey(brandId, 'seen')));
    setTold(readIds(storageKey(brandId, 'announced')));
    setLoaded(true);
  }, [brandId]);
  useEffect(() => {
    if (!loaded || !openId || seen.has(openId)) return;
    if (!canvases.some((canvas) => canvas.id === openId && CLAUDE_BOARD.test(canvas.name))) return;
    const next = new Set(seen).add(openId);
    setSeen(next);
    writeIds(storageKey(brandId, 'seen'), next);
  }, [brandId, canvases, loaded, openId, seen]);
  const freshIds = useMemo(
    () => (loaded ? freshClaudeBoards(canvases, seen, new Date()) : []),
    [canvases, loaded, seen],
  );
  const fresh = useMemo(() => new Set(freshIds), [freshIds]);
  const toAnnounce = useMemo(
    () => freshIds.filter((id) => id !== openId && !told.has(id)),
    [freshIds, openId, told],
  );
  const announced = useCallback(
    (id: string) => {
      setTold((held) => {
        const next = new Set(held).add(id);
        writeIds(storageKey(brandId, 'announced'), next);
        return next;
      });
    },
    [brandId],
  );
  return { fresh, toAnnounce, announced };
}
