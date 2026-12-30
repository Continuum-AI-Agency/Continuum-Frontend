// The suggested questions have one home: the brief module on the canvas. The real Live shell
// renders with a canvas that holds a ready brief, and the chat's brief (drawn on the page at phone
// width, the chat's empty state on desktop — the same element) no longer lists "Para preguntar
// ahora"; with no brief on the canvas, the chat keeps them so nothing is lost. The HTTP client and
// the realtime tail are the only stand-ins. Synthetic data only (this repo is public).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { LiveModule } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import { BRAND_ID, liveModule, nowCanvas } from '../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 60_000;

const QUESTIONS = {
  questions: [
    {
      id: 'example-1',
      question: { es: '¿Pregunta de ejemplo?', en: 'Example question?' },
      because: { es: 'Motivo de ejemplo.', en: 'Example reason.' },
      source: { kind: 'cost_move', from: 'rpc:example', ref: 'ref-1' },
      module: null,
    },
  ],
  unread: [],
};

mock.module('@/lib/api/http', () => {
  const request = async (options: { path: string; method?: string }) => {
    if (options.path.split('?')[0] === '/api/live/suggest/questions') return QUESTIONS;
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

const realMatchMedia = window.matchMedia;
function useViewport(width: number) {
  window.matchMedia = ((query: string) => {
    const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
    const min = /min-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
    const matches =
      (max ? width <= Number(max[1]) : true) && (min ? width >= Number(min[1]) : true);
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

let Shell: typeof import('../shell/LiveShell');
let ToastProvider: typeof import('@/components/ui/ToastProvider').ToastProvider;
beforeAll(async () => {
  Shell = await import('../shell/LiveShell');
  ({ ToastProvider } = await import('@/components/ui/ToastProvider'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  window.matchMedia = realMatchMedia;
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

const MESSAGES = Object.fromEntries(
  await Promise.all(
    (['common', 'dashboard', 'navigation'] as const).map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/en.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;

const brief = (patch: Partial<LiveModule> = {}) =>
  liveModule(9, {
    type: 'home-brief',
    archetype: 'narrative',
    envelope: {
      status: 'ready',
      data: { paragraphs: ['An example brief.'] },
      source: { surface: 'http' },
    },
    ...patch,
  });

function renderShell(modules: LiveModule[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={MESSAGES}>
        <ToastProvider>
          <Shell.LiveShell
            adAccountId={null}
            brandId={BRAND_ID}
            brandName="Test brand"
            initialNow={nowCanvas(modules)}
            userId={null}
          />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe('where the suggested questions live', () => {
  it('keeps them in the chat when the canvas has no brief (phone)', async () => {
    useViewport(390);
    renderShell([liveModule(1)]);
    const page = screen.getByTestId('live-mobile-brief');
    await waitFor(() =>
      expect(page.querySelector('[data-testid="suggested-questions"]')).not.toBeNull(),
    );
  });

  it('takes them out of the chat when the brief is on the canvas (phone and desktop)', async () => {
    useViewport(390);
    renderShell([brief(), liveModule(1)]);
    // Let the questions read answer, so an absence is not just a pending read.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(
      screen.getByTestId('live-mobile-brief').querySelector('[data-testid="suggested-questions"]'),
    ).toBeNull();
    cleanup();

    useViewport(1440);
    renderShell([brief(), liveModule(1)]);
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-chat-toggle'));
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    const chatBrief = screen
      .getByTestId('live-chat-drawer')
      .querySelector('[data-testid="live-now-brief"]');
    expect(chatBrief).not.toBeNull();
    expect(chatBrief?.querySelector('[data-testid="suggested-questions"]')).toBeNull();
  });

  it('counts only a ready brief: a pending or removed one leaves the questions in the chat', () => {
    expect(Shell.hasBriefModule([brief()])).toBe(true);
    expect(
      Shell.hasBriefModule([
        brief({
          envelope: {
            status: 'pending',
            reasonCode: 'job_running',
            reason: 'x',
            source: { surface: 'http' },
          } as LiveModule['envelope'],
        }),
      ]),
    ).toBe(false);
    expect(Shell.hasBriefModule([brief({ state: 'removed' })])).toBe(false);
    expect(Shell.hasBriefModule([liveModule(1)])).toBe(false);
  });

  it('on Ahora the brief draws without its questions (approved S1), so the chat keeps them', () => {
    expect(Shell.briefDrawsQuestions({ modules: [brief()] })).toBe(true);
    expect(
      Shell.briefDrawsQuestions({ modules: [brief()], ahora: { at: '2026-12-30T14:40:00.000Z' } }),
    ).toBe(false);
    expect(Shell.briefDrawsQuestions({ modules: [liveModule(1)] })).toBe(false);
  });
});
