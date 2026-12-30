import { beforeEach, describe, expect, it, vi } from 'bun:test';
import {
  type PublishPlanDraft,
  publishPlanDraftFromRow,
  resolvePublishPlan,
} from '@continuum/contracts';
import { act, renderHook } from '@testing-library/react';

const requestMock = vi.fn();
vi.mock('@/lib/api/http', () => ({
  http: { request: (...args: unknown[]) => requestMock(...args) },
}));

import { formatChoicePath, useDraftFormatChoice } from './useDraftFormatChoice';

const planOf = (content_json: Record<string, unknown>, platform: 'instagram' | 'facebook') =>
  resolvePublishPlan({
    draft: publishPlanDraftFromRow({
      id: 'draft-1',
      content_json,
      slot_data: { platform: { name: platform } },
    }) as PublishPlanDraft,
    platform,
    account: { boundAccountId: 'acct-1', accounts: null },
    publishOptions: null,
    mediaGenerated: null,
  });

const videoOnly = {
  copy: { caption: 'a clip' },
  creative: {
    mediaSuggestion: {
      mediaStatus: 'user_supplied',
      url: 'brand-1/uploads/clip.mp4',
      assetUrl: 'https://storage.example/brand-1/uploads/clip.mp4',
      mimeType: 'video/mp4',
    },
  },
};

const tallImage = {
  copy: { caption: 'tall' },
  creative: {
    mediaSuggestion: {
      assetUrl: 'https://storage.example/brand-1/tall.jpg',
      mimeType: 'image/jpeg',
      width: 1080,
      height: 1920,
    },
  },
};

const response = {
  draft_id: 'draft-1',
  status: 'approved',
  updated_at: '2026-12-28T10:00:02.000Z',
  format: 'REEL',
  formatChoice: null,
  publishable: true,
  blockers: [],
  needs_approval: false,
};

describe('useDraftFormatChoice', () => {
  beforeEach(() => {
    requestMock.mockReset();
  });

  it('reads the choice a video-only post waits on, with the options its platform offers', () => {
    const { result } = renderHook(() =>
      useDraftFormatChoice({ plan: planOf(videoOnly, 'instagram'), draftId: 'draft-1' }),
    );
    expect(result.current.formatChoice).toEqual({
      reason: 'video_only_post',
      options: ['publish_as_reel', 'replace_media'],
    });
    expect(result.current.aspectIssue).toBeNull();
  });

  it('reads an Instagram image out of proportion, with its ratio', () => {
    const { result } = renderHook(() =>
      useDraftFormatChoice({ plan: planOf(tallImage, 'instagram'), draftId: 'draft-1' }),
    );
    expect(result.current.formatChoice).toBeNull();
    expect(result.current.aspectIssue).toMatchObject({ ratio: '9:16', min: '4:5', max: '1.91:1' });
  });

  it('judges no proportion on another platform', () => {
    const { result } = renderHook(() =>
      useDraftFormatChoice({ plan: planOf(tallImage, 'facebook'), draftId: 'draft-1' }),
    );
    expect(result.current.aspectIssue).toBeNull();
  });

  it('posts the pick to the draft and hands the new state to the caller', async () => {
    requestMock.mockResolvedValueOnce(response);
    const onApplied = vi.fn();
    const { result } = renderHook(() =>
      useDraftFormatChoice({ plan: planOf(videoOnly, 'instagram'), draftId: 'draft-1', onApplied }),
    );
    let answer: unknown;
    await act(async () => {
      answer = await result.current.choose({
        choice: 'publish_as_reel',
        expected_updated_at: '2026-12-28T10:00:00.000Z',
      });
    });
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: formatChoicePath('draft-1'),
        method: 'POST',
        body: { choice: 'publish_as_reel', expected_updated_at: '2026-12-28T10:00:00.000Z' },
      }),
    );
    expect(answer).toEqual(response);
    expect(onApplied).toHaveBeenCalledWith(response);
    expect(result.current.choosing).toBeNull();
  });

  it('keeps a refusal for the surface to show, and sends nothing for an unsaved draft', async () => {
    requestMock.mockRejectedValueOnce(new Error('stale_state'));
    const { result, rerender } = renderHook(
      ({ draftId }: { draftId: string | null }) =>
        useDraftFormatChoice({ plan: planOf(videoOnly, 'instagram'), draftId }),
      { initialProps: { draftId: 'draft-1' as string | null } },
    );
    await act(async () => {
      expect(await result.current.choose({ choice: 'publish_as_reel' })).toBeNull();
    });
    expect(result.current.error?.message).toBe('stale_state');

    rerender({ draftId: null });
    requestMock.mockReset();
    await act(async () => {
      expect(await result.current.choose({ choice: 'publish_as_reel' })).toBeNull();
    });
    expect(requestMock).not.toHaveBeenCalled();
  });

  it('builds the path for a draft id', () => {
    expect(formatChoicePath('draft-1')).toBe('/api/organic/calendar/drafts/draft-1/format-choice');
  });
});
