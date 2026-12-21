// history/events.ts: the events long-poll the History tab follows. Lives beside the driver because
// the shell that wrote it was fenced to this directory; its home is
// src/components/forge/history/events.test.tsx.
import { afterEach, expect, mock, test } from 'bun:test';
import {
  type QueryClient as Client,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { forgeQueryKeys } from '@/components/forge/queryKeys';
import { cleanup, render, waitFor } from '@/components/library/__tests__/renderWithCreativeI18n';

mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: 'test' } } }) },
  }),
}));
const { affectedReads, EVENTS_BACKOFF_MS, followForgeEvents, useForgeEvents } = await import(
  '@/components/forge/history/events'
);

const realFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

const scope = {
  brandId: '22222222-2222-4222-8222-222222222222',
  assetId: '33333333-3333-4333-8333-333333333333',
};
const parent = '44444444-4444-4444-8444-444444444444';
const key = (action: string, ...rest: string[]) =>
  forgeQueryKeys.forgeHistory(scope.brandId, scope.assetId, action, ...rest);
type Answer = { status: number; body: unknown } | 'hold';

/**
 * A fake `/forge/events` that answers `answers` in order, then holds every later ask until it is
 * aborted. `asked` keeps each ask's query and its signal.
 */
function fakeEvents(answers: Answer[]) {
  const asked: Array<{ since: string | null; wait: string | null; signal?: AbortSignal }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    expect(url.pathname).toEndWith('/api/ai-studio/forge/events');
    expect(url.searchParams.get('brandId')).toBe(scope.brandId);
    asked.push({
      since: url.searchParams.get('since'),
      wait: url.searchParams.get('wait'),
      signal: init?.signal ?? undefined,
    });
    const answer = answers[asked.length - 1] ?? 'hold';
    if (answer === 'hold') {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    }
    return Response.json(answer.body, { status: answer.status });
  }) as typeof fetch;
  return asked;
}

/** A client holding every History read, settled, so an invalidation shows on its state. */
function historyClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(key('graph'), { versions: [] });
  client.setQueryData(key('branches'), { branches: [] });
  client.setQueryData(key('proposals'), { proposals: [] });
  client.setQueryData(key('upstream'), { parent, latest: null, tracked: null, state: 'none' });
  client.setQueryData(key('merge-base', 'published', 'upstream/published'), { base: 'v0' });
  const trees = { from: { tree: 'a'.repeat(64) }, to: { tree: 'b'.repeat(64) } };
  // A compare whose still is being made, and one whose stills are in.
  client.setQueryData(key('diff', 'v1', 'v2'), { ...trees, visual: null });
  client.setQueryData(key('diff', 'v1', 'v3'), { ...trees, visual: { from: {}, to: {} } });
  client.setQueryData(key('diff', 'v1', 'v4'), {
    ...trees,
    visual: null,
    stills: { from: { state: 'refused' }, to: { state: 'pending' } },
  });
  return client;
}
const invalidated = (client: Client) =>
  client
    .getQueryCache()
    .getAll()
    .filter((query) => query.state.isInvalidated)
    .map((query) => query.queryKey.slice(4).join(' '))
    .sort();

const page = (events: unknown[], next: string) => ({ status: 200, body: { events, next } });

test('the loop starts at the newest cursor, then asks from it with the long wait', async () => {
  const asked = fakeEvents([page([], 'c1'), page([], 'c2')]);
  const stop = new AbortController();
  void followForgeEvents(historyClient(), scope, stop.signal);
  await waitFor(() => expect(asked.length).toBe(3));
  stop.abort();
  expect(asked.map(({ since, wait }) => [since, wait])).toEqual([
    [null, null],
    ['c1', '25'],
    ['c2', '25'],
  ]);
});

test('an empty answer asks only a compare still waiting on its still again', async () => {
  fakeEvents([page([], 'c1'), page([], 'c2')]);
  const client = historyClient();
  const stop = new AbortController();
  void followForgeEvents(client, scope, stop.signal);
  await waitFor(() => expect(invalidated(client)).toEqual(['diff v1 v2']));
  stop.abort();
});

test('a proposal event refreshes the proposals and the graph', async () => {
  fakeEvents([page([], 'c1'), page([{ template: 't', ref: 'proposal.p1', kind: 'fetch' }], 'c2')]);
  const client = historyClient();
  const stop = new AbortController();
  void followForgeEvents(client, scope, stop.signal);
  await waitFor(() => expect(invalidated(client)).toContain('graph'));
  stop.abort();
  expect(invalidated(client)).toEqual(['diff v1 v2', 'graph', 'proposals']);
});

test('a branch move refreshes every ref read; the parent publishing only the inbox', async () => {
  fakeEvents([page([], 'c1'), page([{ template: 't', ref: 'published', kind: 'merge' }], 'c2')]);
  const client = historyClient();
  const stop = new AbortController();
  void followForgeEvents(client, scope, stop.signal);
  await waitFor(() => expect(invalidated(client)).toContain('graph'));
  stop.abort();
  expect(invalidated(client)).toEqual([
    'branches',
    'diff v1 v2',
    'graph',
    'merge-base published upstream/published',
    'proposals',
    'upstream',
  ]);
  expect(affectedReads({ template: parent, ref: 'published', kind: 'publish' }, parent)).toEqual([
    'upstream',
    'merge-base',
  ]);
  expect(
    affectedReads({ template: 't', ref: 'upstream/published', kind: 'fetch' }, parent),
  ).toEqual(['upstream', 'merge-base', 'graph']);
  expect(affectedReads({ template: 't', ref: 'main', kind: 'review' }, parent)).toEqual([
    'proposals',
    'graph',
    'comments',
  ]);
  // The regions that list versions or refs refresh on a ref move too, opened or not.
  expect(affectedReads({ template: 't', ref: 'main', kind: 'merge' }, parent)).toEqual(
    expect.arrayContaining(['releases', 'reflog', 'stashes', 'blame', 'search', 'protection']),
  );
});

test('failures back off 1 s, 2 s, 5 s … up to 30 s and resume from the last cursor', async () => {
  const down = { status: 502, body: { error: 'template_forge_unreachable' } };
  const asked = fakeEvents([
    page([], 'c1'),
    down,
    down,
    { status: 200, body: {} },
    down,
    down,
    down,
    page([{ template: 't', ref: 'published', kind: 'publish' }], 'c2'),
  ]);
  const pauses: number[] = [];
  const client = historyClient();
  const stop = new AbortController();
  void followForgeEvents(client, scope, stop.signal, async (ms) => {
    pauses.push(ms);
  });
  await waitFor(() => expect(asked.length).toBe(9));
  stop.abort();
  // A 200 without a cursor counts as a failure: asking again at once would spin.
  expect(pauses).toEqual([1_000, 2_000, 5_000, 10_000, 30_000, 30_000]);
  expect(EVENTS_BACKOFF_MS.at(-1)).toBe(30_000);
  expect(asked.slice(1, 8).map((a) => a.since)).toEqual(Array(7).fill('c1'));
  expect(asked[8]?.since).toBe('c2');
  expect(invalidated(client)).toContain('graph');
});

function Follow({ enabled }: { enabled: boolean }) {
  useForgeEvents(scope, enabled);
  return null;
}

test('the loop runs only while enabled and stops when the panel unmounts', async () => {
  const asked = fakeEvents([page([], 'c1')]);
  const client = historyClient();
  const view = render(
    <QueryClientProvider client={client}>
      <Follow enabled={false} />
    </QueryClientProvider>,
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(asked.length).toBe(0);
  view.rerender(
    <QueryClientProvider client={client}>
      <Follow enabled />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(asked.length).toBe(2));
  const held = asked[1]?.signal;
  expect(held?.aborted).toBe(false);
  view.unmount();
  expect(held?.aborted).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(asked.length).toBe(2);
});
