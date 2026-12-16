// Who sees the open panel: the first chip of the Live header's second bar (owner-approved mockup,
// 2026-12-14). Its maker opens it and switches Private / Team through the same canvas-ops route
// the tab menu uses; anyone else reads the state as plain text; Now is always the team's; a
// client-role reader sees nothing. Stand-ins: the HTTP client (serves the canvas read and
// canvas-ops, holds every other read open), the brand-role read, realtime and the brand switcher.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { BRAND_ID, nowCanvas } from '../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

const BOARD_ID = '00000000-0000-4000-8000-0000000000c9';
const READER = '00000000-0000-4000-8000-0000000000d9';

let mine = true;
const board = (boardVisibility: 'private' | 'account', updatedAt = '2026-12-13T00:00:00.000Z') => ({
  id: BOARD_ID,
  brandId: BRAND_ID,
  name: 'Weekly review',
  kind: 'saved' as const,
  locked: false,
  moduleIds: [],
  turn: 1,
  createdBy: READER,
  createdAt: '2026-12-13T00:00:00.000Z',
  updatedAt,
  boardVisibility,
  mine,
});

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];
mock.module('@/lib/api/http', () => {
  const request = async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: unknown;
  }) => {
    sent.push({ path, method, body });
    const bare = path.split('?')[0];
    if (bare === `/api/live/canvases/${BOARD_ID}`) return { canvas: board('private'), modules: [] };
    if (bare === '/api/live/now') return nowCanvas([]);
    if (bare === '/api/live/canvas-ops')
      return { canvas: board('account', '2026-12-13T02:00:00.000Z') };
    return new Promise(() => {});
  };
  return { request, http: { request } };
});
let role: string | null | undefined = 'operator';
mock.module('@/lib/library/useBrandRole', () => ({ useBrandRole: () => role }));
mock.module('@/lib/supabase/realtime', () => ({ subscribeToRowBroadcasts: () => () => {} }));
mock.module('@/hooks/useSwitchBrand', () => ({
  useSwitchBrand: () => async (brandId: string) => ({
    switched: false,
    prevBrandId: brandId,
    redirected: false,
  }),
}));

const NAMESPACES = ['common', 'navigation', 'organic', 'scale', 'dashboard', 'competitor'] as const;
const messages = Object.fromEntries(
  await Promise.all(
    NAMESPACES.map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/en.json`)).default,
    ]),
  ),
);
const dashboard = messages.dashboard as Record<string, string>;

let LiveHeader: typeof import('./LiveHeader').LiveHeader;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
beforeAll(async () => {
  ({ LiveHeader } = await import('./LiveHeader'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  mine = true;
  role = 'operator';
});

function Page({ canvasId }: { canvasId: string | null }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId, canvasLocked: false }}>
          <LiveHeader brandId={BRAND_ID} />
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('LiveHeader — who sees the open panel', () => {
  it('lets its maker switch it to the team through canvas-ops', async () => {
    render(<Page canvasId={BOARD_ID} />);
    const control = await screen.findByTestId('live-header-privacy');
    await waitFor(() => expect(control.getAttribute('data-editable')).toBe('true'));
    expect(control.getAttribute('data-visibility')).toBe('private');
    expect(control.textContent).toBe(dashboard.live_topbar_privacy_private);
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-header-privacy'));
    });
    const accountChoice = await screen.findByTestId('live-header-privacy-account');
    expect(screen.getByTestId('live-header-privacy-private').getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(accountChoice.textContent).toContain(dashboard.live_topbar_privacy_account);
    await act(async () => {
      fireEvent.click(accountChoice);
    });
    await waitFor(() =>
      expect(screen.getByTestId('live-header-privacy').getAttribute('data-visibility')).toBe(
        'account',
      ),
    );
    expect(sent.find((r) => r.path === '/api/live/canvas-ops')).toEqual({
      path: '/api/live/canvas-ops',
      method: 'POST',
      body: {
        brandId: BRAND_ID,
        op: { op: 'set_board_visibility', canvasId: BOARD_ID, boardVisibility: 'account' },
      },
    });
  });

  it('shows anyone else the state as plain text, with nothing to press', async () => {
    mine = false;
    render(<Page canvasId={BOARD_ID} />);
    const control = await screen.findByTestId('live-header-privacy');
    await waitFor(() => expect(control.getAttribute('data-visibility')).toBe('private'));
    expect(control.getAttribute('data-editable')).toBe('false');
    expect(control.tagName).toBe('SPAN');
    expect(control.textContent).toBe(dashboard.live_topbar_privacy_private);
  });

  it("says Now is the team's, with nothing to press", async () => {
    render(<Page canvasId={null} />);
    const control = await screen.findByTestId('live-header-privacy');
    expect(control.getAttribute('data-editable')).toBe('false');
    expect(control.getAttribute('data-visibility')).toBe('account');
    expect(control.textContent).toBe(dashboard.live_topbar_privacy_account);
  });

  it('shows a client-role reader nothing', async () => {
    role = 'client';
    render(<Page canvasId={BOARD_ID} />);
    await waitFor(() =>
      expect(sent.some((r) => r.path.startsWith(`/api/live/canvases/${BOARD_ID}`))).toBe(true),
    );
    expect(screen.queryByTestId('live-header-privacy')).toBeNull();
  });
});

describe('LiveHeader — "…" → Más de este panel', () => {
  it('holds the saved panel actions its tab menu has: rename, template, link and who sees it', async () => {
    render(<Page canvasId={BOARD_ID} />);
    await waitFor(() =>
      expect(screen.getByTestId('live-header-privacy').getAttribute('data-editable')).toBe('true'),
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-header-menu'));
    });
    await act(async () => {
      fireEvent.click(await screen.findByTestId('live-menu-panel-more'));
    });
    const submenu = await screen.findByTestId('live-menu-panel-more-menu');
    expect(submenu.textContent).toContain(dashboard.live_canvases_rename);
    expect(submenu.textContent).toContain(dashboard.live_canvases_use_as_template);
    expect(screen.getByTestId('live-menu-share-link')).toBeTruthy();
    expect(screen.getByTestId('live-board-privacy-account')).toBeTruthy();
  });

  it('is not offered on Now', async () => {
    render(<Page canvasId={null} />);
    await screen.findByTestId('live-header-privacy');
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-header-menu'));
    });
    await screen.findByTestId('live-header-menu-panel');
    expect(screen.queryByTestId('live-menu-panel-more')).toBeNull();
  });
});
