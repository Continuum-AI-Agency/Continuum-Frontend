// Paused for non-payment (S5, approved 2026-12-29), in the Live frame: the banner shows on every
// tab, not only Ahora, and Jaina's chat waits («Jaina está en pausa hasta que se pague»). The owner
// updates the card; an admin or operator is told the owner can and may let them know, once a day;
// a client is served no pause, so the frame says nothing about payment. The real shell renders; the
// HTTP client (the pause read, the ask, every other read refused) and the realtime tail are the
// only stand-ins.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { LiveNowPause } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import type { LiveTab } from '../header/LiveHeader';
import { BRAND_ID, liveModule, nowCanvas } from './__fixtures__/canvas';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 60_000;

const PAUSED: LiveNowPause = {
  since: '2026-12-20T15:00:00.000Z',
  paidThrough: '2026-12-26T06:00:00.000Z',
  payer: 'you',
  canAsk: false,
  askedToday: false,
  timeZone: 'America/Mexico_City',
};
let served: LiveNowPause | null = null;
let asks: unknown[] = [];
let reads: string[] = [];

mock.module('@/lib/api/http', () => {
  const request = async (options: { path: string; method?: string; body?: unknown }) => {
    const method = options.method ?? 'GET';
    if (method === 'GET') reads.push(options.path);
    // The Backend serves the client's read (`as=client`) no pause, as it serves a client.
    if (method === 'GET' && options.path.startsWith('/api/live/pause?'))
      return { pause: options.path.includes('as=client') ? null : served };
    if (method === 'POST' && options.path === '/api/live/pause/ask') {
      asks.push(options.body);
      return { outcome: 'asked' };
    }
    throw new ApiError(`${method} ${options.path} is not served here`, 404);
  };
  return { request, http: { request } };
});
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: () => () => undefined,
}));
mock.module('next/navigation', () => ({
  useRouter: () => ({
    push: () => {},
    replace: () => {},
    prefetch: () => {},
    back: () => {},
    forward: () => {},
    refresh: () => {},
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'en' }),
  useSelectedLayoutSegment: () => null,
  useSelectedLayoutSegments: () => [],
  redirect: () => {
    throw new Error('redirect is not expected here');
  },
  permanentRedirect: () => {
    throw new Error('redirect is not expected here');
  },
  notFound: () => {
    throw new Error('notFound is not expected here');
  },
}));

let LiveShell: typeof import('./LiveShell').LiveShell;
let ToastProvider: typeof import('@/components/ui/ToastProvider').ToastProvider;
let startClientPreview: typeof import('@/lib/live/clientView').startClientPreview;
let stopClientPreview: typeof import('@/lib/live/clientView').stopClientPreview = () => {};
beforeAll(async () => {
  ({ LiveShell } = await import('./LiveShell'));
  ({ startClientPreview, stopClientPreview } = await import('@/lib/live/clientView'));
  ({ ToastProvider } = await import('@/components/ui/ToastProvider'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  served = null;
  asks = [];
  reads = [];
  stopClientPreview();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

const MESSAGES = Object.fromEntries(
  await Promise.all(
    (['common', 'dashboard', 'navigation'] as const).map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/es.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;

function renderShell(initialTab: LiveTab, readerRole = 'owner') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" timeZone="America/Mexico_City" messages={MESSAGES}>
        <ToastProvider>
          <LiveShell
            adAccountId={null}
            brandId={BRAND_ID}
            brandName="Marca de prueba"
            initialNow={nowCanvas([liveModule(1), liveModule(2)])}
            initialTab={initialTab}
            readerRole={readerRole}
            userId={null}
          />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const banner = () => screen.findByTestId('live-ahora-pause');

describe('the Live frame, paused for non-payment (S5)', () => {
  it('the owner: the banner on a tab that is not Ahora, and Jaina waits with «Actualizar tarjeta»', async () => {
    served = PAUSED;
    renderShell('sessions');
    const shown = await banner();
    expect(screen.getByTestId('live-canvas').contains(shown)).toBe(true);
    expect(shown.textContent).toContain('Tus funciones pagadas están en pausa desde el 26 dic');
    expect(within(shown).getByTestId('live-pause-pay').textContent).toBe('Actualizar tarjeta');
    expect(within(shown).getByTestId('live-pause-invoice').textContent).toBe('Ver la factura');
    const chat = screen.getByTestId('live-chat-paused');
    expect(within(chat).queryByTestId('live-pause-invoice')).toBeNull();
    expect(chat.textContent).toContain('Jaina está en pausa hasta que se pague');
    expect(within(chat).getByTestId('live-pause-pay')).toBeTruthy();
    expect((screen.getByTestId('live-chat-input') as HTMLTextAreaElement).disabled).toBe(true);
  });

  it('an admin or operator: told the owner can pay, and lets them know once', async () => {
    served = { ...PAUSED, payer: 'owner', canAsk: true };
    renderShell('execute');
    const shown = await banner();
    expect(within(shown).queryByTestId('live-pause-pay')).toBeNull();
    expect(within(shown).queryByTestId('live-pause-invoice')).toBeNull();
    expect(within(shown).getByTestId('live-ahora-pause-ask').textContent).toBe(
      'La dueña o el dueño de la cuenta puede actualizar la tarjeta.',
    );
    const chat = screen.getByTestId('live-chat-paused');
    expect(chat.textContent).toContain('Jaina está en pausa hasta que se pague');
    expect(within(chat).queryByTestId('live-pause-pay')).toBeNull();
    await act(async () => {
      fireEvent.click(within(shown).getByTestId('live-pause-ask-owner'));
    });
    await waitFor(() => expect(asks).toEqual([{ brandId: BRAND_ID }]));
    // Asked today: every place that offered it says so now, and offers it no more.
    await waitFor(() => expect(screen.getAllByTestId('live-pause-asked').length).toBe(2));
    expect(screen.queryByTestId('live-pause-ask-owner')).toBeNull();
    expect(screen.getAllByTestId('live-pause-asked')[0]?.textContent).toBe('Ya le avisamos hoy');
  });

  it('a viewer: told who can pay, nothing to press', async () => {
    served = { ...PAUSED, payer: 'owner', canAsk: false };
    renderShell('sessions');
    const shown = await banner();
    expect(within(shown).queryByTestId('live-pause-ask-owner')).toBeNull();
    expect(within(shown).queryByTestId('live-pause-pay')).toBeNull();
  });

  it('a brand that pays, or a client (served no pause): no banner, and Jaina asks as always', async () => {
    served = null;
    renderShell('sessions');
    await waitFor(() => expect(screen.getByTestId('live-chat-input')).toBeTruthy());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByTestId('live-ahora-pause')).toBeNull();
    expect(screen.queryByTestId('live-chat-paused')).toBeNull();
    expect((screen.getByTestId('live-chat-input') as HTMLTextAreaElement).disabled).toBe(false);
    expect(document.body.textContent ?? '').not.toMatch(/tarjeta|pago|pague/i);
  });

  it('a client role: no billing words even if a pause were served', async () => {
    served = PAUSED;
    renderShell('sessions', 'client');
    await waitFor(() => expect(screen.getByTestId('live-chat-input')).toBeTruthy());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByTestId('live-ahora-pause')).toBeNull();
    expect(screen.queryByTestId('live-chat-paused')).toBeNull();
    expect(screen.queryByTestId('live-client-preview')).toBeNull();
    expect(document.body.textContent ?? '').not.toMatch(/tarjeta|pago|pague/i);
  });

  it('the owner previewing the client view: the banner says so, no pause, and leaving restores it', async () => {
    served = PAUSED;
    renderShell('sessions');
    await banner();
    await act(async () => {
      startClientPreview(BRAND_ID);
    });
    const preview = await screen.findByTestId('live-client-preview');
    expect(preview.textContent).toContain('Estás viendo Live como tu cliente');
    expect(preview.textContent).toContain('Se quita al recargar la página');
    expect(screen.queryByTestId('live-ahora-pause')).toBeNull();
    expect(screen.queryByTestId('live-chat-paused')).toBeNull();
    // Every read the preview makes asks for the client's answer.
    await waitFor(() => expect(reads.some((path) => path.includes('as=client'))).toBe(true));
    expect(
      reads
        .filter((path) => path.includes('as=client'))
        .every((path) => path.startsWith('/api/live/')),
    ).toBe(true);
    await act(async () => {
      fireEvent.click(within(preview).getByTestId('live-client-preview-exit'));
    });
    expect(screen.queryByTestId('live-client-preview')).toBeNull();
    // The agency's Live as it was: its pause, at once, from its own cache.
    expect(await banner()).toBeTruthy();
  });

  it('a viewer cannot take the preview: the switch is ignored', async () => {
    served = { ...PAUSED, payer: 'owner', canAsk: false };
    renderShell('sessions', 'viewer');
    await banner();
    await act(async () => {
      startClientPreview(BRAND_ID);
    });
    expect(screen.queryByTestId('live-client-preview')).toBeNull();
    expect(screen.getByTestId('live-ahora-pause')).toBeTruthy();
  });
});
