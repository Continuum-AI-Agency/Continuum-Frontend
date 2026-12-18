import { describe, expect, spyOn, test } from 'bun:test';
import { request } from '@/lib/api/http';
import type { ApiReachReport } from '@/lib/api/reachability';
import { createFakeClock } from './fakeClock';
import {
  apiReachability,
  classifyApiReach,
  createApiReachabilityStore,
  isUnreachableKind,
  NETWORK_FAILURE_GRACE_MS,
  PERSISTENT_FAILURE_WINDOW_MS,
  RELAPSE_WINDOW_MS,
  RELAPSED_CLEAR_QUIET_MS,
} from './store';

const response = (
  status: number,
  contentType: string | null = 'application/json',
  path = '/api/organic/calendar/drafts?brandId=b1',
) => ({ path, outcome: 'response', status, contentType }) as const;
const network = { path: '/api/organic/calendar/drafts?brandId=b1', outcome: 'network' } as const;
const timeout = { path: '/api/organic/calendar/drafts', outcome: 'timeout' } as const;
const edgeBlock = response(403, 'text/html');
const ok = response(200, 'application/json', '/api/brands');

function setup() {
  const clock = createFakeClock(1_000);
  const store = createApiReachabilityStore(clock);
  return { clock, store };
}

describe('classifyApiReach', () => {
  const table: Array<[string, ApiReachReport, ReturnType<typeof classifyApiReach>]> = [
    ['a 200 reached', response(200), { verdict: 'reached' }],
    ['a 204 with no body reached', response(204, null), { verdict: 'reached' }],
    ['a fetch rejection is network', network, { verdict: 'failed', kind: 'network' }],
    ['a timeout is its own kind', timeout, { verdict: 'failed', kind: 'timeout' }],
    ['429 is rate limited', response(429), { verdict: 'failed', kind: 'rate_limited' }],
    ['an HTML 403 is an edge block', edgeBlock, { verdict: 'failed', kind: 'edge_block' }],
    [
      'a bodiless 403 is an edge block',
      response(403, null),
      { verdict: 'failed', kind: 'edge_block' },
    ],
    [
      'an HTML 503 is an edge block',
      response(503, 'text/html'),
      { verdict: 'failed', kind: 'edge_block' },
    ],
    ['a JSON 503 is a server error', response(503), { verdict: 'failed', kind: 'server_error' }],
    [
      'a 502 is a server error',
      response(502, 'text/html'),
      { verdict: 'failed', kind: 'server_error' },
    ],
    ['a JSON 403 is the Backend refusing: neutral', response(403), { verdict: 'neutral' }],
    [
      'a problem+json 403 is neutral',
      response(403, 'application/problem+json'),
      { verdict: 'neutral' },
    ],
    ['a 401 is neutral', response(401), { verdict: 'neutral' }],
    ['a 404 is neutral', response(404), { verdict: 'neutral' }],
  ];
  for (const [name, report, expected] of table) {
    test(name, () => expect(classifyApiReach(report)).toEqual(expected));
  }

  test('only host-level kinds advise checking the network', () => {
    expect(['network', 'edge_block'].every((k) => isUnreachableKind(k as never))).toBe(
      true,
    );
    expect(isUnreachableKind('timeout')).toBe(false);
    expect(isUnreachableKind('server_error')).toBe(false);
    expect(isUnreachableKind('rate_limited')).toBe(false);
  });
});

describe('opening episodes', () => {
  test('an edge block opens at once, path stripped of its query', () => {
    const { store } = setup();
    store.report(edgeBlock);
    expect(store.current()).toEqual({
      id: 1,
      kind: 'edge_block',
      path: '/api/organic/calendar/drafts',
      status: 403,
      startedAt: 1_000,
    });
  });

  test('a network failure or timeout opens only after the grace window passes unanswered', () => {
    for (const report of [network, timeout]) {
      const { clock, store } = setup();
      store.report(report);
      expect(store.current()).toBeNull();
      clock.advance(NETWORK_FAILURE_GRACE_MS);
      expect(store.current()).toMatchObject({ kind: report.outcome, status: null });
    }
  });

  test('any response inside the grace window cancels it, a 401 and a 404 included', () => {
    for (const answer of [response(401), response(404), ok]) {
      const { clock, store } = setup();
      store.report(network);
      store.report(answer);
      expect(clock.pending()).toBe(0);
      clock.advance(NETWORK_FAILURE_GRACE_MS * 2);
      expect(store.current()).toBeNull();
    }
  });

  test('one endpoint failing with 500 or a business 429 never opens, however often', () => {
    const { clock, store } = setup();
    for (let i = 0; i < 10; i++) {
      store.report(response(500, 'application/json', '/api/news-renders'));
      store.report(response(429, 'application/json', '/api/news-renders'));
      clock.advance(1_000);
    }
    expect(store.current()).toBeNull();
  });

  test('server failures across paths with a success in between never open', () => {
    const { store } = setup();
    for (let i = 0; i < 5; i++) {
      store.report(response(500, 'application/json', '/api/a'));
      store.report(response(502, 'text/html', '/api/b'));
      store.report(ok);
    }
    expect(store.current()).toBeNull();
  });

  test('persistent server failures across two paths with no success open server_error', () => {
    const { store } = setup();
    store.report(response(500, 'application/json', '/api/a'));
    store.report(response(502, 'text/html', '/api/b'));
    expect(store.current()).toBeNull();
    store.report(response(503, 'application/json', '/api/a'));
    expect(store.current()).toMatchObject({ kind: 'server_error', status: 503 });
  });

  test('failures spread wider than the window do not add up', () => {
    const { clock, store } = setup();
    store.report(response(500, 'application/json', '/api/a'));
    clock.advance(PERSISTENT_FAILURE_WINDOW_MS);
    store.report(response(500, 'application/json', '/api/b'));
    clock.advance(PERSISTENT_FAILURE_WINDOW_MS);
    store.report(response(500, 'application/json', '/api/a'));
    expect(store.current()).toBeNull();
  });
});

describe('closing and relapse', () => {
  test('the first success closes a fresh episode; a failure long after opens a new id', () => {
    const { clock, store } = setup();
    store.report(edgeBlock);
    store.report(ok);
    expect(store.current()).toBeNull();
    clock.advance(RELAPSE_WINDOW_MS);
    store.report(edgeBlock);
    expect(store.current()?.id).toBe(2);
  });

  test('a relapse inside the window resumes the same episode and does not re-announce it', () => {
    const { clock, store } = setup();
    const starts: number[] = [];
    store.onEpisodeStart((episode) => starts.push(episode.id));
    store.report(edgeBlock);
    store.report(ok);
    clock.advance(10_000);
    store.report(edgeBlock);
    expect(store.current()).toMatchObject({ id: 1, startedAt: 1_000 });
    expect(starts).toEqual([1]);
  });

  test('a resumed episode stays open while failures keep interleaving with successes', () => {
    const { clock, store } = setup();
    store.report(edgeBlock);
    store.report(ok);
    store.report(edgeBlock);
    for (let i = 0; i < 6; i++) {
      store.report(ok);
      clock.advance(RELAPSED_CLEAR_QUIET_MS / 2);
      store.report(edgeBlock);
      expect(store.current()?.id).toBe(1);
    }
    store.report(ok);
    clock.advance(RELAPSED_CLEAR_QUIET_MS);
    expect(store.current()).toBeNull();
  });

  test('subscribers hear open and close; episode-start listeners hear only the open', () => {
    const { store } = setup();
    let changes = 0;
    const starts: number[] = [];
    store.subscribe(() => changes++);
    store.onEpisodeStart((episode) => starts.push(episode.id));
    store.report(edgeBlock);
    store.report(edgeBlock);
    store.report(ok);
    expect(changes).toBe(2);
    expect(starts).toEqual([1]);
  });

  test('a listener that throws neither breaks the store nor the other listeners', () => {
    const { store } = setup();
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    let heard = false;
    store.subscribe(() => {
      throw new Error('boom');
    });
    store.subscribe(() => {
      heard = true;
    });
    try {
      expect(() => store.report(edgeBlock)).not.toThrow();
      expect(heard).toBe(true);
      expect(store.current()?.kind).toBe('edge_block');
    } finally {
      warn.mockRestore();
    }
  });
});

describe('request() feeds the page store', () => {
  test('an edge-blocked response opens the episode, request() still throws as before, and a 200 clears it', async () => {
    const log = spyOn(console, 'log').mockImplementation(() => {});
    const fetchSpy = spyOn(globalThis, 'fetch');
    try {
      fetchSpy.mockImplementation(
        (async () =>
          new Response('<html>blocked</html>', {
            status: 403,
            headers: { 'content-type': 'text/html' },
          })) as unknown as typeof fetch,
      );
      const error = await request({ path: '/api/integrations' }).catch((thrown: unknown) => thrown);
      expect(error).toBeInstanceOf(Error);
      expect(apiReachability.current()).toMatchObject({
        kind: 'edge_block',
        path: '/api/integrations',
      });

      fetchSpy.mockImplementation((async () =>
        Response.json({ ok: true })) as unknown as typeof fetch);
      await expect(request({ path: '/api/integrations' })).resolves.toEqual({ ok: true });
      expect(apiReachability.current()).toBeNull();
    } finally {
      fetchSpy.mockRestore();
      log.mockRestore();
    }
  });
});
