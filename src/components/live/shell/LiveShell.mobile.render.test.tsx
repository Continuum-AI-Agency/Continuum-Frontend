// The Live page at phone width is one column: Jaina's brief first, the canvas under it, and the
// conversation in a bottom sheet (a peek bar to ask from while closed) instead of a drawer beside
// the canvas. At desktop width nothing of that appears: the chat is the resizable drawer and the
// brief stays in the chat's empty state. The real shell renders; the HTTP client (every read
// refused) and the realtime tail are the only stand-ins, and matchMedia answers for a viewport
// width the test sets.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import { BRAND_ID, liveModule, nowCanvas } from './__fixtures__/canvas';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 60_000;

mock.module('@/lib/api/http', () => {
  const request = async (options: { path: string; method?: string }) => {
    throw new ApiError(`${options.method ?? 'GET'} ${options.path} is not served here`, 404);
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

const viewport = { width: 1440 };
const realMatchMedia = window.matchMedia;
function useViewport(width: number) {
  viewport.width = width;
  window.matchMedia = ((query: string) => {
    const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
    const min = /min-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
    const matches =
      (max ? viewport.width <= Number(max[1]) : true) &&
      (min ? viewport.width >= Number(min[1]) : true);
    return {
      matches,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    } as MediaQueryList;
  }) as typeof window.matchMedia;
}

let LiveShell: typeof import('./LiveShell').LiveShell;
let ToastProvider: typeof import('@/components/ui/ToastProvider').ToastProvider;
beforeAll(async () => {
  ({ LiveShell } = await import('./LiveShell'));
  ({ ToastProvider } = await import('@/components/ui/ToastProvider'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  window.matchMedia = realMatchMedia;
  window.localStorage.clear();
  // The shell writes the chat's session into the URL; a held one would reopen the chat next test.
  window.history.replaceState(null, '', '/');
});

const NAMESPACES = ['common', 'dashboard', 'navigation'] as const;
const MESSAGES = Object.fromEntries(
  await Promise.all(
    NAMESPACES.map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/en.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;

function renderShell() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={MESSAGES}>
        <ToastProvider>
          <LiveShell
            adAccountId={null}
            brandId={BRAND_ID}
            brandName="Test brand"
            initialNow={nowCanvas([liveModule(1), liveModule(2)])}
            readerRole="owner"
            userId={null}
          />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const drawer = () => screen.getByTestId('live-chat-drawer');

describe('LiveShell at phone width (390px)', () => {
  it('is one column: the brief on top of the canvas, the chat a closed sheet, a peek bar to ask', () => {
    useViewport(390);
    renderShell();
    const canvas = screen.getByTestId('live-canvas');
    const brief = screen.getByTestId('live-mobile-brief');
    // The brief is inside the canvas column and comes before the canvas itself.
    expect(canvas.contains(brief)).toBe(true);
    const order = [...canvas.querySelectorAll('[data-testid]')].map((element) =>
      element.getAttribute('data-testid'),
    );
    expect(order.indexOf('live-mobile-brief')).toBeLessThan(order.indexOf('live-now-view'));
    expect(brief.querySelector('[data-testid="live-now-brief"]')).not.toBeNull();
    // The chat is not a column beside the canvas: it is a fixed sheet, off screen while closed.
    expect(drawer().getAttribute('data-layout')).toBe('sheet');
    expect(drawer().className).toContain('fixed');
    expect(drawer().className).toContain('translate-y-full');
    expect(drawer().className).not.toContain('w-[var(--live-chat-w)]');
    expect(drawer().hasAttribute('inert')).toBe(true);
    expect(screen.queryByTestId('live-chat-resizer')).toBeNull();
    // The brief is not drawn twice: the sheet's empty state does not repeat it.
    expect(screen.getAllByTestId('live-now-brief')).toHaveLength(1);
    // The canvas leaves room for the peek bar.
    expect(canvas.className).toContain('pb-[calc(5rem+env(safe-area-inset-bottom))]');
    expect(screen.getByTestId('live-mobile-peek')).toBeTruthy();
  });

  it('opens the sheet from the peek bar and closes it with the grip', () => {
    useViewport(390);
    renderShell();
    fireEvent.click(screen.getByTestId('live-mobile-peek-open'));
    expect(drawer().getAttribute('data-open')).toBe('true');
    expect(drawer().getAttribute('role')).toBe('dialog');
    expect(drawer().getAttribute('aria-modal')).toBe('true');
    expect(screen.queryByTestId('live-mobile-peek')).toBeNull();
    fireEvent.click(screen.getByTestId('live-mobile-sheet-grip'));
    expect(drawer().getAttribute('data-open')).toBe('false');
    expect(screen.getByTestId('live-mobile-peek')).toBeTruthy();
  });
});

describe('LiveShell at desktop width (1440px)', () => {
  it('keeps the drawer beside the canvas, with no brief on the page and no sheet', async () => {
    useViewport(1440);
    renderShell();
    expect(screen.queryByTestId('live-mobile-brief')).toBeNull();
    expect(screen.queryByTestId('live-mobile-peek')).toBeNull();
    expect(drawer().hasAttribute('data-layout')).toBe(false);
    expect(drawer().hasAttribute('role')).toBe(false);
    expect(drawer().className).toContain('relative shrink-0');
    // The drawer sits before the canvas in the same row, as it always has.
    const row = drawer().parentElement;
    expect(row?.className).toContain('md:flex-row');
    expect(row?.contains(screen.getByTestId('live-canvas'))).toBe(true);
    // Opened from the header, it is the resizable drawer with the brief as the chat's empty state.
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-chat-toggle'));
    });
    expect(drawer().getAttribute('data-open')).toBe('true');
    expect(screen.getByTestId('live-chat-resizer')).toBeTruthy();
    expect(drawer().querySelector('[data-testid="live-now-brief"]')).not.toBeNull();
  });
});
