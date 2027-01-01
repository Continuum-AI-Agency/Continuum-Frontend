// A Live canvas the server drew hydrates in the reader's browser without a mismatch, whatever the
// reader's zone. The server draws in UTC and a moment earlier; a card that printed an hour or a
// day on the server's clock threw React's minified error #418 on /dashboard and made the browser
// draw the canvas again. Here the server renders in UTC, the browser hydrates in Mexico City in the
// evening (already the next day in UTC), and every clock-bound text waits for hydration
// (readerClock.ts): the failed refresh's «datos del …», the month chips' days, the week board's
// today. The canvas is the one recorded from the Backend (scripts/live/fixtures); the HTTP client
// never answers, so nothing but the served canvas draws.

import { afterAll, afterEach, describe, expect, it, mock, setSystemTime } from 'bun:test';
import { type LiveModule, type LiveNowResponse, liveNowResponseSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import recording from '../../../scripts/live/fixtures/live-recorded.json';
import { syntheticModule, syntheticWeek } from './organic/__fixtures__/week.synthetic';
import { readerDayOf } from './readerClock';

mock.module('@/lib/api/http', () => {
  const request = () => new Promise(() => {});
  return { request, http: { request } };
});
mock.module('next/navigation', () => ({
  useRouter: () => ({
    push() {},
    replace() {},
    prefetch() {},
    back() {},
    forward() {},
    refresh() {},
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'es' }),
}));

const SERVER_ZONE = 'UTC';
const READER_ZONE = 'America/Mexico_City';
/** 20:30 on 30 Dec in Mexico City: 02:30 on 31 Dec in UTC. */
const SERVER_AT = '2026-12-31T02:30:00.000Z';
/** The browser hydrates a few seconds later. */
const READER_AT = '2026-12-31T02:30:04.000Z';
/** The failed refresh kept a read from 15:05 UTC, 09:05 in Mexico City. */
const READ_AT = '2026-12-30T15:05:00.000Z';

const recordedNow = liveNowResponseSchema.parse(recording.now);
const MESSAGES = Object.fromEntries(
  await Promise.all(
    (['common', 'dashboard'] as const).map(async (ns) => [
      ns,
      (await import(`../../../messages/${ns}/es.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;
const { NowPanel, preloadCanvasRenderers } = await import('./now/NowPanel');
const { LiveContextProvider } = await import('./shell/LiveContext');

/** The recorded canvas, its roster kept through a failed refresh, and a week board. */
function servedCanvas(): LiveNowResponse {
  const modules = recordedNow.modules.map(
    (module): LiveModule =>
      module.type === 'team-roster' && module.envelope.status === 'ready'
        ? { ...module, envelope: { ...module.envelope, asOf: READ_AT, reasonCode: 'read_failed' } }
        : module,
  );
  const week = syntheticModule(syntheticWeek('2026-12-28'), {
    brandId: recording.brandId,
    id: '00000000-0000-4000-8000-0000000000c7',
  });
  return { ...recordedNow, modules: [...modules, week] };
}

function page(now: LiveNowResponse) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={MESSAGES}>
        <LiveContextProvider
          value={{ brandId: recording.brandId, canvasId: null, canvasLocked: false }}
        >
          <NowPanel initialNow={now} />
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const zone = process.env.TZ;
let host: HTMLElement | null = null;
let unmount: (() => void) | null = null;
afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  host?.remove();
  host = null;
});
afterAll(() => {
  setSystemTime();
  process.env.TZ = zone;
});

const HYDRATION_DEADLINE_MS = 10_000;

/** Elements of the served HTML that React has not hydrated yet. */
const unclaimed = (root: HTMLElement) =>
  [...root.querySelectorAll('*')].filter(
    (element) => !Object.keys(element).some((key) => key.startsWith('__reactFiber$')),
  );

/** Renders on the server's clock, hydrates on the reader's; what React said about the mismatch. */
async function serveThenHydrate(
  now: LiveNowResponse,
): Promise<{ host: HTMLElement; said: string[] }> {
  // prerender waits for every boundary and writes it in place, as the page's HTML reads once its
  // streamed parts have landed; a streamed render would leave them in hidden segments whose
  // boundaries the client draws afresh instead of hydrating.
  const { prerender } = await import('react-dom/static');
  const { hydrateRoot } = await import('react-dom/client');
  process.env.TZ = SERVER_ZONE;
  setSystemTime(new Date(SERVER_AT));
  const { prelude } = await prerender(page(now));
  const html = await new Response(prelude).text();

  process.env.TZ = READER_ZONE;
  setSystemTime(new Date(READER_AT));
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  // A boundary that finished after the shell arrives as a hidden segment and an inline script that
  // moves it into place; innerHTML does not run scripts, so they run here, as the browser would.
  for (const script of [...root.querySelectorAll('script')]) {
    new Function(script.textContent ?? '')();
    script.remove();
  }
  const said: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => said.push(args.map(String).join(' '));
  try {
    await act(async () => {
      const hydrated = hydrateRoot(root, page(now), {
        onRecoverableError: (error) => said.push(String((error as Error)?.message ?? error)),
      });
      unmount = () => hydrated.unmount();
    });
    // Boundaries the server finished late hydrate in later passes: the week board's took from
    // 50 ms to over 220 ms, so a fixed number of passes read the server's «today» about one run in
    // three. Wait instead until React has claimed every element the server drew (a hydrated
    // element carries React's fiber key), which is also when a late boundary's mismatch is said.
    const deadline = performance.now() + HYDRATION_DEADLINE_MS;
    do {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      if (performance.now() > deadline)
        throw new Error(`${unclaimed(root).length} served elements never hydrated`);
    } while (unclaimed(root).length > 0);
  } finally {
    console.error = original;
  }
  return {
    host: root,
    said: said.filter((line) => /hydrat|didn't match|did not match/i.test(line)),
  };
}

describe('a Live canvas drawn on the server hydrates on the reader’s clock', () => {
  it('without a mismatch, in the evening of a zone behind UTC', async () => {
    const now = servedCanvas();
    await preloadCanvasRenderers(now.modules);
    const served = await serveThenHydrate(now);
    host = served.host;
    expect(served.said).toEqual([]);
  }, 60_000);

  it('then says the failed refresh’s time, the month chips’ days and the week’s today as the reader reads them', async () => {
    const now = servedCanvas();
    await preloadCanvasRenderers(now.modules);
    const served = await serveThenHydrate(now);
    host = served.host;
    const stale = host.querySelector('[data-testid="live-not-updated"]');
    expect(stale?.textContent).toContain('09:05');
    expect(stale?.textContent).not.toContain('15:05');
    const months = [...host.querySelectorAll('[data-month="this_month"]')];
    expect(months.length).toBeGreaterThan(0);
    // It is still the 30th in Mexico City: this month runs to yesterday, the 29th.
    for (const chip of months)
      expect(chip.getAttribute('title') ?? '').toEndWith('2026-12-01 – 2026-12-29');
    expect(
      [...host.querySelectorAll('[data-today="true"]')].map((day) => day.getAttribute('data-day')),
    ).toEqual(['2026-12-30']);
  }, 60_000);
});

describe('readerDayOf', () => {
  it('is the calendar day on the reader’s clock, not UTC’s', () => {
    process.env.TZ = READER_ZONE;
    expect(readerDayOf(new Date(SERVER_AT))).toBe('2026-12-30');
    process.env.TZ = SERVER_ZONE;
    expect(readerDayOf(new Date(SERVER_AT))).toBe('2026-12-31');
    process.env.TZ = zone;
  });
});
