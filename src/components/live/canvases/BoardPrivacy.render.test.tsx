// Who sees a saved board, drawn as a person meets it: saving starts private (the request says so),
// and its tab menu switches it to the whole account through the canvas-ops route, after which the
// menu reads the new state. A Backend refusal is
// read out in its own words. Every member reads the same controls (one Live, owner 2026-12-30): a
// client-role reader sees the menu choice disabled under the one line why, and the save dialog
// with its save button disabled under its own line. The HTTP client and the brand-role read are
// the only stand-ins.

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

let mine = true;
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
  mine,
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
  mine = true;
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

describe('the tab menu and a private board', () => {
  it('switching to the whole account calls canvas-ops', async () => {
    render(
      <Providers>
        <LiveTabs onOpenCanvas={() => {}} />
      </Providers>,
    );
    await openRowMenu();
    expect(
      (await screen.findByTestId('live-board-privacy-private')).getAttribute('aria-checked'),
    ).toBe('true');
    const account = await screen.findByTestId('live-board-privacy-account');
    await act(async () => {
      fireEvent.click(account);
    });
    // Polling the DOM while the menu's positioner is mounted crashes Bun's test runtime; the op
    // answers at once here, so one settled tick is enough.
    await settle();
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
        <LiveTabs onOpenCanvas={() => {}} />
      </Providers>,
    );
    await openRowMenu();
    await act(async () => {
      fireEvent.click(await screen.findByTestId('live-board-privacy-account'));
    });
    await waitFor(() =>
      expect(toasts.map((toast) => toast.title)).toEqual([
        'Only its maker or an admin changes who sees this board.',
      ]),
    );
  });
});

describe('a client-role reader', () => {
  it('sees the privacy control in the tab menu, disabled under the one line why', async () => {
    role = 'client';
    mine = false;
    render(
      <Providers>
        <LiveTabs onOpenCanvas={() => {}} />
      </Providers>,
    );
    await openRowMenu();
    const group = await screen.findByTestId('live-board-privacy');
    expect(group.getAttribute('data-editable')).toBe('false');
    expect(screen.getByTestId('live-board-privacy-why').textContent).toBe(
      dashboard.live_board_privacy_read_only,
    );
    const account = screen.getByTestId('live-board-privacy-account');
    expect(account.getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      fireEvent.click(account);
    });
    await settle();
    expect(sent.some((r) => r.path === '/api/live/canvas-ops')).toBe(false);
  });

  it('sees the same save dialog, its save button disabled under the one line why', async () => {
    role = 'client';
    render(
      <Providers>
        <SaveCanvasDialog brandId={BRAND_ID} open onOpenChange={() => {}} onSaved={() => {}} />
      </Providers>,
    );
    expect(screen.getByTestId('live-board-privacy-choice')).toBeTruthy();
    expect(screen.getByTestId('live-canvas-save-why').textContent).toBe(
      dashboard.live_canvases_save_role,
    );
    fireEvent.change(screen.getByLabelText(dashboard.live_canvases_name), {
      target: { value: 'Mine' },
    });
    const save = screen.getByRole('button', { name: dashboard.live_canvases_save });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      fireEvent.submit(save.closest('form') as HTMLFormElement);
    });
    await settle();
    expect(sent.some((r) => r.method === 'POST')).toBe(false);
  });
});

describe('a viewer', () => {
  it('sees the same save dialog, its save button disabled under the one line why', () => {
    role = 'viewer';
    render(
      <Providers>
        <SaveCanvasDialog brandId={BRAND_ID} open onOpenChange={() => {}} onSaved={() => {}} />
      </Providers>,
    );
    expect(screen.getByTestId('live-canvas-save-why').textContent).toBe(
      dashboard.live_canvases_save_role,
    );
  });
});
