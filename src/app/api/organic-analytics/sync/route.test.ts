import { beforeEach, describe, expect, it, mock } from 'bun:test';

// The metrics header reads this route to say "Last synced …" and to name a dead connection
// ("TikTok: reconnect needed") instead of rendering empty numbers. It must validate both ends:
// the caller's body and the edge's answer.
const BRAND_ID = 'b69ecf70-25d7-4909-a88e-41efc95c0850';
const ACCOUNT_ID = 'bcf74b3a-379f-44b2-8c32-56c0d429c600';

const EDGE_STATUS = {
  integrationAccountId: ACCOUNT_ID,
  platform: 'tiktok',
  lastSyncedAt: '2026-12-11T22:14:03.000Z',
  refreshCooldownSeconds: 300,
  lastFailure: {
    platform: 'tiktok',
    integrationAccountId: ACCOUNT_ID,
    status: 'reconnect_needed',
    errorCode: 'access_token_invalid',
    message: 'Access token is incorrect or has been revoked.',
    source: 'cron',
    occurredAt: '2026-12-12T06:00:12.000Z',
  },
};

const state: {
  session: { access_token: string } | null;
  invoked: { name: string; options: unknown }[];
  edgeData: unknown;
  edgeError: unknown;
} = { session: { access_token: 'test-token' }, invoked: [], edgeData: null, edgeError: null };

/** The shape supabase-js gives a non-2xx edge answer: a FunctionsHttpError carrying the Response. */
function edgeHttpError(status: number, body: unknown) {
  return Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    name: 'FunctionsHttpError',
    context: new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  });
}

mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getSession: async () => ({ data: { session: state.session }, error: null }),
    },
    functions: {
      invoke: async (name: string, options: unknown) => {
        state.invoked.push({ name, options });
        return { data: state.edgeData, error: state.edgeError };
      },
    },
  }),
}));

const { POST } = await import('./route');

function request(body: unknown) {
  return new Request('http://localhost/api/organic-analytics/sync', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const validBody = { brandId: BRAND_ID, integrationAccountId: ACCOUNT_ID, platform: 'tiktok' };

beforeEach(() => {
  state.session = { access_token: 'test-token' };
  state.invoked = [];
  state.edgeData = EDGE_STATUS;
  state.edgeError = null;
});

describe('POST /api/organic-analytics/sync', () => {
  it('refuses a body that is not JSON, misses a field, or names an unknown platform', async () => {
    expect((await POST(request('{not json'))).status).toBe(400);
    expect((await POST(request({ brandId: BRAND_ID, platform: 'tiktok' }))).status).toBe(400);
    expect((await POST(request({ ...validBody, platform: 'myspace' }))).status).toBe(400);
    expect(state.invoked).toHaveLength(0);
  });

  it('answers 401 without a session and never reaches the edge', async () => {
    state.session = null;
    const response = await POST(request(validBody));
    expect(response.status).toBe(401);
    expect(state.invoked).toHaveLength(0);
  });

  it('asks the sync-status edge route for exactly the requested account', async () => {
    await POST(request(validBody));
    expect(state.invoked).toEqual([
      { name: 'organic-reporting/sync-status', options: { body: validBody } },
    ]);
  });

  it('passes a valid edge answer through, open failure included', async () => {
    const response = await POST(request(validBody));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(EDGE_STATUS);
  });

  it('passes an account that never synced and has no failure through', async () => {
    state.edgeData = { ...EDGE_STATUS, lastSyncedAt: null, lastFailure: null };
    const response = await POST(request(validBody));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ lastSyncedAt: null, lastFailure: null });
  });

  it('answers 502 when the edge answer does not match the contract', async () => {
    state.edgeData = {
      ...EDGE_STATUS,
      lastFailure: { ...EDGE_STATUS.lastFailure, status: 'on_fire' },
    };
    const response = await POST(request(validBody));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: expect.any(String) });
  });

  it('keeps an edge 403 (no brand access) as the caller error it is, with its code', async () => {
    state.edgeError = edgeHttpError(403, { error: 'Forbidden', errorCode: 'BRAND_ACCESS_DENIED' });
    const response = await POST(request(validBody));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ errorCode: 'BRAND_ACCESS_DENIED' });
  });

  it('maps an uncoded edge 5xx to a 502 with the fallback message', async () => {
    state.edgeError = edgeHttpError(500, { message: 'boom' });
    const response = await POST(request(validBody));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'Failed to fetch organic sync status' });
  });
});
