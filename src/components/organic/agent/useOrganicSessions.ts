'use client';

import type { AgentSessionListFilters } from '@continuum/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  archiveOrganicSession,
  deleteOrganicSession,
  fetchArchivedOrganicSessions,
  fetchOrganicSessionMessagePage,
  fetchOrganicSessions,
  type OrganicMessagePage,
  type OrganicSession,
  updateOrganicSessionTags,
} from '@/lib/organic/agent-sessions';
import { useOrganicSessionStore } from '@/lib/organic/organic-session-store';

/** The Archived section's list: loaded when a person opens it, not with the page. */
export type ArchivedSessions = {
  sessions: OrganicSession[];
  status: 'idle' | 'loading' | 'ready' | 'failed';
};

const NOTHING_ARCHIVED: ArchivedSessions = { sessions: [], status: 'idle' };

const byRecency = (a: OrganicSession, b: OrganicSession) =>
  (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt);

const withSession = (list: OrganicSession[], session: OrganicSession) =>
  [...list.filter((item) => item.sessionId !== session.sessionId), session].sort(byRecency);

const withoutSession = (list: OrganicSession[], sessionId: string) =>
  list.filter((item) => item.sessionId !== sessionId);

export function useOrganicSessions(
  brandId: string,
  userId: string | null,
  initialSessionId?: string | null,
): {
  sessions: OrganicSession[];
  isLoadingSessions: boolean;
  isLoadingMessages: boolean;
  activeSessionId: string | null;
  /**
   * True while the active id is one this hook MINTED and the server has never seen — the
   * cold-start fallback and every `startNewSession()`. The composer needs an id before the
   * first turn is sent, but fetching history for one that does not exist server-side returns
   * an empty page, and callers that treat an empty page as authoritative wipe the transcript.
   */
  activeSessionIsNew: boolean;
  archived: ArchivedSessions;
  startNewSession: () => string;
  /** Makes a persisted conversation the open one. Whoever renders it fetches its messages. */
  openSession: (id: string) => void;
  selectSession: (id: string) => Promise<OrganicMessagePage>;
  refreshSessions: () => Promise<void>;
  /** Moves the row at once and puts it back if the server refuses. */
  archiveSession: (session: OrganicSession) => Promise<void>;
  restoreSession: (session: OrganicSession) => Promise<void>;
  loadArchived: () => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  searchSessions: (filters: AgentSessionListFilters) => Promise<OrganicSession[]>;
  updateSessionTags: (id: string, tags: string[]) => Promise<string[]>;
} {
  const [sessions, setSessions] = useState<OrganicSession[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSessionIsNew, setActiveSessionIsNew] = useState(false);
  const [archived, setArchived] = useState<ArchivedSessions>(NOTHING_ARCHIVED);
  const messagesTicket = useRef(0);
  const deepLinkSessionIdRef = useRef(initialSessionId ?? null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setArchived(NOTHING_ARCHIVED);

    // Deep link (?sessionId=) wins over "most recent" exactly once, on first load.
    const deepLinkSessionId = deepLinkSessionIdRef.current;
    deepLinkSessionIdRef.current = null;

    // A brand with no conversations still needs an id for the composer, so one is minted —
    // and flagged, because it names nothing on the server.
    const adopt = (persistedSessionId: string | undefined) => {
      const resolved = deepLinkSessionId ?? persistedSessionId;
      setActiveSessionIsNew(!resolved);
      setActiveSessionId(resolved ?? crypto.randomUUID());
      setIsLoadingSessions(false);
    };

    const cached = useOrganicSessionStore.getState().getFreshSessions(brandId);
    if (cached) {
      setSessions(cached);
      adopt(cached[0]?.sessionId);
      return;
    }

    setIsLoadingSessions(true);
    fetchOrganicSessions(brandId).then((fetched) => {
      if (cancelled) return;
      useOrganicSessionStore.getState().setSessions(brandId, fetched);
      setSessions(fetched);
      adopt(fetched[0]?.sessionId);
    });

    return () => {
      cancelled = true;
    };
  }, [brandId, userId]);

  const startNewSession = useCallback((): string => {
    const id = crypto.randomUUID();
    setActiveSessionId(id);
    setActiveSessionIsNew(true);
    return id;
  }, []);

  const openSession = useCallback((sessionId: string) => {
    setActiveSessionId(sessionId);
    setActiveSessionIsNew(false);
    setIsLoadingMessages(true);
  }, []);

  const selectSession = useCallback(
    async (sessionId: string): Promise<OrganicMessagePage> => {
      const ticket = ++messagesTicket.current;
      setActiveSessionId(sessionId);
      // Cleared with the id rather than on resolve: callers switch on this flag in the same
      // render pass, and a flag that lagged the id by one render would make them treat a
      // persisted conversation as brand new and skip restoring it.
      setActiveSessionIsNew(false);
      setIsLoadingMessages(true);
      try {
        return await fetchOrganicSessionMessagePage(sessionId, brandId);
      } finally {
        if (messagesTicket.current === ticket) setIsLoadingMessages(false);
      }
    },
    [brandId],
  );

  const refreshSessions = useCallback(async (): Promise<void> => {
    const fetched = await fetchOrganicSessions(brandId);
    useOrganicSessionStore.getState().setSessions(brandId, fetched);
    setSessions(fetched);
    // Writing in an archived conversation brings it back.
    const active = new Set(fetched.map((session) => session.sessionId));
    setArchived((prev) =>
      prev.sessions.some((session) => active.has(session.sessionId))
        ? { ...prev, sessions: prev.sessions.filter((session) => !active.has(session.sessionId)) }
        : prev,
    );
  }, [brandId]);

  const updateSessions = useCallback(
    (change: (list: OrganicSession[]) => OrganicSession[]) =>
      setSessions((prev) => {
        const next = change(prev);
        useOrganicSessionStore.getState().setSessions(brandId, next);
        return next;
      }),
    [brandId],
  );

  // The caller (panel) owns what is open, so it can leave a conversation it just put away.
  const moveSession = useCallback(
    async (session: OrganicSession, toArchive: boolean): Promise<void> => {
      const move = (intoArchive: boolean) => {
        updateSessions((list) =>
          intoArchive ? withoutSession(list, session.sessionId) : withSession(list, session),
        );
        setArchived((prev) => ({
          ...prev,
          sessions: intoArchive
            ? withSession(prev.sessions, session)
            : withoutSession(prev.sessions, session.sessionId),
        }));
      };
      move(toArchive);
      try {
        await archiveOrganicSession(session.sessionId, brandId, toArchive);
      } catch (error) {
        move(!toArchive);
        throw error;
      }
    },
    [brandId, updateSessions],
  );
  const archiveSession = useCallback(
    (session: OrganicSession) => moveSession(session, true),
    [moveSession],
  );
  const restoreSession = useCallback(
    (session: OrganicSession) => moveSession(session, false),
    [moveSession],
  );

  const loadArchived = useCallback(async (): Promise<void> => {
    setArchived((prev) => ({ ...prev, status: 'loading' }));
    try {
      const sessions = await fetchArchivedOrganicSessions(brandId);
      setArchived({ sessions, status: 'ready' });
    } catch {
      setArchived((prev) => ({ ...prev, status: 'failed' }));
    }
  }, [brandId]);

  const deleteSession = useCallback(
    async (sessionId: string): Promise<void> => {
      await deleteOrganicSession(sessionId, brandId);
      updateSessions((list) => withoutSession(list, sessionId));
      setArchived((prev) => ({ ...prev, sessions: withoutSession(prev.sessions, sessionId) }));
    },
    [brandId, updateSessions],
  );

  // Search results are deliberately NOT written to the session store: the store
  // caches the brand's full list, and seeding it with a filtered page would make
  // the unfiltered sidebar look empty on the next mount.
  const searchSessions = useCallback(
    (filters: AgentSessionListFilters): Promise<OrganicSession[]> =>
      fetchOrganicSessions(brandId, filters),
    [brandId],
  );

  const updateSessionTags = useCallback(
    async (sessionId: string, tags: string[]): Promise<string[]> => {
      const stored = await updateOrganicSessionTags(sessionId, brandId, tags);
      updateSessions((list) =>
        list.map((session) =>
          session.sessionId === sessionId ? { ...session, tags: stored } : session,
        ),
      );
      return stored;
    },
    [brandId, updateSessions],
  );

  return {
    sessions,
    isLoadingSessions,
    isLoadingMessages,
    activeSessionId,
    activeSessionIsNew,
    archived,
    startNewSession,
    openSession,
    selectSession,
    refreshSessions,
    archiveSession,
    restoreSession,
    loadArchived,
    deleteSession,
    searchSessions,
    updateSessionTags,
  };
}
