import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { render as renderInDom } from '@/i18n/__tests__/render';
import { publishAccountsKey } from '@/lib/organic/publishTargets';
import { createCalendarStoreStub } from '@/lib/organic/testing/calendarStoreStub';
import { CreativeWorkspaceProvider, useCreativeWorkspace } from '../CreativeWorkspaceContext';

// happy-dom does not expose SyntaxError on its window object, which causes
// @testing-library/dom's querySelectorAll internals to crash. Polyfill it.
(globalThis as unknown as { window: { SyntaxError: typeof SyntaxError } }).window.SyntaxError =
  SyntaxError;

// next/image uses querySelectorAll internally in this happy-dom version.
// Replace with a plain <img> so the test environment doesn't crash.
mock.module('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import {
  reportDraftMediaMissing,
  resetDraftMediaMissing,
} from '@/components/organic/hooks/useDraftMediaMissing';
import { AiStudioHandoffProvider } from './AiStudioHandoffContext';
import { CalendarDraftCard } from './CalendarDraftCard';
import { makeCalendarDay } from './calendar-utils';
import { draftMediaIdentity } from './DraftCardMedia';
import type { OrganicCalendarDay, OrganicCalendarDraft } from './types';

type RequestOptions = { path: string; method?: string; body?: Record<string, unknown> };
const requestCalls: RequestOptions[] = [];
const request = mock(async (opts: RequestOptions) => {
  requestCalls.push(opts);
  return { updated_at: 'T1' };
});
mock.module('@/lib/api/http', () => ({ request, http: { request } }));

const storeDays: OrganicCalendarDay[] = [];
const store = {
  updateDraft: mock(),
  bulkDeleteDrafts: mock(),
  duplicateDraft: mock(),
  beginEditingDraft: mock((_id: string) => undefined),
  days: storeDays,
  accountContext: { accountIds: { linkedin: 'li-acct' }, accountOptions: {}, brandId: 'b1' },
};

mock.module('@/lib/organic/store', () => createCalendarStoreStub(store));

// Status transitions go through the server, never a local store flip: "Approve & Schedule" drives
// POST /approve → PATCH status=scheduled, and "Move back to draft" PATCHes status=draft. A local
// flip made the card lie — it rendered "Scheduled"/"Draft" while the server row was unchanged, so
// the scheduled-publish poller either never saw the post or published one the user had pulled.
const approveAndSchedule = mock(async () => true);
const unschedule = mock(async () => true);

mock.module('@/components/organic/hooks/useApproveScheduleDraft', () => ({
  useApproveScheduleDraft: () => ({ approveAndSchedule, isApproving: false }),
}));

mock.module('@/components/organic/hooks/useUnscheduleDraft', () => ({
  useUnscheduleDraft: () => ({ unschedule, isUnscheduling: false }),
}));

mock.module('@/components/ui/context-menu', () => ({
  ContextMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ContextMenuTrigger: ({ children, render }: { children?: ReactNode; render?: ReactNode }) => (
    <>{render ?? children}</>
  ),
  ContextMenuContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ContextMenuLabel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ContextMenuSeparator: () => <hr />,
  ContextMenuItem: ({
    children,
    onSelect,
    className,
    disabled,
  }: {
    children: ReactNode;
    onSelect?: () => void;
    className?: string;
    disabled?: boolean;
  }) => (
    <button type="button" className={className} disabled={disabled} onClick={() => onSelect?.()}>
      {children}
    </button>
  ),
}));

mock.module('@/components/ui/hover-card', () => ({
  HoverCard: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HoverCardTrigger: ({ children, render }: { children?: ReactNode; render?: ReactNode }) => (
    <>{render ?? children}</>
  ),
  HoverCardContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

mock.module('@/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children, render }: { children?: ReactNode; render?: ReactNode }) => (
    <>{render ?? children}</>
  ),
  TooltipContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

mock.module('@/components/ui/progress', () => ({
  Progress: () => <div data-testid="progress" />,
}));

mock.module('@/components/ui/ToastProvider', () => ({
  useToast: () => ({ show: mock() }),
  useToastContext: () => ({ show: mock() }),
}));

mock.module('@/components/organic/hooks/usePublishDraft', () => ({
  usePublishDraft: () => ({
    publish: mock(),
    retryPublish: mock(),
    isPublishing: false,
    stage: null,
    pollingAttempt: 0,
    tokenExpired: false,
    error: null,
  }),
}));

mock.module('@/components/organic/hooks/useProgressAnimation', () => ({
  useProgressAnimation: () => null,
}));

mock.module('./DraftHoverCardContent', () => ({
  DraftHoverCardContent: () => <div data-testid="hover-preview" />,
}));

// The brand's posting accounts, already cached: the card names its account by handle and
// makes no request of its own for them.
const ACCOUNT_ID = '6f1c0b9e-0000-4000-8000-000000000001';
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
queryClient.setQueryData(publishAccountsKey('b1'), {
  accounts: [
    {
      id: ACCOUNT_ID,
      platform: 'instagram',
      handle: 'acme_a',
      displayName: 'Acme',
      avatarUrl: null,
      needsReauth: false,
      isDefault: true,
    },
  ],
});
function QueryWrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
const render = (ui: ReactElement) => renderInDom(ui, { wrapper: QueryWrapper });

const draft: OrganicCalendarDraft = {
  id: 'draft-1',
  title: 'Draft title',
  summary: 'Draft summary',
  timeLabel: '9:00 AM',
  dateLabel: 'Mon, Jan 1',
  status: 'draft',
  platforms: ['instagram'],
  format: 'Post',
  objective: 'Engagement',
  captionPreview: 'Caption text',
  tags: [],
  mediaCount: 1,
};

describe('CalendarDraftCard', () => {
  beforeEach(() => {
    // Reset only the store spies' call history between tests. A global
    // mock.restore() here would unregister the mock.module() stubs above,
    // letting real modules leak in and cross-contaminate sibling tests.
    store.updateDraft.mockClear();
    store.bulkDeleteDrafts.mockClear();
    store.beginEditingDraft.mockClear();
    approveAndSchedule.mockClear();
    unschedule.mockClear();
    requestCalls.length = 0;
    storeDays.length = 0;
  });

  afterEach(() => {
    cleanup();
  });

  it('clicking the card focuses the side editor via onSelect', () => {
    const onSelect = mock();
    const { container } = render(
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={onSelect}
        onToggleSelection={mock()}
      />,
    );

    const cardButton = container.querySelector('button[aria-pressed]');
    expect(cardButton).toBeTruthy();
    if (!cardButton) return;

    fireEvent.click(cardButton);
    expect(onSelect).toHaveBeenCalledWith('draft-1');
  });

  // #233b: "Open in editor" used to be plain selection, which does nothing at all on
  // the card that is already selected — the normal case after one click.
  it('"Open in editor" raises the edit intent rather than merely selecting', () => {
    const onSelect = mock();
    render(
      <CalendarDraftCard
        draft={draft}
        isSelected
        isMultiSelected={false}
        onSelect={onSelect}
        onToggleSelection={mock()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open in editor' }));

    expect(store.beginEditingDraft).toHaveBeenCalledWith('draft-1');
  });

  // A quick edit should bring the card into the panel, not force it into edit mode.
  it('a quick edit selects without raising an edit intent', () => {
    render(
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    fireEvent.click(screen.getAllByText('Time: 1:00 PM')[0]);

    expect(store.beginEditingDraft).not.toHaveBeenCalled();
  });

  // A15/C9: the card had its own platform list that changed only the browser's copy of a
  // grouped card. Platforms change in the review panel's selector, so the menu opens it.
  it('"Change platforms…" opens the review panel and writes nothing itself', () => {
    const onSelect = mock();
    render(
      <CalendarDraftCard
        draft={{ ...draft, backendDraftId: 'srv-1' }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={onSelect}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.queryByText(/^Platform: /)).toBeNull();
    fireEvent.click(screen.getByText('Change platforms…'));

    expect(onSelect).toHaveBeenCalledWith('draft-1');
    expect(store.updateDraft).not.toHaveBeenCalled();
    expect(requestCalls).toHaveLength(0);
  });

  it('retry generation action calls onRegenerate', () => {
    const onSelect = mock();
    const onRegenerate = mock();
    render(
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={onSelect}
        onToggleSelection={mock()}
        onRegenerate={onRegenerate}
      />,
    );

    fireEvent.click(screen.getAllByText('Regenerate')[0]);

    expect(onRegenerate).toHaveBeenCalledWith('draft-1');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('applies a quick time preset directly from the context menu', () => {
    const onSelect = mock();
    render(
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={onSelect}
        onToggleSelection={mock()}
      />,
    );

    fireEvent.click(screen.getAllByText('Time: 1:00 PM')[0]);

    expect(store.updateDraft).toHaveBeenCalledTimes(1);
    const updater = store.updateDraft.mock.calls[0]?.[1] as (
      currentDraft: OrganicCalendarDraft,
    ) => OrganicCalendarDraft;
    expect(updater(draft).timeLabel).toBe('1:00 PM');
    expect(onSelect).toHaveBeenCalledWith('draft-1');
  });

  it('saves a time preset on a draft with a row through the field route, on its own day', async () => {
    const saved = { ...draft, backendDraftId: 'srv-1', updatedAt: 'T0' };
    storeDays.push({ ...makeCalendarDay('2030-01-07'), slots: [saved] });
    render(
      <CalendarDraftCard
        draft={saved}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    fireEvent.click(screen.getAllByText('Time: 1:00 PM')[0]);

    await waitFor(() => expect(requestCalls).toHaveLength(1));
    expect(requestCalls[0]).toMatchObject({
      path: '/api/organic/calendar/drafts/srv-1/fields',
      method: 'PATCH',
      body: { dayId: '2030-01-07', timeOfDay: '13:00', expected_updated_at: 'T0' },
    });
  });

  // C7 / end state 8-9: one card per group, saying every platform it goes to and the account.
  describe('a grouped card', () => {
    const grouped: OrganicCalendarDraft = {
      ...draft,
      backendDraftId: 'srv-1',
      groupId: 'group-1',
      targetAccountId: ACCOUNT_ID,
      platforms: ['instagram', 'tiktok'],
      groupMembers: [
        { backendDraftId: 'srv-1', platform: 'instagram', status: 'draft', accountId: ACCOUNT_ID },
        {
          backendDraftId: 'srv-2',
          platform: 'tiktok',
          status: 'draft',
          accountId: null,
          draft: {
            ...draft,
            id: 'draft-1::tiktok',
            backendDraftId: 'srv-2',
            platforms: ['tiktok'],
          },
        },
      ],
    };

    it('carries the contract attributes the benches read', () => {
      const { container } = render(
        <CalendarDraftCard
          draft={grouped}
          isSelected={false}
          isMultiSelected={false}
          onSelect={mock()}
          onToggleSelection={mock()}
        />,
      );
      const card = container.querySelector('[data-draft-card]');
      expect(card?.getAttribute('data-group-id')).toBe('group-1');
      expect(card?.getAttribute('data-backend-draft-id')).toBe('srv-1');
    });

    it('shows one brand mark per platform and the account by handle, never its id', () => {
      const { container } = render(
        <CalendarDraftCard
          draft={grouped}
          isSelected={false}
          isMultiSelected={false}
          onSelect={mock()}
          onToggleSelection={mock()}
        />,
      );
      const platforms = container.querySelector('[data-card-platforms]');
      expect(platforms?.querySelectorAll('[aria-hidden="true"]')).toHaveLength(2);
      expect(platforms?.textContent).toContain('Instagram, TikTok');
      expect(container.querySelector('[data-card-account]')?.textContent).toBe('@acme_a');
      expect(container.textContent).not.toContain(ACCOUNT_ID);
    });

    it('offers to publish every platform of the group', () => {
      render(
        <CalendarDraftCard
          draft={{ ...grouped, publishingAssets: [] }}
          isSelected={false}
          isMultiSelected={false}
          onSelect={mock()}
          onToggleSelection={mock()}
        />,
      );
      expect(screen.getByText(/^Publish to 2 platforms/)).toBeTruthy();
    });
  });

  // K8: the card shows the caption that gets sent, hashtags included.
  it('shows the caption its first platform receives, hashtags included', () => {
    const { container } = render(
      <CalendarDraftCard
        draft={{ ...draft, hashtags: { high: ['#launch'], medium: [], low: [] } }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );
    expect(container.textContent).toContain('#launch');
  });

  it('exposes a custom time picker entry that defers mutation to the popover', () => {
    // The custom-time flow is deferred to the popover's Set button (not a direct
    // store mutation). Assert the entry is present; the popover itself is a Radix
    // portal exercised elsewhere.
    render(
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.getAllByText('Time: Custom...')[0]).toBeTruthy();
    expect(store.updateDraft).not.toHaveBeenCalled();
  });

  it('only allows marking as scheduled when the time is valid', () => {
    const invalidTimeDraft: OrganicCalendarDraft = {
      ...draft,
      id: 'draft-2',
      timeLabel: '9 AM',
    };

    const { rerender } = render(
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    fireEvent.click(screen.getAllByText('Approve & Schedule')[0]);
    expect(approveAndSchedule).toHaveBeenCalledTimes(1);
    // The status must never be flipped locally — only the server chain may move it.
    expect(store.updateDraft).not.toHaveBeenCalled();

    rerender(
      <CalendarDraftCard
        draft={invalidTimeDraft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    fireEvent.click(screen.getAllByText('Approve & Schedule')[0]);
    expect(approveAndSchedule).toHaveBeenCalledTimes(1);
  });

  it('moves back to draft through the server so a scheduled publish is really cancelled', () => {
    render(
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    fireEvent.click(screen.getAllByText('Move back to draft')[0]);
    expect(unschedule).toHaveBeenCalledTimes(1);
    expect(store.updateDraft).not.toHaveBeenCalled();
  });

  it('clear failure button invokes onClearFailure for failed drafts', () => {
    const failedDraft: OrganicCalendarDraft = {
      ...draft,
      id: 'draft-failed',
      status: 'failed',
      generationError: 'Failed to generate post',
    };
    const onClearFailure = mock();

    render(
      <CalendarDraftCard
        draft={failedDraft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
        onClearFailure={onClearFailure}
      />,
    );

    fireEvent.click(screen.getByText('Clear'));
    expect(onClearFailure).toHaveBeenCalledWith('draft-failed');
  });

  it('shows why a scheduled publish failed, without offering a media regenerate', () => {
    const failedDraft: OrganicCalendarDraft = {
      ...draft,
      id: 'draft-publish-failed',
      status: 'failed',
      publishError: '(#10) Application does not have permission for this action',
    };

    render(
      <CalendarDraftCard
        draft={failedDraft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
        onRegenerate={mock()}
        onClearFailure={mock()}
      />,
    );

    expect(screen.getByText('Publish failed')).toBeTruthy();
    expect(
      screen.getByText(
        'Instagram permission missing. Reconnect with Facebook and accept all permissions.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Retry')).toBeNull();
    // One action per failure (o3): the fix, not a cancel. «Move back to draft» stays in the menu.
    const actions = document.querySelectorAll('[data-card-failure] [data-failure-action]');
    expect(actions).toHaveLength(1);
    expect(actions[0]?.textContent).toBe('Connect with Facebook');
    expect(screen.queryByText('Cancel schedule')).toBeNull();
    fireEvent.click(screen.getAllByText('Move back to draft')[0]);
    expect(unschedule).toHaveBeenCalledWith(failedDraft);
  });

  it('settles a send that may be live before any publish: one check action, publish off', () => {
    render(
      <CalendarDraftCard
        draft={{
          ...draft,
          id: 'draft-unconfirmed',
          backendDraftId: 'row-unconfirmed',
          status: 'failed',
          platforms: ['facebook'],
          publishError: 'Facebook may have published this post; check the page before retrying.',
          publishErrorCode: 'publish_unconfirmed',
        }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    const box = document.querySelector('[data-card-failure]');
    expect(box?.getAttribute('data-card-failure-tone')).toBe('unconfirmed');
    expect(box?.textContent).toContain('Not confirmed');
    expect(box?.textContent).toContain(
      'We don’t know if it went out. Check the account before you publish it again.',
    );
    expect(box?.querySelector('[data-failure-action]')?.textContent).toBe('Check the account');
    const publishItem = screen
      .getAllByRole('button')
      .find((button) => button.textContent?.startsWith('Publish to'));
    expect(publishItem?.hasAttribute('disabled')).toBe(true);
  });

  it('says before publishing that a video-only post needs a format, and converts nothing', () => {
    render(
      <CalendarDraftCard
        draft={
          {
            ...draft,
            id: 'draft-video-only',
            format: 'POST',
            mediaSuggestion: {
              mediaStatus: 'user_supplied',
              url: 'brand-1/uploads/clip.mp4',
              assetUrl: 'https://storage.example/brand-1/uploads/clip.mp4',
              mimeType: 'video/mp4',
            },
          } as OrganicCalendarDraft
        }
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    const box = document.querySelector('[data-card-failure]');
    expect(box?.getAttribute('data-card-failure')).toBe('format_choice');
    expect(box?.getAttribute('data-card-failure-tone')).toBe('prepublish');
    expect(box?.textContent).toContain('Before publishing');
    expect(box?.querySelector('[data-failure-action]')?.textContent).toBe('Choose format');
    // The compact week card carries the same single action as a chip.
    expect(
      document.querySelector('[data-card-failure-chip="format_choice"] [data-failure-action]')
        ?.textContent,
    ).toBe('Choose format');
  });

  // Publish-now hands a failed claim back to its pre-claim status, so the card is not `failed`
  // and used to show nothing. The reason now stays on it until a publish succeeds.
  it.each([
    'draft',
    'scheduled',
  ] as const)('shows why the last publish failed on a %s card', (status) => {
    render(
      <CalendarDraftCard
        draft={{ ...draft, status, publishError: '(#200) Permissions error' }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.getByText('Last publish failed')).toBeTruthy();
    expect(screen.getByText('Instagram permission missing')).toBeTruthy();
  });

  // Billing lock (owner, 2026-12-29): the Backend's words replace «Scheduled» on the chip and in
  // the compact card's screen-reader status.
  it('shows a paused post as paused, in the words the Backend sent', () => {
    const { container } = render(
      <CalendarDraftCard
        draft={{
          ...draft,
          status: 'scheduled',
          publishPause: { state: 'paused', label: 'En pausa hasta que se pague' },
        }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.getAllByText('En pausa hasta que se pague').length).toBeGreaterThan(0);
    expect(screen.queryByText('Scheduled')).toBeNull();
    expect(
      Array.from(container.querySelectorAll('.sr-only')).some(
        (node) => node.textContent === 'En pausa hasta que se pague',
      ),
    ).toBe(true);
  });

  it('names a post sent back for a new time by its action, the whole sentence as the hint', () => {
    const long = 'Estuvo en pausa por el pago más de un día: elige una nueva fecha';
    const { container } = render(
      <CalendarDraftCard
        draft={{
          ...draft,
          status: 'draft',
          publishPause: { state: 'needs_new_time', label: long, short: 'Elige una nueva fecha' },
        }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.getByText('Elige una nueva fecha')).toBeTruthy();
    expect(container.querySelector(`[title="${long}"]`)).toBeTruthy();
  });

  it('keeps a published card free of an old publish failure', () => {
    render(
      <CalendarDraftCard
        draft={{ ...draft, status: 'published', publishError: '(#200) Permissions error' }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.queryByText('Instagram permission missing')).toBeNull();
  });

  it('marks a published card with no provider post id as sent, not confirmed', () => {
    const { container } = render(
      <CalendarDraftCard
        draft={{ ...draft, status: 'published', platform_post_id: null }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.getByTestId('draft-card-delivery-unconfirmed').textContent).toBe(
      'Sent, not confirmed',
    );
    // The compact card's screen-reader status says the same, never "Published".
    expect(
      Array.from(container.querySelectorAll('.sr-only')).some(
        (node) => node.textContent === 'Sent, not confirmed',
      ),
    ).toBe(true);
  });

  it('marks a draft placed from Live, and only that one', () => {
    render(
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );
    expect(screen.queryByTestId('draft-card-from-live')).toBeNull();
    cleanup();
    render(
      <CalendarDraftCard
        draft={{
          ...draft,
          liveOrigin: {
            surface: 'creative_card',
            canvasId: null,
            chatSessionId: null,
            moduleId: null,
            projectName: 'Example project',
          },
        }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );
    expect(screen.getByTestId('draft-card-from-live').textContent).toBe('From Live');
  });

  it('keeps a delivered card free of the unconfirmed note', () => {
    render(
      <CalendarDraftCard
        draft={{ ...draft, status: 'published', platform_post_id: 'ig-1' }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.queryByTestId('draft-card-delivery-unconfirmed')).toBeNull();
  });

  it('invokes the onMouseEnter hover callback for the preview surface', () => {
    const onMouseEnter = mock();
    const { container } = render(
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
        onMouseEnter={onMouseEnter}
      />,
    );
    const cardButton = container.querySelector('button[aria-pressed]');
    expect(cardButton).toBeTruthy();
    if (!cardButton) return;

    fireEvent.mouseEnter(cardButton);
    expect(onMouseEnter).toHaveBeenCalledTimes(1);
  });

  // The compact card is a container query, not a prop (a prop would re-render every memoised
  // week cell). What the test DOM can prove is the contract the query switches between: the
  // card is its own size container, the compact line names the status and format, and the
  // detail block it folds away is one element.
  it('is a size container whose compact line names the status and the format', () => {
    const { container } = render(
      <CalendarDraftCard
        draft={{ ...draft, format: 'Reel' }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    const card = container.querySelector('button[data-draft-id="draft-1"]');
    expect(card?.className).toContain('@container/draft-card');
    const compactLine = card?.querySelector('[class*="@max-[14rem]/draft-card:inline-flex"]');
    expect(compactLine?.textContent).toContain('Reel');
    expect(compactLine?.querySelector('[title]')).toBeTruthy();
    const detail = screen
      .getByText('Caption text')
      .closest('[class*="@max-[14rem]/draft-card:hidden"]');
    expect(detail).toBeTruthy();
  });

  // A week column beside the preview is ~6rem of card. The time used to truncate there
  // ("10:0…") while the decorative glyphs kept their room.
  it('never shrinks the compact time: the format glyph, then the status dot, give way first', () => {
    const { container } = render(
      <CalendarDraftCard
        draft={{ ...draft, timeLabel: '12:45 PM', format: 'Reel' }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    const time = container.querySelector('[data-card-time]');
    expect(time?.textContent).toBe('12:45 PM');
    expect(time?.className).toContain('shrink-0');
    expect(time?.className).toContain('whitespace-nowrap');
    expect(time?.className).toContain('tabular-nums');
    expect(time?.className).not.toContain('truncate');
    const compactLine = container.querySelector('[class*="@max-[14rem]/draft-card:inline-flex"]');
    expect(compactLine?.querySelector('svg')?.getAttribute('class')).toContain(
      '@max-[7rem]/draft-card:hidden',
    );
    expect(compactLine?.querySelector('[title]')?.className).toContain(
      '@max-[5.5rem]/draft-card:hidden',
    );
    // The dot can go; the status it names cannot.
    expect(compactLine?.textContent).toContain('Draft');
  });

  it('keeps a status strip and a needs-media marker on a compact draft that has no media', () => {
    const { container } = render(
      <CalendarDraftCard
        draft={{ ...draft, mediaSuggestion: { mediaStatus: 'pending' } }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    const card = container.querySelector('button[data-draft-id="draft-1"]');
    expect(card?.querySelector('[class*="@max-[14rem]/draft-card:block"]')).toBeTruthy();
    const compactLine = card?.querySelector('[class*="@max-[14rem]/draft-card:inline-flex"]');
    expect(compactLine?.querySelector('[title="Needs media"]')?.textContent).toBe('Needs media');
  });

  it('shows no needs-media marker once the draft is scheduled', () => {
    const { container } = render(
      <CalendarDraftCard
        draft={{ ...draft, status: 'scheduled', mediaSuggestion: { mediaStatus: 'pending' } }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(container.querySelector('[title="Needs media"]')).toBeNull();
  });

  it('keeps Retry on a failed card in the compact layout without selecting the card', () => {
    const onRegenerate = mock((_id: string) => undefined);
    const onSelect = mock((_id: string) => undefined);
    render(
      <CalendarDraftCard
        draft={{ ...draft, status: 'failed' }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={onSelect}
        onToggleSelection={mock()}
        onRegenerate={onRegenerate}
      />,
    );

    const retry = screen.getByText('Retry');
    expect(retry.closest('[class*="@max-[14rem]/draft-card:flex"]')).toBeTruthy();
    fireEvent.click(retry);
    expect(onRegenerate).toHaveBeenCalledWith('draft-1');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('outlines the selected card so a failed card ring cannot hide the selection', () => {
    const { container } = render(
      <CalendarDraftCard
        draft={{ ...draft, status: 'failed' }}
        isSelected
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    const card = container.querySelector('button[data-draft-id="draft-1"]');
    expect(card?.className).toContain('outline-2!');
    expect(card?.className).toContain('outline-offset-1');
    expect(card?.className).toContain('outline-primary!');
    expect(card?.getAttribute('aria-pressed')).toBe('true');
  });

  it('makes its own button the drag activator, so the card is one tab stop', () => {
    const activatorRef = mock((_node: HTMLElement | null) => undefined);
    const { container } = render(
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
        dragActivatorRef={activatorRef}
        dragActivatorAttributes={{
          'aria-roledescription': 'draggable',
          'aria-describedby': 'dnd-instructions',
        }}
      />,
    );

    const card = container.querySelector('button[data-draft-id="draft-1"]');
    expect(activatorRef).toHaveBeenCalledWith(card);
    expect(card?.getAttribute('aria-roledescription')).toBe('draggable');
    expect(card?.getAttribute('aria-describedby')).toBe('dnd-instructions');
    expect(card?.getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the hover-only Regenerate shortcut out of the tab order', () => {
    render(
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
        onRegenerate={mock()}
      />,
    );

    expect(screen.getByLabelText('Regenerate draft').getAttribute('tabindex')).toBe('-1');
  });

  it("shows an explicit 'Text only' state for a pending draft with no media or storyboard", () => {
    const textOnly: OrganicCalendarDraft = {
      ...draft,
      id: 'draft-text-only',
      // mediaCount intentionally 1 to prove the chip no longer keys off it.
      mediaCount: 1,
      mediaSuggestion: { mediaStatus: 'pending' },
    };

    render(
      <CalendarDraftCard
        draft={textOnly}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.getByText('Text only — no media yet')).toBeTruthy();
    expect(screen.queryByText('Blueprint ready')).toBeNull();
  });

  // M-03: the sentence and the action shared one non-wrapping row, and only the action was
  // `shrink-0` — so at the planner's narrowest column "Enrich" was clipped to "En…". The
  // sentence yields (min-w-0 + truncate) and the row wraps; the action never shrinks.
  it('lets the text-only sentence truncate so the Enrich action keeps its full width', () => {
    const textOnly: OrganicCalendarDraft = {
      ...draft,
      id: 'draft-enrich-width',
      backendDraftId: 'be-enrich',
      mediaSuggestion: { mediaStatus: 'pending' },
    };

    render(
      <CalendarDraftCard
        draft={textOnly}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
        onEnrich={mock()}
      />,
    );

    const sentence = screen.getByText('Text only — no media yet');
    expect(sentence.className).toContain('min-w-0');
    expect(sentence.className).toContain('truncate');
    expect(sentence.parentElement?.className).toContain('flex-wrap');

    const enrich = screen.getByText('Enrich');
    expect(enrich.className).toContain('shrink-0');
  });

  describe('an empty draft', () => {
    function Brief() {
      const workspace = useCreativeWorkspace();
      return (
        <output data-testid="brief" data-surface={workspace?.surface}>
          {workspace?.brief}
        </output>
      );
    }

    // The shape the Planner "New" button saves: a title, nothing else.
    const stub: OrganicCalendarDraft = {
      ...draft,
      id: 'draft-stub',
      backendDraftId: 'd4c93d67-0000-4000-8000-000000000001',
      title: 'New Instagram post',
      captionPreview: '',
      hasCopy: false,
      mediaStage: 'text_only',
      mediaCount: 0,
    };
    const renderCard = (target: OrganicCalendarDraft) =>
      render(
        <CreativeWorkspaceProvider brandId="b1">
          <Brief />
          <CalendarDraftCard
            draft={target}
            isSelected={false}
            isMultiSelected={false}
            onSelect={mock()}
            onToggleSelection={mock()}
            onEnrich={mock()}
          />
        </CreativeWorkspaceProvider>,
      );

    it('hands an empty draft to chat for review without writing or generating copy', () => {
      renderCard(stub);

      expect(screen.getByText('Empty draft — nothing written yet')).toBeTruthy();
      // Enrich builds a blueprint from copy, and this draft has none.
      expect(screen.queryByText('Enrich')).toBeNull();
      expect(screen.queryByText('Text only — no media yet')).toBeNull();

      fireEvent.click(screen.getByText('Generate with AI'));

      const brief = screen.getByTestId('brief');
      expect(brief.getAttribute('data-surface')).toBe('chat');
      expect(brief.textContent).toContain('Write copy for draft ' + stub.backendDraftId);
      expect(brief.textContent).toContain('Show it before saving.');
      expect(brief.textContent).toContain(stub.title);
      expect(store.updateDraft).not.toHaveBeenCalled();
      expect(requestCalls).toHaveLength(0);
    });

    it('reads an approved plan placement as needing copy, and offers Generate copy', () => {
      renderCard({ ...stub, id: 'draft-plan', brief: 'Show the cost of manual invoicing.' });

      expect(screen.getByText('Needs copy')).toBeTruthy();
      expect(screen.getByText('Generate copy').getAttribute('role')).toBe('button');
      expect(screen.queryByText('Generate with AI')).toBeNull();
    });

    it('holds the action until the draft has a row to write into', () => {
      renderCard({ ...stub, backendDraftId: undefined });

      expect(screen.getByText('Empty draft — nothing written yet')).toBeTruthy();
      expect(screen.queryByText('Generate with AI')).toBeNull();
    });

    it('keeps Enrich for a text-only draft that already has its copy', () => {
      renderCard({ ...stub, captionPreview: 'Written', hasCopy: true });

      expect(screen.getByText('Enrich')).toBeTruthy();
      expect(screen.queryByText('Generate with AI')).toBeNull();
    });
  });

  it("shows the storyboard + 'Blueprint ready' pill for a pending draft with a persisted storyboard", () => {
    const withStoryboard: OrganicCalendarDraft = {
      ...draft,
      id: 'draft-storyboard',
      mediaCount: 1,
      mediaSuggestion: {
        mediaStatus: 'pending',
        storyboard: [
          {
            role: 'primary',
            bucket: 'brand-profile-assets',
            storagePath: 'organic/d/preview/1.png',
            storageUrl: 'https://signed.example.com/1.png',
          },
        ],
      },
    };

    render(
      <CalendarDraftCard
        draft={withStoryboard}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.getByText('Blueprint ready')).toBeTruthy();
    expect(screen.getByAltText('Storyboard frame 1')).toBeTruthy();
    expect(screen.queryByText('Text only — no media yet')).toBeNull();
  });

  it('offers both the render queue and Canvas editing for prepared reel clips', () => {
    const preparedReel: OrganicCalendarDraft = {
      ...draft,
      id: 'draft-reel-ready',
      backendDraftId: 'backend-draft-1',
      updatedAt: '2026-09-22T00:00:00Z',
      mediaStage: 'storyboard_ready',
      mediaSuggestion: {
        mediaStatus: 'pending',
        reel: {
          generated: false,
          composition: {
            id: 'composition-1',
            brandId: 'brand-1',
            draftId: 'backend-draft-1',
            roomId: 'room-1',
            timelineNodeId: 'timeline-1',
            publishNodeId: 'publish-1',
            revision: 1,
            status: 'clips_ready',
            isCurrent: true,
            sourceFingerprint: 'sha256:abc',
            openHref: '/ai-studio?roomId=room-1&focusNodeId=timeline-1',
            returnHref: '/organic?tab=planner&draftId=backend-draft-1',
            createdAt: '2026-07-22T12:00:00.000Z',
            updatedAt: '2026-07-22T12:00:00.000Z',
          },
        },
      },
    };
    const onStitch = mock();
    const onRealize = mock();

    render(
      <AiStudioHandoffProvider onOpen={mock()}>
        <CalendarDraftCard
          draft={preparedReel}
          isSelected={false}
          isMultiSelected={false}
          onSelect={mock()}
          onToggleSelection={mock()}
          onStitch={onStitch}
          onRealize={onRealize}
        />
      </AiStudioHandoffProvider>,
    );

    fireEvent.click(screen.getByText('Ready to render'));
    // One wording everywhere: the stage action and the context menu say the same thing.
    const studioActions = screen.getAllByText('Create in Canvas');
    expect(studioActions).toHaveLength(2);
    fireEvent.click(studioActions[0]);
    expect(onStitch).toHaveBeenCalledWith('draft-reel-ready');
    expect(onRealize).toHaveBeenCalledWith('draft-reel-ready');
  });

  it('does not offer a Studio action when no brand handoff is available', () => {
    const onRealize = mock();
    render(
      <CalendarDraftCard
        draft={{ ...draft, backendDraftId: 'server-1', mediaStage: 'storyboard_ready' }}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
        onRealize={onRealize}
      />,
    );
    expect(screen.queryByText('Create in Canvas')).toBeNull();
  });

  it('shows a generating indicator while media is generating', () => {
    const generating: OrganicCalendarDraft = {
      ...draft,
      id: 'draft-generating',
      generationStage: 'Generating media…',
      mediaSuggestion: { mediaStatus: 'generating' },
    };

    render(
      <CalendarDraftCard
        draft={generating}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.getByText('Generating media…')).toBeTruthy();
    expect(screen.queryByText('Text only — no media yet')).toBeNull();
  });

  it('does not render a text-only state when the draft has realized publishing assets', () => {
    const realized: OrganicCalendarDraft = {
      ...draft,
      id: 'draft-realized',
      mediaCount: 0,
      mediaSuggestion: { mediaStatus: 'ready' },
      publishingAssets: [
        {
          role: 'primary',
          kind: 'image',
          storagePath: 'p/1.png',
          storageUrl: 'https://signed.example.com/r.png',
        },
      ],
    };

    render(
      <CalendarDraftCard
        draft={realized}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

    expect(screen.queryByText('Text only — no media yet')).toBeNull();
    expect(screen.queryByText('Blueprint ready')).toBeNull();
  });
});

// The persist path floors a past scheduled_date forward so the publish poller does not fire
// it on its next tick. The card must say the moment passed BEFORE that happens silently.
describe('CalendarDraftCard past date', () => {
  beforeEach(() => {
    storeDays.length = 0;
  });
  afterEach(() => cleanup());

  const renderOn = (dayId: string, overrides: Partial<OrganicCalendarDraft> = {}) => {
    const onDay = { ...draft, ...overrides };
    storeDays.push({ ...makeCalendarDay(dayId), slots: [onDay] });
    return render(
      <CalendarDraftCard
        draft={onDay}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );
  };

  it('tells an unpublished card its time has passed and opens the time editor', async () => {
    renderOn('2020-01-06', { status: 'scheduled' });
    expect(screen.getByText('This date has passed; pick a new time')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pick a time' }));
    await waitFor(() => expect(screen.getByText('Set posting time')).toBeTruthy());
  });

  it('says nothing for a future post or a published one', () => {
    renderOn('2099-01-05');
    expect(screen.queryByText('This date has passed; pick a new time')).toBeNull();
    cleanup();
    storeDays.length = 0;
    renderOn('2020-01-06', { status: 'published' });
    expect(screen.queryByText('This date has passed; pick a new time')).toBeNull();
  });
});

describe('CalendarDraftCard media missing', () => {
  const withImage: OrganicCalendarDraft = {
    ...draft,
    publishingAssets: [
      {
        role: 'primary',
        kind: 'image',
        storagePath: 'b1/gone.png',
        storageUrl: 'https://storage.test/b1/gone.png?token=abc',
      },
    ],
  };
  const renderCard = (card: OrganicCalendarDraft) =>
    render(
      <CalendarDraftCard
        draft={card}
        isSelected={false}
        isMultiSelected={false}
        onSelect={mock()}
        onToggleSelection={mock()}
      />,
    );

  beforeEach(() => {
    store.beginEditingDraft.mockClear();
    resetDraftMediaMissing();
  });
  afterEach(() => {
    cleanup();
  });

  it('says nothing while no surface has failed to load the image', () => {
    renderCard(withImage);
    expect(screen.queryByTestId('draft-card-media-missing')).toBeNull();
  });

  it('shows the badge once the image failed to load, and Reattach opens the editor', () => {
    renderCard(withImage);
    act(() => {
      reportDraftMediaMissing(withImage.id, draftMediaIdentity(withImage));
    });
    expect(screen.getByTestId('draft-card-media-missing')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reattach' }));
    expect(store.beginEditingDraft).toHaveBeenCalledWith('draft-1');
  });
});
