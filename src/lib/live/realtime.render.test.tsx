// One realtime module row re-renders one module and reads no canvas. The stub a Jaina turn's
// broadcast carries for a module it refreshed goes through the real realtime tail
// (createLiveRealtimeTail), which reads that one module from the serve step (stood in here: it
// answers the module as served) and writes it into the canvas query; the page must redraw that
// module's body only and must not ask the Backend for the canvas again. The canvas is the one RECORDED from the Backend Live
// service (scripts/live/fixtures/live-recorded.json); the body is the real archetype body, wrapped
// only to count its renders; the HTTP client is the only stand-in, and it counts every request.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  LIVE_REALTIME_TABLE_KEY,
  LIVE_REALTIME_TABLES,
  type LiveModule,
  liveModuleToRow,
  liveNowResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { Profiler } from 'react';
import { ApiError } from '@/lib/api/errors';
import recording from '../../../scripts/live/fixtures/live-recorded.json';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

const recordedNow = liveNowResponseSchema.parse(recording.now);
const BRAND_ID = recording.brandId;
const visible = recordedNow.modules.filter((module) => module.state !== 'removed');

const requests: string[] = [];
mock.module('@/lib/api/http', () => {
  const request = async ({ path, method = 'GET' }: { path: string; method?: string }) => {
    requests.push(`${method} ${path}`);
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

const bodyRenders = new Map<string, number>();
const counted = (id: string) => bodyRenders.set(id, (bodyRenders.get(id) ?? 0) + 1);
let ArchetypeBody: typeof import('@/components/live/archetypes').ArchetypeBody | null = null;
mock.module('@/components/live/now/LiveModuleBody', () => ({
  LiveModuleBody: ({ module }: { module: LiveModule; brandId: string }) => (
    <Profiler id={module.id} onRender={counted}>
      {ArchetypeBody ? <ArchetypeBody module={module} /> : null}
    </Profiler>
  ),
}));

let NowPanel: typeof import('@/components/live/now/NowPanel').NowPanel;
let LiveContextProvider: typeof import('@/components/live/shell/LiveContext').LiveContextProvider;
let createLiveRealtimeTail: typeof import('./realtime').createLiveRealtimeTail;
beforeAll(async () => {
  const archetypes = await import('@/components/live/archetypes');
  ({ ArchetypeBody } = archetypes);
  // Bodies drawn before their chunk lands would suspend and hold act's queue (see foldRenders).
  await archetypes.preloadArchetypes();
  ({ NowPanel } = await import('@/components/live/now/NowPanel'));
  ({ LiveContextProvider } = await import('@/components/live/shell/LiveContext'));
  ({ createLiveRealtimeTail } = await import('./realtime'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  bodyRenders.clear();
  requests.length = 0;
});

const messages = Object.fromEntries(
  await Promise.all(
    (['common', 'dashboard'] as const).map(async (ns) => [
      ns,
      (await import(`../../../messages/${ns}/en.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;

/** The row the database trigger broadcasts for a module that changed. */
const broadcastRow = (module: LiveModule): Record<string, unknown> => ({
  ...liveModuleToRow(module),
  seq: module.seq,
  created_at: module.createdAt,
  updated_at: module.updatedAt,
  [LIVE_REALTIME_TABLE_KEY]: LIVE_REALTIME_TABLES.modules,
});

describe('a realtime module row on the canvas', () => {
  it('re-renders only that module and makes no canvas request', async () => {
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
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    bodyRenders.clear();
    requests.length = 0;

    const target = visible.find((module) => module.envelope.status === 'ready') ?? visible[0];
    if (!target) throw new Error('the recording holds no module');
    const changed: LiveModule = {
      ...target,
      seq: target.seq + 1,
      updatedAt: new Date(Date.parse(target.updatedAt) + 60_000).toISOString(),
      reason: `${target.reason ?? ''} (updated)`,
    };
    const served: string[][] = [];
    const tail = createLiveRealtimeTail(client, BRAND_ID, undefined, {
      serve: async (_brandId, _canvasId, ids) => {
        served.push([...ids]);
        return [changed];
      },
      gatherMs: 0,
    });
    await act(async () => {
      tail.onRow(broadcastRow(changed), { eventType: 'UPDATE', old: {} });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    tail.dispose();

    console.info(
      `[realtime] module bodies re-rendered: ${bodyRenders.size} of ${visible.length}; requests: ${requests.length}`,
    );
    expect([...bodyRenders.keys()]).toEqual([target.id]);
    expect(served).toEqual([[target.id]]);
    expect(requests).toEqual([]);
  });
});
