import { describe, expect, test } from 'bun:test';
import {
  API_REACH_BEACON_MIN_INTERVAL_MS,
  API_REACH_BEACON_PATH,
  apiReachBeaconBodySchema,
  type BeaconSend,
  createApiReachBeacon,
} from './beacon';
import { createFakeClock } from './fakeClock';
import { createApiReachabilityStore, RELAPSE_WINDOW_MS } from './store';

const blocked = {
  path: '/api/organic/calendar/drafts?brandId=b1',
  outcome: 'response',
  status: 403,
  contentType: 'text/html',
} as const;
const reached = {
  path: '/api/brands',
  outcome: 'response',
  status: 200,
  contentType: 'application/json',
} as const;

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function harness() {
  const clock = createFakeClock(0);
  const sent: Array<{ url: string; init: RequestInit }> = [];
  const send: BeaconSend = async (url, init) => {
    sent.push({ url, init });
  };
  const store = createApiReachabilityStore(clock);
  const beacon = createApiReachBeacon({ store, send, ...clock });
  return { store, beacon, sent, clock };
}

describe('createApiReachBeacon', () => {
  test('one same-origin POST per episode carrying only path, status and kind', async () => {
    const { store, beacon, sent } = harness();
    beacon.start();
    store.report(blocked);
    store.report(blocked);
    await flush();
    expect(sent).toHaveLength(1);
    const [{ url, init }] = sent;
    expect(url).toBe(API_REACH_BEACON_PATH);
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('same-origin');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual({
      path: '/api/organic/calendar/drafts',
      status: 403,
      kind: 'edge_block',
    });
  });

  test('a relapse of the same episode is not sent again', async () => {
    const { store, beacon, sent, clock } = harness();
    beacon.start();
    store.report(blocked);
    store.report(reached);
    clock.advance(RELAPSE_WINDOW_MS / 2);
    store.report(blocked);
    clock.advance(API_REACH_BEACON_MIN_INTERVAL_MS * 2);
    await flush();
    expect(sent).toHaveLength(1);
  });

  test('an episode held back by the limit is sent once the interval passes if still open', async () => {
    const { store, beacon, sent, clock } = harness();
    beacon.start();
    store.report(blocked);
    store.report(reached);
    clock.advance(RELAPSE_WINDOW_MS);
    store.report(blocked);
    await flush();
    expect(sent).toHaveLength(1);
    clock.advance(API_REACH_BEACON_MIN_INTERVAL_MS + 2_000);
    await flush();
    expect(sent).toHaveLength(2);
  });

  test('a held-back episode that closed before the interval is never sent', async () => {
    const { store, beacon, sent, clock } = harness();
    beacon.start();
    store.report(blocked);
    store.report(reached);
    clock.advance(RELAPSE_WINDOW_MS);
    store.report(blocked);
    store.report(reached);
    clock.advance(API_REACH_BEACON_MIN_INTERVAL_MS * 2);
    await flush();
    expect(sent).toHaveLength(1);
  });

  test('an episode already open at start is sent once, and a remount does not resend it', async () => {
    const { store, beacon, sent, clock } = harness();
    store.report(blocked);
    const stop = beacon.start();
    stop();
    clock.advance(120_000);
    beacon.start();
    await flush();
    expect(sent).toHaveLength(1);
  });

  test('a send that throws is swallowed with a warning, never thrown into the store', async () => {
    const store = createApiReachabilityStore();
    const warnings: unknown[] = [];
    const original = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args);
    try {
      createApiReachBeacon({
        store,
        send: () => {
          throw new Error('no fetch');
        },
      }).start();
      expect(() => store.report(blocked)).not.toThrow();
      await flush();
      expect(warnings).toHaveLength(1);
    } finally {
      console.warn = original;
    }
  });
});

describe('apiReachBeaconBodySchema', () => {
  test('accepts a network failure or timeout with a null status and strips a query', () => {
    expect(
      apiReachBeaconBodySchema.parse({ path: '/api/x?token=abc', status: null, kind: 'network' }),
    ).toEqual({ path: '/api/x', status: null, kind: 'network' });
    expect(
      apiReachBeaconBodySchema.safeParse({ path: '/api/x', status: null, kind: 'timeout' }).success,
    ).toBe(true);
  });

  test('refuses an extra key, an unknown kind, a non-path and an impossible status', () => {
    for (const body of [
      { path: '/api/x', status: 503, kind: 'edge_block', token: 'abc' },
      { path: '/api/x', status: 503, kind: 'offline' },
      { path: 'https://api.example.com/x', status: 503, kind: 'edge_block' },
      { path: '/api/x', status: 99, kind: 'server_error' },
    ]) {
      expect(apiReachBeaconBodySchema.safeParse(body).success).toBe(false);
    }
  });
});
