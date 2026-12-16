import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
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

const requestMock = mock(async () => ({ drafts: [] as unknown[] }));
mock.module('@/lib/api/http', () => ({ request: requestMock }));

const updateCalls: unknown[] = [];
const upsertCalls: unknown[] = [];
// Flip to make the next inserts fail the way a dropped connection or an RLS refusal does.
let upsertFails = false;
const updateChain = {
  update: (payload: unknown) => {
    updateCalls.push(payload);
    return { eq: () => ({ eq: async () => ({ error: null }) }) };
  },
  upsert: (payload: unknown) => {
    upsertCalls.push(payload);
    return {
      select: () => ({
        single: async () =>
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
    auth: { getSession: async () => ({ data: { session: { user: { id: 'user-1' } } } }) },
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

const onScheduleFloored = mock((_title: string, _scheduledIso: string) => {});
const onDraftsTrashed = mock((_backendIds: string[]) => {});

function useHarness() {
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
    brandProfileId: BRAND,
    calendarDays,
    setCalendarDays,
    updateDraftById,
    onScheduleFloored,
    onDraftsTrashed,
  });
  return { ...persistence, calendarDays, updateDraftById, appendDraft };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 900));

beforeEach(() => {
  updateCalls.length = 0;
  upsertCalls.length = 0;
  upsertFails = false;
  useCalendarStore.getState().setSaveFailedDraftIds([]);
  requestMock.mockReset();
  onScheduleFloored.mockClear();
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

  it('an older refetch answering after a newer one never overwrites the grid', async () => {
    requestMock.mockResolvedValue({ drafts: [manualRow('be-1', 'Hello')] });
    const { result } = renderHook(useHarness);
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    let answerOld: (value: unknown) => void = () => {};
    let answerNew: (value: unknown) => void = () => {};
    requestMock
      .mockImplementationOnce(() => new Promise((resolve) => (answerOld = resolve)) as never)
      .mockImplementationOnce(() => new Promise((resolve) => (answerNew = resolve)) as never);
    let older: Promise<void> = Promise.resolve();
    let newer: Promise<void> = Promise.resolve();
    act(() => {
      older = result.current.refetch();
      newer = result.current.refetch();
    });
    await act(async () => {
      answerNew({ drafts: [manualRow('be-1', 'Hello'), manualRow('be-2', 'World')] });
      await newer;
      answerOld({ drafts: [manualRow('be-1', 'Hello')] });
      await older;
    });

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
    // A plain draft on a past day is never floored, so there is nothing to tell anyone.
    expect(onScheduleFloored).not.toHaveBeenCalled();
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

  // The floor stays (a past scheduled_date would publish on the poller's next tick), but the
  // move is announced instead of happening silently.
  it('a scheduled post whose moment has passed is floored forward AND reported', async () => {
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
    const written = upsertCalls[0] as { scheduled_date: string };
    expect(Date.parse(written.scheduled_date)).toBeGreaterThan(Date.now());
    expect(onScheduleFloored).toHaveBeenCalledTimes(1);
    expect(onScheduleFloored.mock.calls[0]).toEqual(['Past post', written.scheduled_date]);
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
