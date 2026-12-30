import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';
import { act, cleanup } from '@testing-library/react';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { renderHook } from '@/i18n/__tests__/render';
import { ApiError } from '@/lib/api/errors';
import { useCalendarStore } from '@/lib/organic/store';

const requestMock = vi.fn();
const show = vi.fn();
vi.mock('@/lib/api/http', () => ({
  http: { request: (...args: unknown[]) => requestMock(...args) },
}));
vi.mock('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));

import { useDeliveryCheck } from './useDeliveryCheck';

const ROW = '00000000-0000-4000-8000-0000000000a1';
const STAMP = '2026-12-29T19:00:00.000Z';
const unconfirmed = {
  id: 'card-1',
  backendDraftId: ROW,
  title: 'Promo de enero',
  summary: '',
  timeLabel: '1:00 PM',
  dateLabel: 'Tue, Dec 29',
  status: 'failed',
  platforms: ['facebook'],
  format: 'Post',
  objective: 'engagement',
  captionPreview: 'Inscripción sin costo',
  tags: [],
  mediaCount: 0,
  updatedAt: STAMP,
  publishError: 'Facebook may have published this post; check the page before retrying.',
  publishErrorCode: 'publish_unconfirmed',
} as OrganicCalendarDraft;

const current = () => useCalendarStore.getState().days[0].slots[0];
const response = (overrides: Record<string, unknown>) => ({
  draft_id: ROW,
  status: 'published',
  updated_at: '2026-12-29T19:06:00.000Z',
  outcome: 'published',
  platform_read: 'found',
  platform_post_id: 'fb_123',
  ...overrides,
});

function setup(publish = vi.fn(async () => {})) {
  const view = renderHook(() =>
    useDeliveryCheck({ draft: current(), card: current(), platformLabel: 'Facebook', publish }),
  );
  return { ...view, publish };
}

describe('useDeliveryCheck', () => {
  beforeEach(() => {
    requestMock.mockReset();
    show.mockReset();
    window.sessionStorage.clear();
    useCalendarStore.setState({
      days: [
        {
          id: '2026-12-29',
          label: 'Tue',
          dateLabel: 'Dec 29',
          suggestedTimes: [],
          slots: [structuredClone(unconfirmed)],
        },
      ],
      calendarRefetchNonce: 0,
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('remembers when the account was opened, for this tab', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const { result } = setup();
    expect(result.current.openedAt).toBeNull();
    act(() => result.current.openAccount('https://www.facebook.com/studiodemo'));
    expect(open).toHaveBeenCalledWith(
      'https://www.facebook.com/studiodemo',
      '_blank',
      'noopener,noreferrer',
    );
    expect(result.current.openedAt).toBeInstanceOf(Date);
    cleanup();
    const again = setup();
    expect(again.result.current.openedAt?.getTime()).toBe(result.current.openedAt?.getTime());
    open.mockRestore();
  });

  it('marks the post published only on what the Backend read, with no second send', async () => {
    requestMock.mockResolvedValue(response({}));
    const { result, publish } = setup();
    await act(async () => {
      await result.current.answer('published');
    });
    expect(requestMock.mock.calls[0][0]).toMatchObject({
      path: `/api/organic/calendar/drafts/${ROW}/delivery-check`,
      method: 'POST',
      body: { answer: 'published', expected_updated_at: STAMP },
    });
    expect(publish).not.toHaveBeenCalled();
    expect(current()).toMatchObject({
      status: 'published',
      platform_post_id: 'fb_123',
      updatedAt: '2026-12-29T19:06:00.000Z',
      deliveryConfirmation: { by: 'platform', postId: 'fb_123' },
    });
    expect(current().publishError).toBeUndefined();
    expect(show.mock.calls[0][0]).toMatchObject({
      title: 'Marked as published',
      description: 'We found it on Facebook. It won’t be sent again.',
      variant: 'success',
    });
    expect(useCalendarStore.getState().calendarRefetchNonce).toBeGreaterThan(0);
  });

  it('says so when the person meant to publish again but it was already live', async () => {
    requestMock.mockResolvedValue(response({ outcome: 'already_live' }));
    const { result, publish } = setup();
    await act(async () => {
      await result.current.answer('not_published');
    });
    expect(publish).not.toHaveBeenCalled();
    expect(current().status).toBe('published');
    expect(show.mock.calls[0][0].title).toBe('It was already live');
  });

  it('marks it on the person’s word only when the platform cannot be read', async () => {
    requestMock.mockResolvedValue(
      response({ platform_read: 'unavailable', platform_post_id: null }),
    );
    const { result } = setup();
    await act(async () => {
      await result.current.answer('published');
    });
    expect(current().deliveryConfirmation).toMatchObject({ by: 'person', postId: null });
    expect(show.mock.calls[0][0].description).toBe(
      'We can’t check Facebook from here, so we marked it on your word.',
    );
  });

  it('hands «Publicar de nuevo» to the ordinary publish, which asks before sending', async () => {
    requestMock.mockResolvedValue(
      response({
        status: 'approved',
        outcome: 'ready_to_publish',
        platform_read: 'not_found',
        platform_post_id: null,
      }),
    );
    const { result, publish } = setup();
    await act(async () => {
      await result.current.answer('not_published');
    });
    expect(publish).toHaveBeenCalledTimes(1);
    const [card] = publish.mock.calls[0] as unknown as [OrganicCalendarDraft];
    expect(card).toMatchObject({ id: 'card-1', status: 'draft' });
    expect(card.publishError).toBeUndefined();
    expect(show).not.toHaveBeenCalled();
  });

  it('keeps the row as it was and says what to do when the Backend refuses', async () => {
    requestMock.mockRejectedValue(
      new ApiError('not on platform', 409, 'not_on_platform', {
        error: 'not_on_platform',
      } as unknown as ApiError['payload']),
    );
    const { result } = setup();
    let answered: unknown = 'unset';
    await act(async () => {
      answered = await result.current.answer('published');
    });
    expect(answered).toBeNull();
    expect(result.current.errorKey).toBe('deliveryCheckNotOnPlatform');
    expect(result.current.checking).toBeNull();
    expect(current().status).toBe('failed');
    expect(show).not.toHaveBeenCalled();
  });

  it('does nothing for a row that was never saved', async () => {
    useCalendarStore.setState((state) => ({
      days: [{ ...state.days[0], slots: [{ ...unconfirmed, backendDraftId: undefined }] }],
    }));
    const { result } = setup();
    await act(async () => {
      await result.current.answer('published');
    });
    expect(requestMock).not.toHaveBeenCalled();
  });
});
