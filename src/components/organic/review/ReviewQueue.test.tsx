import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ReviewQueueItem } from '@continuum/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

const decide = mock(async () => ({}));
let items: ReviewQueueItem[] = [];
const reviewQueueModule = await import('@/hooks/useReviewQueue');
mock.module('@/hooks/useReviewQueue', () => ({
  ...reviewQueueModule,
  useReviewQueue: () => ({ items, isLoading: false, error: null, decide }),
}));
mock.module('@/hooks/useStylesShelf', () => ({ useBrandStyles: () => ({ styles: [] }) }));
const { ReviewQueue } = await import('./ReviewQueue');
const item: ReviewQueueItem = {
  draftId: '11111111-1111-4111-8111-111111111111',
  brandId: '22222222-2222-4222-8222-222222222222',
  platform: 'instagram',
  scheduledAt: null,
  caption: 'Approved caption',
  media: { kind: 'video', url: 'https://example.test/a.mp4', posterUrl: null },
  creative: { concept: 'offer-direct' },
  createdAt: '2026-11-10T12:00:00Z',
  expectedUpdatedAt: '2026-11-10T13:00:00Z',
  audio: {
    provider: 'instagram',
    audioId: '123',
    accountId: 'ig-1',
    title: 'Review song',
    artist: null,
    coverUrl: null,
    previewUrl: null,
    durationMs: 90_000,
    songVolume: 30,
    videoVolume: 100,
    unavailablePolicy: 'publish_without',
  },
};
afterEach(cleanup);
beforeEach(() => {
  decide.mockClear();
  items = [item];
});

describe('review queue music approval', () => {
  it('shows the music intent and binds approval to the reviewed version', async () => {
    render(<ReviewQueue brandId={item.brandId} />);
    expect(screen.getByText('Review song')).toBeTruthy();
    expect(screen.getByText('Song 30 · Original video 100')).toBeTruthy();
    expect(screen.getByText(/May publish without music/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve →' }));
    await waitFor(() =>
      expect(decide).toHaveBeenCalledWith({
        draftId: item.draftId,
        decision: { decision: 'approve', expectedUpdatedAt: item.expectedUpdatedAt },
      }),
    );
  });
  it('refuses unversioned music even when approval comes from the keyboard', async () => {
    items = [{ ...item, expectedUpdatedAt: undefined }];
    render(<ReviewQueue brandId={item.brandId} />);
    fireEvent.keyDown(screen.getByRole('group', { name: /Right arrow approves/ }), {
      key: 'ArrowRight',
    });
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Reload this post'),
    );
    expect(decide).not.toHaveBeenCalled();
  });
});
