import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, waitFor } from '@testing-library/react';
import { renderHook } from '@/i18n/__tests__/render';

type Call = { path: string; method?: string; body?: unknown };
let answer: (call: Call) => Promise<unknown>;
const requestMock = mock((call: Call) => answer(call));
mock.module('@/lib/api/http', () => ({ request: requestMock, http: { request: requestMock } }));
const { useOrganicSessions } = await import('./useOrganicSessions');
const { useOrganicSessionStore } = await import('@/lib/organic/organic-session-store');

const row = (sessionId: string, day: number) => ({
  sessionId,
  brandId: 'brand',
  createdAt: `2026-12-0${day}T00:00:00.000Z`,
  lastMessageAt: `2026-12-0${day}T00:00:00.000Z`,
});

afterAll(() => mock.restore());
beforeEach(() => {
  useOrganicSessionStore.getState().clear();
  answer = async ({ path }) =>
    path.includes('archived=true')
      ? { sessions: [row('old', 1)] }
      : path.includes('/archive')
        ? { sessionId: 'b', archivedAt: null }
        : { sessions: [row('c', 4), row('b', 3), row('a', 2)] };
});

async function mounted() {
  const { result } = renderHook(() => useOrganicSessions('brand', 'user'));
  await waitFor(() => expect(result.current.sessions).toHaveLength(3));
  return {
    hook: () => result.current,
    ids: () => result.current.sessions.map(({ sessionId }) => sessionId),
    away: () => result.current.archived.sessions.map(({ sessionId }) => sessionId),
    b: result.current.sessions[1]!,
  };
}

describe('useOrganicSessions archive', () => {
  it('moves the conversation at once, before the server has answered', async () => {
    const list = await mounted();
    const saved = Promise.withResolvers<unknown>();
    answer = () => saved.promise;
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = list.hook().archiveSession(list.b);
    });
    expect(list.ids()).toEqual(['c', 'a']);
    expect(list.away()).toEqual(['b']);
    await act(async () => {
      saved.resolve({ sessionId: 'b', archivedAt: '2026-12-28T00:00:00.000Z' });
      await done;
    });
    expect(list.ids()).toEqual(['c', 'a']);
  });

  it('puts it back where it was when the server refuses, and says so', async () => {
    const list = await mounted();
    answer = async () => {
      throw new Error('offline');
    };
    await act(async () => {
      await expect(list.hook().archiveSession(list.b)).rejects.toThrow('offline');
    });
    expect(list.ids()).toEqual(['c', 'b', 'a']);
    expect(list.away()).toEqual([]);
  });

  it('restores one to its place in the list', async () => {
    const list = await mounted();
    await act(() => list.hook().archiveSession(list.b));
    await act(() => list.hook().restoreSession(list.b));
    expect(list.ids()).toEqual(['c', 'b', 'a']);
    expect(list.away()).toEqual([]);
  });

  it('loads the archive when asked, and keeps what it had when that fails', async () => {
    const list = await mounted();
    expect(list.hook().archived).toEqual({ sessions: [], status: 'idle' });
    await act(() => list.hook().loadArchived());
    expect(list.away()).toEqual(['old']);
    answer = async () => {
      throw new Error('offline');
    };
    await act(() => list.hook().loadArchived());
    expect(list.hook().archived.status).toBe('failed');
    expect(list.away()).toEqual(['old']);
  });

  it('drops a conversation from the archive once writing in it brought it back', async () => {
    const list = await mounted();
    await act(() => list.hook().archiveSession(list.b));
    await act(() => list.hook().refreshSessions());
    expect(list.ids()).toEqual(['c', 'b', 'a']);
    expect(list.away()).toEqual([]);
  });
});
