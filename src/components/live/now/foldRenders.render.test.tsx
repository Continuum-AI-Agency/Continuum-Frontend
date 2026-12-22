// One realtime fold re-renders one module. A broadcast that changes one module of a canvas
// (foldModulesIntoCache, what the realtime tail and every op answer call) must redraw that
// module's body and leave the other bodies on the canvas untouched: on a 50-module canvas every
// fold would otherwise redraw 50 charts. The canvas is the one RECORDED from the Backend Live
// service (scripts/live/fixtures/live-recorded.json); the body is the real archetype body, wrapped
// only to count its renders; the HTTP client is the only stand-in.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { type LiveModule, liveNowResponseSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { Profiler } from 'react';
import { ApiError } from '@/lib/api/errors';
import recording from '../../../../scripts/live/fixtures/live-recorded.json';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

const recordedNow = liveNowResponseSchema.parse(recording.now);
const BRAND_ID = recording.brandId;
const visible = recordedNow.modules.filter((module) => module.state !== 'removed');

mock.module('@/lib/api/http', () => {
  const request = async ({ path, method = 'GET' }: { path: string; method?: string }) => {
    throw new ApiError(`${method} ${path} is not served here`, 404);
  };
  return { request, http: { request } };
});
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'en' }),
}));

// A Profiler per body counts every commit inside it: its own render and any context that reaches
// the archetype body underneath (the forms store, the Live context).
const bodyRenders = new Map<string, number>();
const counted = (id: string) => bodyRenders.set(id, (bodyRenders.get(id) ?? 0) + 1);
// Synchronous factory: the archetype body is bound in beforeAll, so the stand-in never awaits an
// import while the module graph is still loading.
let ArchetypeBody: typeof import('@/components/live/archetypes').ArchetypeBody | null = null;
mock.module('./LiveModuleBody', () => ({
  LiveModuleBody: ({ module }: { module: LiveModule; brandId: string }) => (
    <Profiler id={module.id} onRender={counted}>
      {ArchetypeBody ? <ArchetypeBody module={module} /> : null}
    </Profiler>
  ),
}));

let NowPanel: typeof import('./NowPanel').NowPanel;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
let foldModulesIntoCache: typeof import('@/lib/live/api').foldModulesIntoCache;
beforeAll(async () => {
  const archetypes = await import('@/components/live/archetypes');
  ({ ArchetypeBody } = archetypes);
  // The heavy renderers are their own chunks (archetypes/registry). In the app a body drawn before
  // its chunk lands suspends inside its own boundary; under testing-library's synchronous render
  // that suspension holds React's act queue, so no passive effect runs (React Query never
  // subscribes and a fold never reaches the canvas). Load them first, as a page that has been open
  // a moment has: every draw is then synchronous.
  await archetypes.preloadArchetypes();
  ({ NowPanel } = await import('./NowPanel'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
  ({ foldModulesIntoCache } = await import('@/lib/live/api'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  bodyRenders.clear();
});

const messages = Object.fromEntries(
  await Promise.all(
    (['common', 'dashboard'] as const).map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/en.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;

const total = () => [...bodyRenders.values()].reduce((sum, count) => sum + count, 0);

describe('a realtime fold on the canvas', () => {
  it('re-renders only the module that changed', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
    });
    render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
            <NowPanel initialNow={recordedNow} />
          </LiveContextProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getAllByTestId('live-module').length).toBe(visible.length));
    // Let mount effects (measured chart boxes, assigned forms) settle before counting.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    bodyRenders.clear();

    const target = visible.find((module) => module.envelope.status === 'ready') ?? visible[0];
    if (!target) throw new Error('the recording holds no module');
    const changed: LiveModule = {
      ...target,
      seq: target.seq + 1,
      updatedAt: new Date(Date.parse(target.updatedAt) + 60_000).toISOString(),
      reason: `${target.reason ?? ''} (updated)`,
    };
    await act(async () => {
      foldModulesIntoCache(client, BRAND_ID, [changed]);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    console.info(
      `[fold] module bodies re-rendered: ${bodyRenders.size} of ${visible.length} (${total()} renders)`,
    );
    expect([...bodyRenders.keys()]).toEqual([target.id]);
  });
});
