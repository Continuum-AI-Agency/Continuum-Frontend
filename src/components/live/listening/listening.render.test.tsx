// The live-listening feed, drawn from shape fixtures (invented data: the Frontend repo is public):
// items in the Backend's order coloured by their stored sentiment (an unscored one is not neutral),
// the filter chips with the counts, the honest empty states that name why, the reply that is
// PROPOSED (one POST, nothing else), the header button's dot and the sheet's poll.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import {
  SYNTHETIC_BRAND_ID,
  SYNTHETIC_FEED,
  SYNTHETIC_NOW,
  UNAVAILABLE_FEED,
} from './__fixtures__/feed';
import type * as ListeningModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const requests: Array<{ path: string; method?: string; body?: unknown }> = [];
let feedAnswer: unknown = SYNTHETIC_FEED;
let replyFails = false;
let feedError: Error | null = null;

mock.module('@/lib/api/http', () => ({
  request: async ({ path, method, body }: { path: string; method?: string; body?: unknown }) => {
    requests.push({ path, method, body });
    if (path.startsWith('/api/live/listening/feed')) {
      if (feedError) throw feedError;
      return feedAnswer;
    }
    if (path.startsWith('/api/live/listening/reply')) {
      if (replyFails) throw new Error('refused');
      return { action: { id: 'unused' } };
    }
    throw new Error(`unexpected request ${path}`);
  },
}));

let Listening: typeof ListeningModule;
beforeAll(async () => {
  Listening = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  requests.length = 0;
  feedAnswer = SYNTHETIC_FEED;
  replyFails = false;
  feedError = null;
});

function Providers({ children, locale = 'es' }: { children: ReactNode; locale?: string }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        messages={
          locale === 'es'
            ? { common: commonEs, dashboard: dashboardEs }
            : { common: commonEn, dashboard: dashboardEn }
        }
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const view = (
  props: Partial<Parameters<typeof Listening.ListeningFeedView>[0]> = {},
  locale = 'es',
) =>
  render(
    <Providers locale={locale}>
      <Listening.ListeningFeedView
        brandId={SYNTHETIC_BRAND_ID}
        feed={SYNTHETIC_FEED}
        filters={{}}
        now={SYNTHETIC_NOW}
        onFilters={() => undefined}
        {...props}
      />
    </Providers>,
  );

describe('ListeningFeedView', () => {
  it('draws the items in the answer’s order, each carrying its own sentiment and scope', () => {
    view();
    const items = screen.getAllByTestId('listening-item');
    expect(items.map((el) => el.getAttribute('data-sentiment'))).toEqual([
      'unscored',
      'negative',
      'positive',
      'neutral',
    ]);
    expect(items.map((el) => el.getAttribute('data-scope'))).toEqual([
      'brand',
      'competitor',
      'brand',
      'custom',
    ]);
    expect(within(items[0] as HTMLElement).getByText('Sin puntuar')).toBeTruthy();
    expect(within(items[1] as HTMLElement).getByText('Negativo')).toBeTruthy();
    expect(screen.getByTestId('listening-showing').textContent).toBe('4 menciones');
  });

  it('speaks English when the locale is English', () => {
    view({}, 'en');
    expect(screen.getByText('Unscored')).toBeTruthy();
    expect(screen.getByTestId('listening-showing').textContent).toBe('4 mentions');
  });

  it('opens only web links, in a new tab without a referrer', () => {
    view();
    const links = screen.getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://example.com/thread/1',
      'https://example.com/article/2',
    ]);
    expect(links.every((a) => a.getAttribute('rel') === 'noopener noreferrer')).toBe(true);
  });

  it('shows the counts on the sentiment chips and hands a filter back', () => {
    const filters: unknown[] = [];
    view({ onFilters: (next) => filters.push(next) });
    expect(screen.getByTestId('filter-negative').textContent).toContain('1');
    expect(screen.getByTestId('filter-all').textContent).toContain('4');
    fireEvent.click(screen.getByTestId('filter-negative'));
    fireEvent.click(screen.getByTestId('scope-competitor'));
    expect(filters).toEqual([{ sentiment: 'negative' }, { scope: 'competitor' }]);
  });

  it('offers Reply only on an inbox item, and sends nothing until the proposal is submitted', async () => {
    view();
    const buttons = screen.getAllByRole('button', { name: /Responder/ });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0] as HTMLElement);
    const submit = screen.getByRole('button', { name: 'Proponer respuesta' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Gracias.' } });
    expect(requests).toEqual([]);
    fireEvent.click(submit);
    await waitFor(() => expect(screen.getByTestId('reply-proposed')).toBeTruthy());
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      path: '/api/live/listening/reply',
      method: 'POST',
      body: {
        brandId: SYNTHETIC_BRAND_ID,
        inboxId: 'synthetic-comment-1',
        kind: 'comment',
        message: 'Gracias.',
      },
    });
  });

  it('keeps the form open and says so when the proposal is refused', async () => {
    replyFails = true;
    view();
    fireEvent.click(screen.getByRole('button', { name: /Responder/ }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Hola' } });
    fireEvent.click(screen.getByRole('button', { name: 'Proponer respuesta' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.queryByTestId('reply-proposed')).toBeNull();
  });

  it('names why a source has nothing instead of drawing an empty feed', () => {
    view({ feed: UNAVAILABLE_FEED });
    expect(screen.getByTestId('listening-empty')).toBeTruthy();
    const notes = screen.getByTestId('listening-sources').textContent ?? '';
    expect(notes).toContain('Synthetic reason one.');
    expect(notes).toContain('Synthetic reason two.');
  });

  it('tells a filter that matches nothing from a feed that is empty', () => {
    view({
      feed: { ...SYNTHETIC_FEED, items: [], matching: 0 },
      filters: { sentiment: 'negative' },
    });
    expect(screen.getByText('Nada coincide con esos filtros')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Quitar filtros' })).toBeTruthy();
  });
});

describe('ListeningFeed and ListeningButton', () => {
  it('reads the feed for the brand and draws it', async () => {
    render(
      <Providers>
        <Listening.ListeningFeed brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByTestId('listening-feed')).toBeTruthy());
    expect(requests[0]?.path).toContain(`brandId=${SYNTHETIC_BRAND_ID}`);
    expect(requests[0]?.path).toContain('locale=es');
  });

  it('puts a dot on the header button when a negative mention is stored', async () => {
    render(
      <Providers>
        <Listening.ListeningButton brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('listening-button').getAttribute('data-negative')).toBe('1'),
    );
  });

  it('says Live is not enabled on a 403 and offers no retry', async () => {
    feedError = new ApiError('no', 403);
    render(
      <Providers>
        <Listening.ListeningFeed brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByTestId('listening-error')).toBeTruthy(), {
      timeout: 4000,
    });
    expect(screen.getByText('Live todavía no está activo para esta marca.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
  });

  it('offers a retry on any other failure', async () => {
    feedError = new ApiError('down', 500);
    render(
      <Providers>
        <Listening.ListeningFeed brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy(), {
      timeout: 4000,
    });
  });
});
