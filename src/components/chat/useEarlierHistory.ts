'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// Paging backwards through a transcript is the same problem on every surface: hold the cursor for
// the next older page, fetch it once at a time, splice it in above what is already loaded, and stop
// when the cursor runs out. Only "how to apply a page" differs, so that is the one thing injected.
//
// A page belongs to the conversation it was asked for. The reader can switch conversations (or
// the surface its brand or account) while a page is in flight; that page, and the cursor it
// carries, must never land in the conversation now on screen. Every request takes a ticket, and a
// scope change or a re-seeded cursor voids every ticket issued before it.

export type EarlierPage<TItem> = {
  items: TItem[];
  nextCursor: string | null;
};

type UseEarlierHistoryParams<TItem> = {
  // Returns null when the surface cannot fetch right now (no session, no brand).
  fetchPage: (cursor: string) => Promise<EarlierPage<TItem> | null>;
  applyPage: (items: TItem[]) => void;
  /**
   * The conversation the pages belong to (a session id, or brand + account + session). A change
   * drops the cursor and discards any page still in flight for the previous scope.
   */
  scopeKey?: string | null;
};

export type EarlierHistory = {
  hasEarlier: boolean;
  isLoadingEarlier: boolean;
  loadEarlier: () => Promise<void>;
  /** Seed from the first page's cursor, and reset to null when switching sessions. */
  setEarlierCursor: (cursor: string | null) => void;
};

export function useEarlierHistory<TItem>({
  fetchPage,
  applyPage,
  scopeKey = null,
}: UseEarlierHistoryParams<TItem>): EarlierHistory {
  const [earlierCursor, setCursorState] = useState<string | null>(null);
  const [isLoadingEarlier, setIsLoadingEarlier] = useState(false);
  // Bumped whenever what is on screen stops being what an in-flight page was fetched for.
  const generationRef = useRef(0);
  // State lags a render behind; two sentinel fires in one tick must still fetch once.
  const inFlightRef = useRef(false);

  // A surface seeds the new conversation's cursor in the same render that switches to it; that
  // seed must survive the scope change it arrived with.
  const seededThisCommitRef = useRef(false);

  const reseed = useCallback((cursor: string | null) => {
    generationRef.current += 1;
    inFlightRef.current = false;
    setIsLoadingEarlier(false);
    setCursorState(cursor);
  }, []);

  const setEarlierCursor = useCallback(
    (cursor: string | null) => {
      seededThisCommitRef.current = true;
      reseed(cursor);
    },
    [reseed],
  );

  // The scope on screen now, read when a page answers.
  const liveScopeRef = useRef(scopeKey);
  liveScopeRef.current = scopeKey;

  const committedScopeRef = useRef(scopeKey);
  useEffect(() => {
    if (committedScopeRef.current === scopeKey) return;
    committedScopeRef.current = scopeKey;
    // A switch with no seed of its own: the old cursor names the old conversation.
    if (!seededThisCommitRef.current) reseed(null);
  }, [scopeKey, reseed]);
  useEffect(() => {
    seededThisCommitRef.current = false;
  });

  const loadEarlier = useCallback(async () => {
    if (!earlierCursor || inFlightRef.current) return;

    const ticket = generationRef.current;
    const scopeAtStart = liveScopeRef.current;
    const current = () =>
      generationRef.current === ticket && liveScopeRef.current === scopeAtStart;
    inFlightRef.current = true;
    setIsLoadingEarlier(true);
    try {
      const page = await fetchPage(earlierCursor);
      if (!page || !current()) return;
      applyPage(page.items);
      setCursorState(page.nextCursor);
    } catch {
      // A failed page must not leave the sentinel armed on a cursor that keeps throwing.
      if (current()) setCursorState(null);
    } finally {
      if (current()) {
        inFlightRef.current = false;
        setIsLoadingEarlier(false);
      }
    }
  }, [applyPage, earlierCursor, fetchPage]);

  return {
    hasEarlier: Boolean(earlierCursor),
    isLoadingEarlier,
    loadEarlier,
    setEarlierCursor,
  };
}

/**
 * Splices an older page above what is already loaded, dropping anything already present. An
 * overlapping re-fetch is normal (a turn can land while a page is in flight) and must not duplicate
 * a message.
 */
export function prependUnseen<TItem extends { id: string }>(
  current: readonly TItem[],
  older: readonly TItem[],
): TItem[] {
  if (older.length === 0) return current as TItem[];
  const known = new Set(current.map((item) => item.id));
  const fresh = older.filter((item) => !known.has(item.id));
  return fresh.length > 0 ? [...fresh, ...current] : (current as TItem[]);
}
