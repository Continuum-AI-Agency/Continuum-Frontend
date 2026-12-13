// The Now tab is never blank: a skeleton while the canvas reads, the error with a Retry when the
// read fails, the "not on for this brand" line when the Backend refuses Live (and one server
// re-render so the page can swap to the classic Home), and the canvas when it lands. The canvas is
// the one RECORDED from the Backend Live service reading a beta brand
// (scripts/live/fixtures/live-recorded.json); the HTTP client is the only stand-in.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { liveNowResponseSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import recording from '../../../../scripts/live/fixtures/live-recorded.json';
import type * as NowPanelModule from './NowPanel';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const recordedNow = liveNowResponseSchema.parse(recording.now);
const BRAND_ID = recording.brandId;
const visible = recordedNow.modules.filter((module) => module.state !== 'removed');

type Answer = 'now' | 'hang' | 'fail' | 'not_enabled';
let answer: Answer = 'now';
let nowReads = 0;

mock.module('@/lib/api/http', () => {
  const request = async (options: {
    path: string;
    method?: string;
    schema?: { parse: (v: unknown) => unknown };
  }) => {
    const method = options.method ?? 'GET';
    const path = options.path.split('?')[0] ?? '';
    if (method === 'GET' && path === '/api/live/now') {
      nowReads += 1;
      if (answer === 'hang') return new Promise(() => {});
      if (answer === 'fail') throw new ApiError('upstream', 502);
      if (answer === 'not_enabled') {
        throw new ApiError('Live is not enabled', 403, 'live_not_enabled', {
          error: 'live_not_enabled',
        });
      }
      return options.schema ? options.schema.parse(recordedNow) : recordedNow;
    }
    throw new ApiError(`${method} ${path} is not served here`, 404);
  };
  return { request, http: { request } };
});

let refreshes = 0;
mock.module('next/navigation', () => ({
  useRouter: () => ({
    push: () => {},
    replace: () => {},
    prefetch: () => {},
    back: () => {},
    forward: () => {},
    refresh: () => {
      refreshes += 1;
    },
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'en' }),
}));

let NowPanel: typeof NowPanelModule.NowPanel;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
let ExplainLevelProvider: typeof import('@/components/live/share').ExplainLevelProvider;
let ClientViewSwitch: typeof import('@/components/live/share').ClientViewSwitch;
beforeAll(async () => {
  const panel = await import('./NowPanel');
  NowPanel = panel.NowPanel;
  // The canvas waits for its renderers' chunks (a suspension). Under testing-library's synchronous
  // render that suspension holds React's act queue, so load them first, as a page open a moment has.
  await panel.preloadCanvasRenderers(recordedNow.modules);
  ({ ExplainLevelProvider, ClientViewSwitch } = await import('@/components/live/share'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  answer = 'now';
  nowReads = 0;
  refreshes = 0;
});

type Locale = 'en' | 'es';
const messagesFor = async (locale: Locale) =>
  Object.fromEntries(
    await Promise.all(
      (['common', 'dashboard'] as const).map(async (ns) => [
        ns,
        (await import(`../../../../messages/${ns}/${locale}.json`)).default,
      ]),
    ),
  ) as Record<string, Record<string, string>>;
const MESSAGES = { en: await messagesFor('en'), es: await messagesFor('es') };

function Providers({ locale = 'en', children }: { locale?: Locale; children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0, staleTime: Number.POSITIVE_INFINITY } },
  });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} timeZone="UTC" messages={MESSAGES[locale]}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          {children}
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('NowPanel', () => {
  it('draws a skeleton while the canvas reads', async () => {
    answer = 'hang';
    render(
      <Providers>
        <NowPanel />
      </Providers>,
    );
    expect(screen.getByTestId('live-now-skeleton')).toBeTruthy();
    await waitFor(() => expect(nowReads).toBe(1));
    expect(screen.queryByTestId('live-now-error')).toBeNull();
  });

  it('draws at once when the renderers its modules use have loaded', () => {
    render(
      <Providers>
        <NowPanel initialNow={recordedNow} />
      </Providers>,
    );
    expect(screen.queryByTestId('live-now-skeleton')).toBeNull();
    expect(screen.getAllByTestId('live-module').length).toBe(visible.length);
  });

  it('draws the recorded canvas the server handed it, without a second read', async () => {
    render(
      <Providers>
        <NowPanel initialNow={recordedNow} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getAllByTestId('live-module').length).toBe(visible.length));
    expect(nowReads).toBe(0);
  });

  // V3.1: the canvas toolbar (present, share, client view) moved to the header's "…" menu (the
  // render bench drives it on the real page); each module's share controls moved from its footer
  // into its own "…" menu.
  it('carries the V2 share tools: every full module its body, and its menu the share controls', async () => {
    render(
      <Providers>
        <NowPanel initialNow={recordedNow} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getAllByTestId('live-module').length).toBe(visible.length));
    const bodies = screen.getAllByTestId('live-module-body');
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies)
      expect(body.querySelector('[data-testid="live-explained-module"]')).toBeTruthy();
    // No footer: the controls are not on the frame until its menu opens.
    expect(screen.queryAllByTestId('live-module-share-controls')).toHaveLength(0);
    const menus = screen.getAllByTestId('live-module-menu');
    expect(menus.length).toBe(bodies.length);
    fireEvent.click(menus[0] as HTMLElement);
    const content = await screen.findByTestId('live-module-menu-content');
    expect(content.querySelector('[data-testid="live-module-share-controls"]')).toBeTruthy();
    expect(content.querySelector('[data-testid="live-explain-toggle"]')).toBeTruthy();
    expect(content.textContent).toContain(MESSAGES.en.dashboard?.live_module_remove ?? '');
  });

  it('the client view keeps only client-visible modules and says why when none is', async () => {
    const agencyOnly = {
      ...recordedNow,
      modules: recordedNow.modules.map((module) => ({ ...module, visibility: 'agency' as const })),
    };
    render(
      <Providers locale="es">
        <ExplainLevelProvider>
          <ClientViewSwitch />
          <NowPanel initialNow={agencyOnly} />
        </ExplainLevelProvider>
      </Providers>,
    );
    await waitFor(() => expect(screen.getAllByTestId('live-module').length).toBe(visible.length));
    const clientView = screen.getByTestId('live-client-view').querySelector('[role="switch"]');
    if (!clientView) throw new Error('no client view switch');
    fireEvent.click(clientView);
    await waitFor(() => expect(screen.queryAllByTestId('live-module').length).toBe(0));
    expect(screen.getByTestId('live-empty').textContent).toContain(
      'El cliente todavía no ve ningún módulo',
    );
  });

  it('says the read failed and reads again on Retry', async () => {
    answer = 'fail';
    render(
      <Providers locale="es">
        <NowPanel />
      </Providers>,
    );
    const error = await screen.findByTestId('live-now-error');
    expect(error.textContent).toContain(MESSAGES.es.dashboard?.live_now_error ?? '');
    const failedReads = nowReads;
    answer = 'now';
    fireEvent.click(screen.getByRole('button', { name: MESSAGES.es.dashboard?.live_now_retry }));
    await waitFor(() => expect(screen.getAllByTestId('live-module').length).toBe(visible.length));
    expect(nowReads).toBe(failedReads + 1);
    expect(refreshes).toBe(0);
  });

  it('says Live is not on for the brand, offers no retry, and re-renders the page once', async () => {
    answer = 'not_enabled';
    render(
      <Providers>
        <NowPanel />
      </Providers>,
    );
    const error = await screen.findByTestId('live-now-error');
    expect(error.textContent).toContain(MESSAGES.en.dashboard?.live_now_not_enabled ?? '');
    expect(error.querySelector('button')).toBeNull();
    await waitFor(() => expect(refreshes).toBe(1));
    // A refusal never retries, and the page asks the server only once.
    expect(nowReads).toBe(1);
  });
});
