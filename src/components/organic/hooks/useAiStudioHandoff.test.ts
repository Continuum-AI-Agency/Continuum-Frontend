import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, renderHook, screen } from '@testing-library/react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import * as React from 'react';
import {
  CreativeWorkspaceProvider,
  useCreativeWorkspace,
} from '@/components/organic/CreativeWorkspaceContext';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { englishMessages } from '@/i18n/__tests__/render';
import { buildPendingApplyStorageKey } from '@/lib/organic/ai-studio-bridge';

// happy-dom does not expose SyntaxError on its window object, which crashes
// @testing-library/dom's querySelectorAll internals.
(globalThis as unknown as { window: { SyntaxError: typeof SyntaxError } }).window.SyntaxError =
  SyntaxError;

const pushed: string[] = [];
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: (href: string) => pushed.push(href) }),
}));

const {
  CREATIVE_BRIEF_MAX_CHARS,
  CREATIVE_BRIEF_MAX_DESTINATIONS,
  buildCreativeBrief,
  creativeBriefHref,
  creativeDestinationCount,
  creativeHandoffTargets,
  handOffCreativeBrief,
  isDraftReadyForCreative,
  useAiStudioApplyOnReturn,
  useCreativeHandoff,
} = await import('./useAiStudioHandoff');

// The `organic.creativeHandoff` packet from docs/organic-handoff.md. The catalog owner merges
// it into messages/organic/*.json; until then the test catalog carries the English map.
const creativeHandoff = {
  action: 'Create in Canvas',
  actionHint:
    'Draft a Canvas proposal in the Organic chat. Nothing is generated until you approve it.',
  waitForDraft: 'Wait for this draft to finish before asking for creative.',
  briefIntro:
    '{count, plural, one {Propose a Canvas for this planned post.} other {Propose one Canvas for these # planned posts.}} Show me the steps and the cost before anything runs.',
  briefBrand: 'Brand: {name}',
  briefPost:
    '{hasPosition, select, yes {Post {position}} other {Post}}: {format}{scheduled, select, yes {, {date} {time}} other {, not scheduled yet}}',
  briefAccount: 'Account: {platform} ({accountId})',
  briefAccountMissing: 'Account: {platform}, none chosen yet',
  briefDraftId: 'Draft ID: {draftId}',
  briefTitle: 'Title: {value}',
  briefDirection: 'Creative direction: {value}',
  briefCaption: 'Caption: {value}',
  briefMediaAttached:
    '{count, plural, one {Media: # file attached. Build on it.} other {Media: # files attached. Build on them.}}',
  briefMediaNone: 'Media: none yet.',
  briefOmitted:
    '{count, plural, one {# more selected post is not included.} other {# more selected posts are not included.}}',
  briefNetwork: 'Network: {platform}',
  briefExisting:
    'Put the result on these existing Planner posts. Do not create new posts in their place.',
  briefLine:
    '{position}. {networks}, {format}{scheduled, select, yes {, {date} {time}} other {, not scheduled yet}}: {title}{media, select, yes { (has media)} other {}}',
  tooManyTargets:
    '{count} posts selected; one proposal covers up to {max}. Select fewer posts and ask again.',
};

const messages = {
  ...englishMessages,
  organic: { ...englishMessages.organic, creativeHandoff },
};

const translate = createTranslator({
  locale: 'en',
  messages,
  namespace: 'organic.creativeHandoff',
});
const briefText = (key: string, values?: Record<string, string | number>) =>
  translate(key as keyof typeof creativeHandoff, values);

const draft = (over: Partial<OrganicCalendarDraft> = {}): OrganicCalendarDraft => ({
  id: 'fe-1',
  backendDraftId: 'srv-1',
  title: 'Holiday hours',
  summary: 'We open late on the 24th',
  timeLabel: '9:00 AM',
  dateLabel: 'Mon, Dec 21',
  status: 'draft',
  platforms: ['instagram'],
  format: 'Reel',
  objective: 'Awareness',
  captionPreview: 'Open until 10pm all week',
  tags: [],
  mediaCount: 0,
  targetAccountId: 'ig-acct-7',
  ...over,
});

describe('buildCreativeBrief', () => {
  it('names the brand, the network and what the post already says, never an id', () => {
    const brief = buildCreativeBrief(
      [draft({ creativeDirectionPrompt: 'Warm window light, staff wave' })],
      { brandName: 'Corner Bakery' },
      briefText,
    );

    expect(brief).toBe(
      [
        'Propose a Canvas for this planned post. Show me the steps and the cost before anything runs.',
        'Brand: Corner Bakery',
        'Put the result on these existing Planner posts. Do not create new posts in their place.',
        [
          'Post: Reel, Mon, Dec 21 9:00 AM',
          'Network: Instagram',
          'Title: Holiday hours',
          'Creative direction: Warm window light, staff wave',
          'Caption: Open until 10pm all week',
          'Media: none yet.',
        ].join('\n'),
      ].join('\n\n'),
    );
  });

  it('names every platform of a group with its own account, and flags an unchosen one', () => {
    const brief = buildCreativeBrief(
      [
        draft({
          platforms: ['instagram', 'tiktok'],
          groupMembers: [
            { backendDraftId: 'srv-1', platform: 'instagram', status: 'draft', accountId: 'ig-9' },
            {
              backendDraftId: 'srv-2',
              platform: 'tiktok',
              status: 'draft',
              accountId: 'unassigned',
            },
          ],
        }),
      ],
      {},
      briefText,
    );

    expect(brief).toContain('Network: Instagram');
    expect(brief).toContain('Account: TikTok, none chosen yet');
    expect(brief).not.toContain('ig-9');
    expect(brief).not.toContain('ig-acct-7');
    expect(brief).not.toContain('srv-');
    expect(brief).not.toContain('Brand:');
  });

  it('falls back from creative direction to the plan brief, and says when media exists', () => {
    const brief = buildCreativeBrief(
      [
        draft({
          brief: 'Countdown to the holiday menu',
          publishingAssets: [
            { role: 'primary', kind: 'image', storagePath: 'a.png', storageUrl: 'https://x/a.png' },
            { role: 'slide_2', kind: 'image', storagePath: 'b.png', storageUrl: 'https://x/b.png' },
          ],
        }),
      ],
      {},
      briefText,
    );

    expect(brief).toContain('Creative direction: Countdown to the holiday menu');
    expect(brief).toContain('Media: 2 files attached. Build on them.');
  });

  it('says an unscheduled post is not scheduled and asks for no existing post when none is saved', () => {
    const brief = buildCreativeBrief(
      [draft({ dateLabel: '', timeLabel: '', backendDraftId: undefined })],
      {},
      briefText,
    );

    expect(brief).toContain('Post: Reel, not scheduled yet');
    expect(brief).not.toContain('Put the result on these existing Planner posts');
  });

  it('keeps one line per field and clamps long copy', () => {
    const caption = `Line one\n\nline two ${'x'.repeat(400)}`;
    const brief = buildCreativeBrief([draft({ captionPreview: caption })], {}, briefText);
    const captionLine = brief.split('\n').find((line) => line.startsWith('Caption: '));

    expect(captionLine?.startsWith('Caption: Line one line two x')).toBe(true);
    expect(captionLine?.endsWith('…')).toBe(true);
    expect(captionLine?.length).toBeLessThanOrEqual('Caption: '.length + 240);
  });

  it('names all 21 posts of a batch on one line each, with no id and nothing left out', () => {
    const drafts = Array.from({ length: 21 }, (_, index) =>
      draft({
        id: `fe-${index}`,
        backendDraftId: `srv-${index}`,
        title: `Post ${index + 1}`,
        platforms: [['instagram', 'facebook', 'linkedin'][index % 3] as 'instagram'],
        dateLabel: `Day ${Math.floor(index / 3) + 1}`,
      }),
    );
    const brief = buildCreativeBrief(drafts, {}, briefText);
    const lines = brief.split('\n');

    expect(brief.startsWith('Propose one Canvas for these 21 planned posts.')).toBe(true);
    expect(lines.filter((line) => /^\d+\. /.test(line))).toHaveLength(21);
    expect(brief).toContain('1. Instagram, Reel, Day 1 9:00 AM: Post 1');
    expect(brief).toContain('21. LinkedIn, Reel, Day 7 9:00 AM: Post 21');
    expect(brief).not.toContain('srv-');
    expect(brief).not.toContain('ig-acct-7');
    expect(brief).not.toContain('not included');
    expect(brief.length).toBeLessThan(CREATIVE_BRIEF_MAX_CHARS);
  });
});

describe('creativeHandoffTargets', () => {
  it('keeps every saved row of a selection, one per network of a grouped piece', () => {
    const grouped = draft({
      platforms: ['instagram', 'facebook'],
      groupMembers: [
        { backendDraftId: 'srv-ig', platform: 'instagram', status: 'draft', accountId: 'ig' },
        { backendDraftId: 'srv-fb', platform: 'facebook', status: 'draft', accountId: 'fb' },
      ],
    });
    const unsaved = draft({ id: 'fe-new', backendDraftId: undefined });
    const targets = creativeHandoffTargets([grouped, draft({ backendDraftId: 'srv-3' }), unsaved]);
    expect(targets.map((t) => t.draftId)).toEqual(['srv-ig', 'srv-fb', 'srv-3']);
    expect(targets[1]?.label).toBe('Facebook · Mon, Dec 21 9:00 AM · Holiday hours');
    expect(creativeDestinationCount([grouped, unsaved])).toBe(3);
  });
});

describe('creativeBriefHref', () => {
  it('carries the brief to /organic as a query the workspace provider reads back', () => {
    const brief = 'Propose a Canvas.\nBrand: R&D Co #1 100%';
    const href = creativeBriefHref(brief);
    const url = new URL(href, 'https://app.invalid');

    expect(url.pathname).toBe('/organic');
    expect(url.searchParams.get('brief')).toBe(brief);
  });

  it('clamps the brief to what the provider accepts', () => {
    const href = creativeBriefHref('b'.repeat(CREATIVE_BRIEF_MAX_CHARS + 50));
    const url = new URL(href, 'https://app.invalid');
    expect(url.searchParams.get('brief')).toHaveLength(CREATIVE_BRIEF_MAX_CHARS);
  });
});

describe('handOffCreativeBrief', () => {
  it('puts the brief in the workspace composer and shows the chat, without navigating', () => {
    const calls: string[] = [];
    const navigate = mock((_href: string) => {});
    handOffCreativeBrief(
      'the brief',
      {
        requestCreative: (brief) => calls.push(`request:${brief}`),
        focus: (surface) => calls.push(`focus:${surface}`),
      },
      navigate,
    );

    expect(calls).toEqual(['request:the brief', 'focus:chat']);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('falls back to the Organic deep link outside a workspace', () => {
    const navigate = mock((_href: string) => {});
    handOffCreativeBrief('the brief', null, navigate);
    expect(navigate).toHaveBeenCalledWith(creativeBriefHref('the brief'));
  });
});

describe('isDraftReadyForCreative', () => {
  it('holds back only a draft still streaming; an empty slot is what media is made for', () => {
    expect(isDraftReadyForCreative({ status: 'draft' })).toBe(true);
    expect(isDraftReadyForCreative({ status: 'failed' })).toBe(true);
    expect(isDraftReadyForCreative({ status: 'placeholder' })).toBe(true);
    expect(isDraftReadyForCreative({ status: 'streaming' })).toBe(false);
  });
});

const failOnMissingMessage = (error: unknown): never => {
  throw error;
};

const Intl = ({ children }: { children: React.ReactNode }) =>
  React.createElement(
    NextIntlClientProvider,
    { locale: 'en', timeZone: 'UTC', messages, onError: failOnMissingMessage },
    React.createElement(ToastProvider, null, children),
  );

const InWorkspace = ({ children }: { children: React.ReactNode }) =>
  React.createElement(
    Intl,
    null,
    React.createElement(CreativeWorkspaceProvider, { brandId: 'brand-1' }, children),
  );

describe('useCreativeHandoff', () => {
  beforeEach(() => {
    pushed.length = 0;
  });
  afterEach(cleanup);

  it('hands the draft brief to the workspace chat composer and never navigates', () => {
    const { result } = renderHook(
      () => ({
        handoff: useCreativeHandoff({ brandName: 'Corner Bakery' }),
        workspace: useCreativeWorkspace(),
      }),
      { wrapper: InWorkspace },
    );

    act(() => result.current.handoff.requestCreativeFor([draft()]));

    expect(result.current.workspace?.brief).toBe(
      buildCreativeBrief([draft()], { brandName: 'Corner Bakery' }, briefText),
    );
    expect(result.current.workspace?.surface).toBe('chat');
    expect(pushed).toEqual([]);
  });

  it('deep-links to /organic with the brief when no workspace is mounted', () => {
    const { result } = renderHook(() => useCreativeHandoff({ brandName: 'Corner Bakery' }), {
      wrapper: Intl,
    });

    act(() => result.current.requestCreativeFor([draft()]));

    expect(pushed).toEqual([
      creativeBriefHref(buildCreativeBrief([draft()], { brandName: 'Corner Bakery' }, briefText)),
    ]);
  });

  it('saves the selected rows beside the brief, never in it', () => {
    const { result } = renderHook(
      () => ({ handoff: useCreativeHandoff({}), workspace: useCreativeWorkspace() }),
      { wrapper: InWorkspace },
    );
    act(() =>
      result.current.handoff.requestCreativeFor([
        draft(),
        draft({ id: 'fe-2', backendDraftId: 'srv-2' }),
      ]),
    );
    expect(result.current.workspace?.handoffTargets.map((t) => t.draftId)).toEqual([
      'srv-1',
      'srv-2',
    ]);
    expect(result.current.workspace?.brief).not.toContain('srv-');
  });

  it('waits for a post still being written instead of dropping it from the selection', async () => {
    const { result } = renderHook(() => useCreativeHandoff({}), { wrapper: Intl });

    act(() =>
      result.current.requestCreativeFor([
        draft({ id: 'fe-a', title: 'Ready one' }),
        draft({ id: 'fe-b', title: 'Still writing', status: 'streaming' }),
      ]),
    );

    expect(pushed).toEqual([]);
    expect(await screen.findByText(creativeHandoff.waitForDraft)).toBeTruthy();
  });

  it('refuses a selection past one proposal with the fix, handing nothing off', async () => {
    const { result } = renderHook(() => useCreativeHandoff({}), { wrapper: Intl });
    const many = Array.from({ length: CREATIVE_BRIEF_MAX_DESTINATIONS + 1 }, (_, index) =>
      draft({ id: `fe-${index}`, backendDraftId: `srv-${index}` }),
    );

    act(() => result.current.requestCreativeFor(many));

    expect(pushed).toEqual([]);
    expect(
      await screen.findByText(
        `${CREATIVE_BRIEF_MAX_DESTINATIONS + 1} posts selected; one proposal covers up to ${CREATIVE_BRIEF_MAX_DESTINATIONS}. Select fewer posts and ask again.`,
      ),
    ).toBeTruthy();
  });

  it('asks the person to wait, and hands nothing off, when no draft is ready', async () => {
    const { result } = renderHook(() => useCreativeHandoff({}), { wrapper: Intl });

    act(() => result.current.requestCreativeFor([draft({ status: 'streaming' })]));

    expect(pushed).toEqual([]);
    expect(await screen.findByText(creativeHandoff.waitForDraft)).toBeTruthy();
  });
});

describe('useAiStudioApplyOnReturn', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  const applyPayload = {
    schemaVersion: 'planner_ai_apply_v1',
    draftId: 'fe-1',
    brandProfileId: 'brand-1',
    postType: 'post',
    platform: 'instagram',
    overwrite: true,
    contentPatch: { title: 'Edited in the studio' },
    assets: [
      { role: 'primary', kind: 'image', storagePath: 'p.png', storageUrl: 'https://x/p.png' },
    ],
    appliedAt: '2026-12-19T00:00:00.000Z',
  };

  const renderApply = (isCalendarHydrated: boolean) => {
    const patched: OrganicCalendarDraft[] = [];
    const selected: Array<string | null> = [];
    const view = renderHook(
      ({ hydrated }: { hydrated: boolean }) =>
        useAiStudioApplyOnReturn({
          brandProfileId: 'brand-1',
          updateDraftById: (_id, updater) => patched.push(updater(draft())),
          setSelectedDraftId: (id) => selected.push(id),
          isCalendarHydrated: hydrated,
        }),
      { wrapper: Intl, initialProps: { hydrated: isCalendarHydrated } },
    );
    return { ...view, patched, selected };
  };

  it('waits for hydration, then applies a studio edit exactly once and consumes it', () => {
    window.history.replaceState(null, '', '/organic?draftId=fe-1');
    window.localStorage.setItem(buildPendingApplyStorageKey('fe-1'), JSON.stringify(applyPayload));

    const { rerender, patched, selected } = renderApply(false);
    expect(patched).toHaveLength(0);

    rerender({ hydrated: true });
    rerender({ hydrated: true });

    expect(patched).toHaveLength(1);
    expect(patched[0]?.title).toBe('Edited in the studio');
    expect(patched[0]?.publishingAssets?.[0]?.storageUrl).toBe('https://x/p.png');
    expect(selected).toEqual(['fe-1']);
    expect(window.localStorage.getItem(buildPendingApplyStorageKey('fe-1'))).toBeNull();
  });

  it('refuses an edit applied for another brand and drops it', () => {
    window.history.replaceState(null, '', '/organic?draftId=fe-1');
    window.localStorage.setItem(
      buildPendingApplyStorageKey('fe-1'),
      JSON.stringify({ ...applyPayload, brandProfileId: 'brand-2' }),
    );

    const { patched } = renderApply(true);

    expect(patched).toHaveLength(0);
    expect(window.localStorage.getItem(buildPendingApplyStorageKey('fe-1'))).toBeNull();
  });
});
