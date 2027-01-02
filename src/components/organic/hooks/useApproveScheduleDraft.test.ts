import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import * as React from 'react';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { renderHook } from '@/i18n/__tests__/render';
import { publishAccountsKey } from '@/lib/organic/publishTargets';
import { createCalendarStoreStub } from '@/lib/organic/testing/calendarStoreStub';

const showMock = vi.fn();
const updateDraftMock = vi.fn();
const BRAND_ID = '32841a24-9e31-480c-8a3a-7ebc3cde0569';

vi.mock('@/lib/auth/getBrowserAccessToken', () => ({
  getBrowserAccessToken: async () => 'test-token',
}));

vi.mock('@/components/ui/ToastProvider', () => ({
  useToast: () => ({ show: showMock }),
}));

vi.mock('@/lib/organic/store', () =>
  createCalendarStoreStub({
    updateDraft: updateDraftMock,
    accountContext: { accountIds: {}, brandId: BRAND_ID },
  }),
);

import { useApproveScheduleDraft } from './useApproveScheduleDraft';
import { useUnscheduleDraft } from './useUnscheduleDraft';

const API_BASE = 'https://api.trycontinuum.ai';

const candidate = (id: string, platform: string, handle: string) => ({
  id,
  platform,
  handle,
  displayName: null,
  avatarUrl: null,
  needsReauth: false,
  isDefault: true,
});

// The brand's posting accounts, already in the cache: the toast names them, never their ids.
function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(publishAccountsKey(BRAND_ID), {
    accounts: [
      candidate('acct-ig', 'instagram', 'acme_a'),
      candidate('acct-tt', 'tiktok', 'acme_tt'),
      candidate('acct-li', 'linkedin', 'acme_company'),
    ],
  });
  return React.createElement(QueryClientProvider, { client }, children);
}

const render = () => renderHook(() => useApproveScheduleDraft(), { wrapper });

const draft = {
  id: 'placement-1',
  backendDraftId: 'draft-1',
  status: 'draft',
  platforms: ['instagram'],
  targetAccountId: 'acct-ig',
  dateLabel: 'Tue, Oct 20',
  timeLabel: '9:00 AM',
  groupMembers: [
    { backendDraftId: 'draft-1', platform: 'instagram', status: 'draft', accountId: 'acct-ig' },
  ],
} as never;

const group = {
  ...(draft as object),
  platforms: ['instagram', 'tiktok'],
  groupId: 'group-1',
  groupMembers: [
    { backendDraftId: 'draft-1', platform: 'instagram', status: 'draft', accountId: 'acct-ig' },
    {
      backendDraftId: 'draft-2',
      platform: 'tiktok',
      status: 'draft',
      accountId: 'acct-tt',
      draft: {
        id: 'placement-1::tiktok',
        backendDraftId: 'draft-2',
        status: 'draft',
        platforms: ['tiktok'],
        targetAccountId: 'acct-tt',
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

const instagramLinkedInGroup = {
  ...(draft as object),
  platforms: ['instagram', 'linkedin'],
  groupId: 'group-415',
  groupMembers: [
    { backendDraftId: 'draft-1', platform: 'instagram', status: 'draft', accountId: 'acct-ig' },
    {
      backendDraftId: 'draft-li',
      platform: 'linkedin',
      status: 'draft',
      accountId: 'acct-li',
      draft: {
        id: 'placement-1::linkedin',
        backendDraftId: 'draft-li',
        status: 'draft',
        platforms: ['linkedin'],
        targetAccountId: 'acct-li',
      },
    },
  ],
} as never;

const approved = (ids: Array<[string, string]>) =>
  jsonResponse(200, {
    groupId: 'group-1',
    status: 'approved',
    results: ids.map(([id, platform]) => ({
      id,
      platform,
      outcome: 'approved',
      reason: null,
      message: null,
    })),
  });

describe('useApproveScheduleDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_API_URL = API_BASE;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('drives the gated backend chain: POST group/approve then PATCH status=scheduled', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(approved([['draft-1', 'instagram']]))
      .mockResolvedValueOnce(jsonResponse(200, { id: 'draft-1', status: 'scheduled' }));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = render();
    let outcome = false;
    await act(async () => {
      outcome = await result.current.approveAndSchedule(draft);
    });

    expect(outcome).toBe(true);
    const [approveUrl, approveInit] = fetchMock.mock.calls[0];
    expect(approveUrl).toBe(`${API_BASE}/api/organic/calendar/drafts/draft-1/group/approve`);
    expect(approveInit.method).toBe('POST');
    expect(approveInit.body).toBeUndefined();
    const [scheduleUrl, scheduleInit] = fetchMock.mock.calls[1];
    expect(scheduleUrl).toBe(`${API_BASE}/api/organic/calendar/drafts/draft-1`);
    expect(scheduleInit.method).toBe('PATCH');
    // scheduled_date must be ABSENT (the route treats its presence as an overwrite).
    expect(JSON.parse(scheduleInit.body as string)).toEqual({ status: 'scheduled' });
    expect(updateDraftMock).toHaveBeenCalledWith('placement-1', expect.any(Function));
  });

  // End state 9: the approve toast names where the post goes, by handle.
  it('approves and schedules EVERY member of a group with one toast naming the accounts', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        approved([
          ['draft-1', 'instagram'],
          ['draft-2', 'tiktok'],
        ]),
      )
      .mockResolvedValue(jsonResponse(200, { status: 'scheduled' }));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = render();
    await act(async () => {
      await result.current.approveAndSchedule(group);
    });

    expect(fetchMock.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
      [`${API_BASE}/api/organic/calendar/drafts/draft-1/group/approve`, 'POST'],
      [`${API_BASE}/api/organic/calendar/drafts/draft-1`, 'PATCH'],
      [`${API_BASE}/api/organic/calendar/drafts/draft-2`, 'PATCH'],
    ]);
    expect(updateDraftMock.mock.calls.map(([id]) => id)).toEqual([
      'placement-1',
      'placement-1::tiktok',
    ]);
    expect(showMock).toHaveBeenCalledTimes(1);
    expect(showMock.mock.calls[0][0]).toMatchObject({
      title: 'Approved & scheduled',
      description: 'Scheduled for Tue, Oct 20 at 9:00 AM · Instagram @acme_a, TikTok @acme_tt',
      variant: 'success',
    });
  });

  it('never re-schedules a member that is already live', async () => {
    const g = group as unknown as { groupMembers: { draft?: { status: string } }[] };
    const partlyLive = {
      ...g,
      groupMembers: g.groupMembers.map((member, index) =>
        index === 1 && member.draft
          ? { ...member, status: 'published', draft: { ...member.draft, status: 'published' } }
          : member,
      ),
    } as never;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(approved([['draft-1', 'instagram']]))
      .mockResolvedValue(jsonResponse(200, { status: 'scheduled' }));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = render();
    let ok = false;
    await act(async () => {
      ok = await result.current.approveAndSchedule(partlyLive);
    });

    expect(ok).toBe(true);
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
      [`${API_BASE}/api/organic/calendar/drafts/draft-1/group/approve`, 'POST'],
      [`${API_BASE}/api/organic/calendar/drafts/draft-1`, 'PATCH'],
    ]);
  });

  // All or nothing: one blocked member approves none, and the user reads why, per platform.
  it('shows each blocked member and schedules nothing when the group gate refuses', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse(422, {
        groupId: 'group-1',
        status: 'blocked',
        results: [
          {
            id: 'draft-1',
            platform: 'instagram',
            outcome: 'approved',
            reason: null,
            message: null,
          },
          {
            id: 'draft-2',
            platform: 'tiktok',
            outcome: 'blocked',
            reason: 'account_missing',
            message: 'Choose which TikTok account posts this: @acme_tt or @acme_tt2',
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { result } = render();
    let outcome = true;
    await act(async () => {
      outcome = await result.current.approveAndSchedule(group);
    });

    expect(outcome).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(updateDraftMock).not.toHaveBeenCalled();
    expect(showMock.mock.calls[0][0]).toMatchObject({
      title: 'Approval blocked',
      description: 'TikTok: Choose which TikTok account posts this: @acme_tt or @acme_tt2',
      variant: 'error',
    });
  });

  it('hands a silent caller the gate reason instead of a toast', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        jsonResponse(422, {
          error: 'not_publishable',
          reason: 'caption_missing',
          message: 'This draft has no caption — add copy before publishing',
        }),
      ),
    );
    const onFailure = vi.fn();

    const { result } = render();
    await act(async () => {
      await result.current.approveAndSchedule(draft, { silent: true, onFailure });
    });

    expect(onFailure).toHaveBeenCalledWith(
      'This draft has no caption — add copy before publishing',
    );
    expect(showMock).not.toHaveBeenCalled();
  });

  it('reports a scheduling failure without flipping the local store', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(approved([['draft-1', 'instagram']]))
      .mockResolvedValueOnce(
        jsonResponse(422, { error: 'approval_required', message: 'Draft must be approved' }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { result } = render();
    let outcome = true;
    await act(async () => {
      outcome = await result.current.approveAndSchedule(draft);
    });

    expect(outcome).toBe(false);
    expect(updateDraftMock).not.toHaveBeenCalled();
    expect(showMock).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Scheduling failed', variant: 'error' }),
    );
  });

  it('does not assume a 404 means publication stopped, and offers to retry only cancellation', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(approved([['draft-1', 'instagram']]))
      .mockResolvedValueOnce(
        jsonResponse(404, { error: 'draft_not_found', message: 'Draft not found' }),
      )
      .mockResolvedValueOnce(Response.json({ error: 'not_found' }, { status: 404 }))
      .mockResolvedValueOnce(
        Response.json({
          results: [
            { draftId: 'draft-1', platform: 'instagram', accountId: null, outcome: 'cancelled' },
          ],
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { result } = render();
    await act(async () => {
      await result.current.approveAndSchedule(draft);
    });

    const shown = showMock.mock.calls.at(-1)?.[0];
    expect(shown.description).toContain('Instagram');
    expect(shown.description).not.toMatch(/will not publish|will publish/i);
    expect(shown.description).toContain('may still go live');
    expect(shown.action.label).toBe('Retry cancellation');
    await act(async () => {
      await shown.action.onClick();
    });
    expect(fetchMock.mock.calls.map(([url]) => url.split('/').at(-1))).toEqual([
      'approve',
      'draft-1',
      'unschedule',
      'unschedule',
    ]);
  });

  // A mid-loop failure used to leave the members before it scheduled: the poller then
  // published the post on some of its platforms while the user read "Scheduling failed".
  it('will not schedule a cleared timestamp even when the old label remains visible', async () => {
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    const { result } = render();
    await act(async () => {
      expect(
        await result.current.approveAndSchedule({
          ...(draft as object),
          needsScheduleTime: true,
        } as OrganicCalendarDraft),
      ).toBe(false);
    });
    expect(send).not.toHaveBeenCalled();
    expect(showMock.mock.calls[0][0].description).toContain('Choose a new time');
  });
  it('does not continue scheduling after a concurrent cancellation', async () => {
    let finish: (reply: ReturnType<typeof approved>) => void = () => {};
    const gate = new Promise<ReturnType<typeof approved>>((resolve) => {
      finish = resolve;
    });
    const send = vi
      .fn()
      .mockReturnValueOnce(gate)
      .mockResolvedValueOnce(
        Response.json({
          results: [
            { draftId: 'draft-1', platform: 'instagram', accountId: null, outcome: 'cancelled' },
          ],
        }),
      );
    vi.stubGlobal('fetch', send);
    const approval = render();
    const cancel = renderHook(() => useUnscheduleDraft());
    await act(async () => {
      const pending = approval.result.current.approveAndSchedule(draft);
      await Promise.resolve();
      await cancel.result.current.unschedule(draft);
      finish(approved([['draft-1', 'instagram']]));
      expect(await pending).toBe(false);
    });
    expect(send.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
      [`${API_BASE}/api/organic/calendar/drafts/draft-1/group/approve`, 'POST'],
      [`${API_BASE}/api/organic/calendar/drafts/draft-1/unschedule`, 'POST'],
    ]);
    expect(updateDraftMock).not.toHaveBeenCalled();
  });
  it('cancels the entire persisted group when a member fails to schedule', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        approved([
          ['draft-1', 'instagram'],
          ['draft-2', 'tiktok'],
        ]),
      )
      .mockResolvedValueOnce(jsonResponse(200, { status: 'scheduled' }))
      .mockResolvedValueOnce(jsonResponse(422, { message: 'Draft must be approved' }))
      .mockResolvedValueOnce(
        Response.json({
          results: [
            { draftId: 'draft-1', platform: 'instagram', accountId: null, outcome: 'cancelled' },
            {
              draftId: 'draft-2',
              platform: 'tiktok',
              accountId: null,
              outcome: 'already_unscheduled',
            },
          ],
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { result } = render();
    let outcome = true;
    await act(async () => {
      outcome = await result.current.approveAndSchedule(group);
    });

    expect(outcome).toBe(false);
    expect(
      fetchMock.mock.calls.map(([url, init]) => [url, init.method, init.body ?? null]),
    ).toEqual([
      [`${API_BASE}/api/organic/calendar/drafts/draft-1/group/approve`, 'POST', null],
      [`${API_BASE}/api/organic/calendar/drafts/draft-1`, 'PATCH', '{"status":"scheduled"}'],
      [`${API_BASE}/api/organic/calendar/drafts/draft-2`, 'PATCH', '{"status":"scheduled"}'],
      [`${API_BASE}/api/organic/calendar/drafts/draft-1/unschedule`, 'POST', '{}'],
    ]);
    expect(updateDraftMock).not.toHaveBeenCalled();
    expect(showMock).toHaveBeenCalledTimes(1);
    expect(showMock.mock.calls[0][0]).toMatchObject({
      title: 'Scheduling failed',
      description: expect.stringContaining('Instagram — cancelled'),
      variant: 'error',
    });
  });

  it('refuses a draft with no backendDraftId (nothing on the server to approve)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { result } = render();
    let outcome = true;
    await act(async () => {
      outcome = await result.current.approveAndSchedule({ id: 'local-only' } as never);
    });

    expect(outcome).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // Bug #415: the existing client chain must remain compatible with brand-authorized status writes.
  it('schedules Instagram and LinkedIn with bodyless approval and status-only authenticated patches', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        approved([
          ['draft-1', 'instagram'],
          ['draft-li', 'linkedin'],
        ]),
      )
      .mockResolvedValue(jsonResponse(200, { status: 'scheduled' }));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = render();
    await act(async () => {
      expect(await result.current.approveAndSchedule(instagramLinkedInGroup)).toBe(true);
    });
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined();
    expect(
      fetchMock.mock.calls.slice(1).map(([url, init]) => ({
        url,
        method: init.method,
        body: JSON.parse(init.body as string),
        authorization: init.headers.Authorization,
      })),
    ).toEqual([
      {
        url: `${API_BASE}/api/organic/calendar/drafts/draft-1`,
        method: 'PATCH',
        body: { status: 'scheduled' },
        authorization: 'Bearer test-token',
      },
      {
        url: `${API_BASE}/api/organic/calendar/drafts/draft-li`,
        method: 'PATCH',
        body: { status: 'scheduled' },
        authorization: 'Bearer test-token',
      },
    ]);
    expect(showMock.mock.calls[0][0]).toMatchObject({
      title: 'Approved & scheduled',
      description: expect.stringContaining('LinkedIn @acme_company'),
    });
  });

  it('retries an already accepted scheduling request without changing dates or calling publish', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(approved([['draft-1', 'instagram']]))
      .mockResolvedValueOnce(jsonResponse(200, { status: 'scheduled' }))
      .mockResolvedValueOnce(approved([['draft-1', 'instagram']]))
      .mockResolvedValueOnce(jsonResponse(200, { status: 'scheduled' }));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = render();
    await act(async () => {
      expect(await result.current.approveAndSchedule(draft)).toBe(true);
      expect(await result.current.approveAndSchedule(draft)).toBe(true);
    });
    expect(
      fetchMock.mock.calls
        .filter(([, init]) => init.method === 'PATCH')
        .map(([, init]) => JSON.parse(init.body as string)),
    ).toEqual([{ status: 'scheduled' }, { status: 'scheduled' }]);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/publish'))).toBe(false);
  });

  it('names a member still scheduled when compensation is refused, without reporting group success', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        approved([
          ['draft-1', 'instagram'],
          ['draft-li', 'linkedin'],
        ]),
      )
      .mockResolvedValueOnce(jsonResponse(200, { status: 'scheduled' }))
      .mockResolvedValueOnce(jsonResponse(409, { message: 'Refresh the planner and try again.' }))
      .mockResolvedValueOnce(jsonResponse(403, { message: 'Brand access was removed.' }));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = render();
    await act(async () => {
      expect(await result.current.approveAndSchedule(instagramLinkedInGroup)).toBe(false);
    });
    expect(updateDraftMock.mock.calls.map(([id]) => id)).toEqual(['placement-1']);
    expect(showMock).toHaveBeenCalledTimes(1);
    const description = showMock.mock.calls[0][0].description;
    expect(description).toContain('Instagram could not be reverted');
    expect(description).not.toContain('Nothing was scheduled');
    expect(showMock.mock.calls[0][0]).toMatchObject({
      title: 'Scheduling failed',
      variant: 'error',
    });
  });
});
