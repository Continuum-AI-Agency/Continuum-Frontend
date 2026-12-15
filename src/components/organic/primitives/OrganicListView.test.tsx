import { afterEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { render as renderInDom } from '@/i18n/__tests__/render';
import { createCalendarStoreStub } from '@/lib/organic/testing/calendarStoreStub';

// The cards name their posting account through React Query; no brand is set, so it stays idle.
const queryClient = new QueryClient();
function QueryWrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
const render = (ui: ReactElement) => renderInDom(ui, { wrapper: QueryWrapper });

// happy-dom does not expose SyntaxError on its window object, which crashes
// @testing-library/dom's querySelectorAll internals.
(globalThis as unknown as { window: { SyntaxError: typeof SyntaxError } }).window.SyntaxError =
  SyntaxError;

mock.module('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

const beginEditingDraft = mock((_id: string) => undefined);

mock.module('@/lib/organic/store', () =>
  createCalendarStoreStub({
    beginEditingDraft,
    // A row thumbnail gets no brand id as a prop; it reads the planner's own account
    // context, which is what lets it re-sign a decayed storage URL.
    accountContext: { accountIds: {}, accountOptions: {}, brandId: 'brand-1' },
  }),
);

// Real re-signing, stubbed only at the HTTP boundary.
const requestMock = mock((_args: { path: string; method?: string; body?: unknown }) =>
  Promise.resolve<unknown>({
    signedUrl: 'https://signed.test/fresh.png',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  }),
);

mock.module('@/lib/api/http', () => ({
  request: requestMock,
  http: { request: requestMock },
}));

const unschedule = mock(async (_draft: OrganicCalendarDraft) => true);
mock.module('@/components/organic/hooks/useUnscheduleDraft', () => ({
  useUnscheduleDraft: () => ({ unschedule, isUnscheduling: false }),
}));

mock.module('./DraftDeletionConfirmation', () => ({
  useDraftDeletionConfirmation: () => ({ requestDraftDeletion: mock() }),
}));

mock.module('@/components/ui/context-menu', () => ({
  ContextMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ContextMenuTrigger: ({ children, render }: { children?: ReactNode; render?: ReactNode }) => (
    <>{render ?? children}</>
  ),
  ContextMenuContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ContextMenuSeparator: () => <hr />,
  // `onSelect` is the item's whole behaviour, so the stub has to forward it.
  ContextMenuItem: ({ children, onSelect }: { children: ReactNode; onSelect?: () => void }) => (
    <button type="button" onClick={() => onSelect?.()}>
      {children}
    </button>
  ),
}));

// Radix's ScrollArea needs layout APIs happy-dom does not provide. The primitive
// is untouched by this fix and forwards className straight to its Root, so the
// call-site class list is what the assertion needs to see.
mock.module('@/components/ui/scroll-area', () => ({
  ScrollArea: ({ className, children }: { className?: string; children: ReactNode }) => (
    <div data-testid="list-scroll-area" className={className}>
      {children}
    </div>
  ),
}));

// Positioning props are the whole #225 fix, so they are surfaced as attributes.
// happy-dom performs no layout, so where the card actually LANDS is a Playwright
// assertion, never this one.
mock.module('@/components/ui/hover-card', () => ({
  HoverCard: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HoverCardTrigger: ({ children, render }: { children?: ReactNode; render?: ReactNode }) => (
    <>{render ?? children}</>
  ),
  HoverCardContent: ({
    children,
    className,
    side,
    align,
    collisionPadding,
  }: {
    children: ReactNode;
    className?: string;
    side?: string;
    align?: string;
    collisionPadding?: number;
  }) => (
    <div
      data-testid="hover-card-content"
      data-side={side}
      data-align={align}
      data-collision-padding={String(collisionPadding)}
      className={className}
    >
      {children}
    </div>
  ),
}));

mock.module('./DraftHoverCardContent', () => ({
  DraftHoverCardContent: () => <div data-testid="hover-preview" />,
}));

import { DRAFT_STATUS_PRESENTATION } from './draft-card-styles';
import { OrganicListView } from './OrganicListView';
import type {
  OrganicCalendarDay,
  OrganicCalendarDraft,
  OrganicCalendarPostedContent,
} from './types';

function makeDraft(overrides: Partial<OrganicCalendarDraft> = {}): OrganicCalendarDraft {
  return {
    id: 'draft-1',
    title: 'Draft title',
    summary: '',
    timeLabel: '9:00 AM',
    dateLabel: 'Mon, Jan 1',
    status: 'draft',
    platforms: ['instagram'],
    format: 'Post',
    objective: 'Engagement',
    captionPreview: 'Caption text',
    tags: [],
    mediaCount: 1,
    ...overrides,
  };
}

function makeDay(slots: OrganicCalendarDraft[]): OrganicCalendarDay {
  return {
    id: '2026-07-25',
    label: 'Sat',
    dateLabel: 'Sat, Jul 25',
    suggestedTimes: [],
    slots,
  };
}

const NOOP = () => undefined;

function renderList(options: {
  days?: OrganicCalendarDay[];
  postedContent?: OrganicCalendarPostedContent[];
  onSelectPost?: (post: OrganicCalendarPostedContent, metricsHref: string | null) => void;
  backlogDrafts?: OrganicCalendarDraft[];
  selectedDraftId?: string | null;
  selectedDraftIds?: string[];
  onSelectDraft?: (id: string) => void;
  onToggleSelection?: (id: string) => void;
}) {
  return render(
    <OrganicListView
      days={options.days ?? []}
      postedContent={options.postedContent}
      onSelectPost={options.onSelectPost}
      platforms={[]}
      selectedDraftId={options.selectedDraftId ?? null}
      selectedDraftIds={options.selectedDraftIds ?? []}
      onSelectDraft={options.onSelectDraft ?? NOOP}
      onToggleSelection={options.onToggleSelection ?? NOOP}
      onRegenerate={NOOP}
      onCreatePost={NOOP}
      backlogDrafts={options.backlogDrafts ?? []}
      onAddBacklogDraft={NOOP}
      onDeleteBacklogDraft={NOOP}
      onPromoteBacklogDraft={NOOP}
    />,
  );
}

describe('OrganicListView', () => {
  afterEach(() => {
    cleanup();
  });

  // #227: `flex-1` alone leaves min-height:auto, the root grows to its intrinsic
  // content height, and the viewport never overflows — the list simply cannot scroll.
  it('opens a published post and preserves its metrics destination', () => {
    const onSelectPost = mock();
    const post: OrganicCalendarPostedContent = {
      id: 'published:facebook:post-1',
      source: 'published_posts',
      platform: 'facebook',
      timestamp: '2026-07-25T10:00:00Z',
      dayId: '2026-07-25',
      timeLabel: '10:00 AM',
      integrationAccountId: 'fb-acct',
      externalPostId: 'post-1',
      mediaType: 'POST',
      title: 'Coffee launch',
    };
    const { container } = renderList({ postedContent: [post], onSelectPost });
    const row = container.querySelector<HTMLButtonElement>('[data-post-id]');
    expect(row?.textContent).toContain('Coffee launch');
    if (!row) throw new Error('Published row missing');
    fireEvent.click(row);
    expect(onSelectPost).toHaveBeenCalledWith(
      post,
      '?tab=metrics&platform=facebook&accountId=fb-acct&postId=post-1',
    );
  });

  it('bounds the scroll container so the viewport can overflow', () => {
    renderList({ days: [makeDay([makeDraft()])] });
    const scrollArea = screen.getByTestId('list-scroll-area');
    expect(scrollArea.className).toContain('min-h-0');
    expect(scrollArea.className).toContain('flex-1');
  });

  // The bulk bar is `fixed bottom-8` outside the panel group: it takes no layout
  // space, so without clearance the last rows are unreachable even once scrolling works.
  it('adds bottom clearance only while the bulk toolbar is shown', () => {
    renderList({ days: [makeDay([makeDraft()])] });
    expect(screen.queryByTestId('bulk-toolbar-clearance')).toBeNull();

    cleanup();
    renderList({ days: [makeDay([makeDraft()])], selectedDraftIds: ['draft-1'] });
    expect(screen.getByTestId('bulk-toolbar-clearance')).toBeTruthy();
  });

  it('renders an image draft thumbnail through the shared media primitive', () => {
    renderList({
      days: [
        makeDay([
          makeDraft({
            publishingAssets: [
              {
                role: 'primary',
                kind: 'image',
                storagePath: 'brand/img.png',
                storageUrl: 'https://cdn.test/img.png',
              },
            ],
          }),
        ]),
      ],
    });

    const thumbnail = screen.getByTestId('draft-row-thumbnail');
    const image = thumbnail.querySelector('img');
    expect(image).not.toBeNull();
    expect(image?.getAttribute('src')).toBe('https://cdn.test/img.png');
  });

  // #225 (blank squares): the row used to hand an image-only resolver to a raw
  // <img>, so a video draft painted an empty bg-muted box.
  it('renders a video draft as a real video with its poster, not a blank square', () => {
    renderList({
      days: [
        makeDay([
          makeDraft({
            format: 'Reel',
            mediaSuggestion: {
              reel: {
                generated: true,
                signedUrl: 'https://cdn.test/reel.mp4',
                thumbnailUrl: 'https://cdn.test/reel-poster.jpg',
              },
            },
          }),
        ]),
      ],
    });

    const thumbnail = screen.getByTestId('draft-row-thumbnail');
    const video = thumbnail.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.getAttribute('src')).toBe('https://cdn.test/reel.mp4');
    expect(video?.getAttribute('poster')).toBe('https://cdn.test/reel-poster.jpg');
  });

  // #225 (missing affordance): the tester was looking at BACKLOG, which had
  // neither a thumbnail nor a hover preview at all.
  it('gives backlog rows the same thumbnail and hover preview as draft rows', () => {
    renderList({
      backlogDrafts: [
        makeDraft({
          id: 'backlog-1',
          title: 'Backlog idea',
          publishingAssets: [
            {
              role: 'primary',
              kind: 'image',
              storagePath: 'brand/backlog.png',
              storageUrl: 'https://cdn.test/backlog.png',
            },
          ],
        }),
      ],
    });

    expect(screen.getByText('Backlog idea')).toBeTruthy();
    const thumbnail = screen.getByTestId('draft-row-thumbnail');
    expect(thumbnail.querySelector('img')?.getAttribute('src')).toBe(
      'https://cdn.test/backlog.png',
    );
    expect(screen.getAllByTestId('hover-preview').length).toBe(1);
  });

  // #225 (off-screen card): `side="right"` on a full-width row flipped to `left`
  // and landed off the viewport, and the primitive's baked-in w-80 made the
  // collision box 48px wider than the 272px card the user actually sees.
  it('anchors the hover preview on the shift-correctable axis at the card width', () => {
    renderList({ days: [makeDay([makeDraft()])] });

    const content = screen.getByTestId('hover-card-content');
    expect(content.getAttribute('data-side')).toBe('bottom');
    expect(content.getAttribute('data-align')).toBe('start');
    expect(content.getAttribute('data-collision-padding')).toBe('12');
    expect(content.className).toContain('w-[208px]');
    expect(content.className).not.toContain('w-80');
  });

  // #233b: "Open in editor" only ever selected the row. On the row that was already
  // selected — the normal case — that is a no-op.
  it('opens the row in EDIT mode from the context menu, carrying the draft id', () => {
    renderList({ days: [makeDay([makeDraft({ id: 'draft-77' })])] });

    fireEvent.click(screen.getByRole('button', { name: 'Open in editor' }));

    expect(beginEditingDraft).toHaveBeenCalledTimes(1);
    expect(beginEditingDraft).toHaveBeenCalledWith('draft-77');
  });

  // #233a: the row read the raw persisted draft, so an expired signed URL resolved
  // to nothing and the square stayed blank until the page was reloaded.
  it('re-signs a decayed durable pair so the thumbnail is not blank', async () => {
    renderList({
      days: [
        makeDay([
          makeDraft({
            publishingAssets: [
              {
                role: 'primary',
                kind: 'image',
                bucket: 'brand-profile-assets',
                storagePath: 'brand/decayed.png',
                storageUrl: '',
              },
            ],
          }),
        ]),
      ],
    });

    await waitFor(() => {
      const image = screen.getByTestId('draft-row-thumbnail').querySelector('img');
      if (!image) throw new Error('the row thumbnail is still blank');
      expect(image.getAttribute('src')).toBe('https://signed.test/fresh.png');
    });
  });

  // Base UI emits `data-checked`; the old `data-[state=checked]` (Radix) never matched, so a
  // selected row's tick vanished until hover. Hidden controls must also show on focus.
  it('shows a ticked box at rest, and every hover-only control on focus', () => {
    renderList({ days: [makeDay([makeDraft()])], selectedDraftIds: ['draft-1'] });

    const box = screen.getByRole('checkbox', { name: /Select/ });
    expect(box.hasAttribute('data-checked')).toBe(true);
    expect(box.className).toContain('data-checked:opacity-100');
    for (const control of [box, ...screen.getAllByRole('button', { name: 'Remove' })]) {
      expect(control.className).toContain('focus-visible:opacity-100');
    }
  });

  it('sends a scheduled row back to draft through the server, which cancels its publish', () => {
    unschedule.mockClear();
    const scheduled = makeDraft({ status: 'scheduled', backendDraftId: 'srv-1' });
    renderList({ days: [makeDay([scheduled])] });

    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel schedule' })[0]);

    expect(unschedule).toHaveBeenCalledTimes(1);
    expect(unschedule.mock.calls[0]?.[0]).toMatchObject({ id: 'draft-1', backendDraftId: 'srv-1' });
  });

  it('keeps every clickable row reachable from the keyboard', () => {
    renderList({ days: [makeDay([makeDraft()])], backlogDrafts: [makeDraft({ id: 'backlog-1' })] });

    const rows = screen.getAllByRole('button').filter((el) => el.tagName === 'DIV');
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.getAttribute('tabindex')).toBe('0');
    }
  });

  // Rows take the list's shared id-based handlers (so the memo holds across a selection)
  // and carry the attributes focus return re-queries.
  describe('selection', () => {
    const rowOf = (title: string) => {
      const row = screen.getByText(title).closest('[data-draft-id]');
      if (!row) throw new Error(`no row carries a draft id for ${title}`);
      return row as HTMLElement;
    };

    it('marks each row with its draft id and pressed state', () => {
      renderList({
        days: [makeDay([makeDraft(), makeDraft({ id: 'draft-2', title: 'Other draft' })])],
        backlogDrafts: [makeDraft({ id: 'backlog-1', title: 'Backlog idea' })],
        selectedDraftId: 'draft-2',
      });

      expect(rowOf('Draft title').getAttribute('data-draft-id')).toBe('draft-1');
      expect(rowOf('Draft title').getAttribute('aria-pressed')).toBe('false');
      expect(rowOf('Other draft').getAttribute('aria-pressed')).toBe('true');
      expect(rowOf('Backlog idea').getAttribute('data-draft-id')).toBe('backlog-1');
    });

    // C7: one row per post, naming every platform it goes to.
    it('carries the card contract on a grouped row, with every platform it goes to', () => {
      renderList({
        days: [
          makeDay([
            makeDraft({
              backendDraftId: 'srv-1',
              groupId: 'group-1',
              platforms: ['linkedin', 'instagram'],
            }),
          ]),
        ],
      });

      const row = rowOf('Draft title');
      expect(row.getAttribute('data-draft-card')).toBe('');
      expect(row.getAttribute('data-group-id')).toBe('group-1');
      expect(row.getAttribute('data-backend-draft-id')).toBe('srv-1');
      expect(row.querySelector('[data-card-platforms]')?.textContent).toBe('Instagram, LinkedIn');
    });

    it('selects the row by id from a click and from Enter', () => {
      const onSelectDraft = mock((_id: string) => undefined);
      renderList({
        days: [makeDay([makeDraft(), makeDraft({ id: 'draft-2', title: 'Other draft' })])],
        onSelectDraft,
      });

      fireEvent.click(rowOf('Other draft'));
      fireEvent.keyDown(rowOf('Draft title'), { key: 'Enter' });

      expect(onSelectDraft.mock.calls).toEqual([['draft-2'], ['draft-1']]);
    });

    it('toggles the multi-selection by id from the row checkbox', () => {
      const onToggleSelection = mock((_id: string) => undefined);
      renderList({ days: [makeDay([makeDraft({ id: 'draft-9' })])], onToggleSelection });

      fireEvent.click(screen.getByRole('checkbox', { name: 'Select Draft title' }));

      expect(onToggleSelection).toHaveBeenCalledWith('draft-9');
    });
  });

  // The list row used to carry its OWN status table — a third, contradicting copy: it
  // called a seeded draft "Draft" and drew both scheduled and published in emerald.
  describe('status pill', () => {
    // The shared pill announces the canonical hint, which the row's section headings do
    // not — so this finds the pill itself rather than any heading that shares its word.
    const statusPill = (status: OrganicCalendarDraft['status']) =>
      screen.getByLabelText(DRAFT_STATUS_PRESENTATION[status].hint);

    it('says "Seeded" for a placeholder — the local table called it "Draft"', () => {
      renderList({ days: [makeDay([makeDraft({ status: 'placeholder' })])] });

      expect(statusPill('placeholder').textContent).toBe('Seeded');
    });

    it('reads every status word from the canonical table', () => {
      for (const status of ['draft', 'scheduled', 'streaming', 'published', 'failed'] as const) {
        cleanup();
        renderList({ days: [makeDay([makeDraft({ status })])] });
        expect(statusPill(status).textContent).toBe(DRAFT_STATUS_PRESENTATION[status].label);
      }
    });
  });
});
