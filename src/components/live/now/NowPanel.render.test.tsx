// The Now tab is never blank: a skeleton while the canvas reads, the error with a Retry when the
// read fails, the "not on for this brand" line when the Backend refuses Live (and one server
// re-render so the page can swap to the classic Home), and the canvas when it lands. The canvas is
// the one RECORDED from the Backend Live service reading Easy Fit
// (scripts/live/fixtures/easyfit-live.json); the HTTP client is the only stand-in.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { liveNowResponseSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import recording from '../../../../scripts/live/fixtures/easyfit-live.json';
import { ApiError } from '@/lib/api/errors';
import type * as NowPanelModule from './NowPanel';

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
beforeAll(async () => {
  ({ NowPanel } = await import('./NowPanel'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
});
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

  it('draws the recorded canvas the server handed it, without a second read', async () => {
    render(
      <Providers>
        <NowPanel initialNow={recordedNow} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getAllByTestId('live-module').length).toBe(visible.length));
    expect(nowReads).toBe(0);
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
    expect(error.textContent).toBe(MESSAGES.en.dashboard?.live_now_not_enabled);
    expect(error.querySelector('button')).toBeNull();
    await waitFor(() => expect(refreshes).toBe(1));
    // A refusal never retries, and the page asks the server only once.
    expect(nowReads).toBe(1);
  });
});
