import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, waitFor } from '@testing-library/react';
import * as React from 'react';
import type {
  OrganicCalendarDay,
  OrganicCalendarDraft,
} from '@/components/organic/primitives/types';
import { renderHook } from '@/i18n/__tests__/render';

// PP-L2-planner-draft-autosave-fires-from-approvals: hydrating the planner used to
// PATCH every manual draft straight back to organic_calendar_drafts because the
// "last synced" signature started empty and the hydrated grid never matched it.
// The write then outlived the planner (same browser context) and surfaced on
// /scale/approvals as a write nobody asked for.

const requestMock = mock(async (_args?: unknown) => ({ drafts: [] as unknown[] }));
// Bun keeps a module mock for the rest of the process, so a file run after this one imports
// this module, not the real one. Mirror the module's whole surface (`request` AND the `http`
// object) so such a file gets a working shape instead of `http` undefined.
mock.module('@/lib/api/http', () => ({ request: requestMock, http: { request: requestMock } }));

// The drafts list loads same-origin through fetch (GET /api/organic/calendar/drafts). Every
// list load is routed through requestMock with the same `{ path }` it always had, so the tests
// below drive the list as before; `nextDraftsResponses` answers a load with a raw Response
// (a 502 from the proxy, a 401) or a thrown network error.
const draftsPaths: string[] = [];
const nextDraftsResponses: Array<() => Promise<Response>> = [];
const answerDraftsThroughRequestMock = requestMock as unknown as (args: {
  path: string;
}) => Promise<unknown>;
const realFetch = globalThis.fetch;
const draftsFetch = async (input: RequestInfo | URL): Promise<Response> => {
  const path = String(input);
  if (!path.startsWith('/api/organic/calendar/drafts')) {
    throw new Error(`unexpected fetch in a planner hook test: ${path}`);
  }
  draftsPaths.push(path);
  const override = nextDraftsResponses.shift();
  if (override) return override();
  return Response.json(await answerDraftsThroughRequestMock({ path }));
};
beforeAll(() => {
  globalThis.fetch = draftsFetch as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});
const refreshSession = mock(async () => ({
  data: { session: { access_token: 'fresh' } as unknown },
  error: null as unknown,
}));

const updateCalls: unknown[] = [];
const upsertCalls: unknown[] = [];
const upsertOptions: unknown[] = [];
// Flip to make the next inserts fail the way a dropped connection or an RLS refusal does.
let upsertFails = false;
const updateChain = {
  update: (payload: unknown) => {
    updateCalls.push(payload);
    return { eq: () => ({ eq: async () => ({ error: null }) }) };
  },
  upsert: (payload: unknown, options: unknown) => {
    upsertOptions.push(options);
    upsertCalls.push(payload);
    return {
      select: () => ({
        maybeSingle: async () =>
          upsertFails
            ? { data: null, error: { message: 'network' } }
            : { data: { id: 'be-new' }, error: null },
      }),
    };
  },
  delete: () => {
    throw new Error('the planner never hard-deletes a draft row');
  },
};
mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'user-1' } } } }),
      refreshSession,
    },
    schema: () => ({ from: () => updateChain }),
  }),
}));

const { useCalendarDraftPersistence } = await import('./useCalendarDraftPersistence');
const { useCalendarStore } = await import('@/lib/organic/store');
const { withGroupAfterRemoval } = await import('./useFanOutDraft');

const BRAND = 'brand-1';
const DAY = '2026-10-14';

function manualRow(id: string, title: string) {
  return {
    id,
    status: 'draft',
    scheduled_date: `${DAY}T16:00:00Z`,
    platform_account_id: 'ig-1',
    client_key: `ck-${id}`,
    updated_at: '2026-10-10T10:00:00Z',
    slot_data: {
      draftSnapshot: { id, origin: 'manual', title, platforms: ['instagram'] },
    },
  };
}

const onDraftsTrashed = mock((_backendIds: string[]) => {});

function useHarness(brandId: string = BRAND) {
  const [calendarDays, setCalendarDays] = React.useState<OrganicCalendarDay[]>([]);
  const updateDraftById = React.useCallback(
    (draftId: string, updater: (draft: OrganicCalendarDraft) => OrganicCalendarDraft) => {
      setCalendarDays((days) =>
        days.map((day) => ({
          ...day,
          slots: day.slots.map((slot) => (slot.id === draftId ? updater(slot) : slot)),
        })),
      );
    },
    [],
  );
  const appendDraft = React.useCallback((dayId: string, draft: OrganicCalendarDraft) => {
    setCalendarDays((days) =>
      days.map((day) => (day.id === dayId ? { ...day, slots: [...day.slots, draft] } : day)),
    );
  }, []);
  const persistence = useCalendarDraftPersistence({
    brandProfileId: brandId,
    calendarDays,
    setCalendarDays,
    updateDraftById,
    onDraftsTrashed,
  });
  return { ...persistence, calendarDays, updateDraftById, appendDraft };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 900));

beforeEach(() => {
  updateCalls.length = 0;
  upsertCalls.length = 0;
  upsertOptions.length = 0;
  upsertFails = false;
  useCalendarStore.getState().setSaveFailedDraftIds([]);
  requestMock.mockReset();
  draftsPaths.length = 0;
  nextDraftsResponses.length = 0;
  refreshSession.mockClear();
  onDraftsTrashed.mockClear();
  useCalendarStore.setState({ pendingServerDeletes: [] });
});

afterEach(() => {
  cleanup();
});

describe('useCalendarDraftPersistence autosave', () => {
  it('hydrating persisted manual drafts writes nothing back', async () => {
    requestMock.mockResolvedValue({
      drafts: [manualRow('be-1', 'Hello'), manualRow('be-2', 'World')],
    });
    const { result } = renderHook(useHarness);

    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    await waitFor(() =>
      expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(2),
    );
    await act(settle);

    expect(updateCalls).toEqual([]);
    expect(upsertCalls).toEqual([]);
  });

  it('discards a schedule fetched before cancellation even during the refetch debounce', async () => {
    requestMock.mockResolvedValue({
      drafts: [{ ...manualRow('be-1', 'Saved'), scheduled_date: null }],
    });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    let resolveRead: (v: unknown) => void = () => {};
    requestMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRead = resolve;
        }) as never,
    );
    await act(async () => {
      const read = result.current.refetch();
      useCalendarStore.getState().requestCalendarRefetch();
      resolveRead({ drafts: [{ ...manualRow('be-1', 'Saved'), status: 'scheduled' }] });
      await read;
    });
    expect(result.current.calendarDays.flatMap((day) => day.slots)[0]).toMatchObject({
      status: 'draft',
      needsScheduleTime: true,
    });
  });
  it('a refetch asked for while one is in flight waits for it, then loads once more', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    const loadsBefore = draftsPaths.length;

    let answerFirst: (value: unknown) => void = () => {};
    requestMock
      .mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)) as never)
      .mockImplementationOnce(
        async () => ({ drafts: [manualRow('be-1', 'Hello'), manualRow('be-2', 'World')] }) as never,
      );
    let first: Promise<void> = Promise.resolve();
    let second: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.refetch();
      second = result.current.refetch();
    });
    // The second ask has not started a request of its own.
    await waitFor(() => expect(draftsPaths.length).toBe(loadsBefore + 1));
    await act(async () => {
      answerFirst({ drafts: [manualRow('be-1', 'Hello')] });
      await first;
      await second;
    });

    expect(draftsPaths.length).toBe(loadsBefore + 2);
    // The queued load started after the first answered, so the newest answer is the grid.
    expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(2);
  });

  it('keeps a new manual post local until edited and drops only untouched dismissed cards', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(() => {
      const days = useCalendarStore((state) => state.days);
      const { setDays, updateDraft } = useCalendarStore.getState();
      return useCalendarDraftPersistence({
        brandProfileId: BRAND,
        calendarDays: days,
        setCalendarDays: setDays,
        updateDraftById: updateDraft,
      });
    });
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    const { addDraft, setSelectedDraftId, updateDraft } = useCalendarStore.getState();
    const slots = () => useCalendarStore.getState().days.flatMap((day) => day.slots);
    const open = (id: string) =>
      act(() => {
        addDraft(DAY, {
          ...slots()[0],
          id,
          clientKey: id,
          backendDraftId: undefined,
          groupMembers: undefined,
          title: 'New Instagram post',
          captionPreview: '',
          untouchedQuickDraft: true,
        });
        setSelectedDraftId(id);
      });

    open('abandoned');
    await act(settle);
    expect(upsertCalls).toHaveLength(0);
    open('edited');
    expect(slots().map((draft) => draft.title)).toEqual(['Hello', 'New Instagram post']);
    act(() => {
      useCalendarStore.getState().markDraftEditPending('edited', ['caption']);
      setSelectedDraftId(null);
    });
    expect(slots().some((slot) => slot.id === 'edited')).toBe(true);
    act(() => {
      useCalendarStore.getState().clearDraftEditPending('edited', ['caption']);
      updateDraft('edited', (draft) => ({ ...draft, captionPreview: 'Keep this' }));
    });
    await act(settle);
    expect(upsertCalls).toHaveLength(1);
    expect(upsertCalls[0]).toMatchObject({
      client_key: 'edited',
      slot_data: { caption: 'Keep this' },
    });
    expect(useCalendarStore.getState().pendingServerDeletes).toEqual([]);
  });

  it('never saves a blank quick post whose untouched mark an incidental update cleared', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(() => {
      const days = useCalendarStore((state) => state.days);
      const { setDays, updateDraft } = useCalendarStore.getState();
      return useCalendarDraftPersistence({
        brandProfileId: BRAND,
        calendarDays: days,
        setCalendarDays: setDays,
        updateDraftById: updateDraft,
      });
    });
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    const { addDraft, setSelectedDraftId, updateDraft } = useCalendarStore.getState();
    const slots = () => useCalendarStore.getState().days.flatMap((day) => day.slots);
    const open = (id: string) =>
      act(() => {
        addDraft(DAY, {
          ...slots()[0],
          id,
          clientKey: id,
          backendDraftId: undefined,
          groupMembers: undefined,
          title: 'Nueva publicación para Instagram',
          summary: '',
          captionPreview: '',
          mediaCount: 0,
          untouchedQuickDraft: true,
        });
        setSelectedDraftId(id);
      });

    open('ghost');
    // An editor flushing an empty field on blur is an update: it drops the untouched mark.
    act(() => updateDraft('ghost', (draft) => ({ ...draft, captionPreview: '' })));
    expect(slots().find((draft) => draft.id === 'ghost')?.untouchedQuickDraft).toBeUndefined();
    await act(settle);
    expect(upsertCalls).toHaveLength(0);
    act(() => setSelectedDraftId(null));
    expect(slots().some((draft) => draft.id === 'ghost')).toBe(false);

    // Keeping it on purpose makes it an explicit idea for that day, which is saved.
    open('idea');
    act(() =>
      updateDraft('idea', (draft) => ({
        ...draft,
        untouchedQuickDraft: undefined,
        status: 'placeholder',
        title: 'Idea de contenido',
      })),
    );
    await act(settle);
    expect(upsertCalls).toHaveLength(1);
    expect(upsertCalls[0]).toMatchObject({ client_key: 'idea', status: 'placeholder' });
  });

  it('a never-persisted manual draft is upserted once and only once', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    await waitFor(() =>
      expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(1),
    );
    await act(settle);

    const day = result.current.calendarDays.find((d) => d.id === DAY) as OrganicCalendarDay;
    act(() => {
      const local = {
        ...day.slots[0],
        id: 'local-1',
        clientKey: 'ck-local-1',
        backendDraftId: undefined,
        title: 'Fresh',
      } as OrganicCalendarDraft;
      result.current.appendDraft(day.id, local);
    });
    await act(settle);

    expect(upsertCalls).toHaveLength(1);
    expect(updateCalls).toEqual([]);
    expect(upsertOptions[0]).toEqual({ onConflict: 'brand_id,client_key', ignoreDuplicates: true });
  });

  it('a draft whose insert failed is marked failed-to-save, and Recreate saves it for real', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    await waitFor(() =>
      expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(1),
    );
    await act(settle);

    upsertFails = true;
    const day = result.current.calendarDays.find((d) => d.id === DAY) as OrganicCalendarDay;
    act(() => {
      result.current.appendDraft(day.id, {
        ...day.slots[0],
        id: 'local-ghost',
        clientKey: 'ck-local-ghost',
        backendDraftId: undefined,
        title: 'Ghost',
      } as OrganicCalendarDraft);
    });
    await act(settle);

    // The ghost is never silent: the card can say "This post failed to save".
    expect(upsertCalls).toHaveLength(1);
    expect(useCalendarStore.getState().saveFailedDraftIds).toEqual(['local-ghost']);

    upsertFails = false;
    act(() => useCalendarStore.getState().retryDraftSaves());
    await act(settle);

    // The retry writes the same logical draft (same client_key), so it upserts one row.
    expect(upsertCalls).toHaveLength(2);
    expect((upsertCalls[1] as { client_key: string }).client_key).toBe(
      (upsertCalls[0] as { client_key: string }).client_key,
    );
    expect(useCalendarStore.getState().saveFailedDraftIds).toEqual([]);
  });

  it('a stale local copy cannot re-arm a cancelled post through autosave', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    await waitFor(() =>
      expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(1),
    );
    await act(settle);

    const day = result.current.calendarDays.find((d) => d.id === DAY) as OrganicCalendarDay;
    act(() => {
      result.current.appendDraft(day.id, {
        ...day.slots[0],
        id: 'local-past',
        clientKey: 'ck-local-past',
        backendDraftId: undefined,
        title: 'Past post',
        status: 'scheduled',
        timeLabel: '9:00 AM',
      } as OrganicCalendarDraft);
    });
    await act(settle);

    expect(upsertCalls).toHaveLength(1);
    expect(upsertCalls[0]).toMatchObject({
      status: 'draft',
      slot_data: { draftSnapshot: { status: 'draft' } },
    });
    expect(upsertOptions[0]).toEqual({ onConflict: 'brand_id,client_key', ignoreDuplicates: true });
  });

  // group/remove on the card's own row promotes another member and gives it the card's key.
  // Until the refetch maps the rows again, the card must still name a row, or the insert-only
  // autosave would write it: under the card's key it overwrites the promoted row, under the
  // promoted row's OLD key it mints a duplicate post.
  it('after the card row is removed, no autosave fires before or after the refetch', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    await waitFor(() =>
      expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(1),
    );
    await act(settle);
    const cardId = result.current.calendarDays.flatMap((d) => d.slots)[0]?.id as string;

    act(() => {
      result.current.updateDraftById(cardId, (card) =>
        withGroupAfterRemoval(
          {
            ...card,
            platforms: ['instagram', 'linkedin'],
            groupMembers: [
              { backendDraftId: 'be-1', platform: 'instagram', status: 'draft', accountId: 'ig-1' },
              {
                backendDraftId: 'be-2',
                platform: 'linkedin',
                status: 'draft',
                clientKey: 'ck-be-1::linkedin',
                accountId: 'li-1',
                draft: {
                  ...card,
                  id: 'ck-be-1::linkedin',
                  clientKey: 'ck-be-1::linkedin',
                  backendDraftId: 'be-2',
                  platforms: ['linkedin'],
                  groupMembers: undefined,
                },
              },
            ],
          },
          {
            groupId: 'group-1',
            sourceId: 'be-2',
            format: 'POST',
            status: 'draft',
            verdicts: [],
            members: [
              {
                id: 'be-2',
                platform: 'linkedin',
                status: 'draft',
                accountId: 'li-1',
                account: null,
                caption: 'LinkedIn words',
                scheduledDate: null,
                updatedAt: 'T2',
                platformPostId: null,
                isSource: true,
              },
            ],
          },
        ),
      );
    });
    await act(settle);
    expect(upsertCalls).toEqual([]);

    requestMock.mockResolvedValue({
      drafts: [{ ...manualRow('be-2', 'LinkedIn words'), client_key: 'ck-be-1' }],
    });
    await act(() => result.current.refetch());
    await act(settle);
    expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(1);
    expect(upsertCalls).toEqual([]);
    expect(updateCalls).toEqual([]);
  });

  // Pink Elephant 2026-10-14: a caption pasted into a brand-new manual post landed in
  // slot_data only, the field editor skipped its PATCH for want of a row, and approve
  // refused both fan-out members as caption_missing while the planner showed the caption.
  it('a caption typed before the row existed reaches the field-edit route', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    await waitFor(() =>
      expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(1),
    );
    await act(settle);

    const day = result.current.calendarDays.find((d) => d.id === DAY) as OrganicCalendarDay;
    act(() => {
      result.current.appendDraft(day.id, {
        ...day.slots[0],
        id: 'local-1',
        clientKey: 'ck-local-1',
        backendDraftId: undefined,
        captionPreview: 'La resiliencia operativa no se aprende en un aula',
      } as OrganicCalendarDraft);
    });
    await act(settle);

    const fieldPatches = requestMock.mock.calls
      .map(([args]) => args as unknown as { path: string; method?: string; body?: unknown })
      .filter((args) => args.path.endsWith('/fields'));
    expect(upsertCalls).toHaveLength(1);
    expect(fieldPatches).toHaveLength(1);
    expect(fieldPatches[0].path).toBe('/api/organic/calendar/drafts/be-new/fields');
    expect(fieldPatches[0].method).toBe('PATCH');
    expect(fieldPatches[0].body).toMatchObject({
      caption: 'La resiliencia operativa no se aprende en un aula',
    });
  });
});

describe('useCalendarDraftPersistence deletes', () => {
  type RequestArgs = { path: string; method?: string; body?: unknown };
  const trashCalls: RequestArgs[] = [];

  function routeRequests(trashAnswer: { trashed: string[]; refused: unknown[] }) {
    trashCalls.length = 0;
    requestMock.mockImplementation((async (args: RequestArgs) => {
      if (args.path === '/api/organic/agent/drafts/trash') {
        trashCalls.push(args);
        return { ...trashAnswer, retentionDays: 30 };
      }
      return { drafts: [manualRow('be-1', 'Hello')] };
    }) as unknown as typeof requestMock);
  }

  it('a confirmed delete moves the rows to Trash through the Backend and offers Undo', async () => {
    routeRequests({ trashed: ['be-1'], refused: [] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      useCalendarStore.setState({ pendingServerDeletes: ['be-1'] });
    });

    await waitFor(() => expect(trashCalls).toHaveLength(1));
    expect(trashCalls[0]).toMatchObject({
      method: 'POST',
      body: { brandId: BRAND, draftIds: ['be-1'] },
    });
    await waitFor(() => expect(onDraftsTrashed).toHaveBeenCalledWith(['be-1']));
    await waitFor(() => expect(useCalendarStore.getState().pendingServerDeletes).toEqual([]));
  });

  it('a row the server refused (published since) comes back through a refetch', async () => {
    routeRequests({ trashed: [], refused: [{ id: 'be-1', reason: 'published' }] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    const fetchesBefore = requestMock.mock.calls.length;

    act(() => {
      useCalendarStore.setState({ pendingServerDeletes: ['be-1'] });
    });

    await waitFor(() => expect(trashCalls).toHaveLength(1));
    await waitFor(() =>
      expect(requestMock.mock.calls.length).toBeGreaterThanOrEqual(fetchesBefore + 2),
    );
    expect(onDraftsTrashed).not.toHaveBeenCalled();
    await waitFor(() => expect(useCalendarStore.getState().pendingServerDeletes).toEqual([]));
  });
});

describe('useCalendarDraftPersistence drafts load', () => {
  const warnings: unknown[][] = [];
  const realWarn = console.warn;
  beforeEach(() => {
    warnings.length = 0;
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
  });
  afterEach(() => {
    console.warn = realWarn;
  });

  const proxyBadGateway = () =>
    Response.json(
      { error: 'The drafts service could not be reached.', reason: 'upstream-unreachable' },
      { status: 502 },
    );

  it('loads the list from the app origin, not the API host', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(draftsPaths[0]).toBe(`/api/organic/calendar/drafts?brandId=${BRAND}`);
    expect(result.current.draftsLoadError).toBeNull();
  });

  it('a failed first load sets the typed error and still finishes hydrating', async () => {
    nextDraftsResponses.push(async () => proxyBadGateway());
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.draftsLoadError).toEqual({
      kind: 'http',
      status: 502,
      reason: 'upstream-unreachable',
    });
  });

  it('a network failure says so, and the log line carries no token, brand or user', async () => {
    nextDraftsResponses.push(async () => {
      throw new TypeError('Failed to fetch');
    });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.draftsLoadError).toEqual({ kind: 'network', status: null, reason: null });

    const line = warnings.find((args) => args[0] === '[planner] drafts load failed');
    expect(line?.[1]).toMatchObject({ status: null, networkFailure: true, kind: 'network' });
    expect(line?.[1]).toHaveProperty('build');
    const logged = JSON.stringify(warnings);
    expect(logged).not.toContain(BRAND);
    expect(logged).not.toContain('user-1');
  });

  it('a failed reload keeps the drafts already on screen, and Retry clears the error', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    await waitFor(() =>
      expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(1),
    );

    nextDraftsResponses.push(async () => proxyBadGateway());
    await act(async () => {
      await result.current.refetch().catch(() => undefined);
    });
    expect(result.current.draftsLoadError?.status).toBe(502);
    expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(1);

    requestMock.mockResolvedValue({
      drafts: [manualRow('be-1', 'Hello'), manualRow('be-2', 'World')],
    });
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.draftsLoadError).toBeNull();
    expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(2);
  });

  it('a 401 refreshes the session once and loads again', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    nextDraftsResponses.push(async () => Response.json({ error: 'Unauthorized' }, { status: 401 }));
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(draftsPaths).toHaveLength(2);
    expect(result.current.draftsLoadError).toBeNull();
    expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(1);
  });

  it('a second 401 after the refresh is the error, not an endless loop', async () => {
    const unauthorized = async () => Response.json({ error: 'Unauthorized' }, { status: 401 });
    nextDraftsResponses.push(unauthorized, unauthorized);
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(draftsPaths).toHaveLength(2);
    expect(result.current.draftsLoadError).toMatchObject({ kind: 'http', status: 401 });
  });

  it('a burst of ten reload asks costs at most two full-list loads', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    const loadsBefore = draftsPaths.length;

    let answer: (value: unknown) => void = () => {};
    requestMock.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)) as never);
    const asks: Promise<void>[] = [];
    act(() => {
      for (let i = 0; i < 10; i += 1) asks.push(result.current.refetch());
    });
    await act(async () => {
      answer({ drafts: [manualRow('be-1', 'Hello')] });
      await Promise.all(asks);
    });

    expect(draftsPaths.length - loadsBefore).toBe(2);
  });

  it('a brand switch with a load in flight and one queued paints only the new brand, with no banner', async () => {
    const BRAND_B = 'brand-2';
    // Brand A's next loads hang until released, then fail; brand B answers at once.
    let failBrandA: (error: Error) => void = () => {};
    let brandALoads = 0;
    requestMock.mockImplementation((async ({ path }: { path: string }) => {
      if (path.includes(BRAND_B)) return { drafts: [manualRow('b-1', 'Brand B post')] };
      brandALoads += 1;
      // Load 2 is the one in flight at the switch; any later one is the queued load, which
      // (if it ever ran) would answer with brand A's rows.
      if (brandALoads !== 2) return { drafts: [manualRow('a-1', 'Brand A post')] };
      return new Promise((_resolve, reject) => {
        failBrandA = reject;
      });
    }) as never);

    const { result, rerender } = renderHook(({ brandId }) => useHarness(brandId), {
      initialProps: { brandId: BRAND },
    });
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    await waitFor(() =>
      expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(1),
    );

    // One brand-A load in flight, one queued behind it.
    const asks: Promise<void>[] = [];
    act(() => {
      asks.push(result.current.refetch(), result.current.refetch());
    });
    rerender({ brandId: BRAND_B });
    await waitFor(() =>
      expect(result.current.calendarDays.flatMap((d) => d.slots).map((d) => d.title)).toEqual([
        'Brand B post',
      ]),
    );

    // The stale brand-A load now fails; the queued one must never start.
    await act(async () => {
      failBrandA(new TypeError('Failed to fetch'));
      await Promise.allSettled(asks);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(brandALoads).toBe(2);
    expect(result.current.calendarDays.flatMap((d) => d.slots).map((d) => d.title)).toEqual([
      'Brand B post',
    ]);
    expect(result.current.draftsLoadError).toBeNull();
  });

  it('malformed rows are dropped and counted; the good rows still render', async () => {
    requestMock.mockResolvedValue({
      drafts: [null, 'garbage', { status: 'draft' }, { id: 42 }, manualRow('be-1', 'Hello')],
    });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    await waitFor(() =>
      expect(result.current.calendarDays.flatMap((d) => d.slots)).toHaveLength(1),
    );
    expect(result.current.draftsLoadError).toBeNull();
    const dropped = warnings.find((args) => args[0] === '[planner] dropped malformed draft rows');
    expect(dropped?.[1]).toEqual({ dropped: 4, loaded: 5 });
  });

  it('a 200 that is not a drafts list is an error, never an empty calendar', async () => {
    nextDraftsResponses.push(async () => Response.json({ rows: [] }));
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.draftsLoadError).toEqual({
      kind: 'invalid',
      status: 200,
      reason: 'missing-drafts',
    });
  });
});
