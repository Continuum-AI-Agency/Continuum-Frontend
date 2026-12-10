import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';
import { act, waitFor } from '@testing-library/react';
import { renderHook } from '@/i18n/__tests__/render';
import type { OrganicCalendarDraft } from '../primitives/types';

const request = vi.fn();
vi.mock('@/lib/api/http', () => ({ http: { request } }));

import { usePublishPlan } from './usePublishPlan';

let id = 0;
const draft = (): OrganicCalendarDraft => ({
  id: `draft-${++id}`,
  backendDraftId: `row-${id}`,
  title: 'Reviewed',
  summary: '',
  timeLabel: '',
  dateLabel: '',
  status: 'draft',
  platforms: ['youtube'],
  format: 'Short',
  objective: '',
  captionPreview: 'Reviewed caption',
  tags: [],
  mediaCount: 1,
  targetAccountId: 'account',
  publishingAssets: [
    { kind: 'video', role: 'primary', storageUrl: 'https://example.com/short.mp4' },
  ],
});
const ready = {
  accounts: [
    {
      id: 'account',
      platform: 'youtube',
      handle: null,
      displayName: 'Channel',
      avatarUrl: null,
      needsReauth: false,
      isDefault: false,
    },
  ],
  boundAccountId: 'account',
};

describe('publish account readiness', () => {
  it('allows the approval flow to create an unsaved draft before checking its server account', () => {
    const row = { ...draft(), backendDraftId: undefined };
    const { result } = renderHook(() => usePublishPlan(row, 'youtube'));
    expect(result.current.verdict?.publishable).toBe(true);
    expect(result.current.accountsLoaded).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });
  beforeEach(() => {
    request.mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks publishing while readiness is unknown and after a failed check', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    request.mockRejectedValueOnce(new Error('offline'));
    const row = draft();
    const { result } = renderHook(() => usePublishPlan(row, 'youtube'));
    expect(result.current.verdict?.publishable).toBe(false);
    await waitFor(() =>
      expect(
        result.current.verdict?.blockers.some((issue) => /could not/i.test(issue.message)),
      ).toBe(true),
    );
    expect(result.current.accountsLoaded).toBe(false);
  });

  it('rechecks a previously healthy account when returning from connection settings', async () => {
    const row = draft();
    request
      .mockResolvedValueOnce(ready)
      .mockResolvedValueOnce({ ...ready, accounts: [{ ...ready.accounts[0], needsReauth: true }] });
    const { result } = renderHook(() => usePublishPlan(row, 'youtube'));
    await waitFor(() => expect(result.current.verdict?.publishable).toBe(true));
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.verdict?.publishable).toBe(false));
    expect(result.current.accountsLoaded).toBe(true);
  });
});
