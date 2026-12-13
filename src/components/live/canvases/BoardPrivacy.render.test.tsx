// Who sees a saved board, drawn as a person meets it: saving starts private (the request says so),
// the rail marks a private board with a small lock, and its row menu switches it to the whole
// account through the canvas-ops route, after which the rail drops the lock. A Backend refusal is
// read out in its own words. A client-role reader is offered neither the menu choice nor the
// save-dialog choice. The HTTP client and the brand-role read are the only stand-ins.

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

const board = (boardVisibility: 'private' | 'account', updatedAt = '2026-12-13T00:00:00.000Z') => ({
  id: BOARD_ID,
  brandId: BRAND_ID,
  name: 'Weekly review',
  kind: 'saved',
  locked: false,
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

describe('saving a board', () => {
  it('starts private: the choice reads Private and the request carries it', async () => {
    render(
      <Providers>
        <SaveCanvasDialog brandId={BRAND_ID} open onOpenChange={() => {}} onSaved={() => {}} />
      </Providers>,
    );
    const privateChoice = screen.getByTestId('live-board-privacy-choice-private');
    expect(privateChoice.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(dashboard.live_board_privacy_private_hint)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(dashboard.live_canvases_name), {
      target: { value: 'Weekly review' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: dashboard.live_canvases_save }));
    });
    await waitFor(() => expect(sent.some((r) => r.method === 'POST')).toBe(true));
    const save = sent.find((r) => r.path === '/api/live/canvases' && r.method === 'POST');
    expect(save?.body).toEqual({
      brandId: BRAND_ID,
      name: 'Weekly review',
      locked: false,
      boardVisibility: 'private',
    });
  });

  it('saves for the whole account when the person picks it', async () => {
    render(
      <Providers>
        <SaveCanvasDialog brandId={BRAND_ID} open onOpenChange={() => {}} onSaved={() => {}} />
      </Providers>,
    );
    fireEvent.click(screen.getByTestId('live-board-privacy-choice-account'));
    fireEvent.change(screen.getByLabelText(dashboard.live_canvases_name), {
      target: { value: 'Team board' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: dashboard.live_canvases_save }));
    });
    await waitFor(() =>
      expect(
        sent.find((r) => r.path === '/api/live/canvases' && r.method === 'POST')?.body,
      ).toMatchObject({ boardVisibility: 'account' }),
    );
  });
});

describe('the rail and a private board', () => {
  it('marks it with a lock, and switching to the whole account calls canvas-ops and drops the lock', async () => {
    render(
      <Providers>
        <CanvasRail onOpenCanvas={() => {}} />
      </Providers>,
    );
    expect(await screen.findByTestId('live-canvas-private')).toBeTruthy();
    await openRowMenu();
    const account = await screen.findByTestId('live-board-privacy-account');
    await act(async () => {
      fireEvent.click(account);
    });
    // Polling the DOM while the menu's positioner is mounted crashes Bun's test runtime; the op
    // answers at once here, so one settled tick is enough.
    await settle();
    expect(screen.queryByTestId('live-canvas-private')).toBeNull();
    expect(sent.find((r) => r.path === '/api/live/canvas-ops')).toEqual({
      path: '/api/live/canvas-ops',
      method: 'POST',
      body: {
        brandId: BRAND_ID,
        op: { op: 'set_board_visibility', canvasId: BOARD_ID, boardVisibility: 'account' },
      },
    });
  });

  it("reads a refusal out in the Backend's own words, and the board stays private", async () => {
    opAnswer = 'refuse';
    render(
      <Providers>
        <CanvasRail onOpenCanvas={() => {}} />
      </Providers>,
    );
    await screen.findByTestId('live-canvas-private');
    await openRowMenu();
    await act(async () => {
      fireEvent.click(await screen.findByTestId('live-board-privacy-account'));
    });
    await waitFor(() =>
      expect(toasts.map((toast) => toast.title)).toEqual([
        'Only its maker or an admin changes who sees this board.',
      ]),
    );
    expect(screen.getByTestId('live-canvas-private')).toBeTruthy();
  });
});

describe('a client-role reader', () => {
  it('is offered no privacy control in the row menu', async () => {
    role = 'client';
    render(
      <Providers>
        <CanvasRail onOpenCanvas={() => {}} />
      </Providers>,
    );
    await openRowMenu();
    expect(await screen.findByTestId('live-canvas-share')).toBeTruthy();
    expect(screen.queryByTestId('live-board-privacy')).toBeNull();
    expect(screen.queryByTestId('live-board-privacy-account')).toBeNull();
  });

  it('is offered no privacy choice when saving', () => {
    role = 'client';
    render(
      <Providers>
        <SaveCanvasDialog brandId={BRAND_ID} open onOpenChange={() => {}} onSaved={() => {}} />
      </Providers>,
    );
    expect(screen.getByLabelText(dashboard.live_canvases_name)).toBeTruthy();
    expect(screen.queryByTestId('live-board-privacy-choice')).toBeNull();
  });
});
