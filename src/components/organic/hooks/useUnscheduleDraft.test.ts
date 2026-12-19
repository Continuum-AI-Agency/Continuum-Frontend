import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';
import { act } from '@testing-library/react';
import { renderHook } from '@/i18n/__tests__/render';

import { createCalendarStoreStub } from '@/lib/organic/testing/calendarStoreStub';

const showMock = vi.fn();
const updateDraftMock = vi.fn();

vi.mock('@/lib/auth/getBrowserAccessToken', () => ({
  getBrowserAccessToken: async () => 'test-token',
}));

vi.mock('@/components/ui/ToastProvider', () => ({
  useToast: () => ({ show: showMock }),
}));

vi.mock('@/lib/organic/store', () =>
  createCalendarStoreStub({
    updateDraft: updateDraftMock,
  }),
);

import { useUnscheduleDraft } from './useUnscheduleDraft';

const API_BASE = 'https://api.trycontinuum.ai';

const scheduledDraft = {
  id: 'placement-1',
  backendDraftId: 'draft-1',
  status: 'scheduled',
  platforms: ['instagram'],
} as never;

// The card is the Instagram row; TikTok is scheduled beside it; YouTube already went out.
const scheduledGroup = {
  id: 'placement-1',
  backendDraftId: 'draft-1',
  status: 'scheduled',
  platforms: ['instagram', 'tiktok', 'youtube'],
  groupId: 'group-1',
  groupMembers: [
    { backendDraftId: 'draft-1', platform: 'instagram', status: 'scheduled', accountId: null },
    {
      backendDraftId: 'draft-2',
      platform: 'tiktok',
      status: 'scheduled',
      accountId: null,
      draft: {
        id: 'placement-1::tiktok',
        backendDraftId: 'draft-2',
        status: 'scheduled',
        platforms: ['tiktok'],
      },
    },
    {
      backendDraftId: 'draft-3',
      platform: 'youtube',
      status: 'published',
      accountId: null,
      draft: {
        id: 'placement-1::youtube',
        backendDraftId: 'draft-3',
        status: 'published',
        platforms: ['youtube'],
      },
    },
  ],
} as never;

function jsonResponse(status: number, body: unknown) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  };
}

describe('useUnscheduleDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_API_URL = API_BASE;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // REGRESSION: the planner card used to flip status locally only. The card read "Draft" while
  // the server row stayed 'scheduled', so the poller published a post the user had pulled.
  it('PATCHes status=draft on the server so the poller stops seeing the draft', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { id: 'draft-1', status: 'draft' }));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useUnscheduleDraft());
    let outcome = false;
    await act(async () => {
      outcome = await result.current.unschedule(scheduledDraft);
    });

    expect(outcome).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE}/api/organic/calendar/drafts/draft-1`);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ status: 'draft' });
    expect(init.headers.Authorization).toBe('Bearer test-token');
    expect(updateDraftMock).toHaveBeenCalled();
  });

  it('does not flip local state when the server refuses, and says the post is still scheduled', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(422, { message: 'Draft can no longer be edited.' }));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useUnscheduleDraft());
    let outcome = true;
    await act(async () => {
      outcome = await result.current.unschedule(scheduledDraft);
    });

    expect(outcome).toBe(false);
    expect(updateDraftMock).not.toHaveBeenCalled();
    expect(showMock).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Could not move back to draft', variant: 'error' }),
    );
  });

  // A 404 is a deleted row: it will not publish, so "still scheduled" would be false, and the
  // Backend's English "Draft not found" is not the reader's language.
  it('says a deleted post will not publish instead of calling it unavailable and still scheduled', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(404, { error: 'draft_not_found', message: 'Draft not found' }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useUnscheduleDraft());
    await act(async () => {
      await result.current.unschedule(scheduledDraft);
    });

    const shown = showMock.mock.calls.at(-1)?.[0] as { title: string; description: string };
    expect(shown.title).toBe('This post was deleted');
    expect(shown.description).toContain(
      'Instagram: the post no longer exists, so it will not publish.',
    );
    expect(shown.description).not.toContain('still scheduled');
    expect(shown.description).not.toContain('Draft not found');
    expect(shown.description).not.toContain('no longer available');
  });

  // The route's real refusal body (organic/runtime/routes.ts readAccessibleDraft).
  it('words a 403 from the UI copy, not the Backend’s English "Forbidden"', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(403, { error: 'Forbidden' }));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useUnscheduleDraft());
    await act(async () => {
      await result.current.unschedule(scheduledDraft);
    });

    const shown = showMock.mock.calls.at(-1)?.[0] as { description: string };
    expect(shown.description).not.toContain('Forbidden');
    expect(shown.description).toContain('still scheduled');
  });

  it('does not flip local state on a network error — the post may still be scheduled', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useUnscheduleDraft());
    let outcome = true;
    await act(async () => {
      outcome = await result.current.unschedule(scheduledDraft);
    });

    expect(outcome).toBe(false);
    expect(updateDraftMock).not.toHaveBeenCalled();
  });

  // A group is one row per platform. Unscheduling only the source row left the others
  // 'scheduled', and the poller published them under a "will no longer publish" toast.
  it('unschedules every scheduled member of a group, never a published one, with one toast', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { status: 'draft' }));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useUnscheduleDraft());
    let outcome = false;
    await act(async () => {
      outcome = await result.current.unschedule(scheduledGroup);
    });

    expect(outcome).toBe(true);
    expect(
      fetchMock.mock.calls.map(([url, init]) => [url, init.method, JSON.parse(init.body)]),
    ).toEqual([
      [`${API_BASE}/api/organic/calendar/drafts/draft-1`, 'PATCH', { status: 'draft' }],
      [`${API_BASE}/api/organic/calendar/drafts/draft-2`, 'PATCH', { status: 'draft' }],
    ]);
    expect(updateDraftMock.mock.calls.map(([id]) => id)).toEqual([
      'placement-1',
      'placement-1::tiktok',
    ]);
    expect(showMock).toHaveBeenCalledTimes(1);
    expect(showMock.mock.calls[0][0]).toMatchObject({
      title: 'Moved back to draft',
      variant: 'success',
    });
  });

  it('re-schedules the members it already moved and names the platform that failed', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { status: 'draft' }))
      .mockResolvedValueOnce(jsonResponse(422, { message: 'Draft can no longer be edited.' }))
      .mockResolvedValueOnce(jsonResponse(200, { status: 'approved' }))
      .mockResolvedValueOnce(jsonResponse(200, { status: 'scheduled' }));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useUnscheduleDraft());
    let outcome = true;
    await act(async () => {
      outcome = await result.current.unschedule(scheduledGroup);
    });

    expect(outcome).toBe(false);
    expect(
      fetchMock.mock.calls.map(([url, init]) => [url, init.method, init.body ?? null]),
    ).toEqual([
      [`${API_BASE}/api/organic/calendar/drafts/draft-1`, 'PATCH', '{"status":"draft"}'],
      [`${API_BASE}/api/organic/calendar/drafts/draft-2`, 'PATCH', '{"status":"draft"}'],
      [`${API_BASE}/api/organic/calendar/drafts/draft-1/approve`, 'POST', null],
      [`${API_BASE}/api/organic/calendar/drafts/draft-1`, 'PATCH', '{"status":"scheduled"}'],
    ]);
    expect(updateDraftMock).not.toHaveBeenCalled();
    expect(showMock).toHaveBeenCalledTimes(1);
    expect(showMock.mock.calls[0][0]).toMatchObject({
      title: 'Could not move back to draft',
      description: expect.stringContaining('TikTok: Draft can no longer be edited.'),
      variant: 'error',
    });
  });

  it('skips the request for a draft with no server row and flips locally', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useUnscheduleDraft());
    let outcome = false;
    await act(async () => {
      outcome = await result.current.unschedule({
        id: 'placement-2',
        backendDraftId: undefined,
        status: 'draft',
      } as never);
    });

    expect(outcome).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(updateDraftMock).toHaveBeenCalled();
  });

  // Bug #415: cancellation uses the same status-only API as scheduling and compensation.
  it('cancels a LinkedIn post through an authenticated status-only request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { status: 'draft' }));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useUnscheduleDraft());
    await act(async () => {
      expect(
        await result.current.unschedule({
          ...(scheduledDraft as object),
          platforms: ['linkedin'],
        } as never),
      ).toBe(true);
    });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ status: 'draft' });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer test-token');
  });

  it('keeps the scheduled state and displays a stale-write refusal', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(409, {
          error: 'stale_state',
          message: 'Refresh the planner and try again.',
        }),
      ),
    );
    const { result } = renderHook(() => useUnscheduleDraft());
    await act(async () => {
      expect(await result.current.unschedule(scheduledDraft)).toBe(false);
    });
    expect(updateDraftMock).not.toHaveBeenCalled();
    expect(showMock.mock.calls[0][0]).toMatchObject({
      variant: 'error',
      description: expect.stringContaining('Refresh the planner and try again.'),
    });
  });
});
