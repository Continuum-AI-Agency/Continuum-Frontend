// The narrow-screen canvas switcher (CanvasChips) never makes a phone page scroll sideways. The
// shell pads the strip (`px-4`); a negative margin built into the strip used to survive the merge
// with that padding (margin and padding are different utilities) and bled 4px past each edge of a
// 390px viewport. The strip is drawn here exactly as the shell asks for it; the HTTP client is the
// only stand-in and holds the canvases read open, so only the Now chip and the modules link draw.
// The rail's own read draws the shared Live states (reading, failed, nothing saved yet).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import type * as CanvasRailModule from './CanvasRail';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const BRAND_ID = '00000000-0000-4000-8000-0000000000b1';

/** What the canvases read answers: held open, refused, or a list. */
let answer: 'hang' | 'fail' | { canvases: unknown[] } = 'hang';
mock.module('@/lib/api/http', () => {
  const request = async () => {
    if (answer === 'hang') return new Promise(() => {});
    if (answer === 'fail') throw new ApiError('refused', 403);
    return answer;
  };
  return { request, http: { request } };
});
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'en' }),
}));

let CanvasChips: typeof CanvasRailModule.CanvasChips;
let CanvasRail: typeof CanvasRailModule.CanvasRail;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
beforeAll(async () => {
  ({ CanvasChips, CanvasRail } = await import('./CanvasRail'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  answer = 'hang';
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

/** A class that moves the box past its parent's edge: a negative margin on either side. */
const BLEEDS = /^(?:[a-z0-9]+:)*-m[xlrs]?-/;

describe('CanvasChips', () => {
  it('the strip the shell draws on a phone stays inside its parent', () => {
    render(
      <Providers>
        <CanvasChips onOpenCanvas={() => {}} className="px-4 pt-3 lg:hidden" />
      </Providers>,
    );
    const strip = screen.getByTestId('live-canvas-chips');
    const classes = strip.className.split(/\s+/);
    expect(classes.filter((name) => BLEEDS.test(name))).toEqual([]);
    // The shell's padding is what insets the chips, and the strip scrolls on its own.
    expect(classes).toContain('px-4');
    expect(classes).toContain('overflow-x-auto');
    expect(classes).toContain('min-w-0');
  });
});

describe('CanvasRail — the shared Live states', () => {
  const stateOf = (testId: string) => screen.getByTestId(testId).getAttribute('data-live-state');

  it('reads the saved canvases with the shared loading state', () => {
    render(
      <Providers>
        <CanvasRail onOpenCanvas={() => {}} />
      </Providers>,
    );
    expect(stateOf('live-canvases-loading')).toBe('loading');
  });

  it('says a failed read failed, with a retry, instead of "no saved canvases"', async () => {
    answer = 'fail';
    render(
      <Providers>
        <CanvasRail onOpenCanvas={() => {}} />
      </Providers>,
    );
    // The hook retries once before it gives up.
    await waitFor(() => expect(stateOf('live-canvases-error')).toBe('error'), { timeout: 5000 });
    expect(screen.getByText(dashboard.live_states_retry)).toBeTruthy();
    expect(screen.queryByText(dashboard.live_canvases_empty)).toBeNull();
  });

  it('says there is no saved canvas yet in one quiet line', async () => {
    answer = { canvases: [] };
    render(
      <Providers>
        <CanvasRail onOpenCanvas={() => {}} />
      </Providers>,
    );
    await waitFor(() => expect(stateOf('live-canvases-empty')).toBe('empty'));
    expect(screen.getByTestId('live-canvases-empty').textContent).toBe(
      dashboard.live_canvases_empty,
    );
  });
});
