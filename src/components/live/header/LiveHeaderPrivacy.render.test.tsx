// Who sees the open board, beside its name in the Live header (owner decision 2026-12-13). Its
// maker switches Privado / Toda la cuenta right there, through the same canvas-ops route the rail
// uses; anyone else reads the state as plain text; Now shows nothing. A frozen board's chip wears a
// snowflake and says "Frozen", never the privacy lock. Stand-ins: the HTTP client (serves the
// canvas read and canvas-ops, holds every other read open), the brand-role read, realtime and the
// brand switcher.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { BRAND_ID, nowCanvas } from '../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

const BOARD_ID = '00000000-0000-4000-8000-0000000000c9';
const READER = '00000000-0000-4000-8000-0000000000d9';

let mine = true;
let frozen = false;
const board = (boardVisibility: 'private' | 'account', updatedAt = '2026-12-13T00:00:00.000Z') => ({
  id: BOARD_ID,
  brandId: BRAND_ID,
  name: 'Weekly review',
  kind: 'saved' as const,
  locked: frozen,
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
  frozen = false;
  role = 'operator';
});

function Page({ canvasId }: { canvasId: string | null }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId, canvasLocked: frozen }}>
          <LiveHeader
            brandId={BRAND_ID}
            brandName="Brand A"
            canvasName={canvasId ? 'Weekly review' : null}
          />
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('LiveHeader — who sees the open board', () => {
  it('lets its maker switch it to the whole account through canvas-ops', async () => {
    render(<Page canvasId={BOARD_ID} />);
    const control = await screen.findByTestId('live-header-privacy');
    expect(control.getAttribute('data-editable')).toBe('true');
    expect(control.getAttribute('aria-label')).toBe(dashboard.live_board_privacy_label);
    const privateChoice = screen.getByTestId('live-header-privacy-private');
    const accountChoice = screen.getByTestId('live-header-privacy-account');
    expect(privateChoice.getAttribute('aria-pressed')).toBe('true');
    expect(accountChoice.textContent).toBe(dashboard.live_board_privacy_account);

    // The current choice is a no-op: nothing is sent.
    fireEvent.click(privateChoice);
    expect(sent.some((r) => r.path === '/api/live/canvas-ops')).toBe(false);

    await act(async () => {
      fireEvent.click(accountChoice);
    });
    await waitFor(() =>
      expect(screen.getByTestId('live-header-privacy-account').getAttribute('aria-pressed')).toBe(
        'true',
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
    expect(control.getAttribute('data-editable')).toBe('false');
    expect(control.getAttribute('data-visibility')).toBe('private');
    expect(control.textContent).toBe(dashboard.live_board_privacy_private);
    expect(control.querySelector('button')).toBeNull();
    expect(screen.queryByTestId('live-header-privacy-account')).toBeNull();
  });

  it('shows nothing on Now', async () => {
    render(<Page canvasId={null} />);
    await waitFor(() => expect(screen.getByTestId('live-source-chip').dataset.source).toBe('now'));
    expect(screen.queryByTestId('live-header-privacy')).toBeNull();
  });

  it('shows a client-role reader nothing', async () => {
    role = 'client';
    render(<Page canvasId={BOARD_ID} />);
    await waitFor(() =>
      expect(screen.getByTestId('live-source-chip').dataset.source).toBe('saved'),
    );
    expect(screen.queryByTestId('live-header-privacy')).toBeNull();
  });
});

describe('LiveHeader — a frozen board', () => {
  it('wears a snowflake and says Frozen, not the privacy lock', async () => {
    frozen = true;
    render(<Page canvasId={BOARD_ID} />);
    await waitFor(() =>
      expect(screen.getByTestId('live-source-chip').dataset.source).toBe('frozen'),
    );
    const chip = screen.getByTestId('live-source-chip');
    expect(chip.textContent).toBe(dashboard.live_canvases_locked_note);
    expect(dashboard.live_canvases_locked_note.startsWith('Frozen')).toBe(true);
    expect(chip.querySelector('svg.lucide-snowflake')).toBeTruthy();
    expect(chip.querySelector('svg.lucide-lock, svg.lucide-lock-keyhole')).toBeNull();
  });
});
