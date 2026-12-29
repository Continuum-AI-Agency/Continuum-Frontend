import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { createCalendarStoreStub } from '@/lib/organic/testing/calendarStoreStub';
import type { OrganicCalendarDraft } from './types';

// happy-dom does not expose SyntaxError on its window object, which crashes
// @testing-library/dom's querySelectorAll internals.
(globalThis as unknown as { window: { SyntaxError: typeof SyntaxError } }).window.SyntaxError =
  SyntaxError;

mock.module('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

// Real re-signing through the real hook — the media claim below is about whether an
// expired storage URL heals without a page reload, so the sign path stays live and
// only the HTTP boundary is stubbed.
const requestMock = mock((_args: { path: string; method?: string; body?: unknown }) =>
  Promise.resolve<unknown>({
    signedUrl: 'https://signed.example.com/fresh.png',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  }),
);

mock.module('@/lib/api/http', () => ({
  request: requestMock,
  http: { request: requestMock },
}));

mock.module('@/lib/organic/store', () =>
  createCalendarStoreStub({
    accountContext: { accountIds: {}, accountOptions: {}, brandId: 'brand-1' },
  }),
);

const { DraftHoverCardContent } = await import('./DraftHoverCardContent');
const { resetSignedUrlCache } = await import('@/lib/organic/hyperframeSign');

function baseDraft(overrides: Partial<OrganicCalendarDraft> = {}): OrganicCalendarDraft {
  return {
    id: 'draft-42',
    title: 'A post',
    summary: '',
    timeLabel: '9:00 AM',
    dateLabel: 'Mon, Jan 1',
    status: 'draft',
    platforms: ['instagram'],
    format: 'Post',
    objective: 'engagement',
    captionPreview: 'The caption the tester could not see',
    tags: [],
    mediaCount: 0,
    ...overrides,
  } as OrganicCalendarDraft;
}

const expiredMediaDraft = () =>
  baseDraft({
    publishingAssets: [
      {
        role: 'primary',
        kind: 'image',
        bucket: 'brand-profile-assets',
        storagePath: 'organic/brand-1/post.png',
        // Expired: this is what a persisted draft looks like an hour after it was made.
        storageUrl: '',
      },
    ],
  } as Partial<OrganicCalendarDraft>);

describe('DraftHoverCardContent', () => {
  beforeEach(() => {
    cleanup();
    requestMock.mockClear();
    resetSignedUrlCache();
  });

  afterAll(() => mock.restore());

  // #233a: the hover card rendered the gradient placeholder for any draft whose
  // signed URL had lapsed, and only a full page reload brought the media back.
  it('renders fresh media for a draft whose signed URL has expired — no reload', async () => {
    render(<DraftHoverCardContent draft={expiredMediaDraft()} />);

    // Before the re-sign resolves the resolver has nothing, so no <img> exists.
    const image = await waitFor(() => {
      const found = screen.getByRole('img');
      if (!found) throw new Error('no media rendered');
      return found;
    });
    expect(image.getAttribute('src')).toBe('https://signed.example.com/fresh.png');
  });

  it('keeps the preview compact and non-interactive', () => {
    render(<DraftHoverCardContent draft={baseDraft()} />);

    const preview = screen.getByTestId('planner-draft-hover-preview');
    expect(preview.className).toContain('max-w-[calc(100vw-2rem)]');
    expect(preview.querySelectorAll('button')).toHaveLength(0);
    expect(screen.getByText('Draft')).toBeTruthy();
    expect(screen.getByText('Instagram')).toBeTruthy();
    expect(screen.getByText('Post · Mon, Jan 1 · 9:00 AM')).toBeTruthy();
    expect(screen.getByText('Click to review')).toBeTruthy();
    expect(preview.querySelector('[style*=linear-gradient]')).toBeNull();
  });

  it('renders the caption when there is one', () => {
    render(<DraftHoverCardContent draft={baseDraft()} />);
    expect(screen.getByText('The caption the tester could not see')).toBeTruthy();
  });

  // An empty captionPreview (the persistence layer defaults it to '') used to render
  // an empty <p> — visually identical to a broken card.
  it('falls back to "No caption yet" for an empty caption', () => {
    render(<DraftHoverCardContent draft={baseDraft({ captionPreview: '   ' })} />);
    expect(screen.getByText('No caption yet')).toBeTruthy();
  });

  // Delivery feedback stays with the draft wherever it is previewed, hover or keyboard focus.
  it('shows why the last publish failed and what to do, without the platform message', () => {
    render(
      <DraftHoverCardContent
        draft={baseDraft({
          status: 'scheduled',
          publishError: '(#200) Requires pages_manage_posts permission',
        })}
      />,
    );
    const failure = screen.getByTestId('planner-draft-hover-publish-failure');
    expect(failure.textContent).toContain('Instagram permission missing');
    expect(failure.textContent).toContain('Reconnect with Facebook and accept all permissions.');
    expect(failure.textContent).not.toContain('pages_manage_posts');
    // The hover card stays non-interactive: the fix shortcut lives in the preview.
    expect(
      screen.getByTestId('planner-draft-hover-preview').querySelectorAll('a, button'),
    ).toHaveLength(0);
  });

  // o1: the hover on a failed post shows the full reason and its one action.
  it('carries the reason and the one action of a post that did not go out', () => {
    render(
      <DraftHoverCardContent
        draft={baseDraft({
          status: 'failed',
          platforms: ['tiktok'],
          publishError: 'spam_risk_too_many_posts',
          publishFailure: {
            kind: 'rate_limited',
            action: 'reschedule',
            platform: 'tiktok',
            locale: 'en',
            reason: 'TikTok limits how many posts an account makes from apps in 24 hours.',
          },
        })}
      />,
    );
    const failure = screen.getByTestId('planner-draft-hover-publish-failure');
    expect(failure.getAttribute('data-hover-failure')).toBe('rate_limited');
    expect(failure.textContent).toContain(
      'TikTok limits how many posts an account makes from apps in 24 hours.',
    );
    expect(failure.textContent).not.toContain('spam_risk');
    expect([...failure.querySelectorAll('button')].map((button) => button.textContent)).toEqual([
      'Reschedule',
    ]);
  });

  it('labels a published row with no provider post id as sent, not confirmed', () => {
    render(
      <DraftHoverCardContent draft={baseDraft({ status: 'published', platform_post_id: null })} />,
    );
    expect(screen.getByText('Sent, not confirmed')).toBeTruthy();
    expect(
      screen.getByText(
        'Instagram has not confirmed the post yet. Do not publish it again; refresh the planner in a few minutes to see the result.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Published')).toBeNull();
  });

  it('labels a published row with its provider post id as published', () => {
    render(
      <DraftHoverCardContent
        draft={baseDraft({ status: 'published', platform_post_id: 'ig-1' })}
      />,
    );
    expect(screen.getByText('Published')).toBeTruthy();
    expect(screen.queryByText('Sent, not confirmed')).toBeNull();
    expect(screen.queryByTestId('planner-draft-hover-publish-failure')).toBeNull();
  });
});
