// A locked board ("Bloqueado": new context does not change it, Jaina does not touch it) wears a
// lock after its name on its tab (the owner-approved mockup of 2026-12-14 marks it so), and its
// tab menu offers "Unlock", with an open lock; an unlocked one offers "Lock", with a lock (owner
// decision 2026-12-15: Lock / Unlock, never freeze or a snowflake). A starter panel is locked by
// construction and never wears a lock (a lock read as a paywall, owner 2026-12-29); since navigation
// v2 (2027-01-01) it has no tab in the top bar at all, living in the left menu. The save dialog's
// lock switch carries the lock. The HTTP client
// and the brand-role read are the only stand-ins.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

const BRAND_ID = '00000000-0000-4000-8000-0000000000b2';
const BOARD_ID = '00000000-0000-4000-8000-0000000000c3';
const READER = '00000000-0000-4000-8000-0000000000d4';

let frozen = true;
/** The Backend's own starter panel (no maker, a starter's name) instead of a reader's board. */
let starter = false;
const board = (boardVisibility: 'private' | 'account', updatedAt = '2026-12-13T00:00:00.000Z') => ({
  id: BOARD_ID,
  brandId: BRAND_ID,
  name: starter ? 'Orgánico' : 'Weekly review',
  kind: 'saved',
  locked: frozen,
  moduleIds: [],
  turn: 1,
  createdBy: starter ? null : READER,
  createdAt: '2026-12-13T00:00:00.000Z',
  updatedAt,
  boardVisibility,
  mine: true,
});

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];
let opAnswer: 'ok' | 'refuse' = 'ok';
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
    if (path.startsWith('/api/live/canvases') && method === 'GET')
      return { canvases: [board('private')] };
    if (path === '/api/live/canvases' && method === 'POST') return { canvas: board('private') };
    if (path === '/api/live/canvas-ops') {
      if (opAnswer === 'refuse')
        throw new ApiError('refused', 403, undefined, {
          error: 'read_only',
          message: 'Only its maker or an admin changes who sees this board.',
        });
      return { canvas: board('account', '2026-12-13T02:00:00.000Z') };
    }
    throw new ApiError(`${method} ${path} is not served here`, 404);
  };
  return { request, http: { request } };
});
let role: string | null | undefined = 'operator';
mock.module('@/lib/library/useBrandRole', () => ({ useBrandRole: () => role }));
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'en' }),
}));
const toasts: { title: string }[] = [];
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({ show: (toast: { title: string }) => toasts.push(toast) }),
}));

let LiveTabs: typeof import('../header/LiveTabs').LiveTabs;
let SaveCanvasDialog: typeof import('./CanvasNameDialog').SaveCanvasDialog;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
beforeAll(async () => {
  ({ LiveTabs } = await import('../header/LiveTabs'));
  ({ SaveCanvasDialog } = await import('./CanvasNameDialog'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  toasts.length = 0;
  opAnswer = 'ok';
  role = 'operator';
  frozen = true;
  starter = false;
});

const dashboard = (await import('../../../../messages/dashboard/en.json')).default;
const common = (await import('../../../../messages/common/en.json')).default;

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ dashboard, common }}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          {children}
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

/** A saved panel's own menu: a right-click on its tab. */
async function openRowMenu() {
  const tab = await screen.findByTestId('live-tab');
  await act(async () => {
    fireEvent.contextMenu(tab);
  });
}

describe('a locked board', () => {
  it('wears a lock on its tab and offers Unlock', async () => {
    render(
      <Providers>
        <LiveTabs onOpenCanvas={() => {}} />
      </Providers>,
    );
    const glyph = await screen.findByTestId('live-tab-frozen');
    expect(glyph.getAttribute('aria-label')).toBe(dashboard.live_canvases_locked);
    expect(dashboard.live_canvases_locked).toBe('Locked');
    expect(glyph.classList.contains('icon-lock')).toBe(true);
    await openRowMenu();
    const unlock = await screen.findByRole('menuitem', { name: dashboard.live_canvases_unlock });
    expect(unlock.textContent).toBe('Unlock');
    expect(unlock.querySelector('svg.icon-lock-open')).toBeTruthy();
    expect(unlock.querySelector('svg.lucide-snowflake, svg.icon-sun')).toBeNull();
  });

  it('a starter panel, locked by construction, has no tab here and shows no lock', async () => {
    starter = true;
    render(
      <Providers>
        <LiveTabs onOpenCanvas={() => {}} />
      </Providers>,
    );
    await waitFor(() =>
      expect(sent.some((call) => call.path.startsWith('/api/live/canvases'))).toBe(true),
    );
    await settle();
    expect(screen.getByTestId('live-tab-now')).toBeTruthy();
    expect(screen.queryByTestId('live-tab')).toBeNull();
    expect(screen.queryByTestId('live-tab-frozen')).toBeNull();
  });

  it('an unlocked board wears no lock and offers Lock with one', async () => {
    frozen = false;
    render(
      <Providers>
        <LiveTabs onOpenCanvas={() => {}} />
      </Providers>,
    );
    await screen.findByTestId('live-tab');
    expect(screen.queryByTestId('live-tab-frozen')).toBeNull();
    await openRowMenu();
    const lock = await screen.findByRole('menuitem', { name: dashboard.live_canvases_lock });
    expect(lock.textContent).toBe('Lock');
    expect(lock.querySelector('svg.icon-lock')).toBeTruthy();
    expect(lock.querySelector('svg.lucide-snowflake')).toBeNull();
  });

  it('the save dialog offers to lock it, with a lock', () => {
    render(
      <Providers>
        <SaveCanvasDialog brandId={BRAND_ID} open onOpenChange={() => {}} onSaved={() => {}} />
      </Providers>,
    );
    const glyph = screen.getByTestId('live-canvas-freeze-glyph');
    expect(glyph.classList.contains('icon-lock')).toBe(true);
    expect(glyph.parentElement?.textContent).toBe(dashboard.live_canvases_lock_on_save);
  });
});
