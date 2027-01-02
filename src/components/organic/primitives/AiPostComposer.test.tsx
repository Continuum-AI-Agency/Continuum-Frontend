import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { render as renderInDom } from '@/i18n/__tests__/render';
import * as http from '@/lib/api/http';
import * as oneShotPost from '@/lib/organic/oneShotPost';
import { publishAccountsKey } from '@/lib/organic/publishTargets';

import type { Trend } from '@/lib/organic/trends';

// Radix Dialog observes DOM mutations; happy-dom exposes MutationObserver on
// window but not on the bun global (same shim as AssignmentsDialog.test.tsx).
global.MutationObserver = window.MutationObserver;

// Leaf network hooks only — never mock the calendar store or shared UI modules
// (bun mock.module is process-wide).
mock.module('./useOneShotEvidence', () => ({
  useOneShotEvidence: () => ({ metrics: [], insights: [], angles: [], loading: false }),
}));
mock.module('@/lib/creative-assets/useStudioLibraryBrowser', () => ({
  useStudioLibraryBrowser: () => ({
    assets: [],
    loading: false,
    hasMore: false,
    loadMore: () => {},
  }),
}));

import { CreativeWorkspaceProvider, useCreativeWorkspace } from '../CreativeWorkspaceContext';

function Brief() {
  const workspace = useCreativeWorkspace();
  return (
    <>
      <output data-testid="brief">{workspace?.brief}</output>
      <output data-testid="targets">
        {workspace?.handoffTargets
          .map(({ slot }) => `${slot?.platform} ${slot?.scheduledAt}`)
          .join()}
      </output>
    </>
  );
}

import {
  readStoredAccountScope,
  resetAccountScopeStore,
  saveAccountScope,
} from '../hooks/useOrganicAccountScope';
import { AiPostComposer } from './AiPostComposer';

const candidate = (id: string, platform: string, handle: string) => ({
  id,
  platform,
  handle,
  displayName: null,
  avatarUrl: null,
  needsReauth: false,
  isDefault: true,
});

// The brand's posting accounts, already cached: the composer names them, never their ids.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const ACCOUNTS = [
  candidate('acct-ig', 'instagram', 'acme_a'),
  candidate('acct-tt', 'tiktok', 'acme_tt'),
];
queryClient.setQueryData(publishAccountsKey('brand-1'), { accounts: ACCOUNTS });
function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <CreativeWorkspaceProvider brandId="brand-1">
          {children}
          <Brief />
        </CreativeWorkspaceProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
const render = (ui: ReactElement) => renderInDom(ui, { wrapper: Providers });

const SEED_UUID = '0b6fbf2e-8f6f-4a5f-9d5e-2f4f6f8a1c3d';

const trends: Trend[] = [
  {
    id: SEED_UUID,
    title: 'Durable Trend With Real Id',
    summary: 'Backend-persisted trend.',
    momentum: 'rising',
    platforms: ['instagram'],
    tags: ['ai'],
  },
  {
    id: 'trend-slug-seeded',
    title: 'Seeded Slug Trend',
    summary: 'Cannot anchor a durable job.',
    momentum: 'stable',
    platforms: ['instagram'],
    tags: [],
  },
];

function renderComposer(
  initialTrendIds?: string[],
  overrides: Partial<Parameters<typeof AiPostComposer>[0]> = {},
) {
  return render(
    <AiPostComposer
      open
      onOpenChange={() => {}}
      brandProfileId="brand-1"
      platform="instagram"
      scheduledAt="2026-07-20T14:00:00.000Z"
      timeZone="America/Bogota"
      trends={trends}
      initialTrendIds={initialTrendIds}
      {...overrides}
    />,
  );
}

describe('AiPostComposer trend seeding', () => {
  afterEach(() => {
    cleanup();
  });

  it('pre-selects a seeded uuid trend chip', () => {
    renderComposer([SEED_UUID]);
    const chip = screen.getByRole('button', { name: 'Durable Trend With Real Id' });
    expect(chip.getAttribute('aria-pressed')).toBe('true');
  });

  it('filters non-uuid seeds and leaves other chips unselected', () => {
    renderComposer(['trend-slug-seeded']);
    const chip = screen.getByRole('button', { name: 'Durable Trend With Real Id' });
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    // The slug trend is not taggable at all, so it renders no chip to select.
    expect(screen.queryByRole('button', { name: 'Seeded Slug Trend' })).toBeNull();
  });

  it('starts with no selected trends when unseeded', () => {
    renderComposer();
    const chip = screen.getByRole('button', { name: 'Durable Trend With Real Id' });
    expect(chip.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('AiPostComposer format', () => {
  afterEach(() => {
    cleanup();
    mock.restore();
  });

  it('sends the Story the user picked, which the agent would never choose on its own', async () => {
    // A spy, not mock.module: the module mock is process-wide and would leak into
    // oneShotPost's own tests.
    const create = spyOn(oneShotPost, 'createOneShotPost').mockResolvedValue(
      {} as Awaited<ReturnType<typeof oneShotPost.createOneShotPost>>,
    );
    renderComposer();

    fireEvent.change(screen.getByLabelText('Direction'), {
      target: { value: 'Behind the scenes' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Story' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create in Canvas' }));

    expect(screen.getByTestId('brief').textContent).toContain('story');
    expect(create).not.toHaveBeenCalled();
  });
});

// C6: the composer posted to one platform, named by nothing but its key.
describe('AiPostComposer platforms', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    resetAccountScopeStore();
    mock.restore();
  });

  it('shows the date in the brand zone, not 12:00 UTC read as 7:00 in Bogotá', () => {
    renderComposer();
    // ICU builds differ on the space before AM (U+202F or U+0020).
    const when = (screen.getByTestId('ai-composer-when').textContent ?? '').replace(/\s/g, ' ');
    expect(when).toContain('Mon, Jul 20 · 9:00 AM');
    expect(when).toContain('Colombia');
  });

  it('names the account each selected platform posts to, by handle', () => {
    renderComposer();
    expect(
      screen.getByRole('button', { name: 'Change platforms — Instagram selected' }),
    ).toBeTruthy();
    const target = document.querySelector('[data-composer-target="instagram"]');
    expect(target?.textContent).toBe('Instagram: @acme_a');
    expect(document.body.textContent).not.toContain('acct-ig');
  });

  // INMEDIA E13: the account shown here never reached "Publish to", so the post had no slot.
  it('makes the account it shows the one the agent may publish to, and names the post', () => {
    renderComposer();
    fireEvent.change(screen.getByLabelText('Direction'), { target: { value: 'Launch day' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create in Canvas' }));
    expect(readStoredAccountScope('brand-1')?.postingAccountIds).toEqual({ instagram: 'acct-ig' });
    expect(screen.getByTestId('targets').textContent).toBe('instagram 2026-07-20T14:00:00.000Z');
    expect(screen.getByTestId('brief').textContent).toContain('calendar slot');
  });

  it('asks which account before anything is handed off when the network has two and no default', () => {
    const two = [
      { ...candidate('acct-a', 'instagram', 'acme_a'), isDefault: false },
      { ...candidate('acct-b', 'instagram', 'acme_b'), isDefault: false },
    ];
    queryClient.setQueryData(publishAccountsKey('brand-1'), { accounts: two });
    try {
      renderComposer();
      fireEvent.change(screen.getByLabelText('Direction'), { target: { value: 'Launch day' } });
      const submit = screen.getByRole('button', { name: 'Create in Canvas' }) as HTMLButtonElement;
      expect(submit.disabled).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Choose at least one account.' }));
      const choice = screen.getByRole('radio', { name: /acme_b/ });
      fireEvent.pointerDown(choice);
      fireEvent.click(choice);
      expect(submit.disabled).toBe(false);
      fireEvent.click(submit);
      expect(readStoredAccountScope('brand-1')?.postingAccountIds).toEqual({
        instagram: 'acct-b',
      });
    } finally {
      queryClient.setQueryData(publishAccountsKey('brand-1'), { accounts: ACCOUNTS });
    }
  });

  it('opens on the account chosen in "Publish to", not the Planner default, and keeps it', () => {
    const brandProfileId = 'brand-chosen';
    queryClient.setQueryData(publishAccountsKey(brandProfileId), {
      accounts: [
        candidate('acct-a', 'instagram', 'acme_a'),
        { ...candidate('acct-b', 'instagram', 'acme_b'), isDefault: false },
      ],
    });
    saveAccountScope(brandProfileId, {
      platformAccountIds: {},
      postingAccountIds: { instagram: 'acct-b' },
    });
    renderComposer(undefined, { brandProfileId, platformAccountIds: { instagram: 'acct-a' } });
    expect(document.querySelector('[data-composer-target="instagram"]')?.textContent).toBe(
      'Instagram: @acme_b',
    );
    fireEvent.change(screen.getByLabelText('Direction'), { target: { value: 'Launch day' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create in Canvas' }));
    expect(readStoredAccountScope(brandProfileId)?.postingAccountIds).toEqual({
      instagram: 'acct-b',
    });
  });

  it('never says no account is connected while loading or after a failed load', async () => {
    const request = spyOn(http.http, 'request').mockRejectedValue(new Error('offline'));
    renderComposer(undefined, { brandProfileId: 'brand-slow' });
    expect(screen.getByText('Loading accounts…')).toBeTruthy();
    expect(screen.queryByText('No account connected')).toBeNull();
    const alert = await screen.findByRole('alert', {}, { timeout: 4000 });
    expect(alert.textContent).toContain("We couldn't load your connected accounts.");
    expect(screen.queryByText('No account connected')).toBeNull();
    request.mockResolvedValue({ accounts: ACCOUNTS });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(
      () =>
        expect(document.querySelector('[data-composer-target="instagram"]')?.textContent).toBe(
          'Instagram: @acme_a',
        ),
      { timeout: 4000 },
    );
  }, 15_000);

  it('asks to reconnect when the only account of the network has expired', () => {
    const brandProfileId = 'brand-expired';
    queryClient.setQueryData(publishAccountsKey(brandProfileId), {
      accounts: [{ ...candidate('acct-old', 'instagram', 'acme_old'), needsReauth: true }],
    });
    renderComposer(undefined, { brandProfileId });
    expect(screen.queryByText('No account connected')).toBeNull();
    expect(
      screen.getByText('Instagram needs to be reconnected before you can plan posts for it.'),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reconnect' }).getAttribute('href')).toContain(
      '/settings/integrations',
    );
  });

  it('proposes all selected accounts together without creating posts', async () => {
    const create = spyOn(oneShotPost, 'createOneShotPost').mockResolvedValue({
      status: 'created',
      draftId: 'row-1',
      jobId: null,
      caption: null,
      scheduledAt: '2026-07-20T12:00:00.000Z',
      platform: 'instagram',
      placement: {},
    } as Awaited<ReturnType<typeof oneShotPost.createOneShotPost>>);
    const fanOut = spyOn(http, 'request').mockResolvedValue({
      sourceId: 'row-1',
      sourcePlatform: 'instagram',
      groupId: 'group-1',
      members: [],
      removed: [],
      retained: [],
    });
    renderComposer();

    fireEvent.click(screen.getByRole('button', { name: /^Change platforms/ }));
    fireEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitemcheckbox', { name: 'TikTok' }),
    );
    expect(document.querySelector('[data-composer-target="tiktok"]')?.textContent).toBe(
      'TikTok: @acme_tt',
    );
    fireEvent.change(screen.getByLabelText('Direction'), { target: { value: 'Launch day' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create in Canvas' }));

    const brief = (screen.getByTestId('brief').textContent ?? '').replace(/[^\S\n]/g, ' ');
    for (const value of ['Launch day', 'acct-ig', 'acct-tt', 'Mon, Jul 20 · 9:00 AM'])
      expect(brief).toContain(value);
    // The brand's wall clock, never a UTC instant the person would have to convert.
    expect(brief).not.toContain('2026-07-20T14:00:00.000Z');
    expect(create).not.toHaveBeenCalled();
    expect(fanOut).not.toHaveBeenCalled();
  });
});
