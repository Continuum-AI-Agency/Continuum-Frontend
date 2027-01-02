import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';
import { act, cleanup } from '@testing-library/react';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { renderHook } from '@/i18n/__tests__/render';
import { useCalendarStore } from '@/lib/organic/store';

const show = vi.fn();
vi.mock('@/lib/auth/getBrowserAccessToken', () => ({
  getBrowserAccessToken: async () => 'test-token',
}));
vi.mock('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));

import { useUnscheduleDraft } from './useUnscheduleDraft';

const API_BASE = 'https://api.trycontinuum.ai';
const ig = '00000000-0000-4000-8000-000000000001';
const tt = '00000000-0000-4000-8000-000000000002';
const yt = '00000000-0000-4000-8000-000000000003';
const platform = (id: string) => (id === ig ? 'instagram' : id === tt ? 'tiktok' : 'youtube');
const row = (draftId: string, outcome: string) => ({
  draftId,
  platform: platform(draftId),
  accountId: null,
  outcome,
});
const group = {
  id: 'card',
  backendDraftId: ig,
  status: 'scheduled',
  timeLabel: '2:00 PM',
  platforms: ['instagram', 'tiktok'],
  groupId: 'group-1',
  groupMembers: [
    { backendDraftId: ig, platform: 'instagram', status: 'scheduled', accountId: null },
    {
      backendDraftId: tt,
      platform: 'tiktok',
      status: 'failed',
      accountId: null,
      draft: {
        id: 'card::tiktok',
        backendDraftId: tt,
        status: 'failed',
        platforms: ['tiktok'],
        publishError: 'token expired',
      },
    },
  ],
} as OrganicCalendarDraft;
function current() {
  return useCalendarStore.getState().days[0].slots[0];
}
const response = (...results: ReturnType<typeof row>[]) => Response.json({ results });
const submit = async (draft: OrganicCalendarDraft = group) => {
  const { result } = renderHook(() => useUnscheduleDraft());
  let ok = false;
  await act(async () => {
    ok = await result.current.unschedule(draft);
  });
  return ok;
};

describe('group cancellation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_API_URL = API_BASE;
    useCalendarStore.setState({
      days: [
        {
          id: '2026-12-14',
          label: 'Mon',
          dateLabel: 'Dec 14',
          suggestedTimes: [],
          slots: [structuredClone(group)],
        },
      ],
      calendarRefetchNonce: 0,
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  it('asks once for the persisted group, clears failed retries and mirrors both nested statuses', async () => {
    const send = vi
      .fn()
      .mockResolvedValue(
        response(row(ig, 'cancelled'), row(tt, 'cancelled'), row(yt, 'already_unscheduled')),
      );
    vi.stubGlobal('fetch', send);
    expect(await submit()).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0];
    expect(url).toBe(`${API_BASE}/api/organic/calendar/drafts/${ig}/unschedule`);
    expect(init).toMatchObject({
      method: 'POST',
      body: '{}',
      headers: { Authorization: 'Bearer test-token' },
    });
    expect(current()).toMatchObject({
      status: 'draft',
      needsScheduleTime: true,
      timeLabel: '2:00 PM',
    });
    expect(current().groupMembers?.map((member) => member.status)).toEqual(['draft', 'draft']);
    const nested = current().groupMembers?.[1].draft;
    expect(nested).toMatchObject({ status: 'draft', needsScheduleTime: true });
    expect(nested?.publishError).toBeUndefined();
    expect(useCalendarStore.getState().calendarRefetchNonce).toBeGreaterThan(0);
    expect(show.mock.calls[0][0]).toMatchObject({ variant: 'success' });
    expect(show.mock.calls[0][0].description).toContain('YouTube');
  });
  it('keeps each confirmed cancellation and offers an idempotent retry for failed destinations', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(response(row(ig, 'cancelled'), row(tt, 'failed')))
      .mockResolvedValueOnce(response(row(ig, 'already_unscheduled'), row(tt, 'cancelled')));
    vi.stubGlobal('fetch', send);
    expect(await submit()).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    expect(current().status).toBe('draft');
    expect(current().groupMembers?.[1].draft?.status).toBe('failed');
    const toast = show.mock.calls[0][0];
    expect(toast.variant).toBe('warning');
    expect(toast.description).toContain('Instagram');
    expect(toast.description).toContain('TikTok');
    await act(async () => {
      await toast.action.onClick();
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(
      send.mock.calls.every(([url, init]) => url.endsWith('/unschedule') && init.method === 'POST'),
    ).toBe(true);
    expect(current().groupMembers?.[1].draft?.status).toBe('draft');
  });
  it('never promises cancellation for posted or in-flight rows', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response(row(ig, 'published'), row(tt, 'publishing'))),
    );
    expect(await submit()).toBe(false);
    expect(current().status).toBe('published');
    expect(current().groupMembers?.[1].draft?.status).not.toBe('draft');
    expect(show.mock.calls[0][0].description).toMatch(/already published/i);
    expect(show.mock.calls[0][0].description).toMatch(/publishing/i);
    expect(show.mock.calls[0][0].variant).not.toBe('success');
    expect(show.mock.calls[0][0].action).toBeUndefined();
  });
  it('uses a persisted sibling when the local card has lost its own server identity', async () => {
    const send = vi.fn().mockResolvedValue(response(row(ig, 'cancelled'), row(tt, 'cancelled')));
    vi.stubGlobal('fetch', send);
    expect(await submit({ ...group, backendDraftId: undefined })).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('does not claim success for a response that omits a known member', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(row(ig, 'cancelled'))));
    expect(await submit()).toBe(false);
    expect(current().status).toBe('draft');
    expect(current().groupMembers?.[1].draft?.status).toBe('failed');
    expect(show.mock.calls[0][0].description).toContain('TikTok');
  });
  for (const [name, answer] of [
    [
      'timeout',
      async () => {
        throw new TypeError('Failed to fetch');
      },
    ],
    [
      'deleted or inaccessible',
      async () => Response.json({ error: 'draft_not_found' }, { status: 404 }),
    ],
    ['malformed', async () => Response.json({ results: [{}] })],
    ['duplicate', async () => response(row(ig, 'cancelled'), row(ig, 'failed'))],
    ['empty', async () => response()],
  ] as const) {
    it(`keeps the schedule uncertain and asks for a refresh after ${name}`, async () => {
      vi.stubGlobal('fetch', vi.fn(answer));
      expect(await submit()).toBe(false);
      expect(current().status).toBe('scheduled');
      const toast = show.mock.calls[0][0];
      expect(toast.variant).not.toBe('success');
      expect(toast.description).not.toMatch(
        /will publish|will not publish|still scheduled|Draft not found/i,
      );
      expect(toast.description).toMatch(/confirm|refresh/i);
      expect(useCalendarStore.getState().calendarRefetchNonce).toBeGreaterThan(0);
    });
  }
  it('never presents a local-only schedule as a confirmed cancellation', async () => {
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    expect(await submit({ ...group, backendDraftId: undefined, groupMembers: undefined })).toBe(
      false,
    );
    expect(send).not.toHaveBeenCalled();
    expect(show.mock.calls[0][0].variant).not.toBe('success');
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
