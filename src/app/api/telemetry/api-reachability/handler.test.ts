import { describe, expect, test } from 'bun:test';
import {
  type ApiReachabilityRecord,
  type BeaconIdentity,
  createApiReachabilityBeaconHandler,
  createFailureRecorder,
  createPerUserRateLimiter,
} from './handler';

const USER = { userId: 'user-1', brandId: 'brand-1' } satisfies BeaconIdentity;
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.secret-access-token';

function beacon(body: unknown, init: { raw?: string } = {}) {
  return new Request('http://localhost:3000/api/telemetry/api-reachability', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${TOKEN}`,
      cookie: `sb-access-token=${TOKEN}`,
    },
    body: init.raw ?? JSON.stringify(body),
  });
}

function harness(identity: BeaconIdentity | null = USER) {
  let clock = 0;
  let brandReads = 0;
  const records: ApiReachabilityRecord[] = [];
  const POST = createApiReachabilityBeaconHandler({
    authenticate: async () => identity?.userId ?? null,
    resolveBrand: async () => {
      brandReads++;
      return identity?.brandId ?? null;
    },
    record: async (record) => {
      records.push(record);
    },
    limiter: createPerUserRateLimiter({ now: () => clock }),
  });
  return {
    POST,
    records,
    brandReads: () => brandReads,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

const valid = { path: '/api/organic/calendar/drafts', status: 403, kind: 'edge_block' };

describe('POST /api/telemetry/api-reachability', () => {
  test('401 without a session, and nothing recorded', async () => {
    const { POST, records } = harness(null);
    expect((await POST(beacon(valid))).status).toBe(401);
    expect(records).toHaveLength(0);
  });

  test('records path, status, kind, user and brand; never a header, cookie or token', async () => {
    const { POST, records } = harness();
    const response = await POST(beacon(valid));
    expect(response.status).toBe(202);
    expect(records).toEqual([
      {
        event: 'api_reachability_failure',
        path: '/api/organic/calendar/drafts',
        status: 403,
        kind: 'edge_block',
        userId: 'user-1',
        brandId: 'brand-1',
      },
    ]);
    expect(JSON.stringify(records)).not.toContain(TOKEN);
  });

  test('400 for a body that is not JSON or not the beacon shape', async () => {
    const { POST, records } = harness();
    expect((await POST(beacon(null, { raw: 'not json' }))).status).toBe(400);
    expect((await POST(beacon({ ...valid, token: TOKEN }))).status).toBe(400);
    expect((await POST(beacon({ ...valid, kind: 'offline' }))).status).toBe(400);
    expect(records).toHaveLength(0);
  });

  test('one record per user per minute, and a refused beacon costs no brand read', async () => {
    const { POST, records, advance, brandReads } = harness();
    expect((await POST(beacon(valid))).status).toBe(202);
    advance(59_999);
    for (let i = 0; i < 5; i++) expect((await POST(beacon(valid))).status).toBe(429);
    expect(brandReads()).toBe(1);
    advance(1);
    expect((await POST(beacon(valid))).status).toBe(202);
    expect(records).toHaveLength(2);
    expect(brandReads()).toBe(2);
  });

  test('another user is not held back by the first', async () => {
    let clock = 0;
    let userId = 'user-1';
    const POST = createApiReachabilityBeaconHandler({
      authenticate: async () => userId,
      resolveBrand: async () => null,
      record: async () => {},
      limiter: createPerUserRateLimiter({ now: () => clock }),
    });
    expect((await POST(beacon(valid))).status).toBe(202);
    userId = 'user-2';
    clock = 1;
    expect((await POST(beacon(valid))).status).toBe(202);
  });

  test('the limiter prunes expired users once it is full', () => {
    let clock = 0;
    const limiter = createPerUserRateLimiter({ now: () => clock, maxTracked: 2 });
    expect(limiter.take('a')).toBe(true);
    expect(limiter.take('b')).toBe(true);
    clock = 60_000;
    expect(limiter.take('c')).toBe(true);
    expect(limiter.take('a')).toBe(true);
  });
});

describe('createFailureRecorder', () => {
  const record: ApiReachabilityRecord = {
    event: 'api_reachability_failure',
    path: '/api/x',
    status: null,
    kind: 'network',
    userId: 'user-1',
    brandId: null,
  };

  test('logs the record as structured fields', async () => {
    const lines: unknown[][] = [];
    await createFailureRecorder({ log: { warn: (...args: unknown[]) => lines.push(args) } })(
      record,
    );
    expect(lines).toEqual([
      [
        '[api-reach] browser could not reach the Backend',
        {
          'api_reach.path': '/api/x',
          'api_reach.status': null,
          'api_reach.kind': 'network',
          'enduser.id': 'user-1',
          'brand.id': null,
        },
      ],
    ]);
  });

  test('the capture is awaited, and one that rejects is logged, not thrown', async () => {
    const lines: unknown[][] = [];
    let flushed = false;
    await createFailureRecorder({
      log: { warn: () => {} },
      capture: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        flushed = true;
      },
    })(record);
    expect(flushed).toBe(true);

    await expect(
      createFailureRecorder({
        log: { warn: (...args: unknown[]) => lines.push(args) },
        capture: async () => {
          throw new Error('posthog down');
        },
      })(record),
    ).resolves.toBeUndefined();
    expect(lines).toHaveLength(2);
  });
});
