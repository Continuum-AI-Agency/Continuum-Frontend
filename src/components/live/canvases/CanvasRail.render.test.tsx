// The narrow-screen canvas switcher (CanvasChips) never makes a phone page scroll sideways. The
// shell pads the strip (`px-4`); a negative margin built into the strip used to survive the merge
// with that padding (margin and padding are different utilities) and bled 4px past each edge of a
// 390px viewport. The strip is drawn here exactly as the shell asks for it; the HTTP client is the
// only stand-in and holds the canvases read open, so only the Now chip and the modules link draw.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import type * as CanvasRailModule from './CanvasRail';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const BRAND_ID = '00000000-0000-4000-8000-0000000000b1';

mock.module('@/lib/api/http', () => {
  const request = () => new Promise(() => {});
  return { request, http: { request } };
});
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'en' }),
}));

let CanvasChips: typeof CanvasRailModule.CanvasChips;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
beforeAll(async () => {
  ({ CanvasChips } = await import('./CanvasRail'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

const dashboard = (await import('../../../../messages/dashboard/en.json')).default;

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ dashboard }}>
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
