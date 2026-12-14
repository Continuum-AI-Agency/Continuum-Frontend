// A frozen board ("Congelado": new context does not change it, Jaina does not touch it) wears a
// snowflake in the rail, never the privacy lock, and its row menu offers "Unfreeze"; an unfrozen
// one offers "Freeze". The save dialog's freeze switch carries the same snowflake. The HTTP client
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
const board = (boardVisibility: 'private' | 'account', updatedAt = '2026-12-13T00:00:00.000Z') => ({
  id: BOARD_ID,
  brandId: BRAND_ID,
  name: 'Weekly review',
  kind: 'saved',
  locked: frozen,
  moduleIds: [],
  turn: 1,
  createdBy: READER,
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

let CanvasRail: typeof import('./CanvasRail').CanvasRail;
let SaveCanvasDialog: typeof import('./CanvasNameDialog').SaveCanvasDialog;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
beforeAll(async () => {
  ({ CanvasRail } = await import('./CanvasRail'));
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

async function openRowMenu() {
  const trigger = await screen.findByRole('button', { name: dashboard.live_canvases_actions });
  await act(async () => {
    fireEvent.click(trigger);
  });
}

describe('a frozen board', () => {
  it('wears a snowflake in the rail, not the privacy lock, and offers Unfreeze', async () => {
    render(
      <Providers>
        <CanvasRail onOpenCanvas={() => {}} />
      </Providers>,
    );
    const glyph = await screen.findByTestId('live-canvas-frozen');
    expect(glyph.getAttribute('aria-label')).toBe(dashboard.live_canvases_locked);
    expect(dashboard.live_canvases_locked).toBe('Frozen');
    expect(glyph.classList.contains('lucide-snowflake')).toBe(true);
    await openRowMenu();
    const unfreeze = await screen.findByRole('menuitem', { name: dashboard.live_canvases_unlock });
    expect(unfreeze.textContent).toBe('Unfreeze');
    expect(unfreeze.querySelector('svg.lucide-lock, svg.lucide-lock-open')).toBeNull();
  });

  it('an unfrozen board has no snowflake and offers Freeze with one', async () => {
    frozen = false;
    render(
      <Providers>
        <CanvasRail onOpenCanvas={() => {}} />
      </Providers>,
    );
    await screen.findByTestId('live-canvas-private');
    expect(screen.queryByTestId('live-canvas-frozen')).toBeNull();
    await openRowMenu();
    const freeze = await screen.findByRole('menuitem', { name: dashboard.live_canvases_lock });
    expect(freeze.textContent).toBe('Freeze');
    expect(freeze.querySelector('svg.lucide-snowflake')).toBeTruthy();
  });

  it('the save dialog offers to freeze it, with a snowflake', () => {
    render(
      <Providers>
        <SaveCanvasDialog brandId={BRAND_ID} open onOpenChange={() => {}} onSaved={() => {}} />
      </Providers>,
    );
    const glyph = screen.getByTestId('live-canvas-freeze-glyph');
    expect(glyph.classList.contains('lucide-snowflake')).toBe(true);
    expect(glyph.parentElement?.textContent).toBe(dashboard.live_canvases_lock_on_save);
  });
});
