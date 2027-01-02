// Who sees the open panel: the first chip of the Live header's second bar (owner-approved mockup,
// 2026-12-14). Its maker opens it and switches Private / Team through the same canvas-ops route
// the tab menu uses; anyone else reads the state disabled, under one line why; Now is always the
// team's. A client-role reader reads the same (one Live, owner 2026-12-30), and still never the
// call controls (owner 2026-12-17). Stand-ins: the HTTP client (serves the canvas read and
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

function Page({
  canvasId,
  onOpenCanvas,
}: {
  canvasId: string | null;
  onOpenCanvas?: (canvasId: string | null) => void;
}) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId, canvasLocked: false }}>
          <LiveHeader brandId={BRAND_ID} onOpenCanvas={onOpenCanvas} />
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const canvasRead = () =>
  waitFor(() =>
    expect(sent.some((r) => r.path.startsWith(`/api/live/canvases/${BOARD_ID}`))).toBe(true),
  );

// One top bar (owner decision 2026-12-17): who sees a panel is no longer a chip in the bar. Now is
// always the team's and says nothing; a saved panel's choice lives in "…" › Más de este panel.
describe('LiveHeader — who sees the open panel', () => {
  it('draws no privacy chip on Now or on a saved panel', async () => {
    const { unmount } = render(<Page canvasId={null} />);
    expect(screen.queryByTestId('live-header-privacy')).toBeNull();
    unmount();
    render(<Page canvasId={BOARD_ID} />);
    await canvasRead();
    expect(screen.queryByTestId('live-header-privacy')).toBeNull();
  });
});

describe('LiveHeader — a client-role reader', () => {
  it("reads the panel's privacy disabled, under the one line why", async () => {
    mine = false;
    role = 'client';
    render(<Page canvasId={BOARD_ID} />);
    await canvasRead();
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-header-menu'));
    });
    await act(async () => {
      fireEvent.click(await screen.findByTestId('live-menu-panel-more'));
    });
    const group = await screen.findByTestId('live-board-privacy');
    expect(group.getAttribute('data-editable')).toBe('false');
    expect(screen.getByTestId('live-board-privacy-why').textContent).toBe(
      dashboard.live_board_privacy_read_only,
    );
    expect(screen.getByTestId('live-board-privacy-account').getAttribute('aria-disabled')).toBe(
      'true',
    );
  });

  it('never sees «Escuchar llamada» in "…", which an operator on the same board does', async () => {
    const { unmount } = render(<Page canvasId={null} onOpenCanvas={() => {}} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-header-menu'));
    });
    expect(await screen.findByTestId('live-menu-call')).toBeTruthy();
    unmount();
    role = 'client';
    render(<Page canvasId={null} onOpenCanvas={() => {}} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-header-menu'));
    });
    await screen.findByTestId('live-header-menu-panel');
    expect(screen.queryByTestId('live-menu-call')).toBeNull();
  });
});

describe('LiveHeader — "…" → Más de este panel', () => {
  it('holds the saved panel actions its tab menu has: rename, template, link and who sees it', async () => {
    render(<Page canvasId={BOARD_ID} />);
    await canvasRead();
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
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-header-menu'));
    });
    await screen.findByTestId('live-header-menu-panel');
    expect(screen.queryByTestId('live-menu-panel-more')).toBeNull();
  });
});
