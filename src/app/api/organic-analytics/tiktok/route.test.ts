import { beforeEach, describe, expect, it, mock } from 'bun:test';

const requestData = {
  brandId: 'b69ecf70-25d7-4909-a88e-41efc95c0850',
  integrationAccountId: 'acct-1',
  range: { preset: 'last_7d' },
};

const EDGE_RESPONSE = {
  ...requestData,
  platform: 'tiktok',
  scope: 'all',
  accountId: 'open-id',
  externalAccountId: 'open-id',
  range: { preset: 'last_7d', since: '2026-12-01', until: '2026-12-07' },
  accountProfile: {
    displayName: 'Continuum AI',
    username: 'continuumai',
    avatarUrl: 'https://p16.tiktokcdn.com/avatar.jpeg',
    bio: 'Marketing intelligence for modern brands.',
    profileUrl: 'https://www.tiktok.com/@continuumai',
    isVerified: true,
  },
  metrics: {
    subscribers: 12300,
    following: 184,
    likes: 4100,
    videoCount: 27,
    views: 5400,
    comments: 8,
    shares: 3,
  },
  comparison: null,
  trends: [{ date: '2026-12-01', subscribers: 12000, likes: 4000, following: 178, videoCount: 26 }],
  warnings: ['TikTok history incomplete. Try a narrower date range.'],
  posts: [
    {
      id: '7300000000000000001',
      timestamp: '2026-12-04T00:00:00.000Z',
      mediaType: 'VIDEO',
      mediaUrl: 'https://p16.tiktokcdn.com/cover.jpeg',
      thumbnailUrl: 'https://p16.tiktokcdn.com/cover.jpeg',
      permalink: 'https://www.tiktok.com/@continuumai/video/7300000000000000001',
      caption: 'How we cut reporting time in half',
      metrics: { likes: 120, comments: 8, shares: 3, views: 5400 },
    },
  ],
};

let signedIn = true;
const state: { invoked: unknown[]; edgeData: unknown; edgeError: unknown } = {
  invoked: [],
  edgeData: EDGE_RESPONSE,
  edgeError: null,
};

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
      getSession: async () => ({
        data: { session: signedIn ? { access_token: 'test-token' } : null },
        error: null,
      }),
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

function buildRequest(fields: Record<string, unknown> = {}) {
  return new Request('http://localhost/api/organic-analytics/tiktok', {
    method: 'POST',
    body: JSON.stringify({ ...requestData, ...fields }),
  });
}

beforeEach(() => {
  signedIn = true;
  state.invoked = [];
  state.edgeData = EDGE_RESPONSE;
  state.edgeError = null;
});

describe('POST /api/organic-analytics/tiktok', () => {
  it('uses the reporting route and preserves profile, post metrics, account totals and history', async () => {
    const response = await POST(buildRequest());
    expect(response.status).toBe(200);
    expect(state.invoked).toEqual([
      {
        name: 'organic-reporting/analytics',
        options: {
          body: {
            ...requestData,
            platform: 'tiktok',
            scope: 'all',
            forceRefresh: false,
            postsLimit: 25,
          },
        },
      },
    ]);
    expect(await response.json()).toEqual(EDGE_RESPONSE);
  });

  it('forwards the gallery window, limits and manual refresh with a fixed platform', async () => {
    const range = { preset: 'custom', custom: { from: '2026-11-01', to: '2026-11-30' } };
    const fields = { range, scope: 'posts', postsLimit: 19, commentsLimit: 23, forceRefresh: true };
    await POST(buildRequest({ ...fields, platform: 'instagram', invalidate: true }));
    expect(state.invoked).toEqual([
      {
        name: 'organic-reporting/analytics',
        options: { body: { ...requestData, ...fields, platform: 'tiktok' } },
      },
    ]);
  });

  it('requests the selected video ID and preserves the detail returned by reporting', async () => {
    const selectedPostId = EDGE_RESPONSE.posts[0].id;
    const detail = { ...EDGE_RESPONSE.posts[0], comments: [{ id: 'comment', text: 'Example' }] };
    state.edgeData = { ...EDGE_RESPONSE, scope: 'posts', posts: [detail] };
    const response = await POST(buildRequest({ scope: 'posts', selectedPostId }));
    expect(state.invoked[0]).toMatchObject({
      name: 'organic-reporting/analytics',
      options: { body: { scope: 'posts', selectedPostId } },
    });
    expect((await response.json()).posts).toEqual([detail]);
  });

  it('keeps KPI requests distinct and accepts missing or partial account profiles', async () => {
    for (const accountProfile of [undefined, { displayName: 'Continuum AI', isVerified: false }]) {
      state.edgeData = { ...EDGE_RESPONSE, scope: 'kpis', accountProfile };
      const response = await POST(buildRequest({ scope: 'kpis' }));
      const body = await response.json();
      expect(body.accountProfile).toEqual(accountProfile);
      expect(body.metrics).toEqual(EDGE_RESPONSE.metrics);
      expect(state.invoked.at(-1)).toMatchObject({ options: { body: { scope: 'kpis' } } });
    }
  });

  it('refuses broken ranges and limits before contacting reporting', async () => {
    for (const fields of [
      { range: { preset: 'custom' } },
      { range: { preset: 'custom', custom: { from: '2026-12-07', to: '2026-12-01' } } },
      { range: { preset: 'custom', custom: { from: '2026-02-30', to: '2026-03-01' } } },
      { postsLimit: 26 },
      { commentsLimit: 0 },
    ]) {
      expect((await POST(buildRequest(fields))).status).toBe(400);
    }
    expect(state.invoked).toEqual([]);
  });

  it('propagates rate limits so the dashboard can retry at the right time', async () => {
    const error = {
      error: 'Try later',
      errorCode: 'RATE_LIMITED',
      retryAfter: 60,
      platform: 'tiktok',
    };
    state.edgeError = edgeHttpError(429, error);
    const response = await POST(buildRequest());
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(error);
  });

  it('requires a valid session', async () => {
    signedIn = false;
    expect((await POST(buildRequest())).status).toBe(401);
    expect(state.invoked).toEqual([]);
  });

  it('rejects malformed or mismatched reports instead of presenting empty metrics', async () => {
    for (const fields of [
      { platform: 'instagram' },
      { brandId: undefined },
      { integrationAccountId: undefined },
      { brandId: 'other-brand' },
      { integrationAccountId: 'another-account' },
      { metrics: { views: 'invalid' } },
    ]) {
      state.edgeData = { ...EDGE_RESPONSE, ...fields };
      expect((await POST(buildRequest())).status).toBe(502);
    }
  });

  // A revoked TikTok token used to come back as a code-less 500, so the dashboard showed a
  // generic failure instead of "reconnect needed". The edge's code must survive the route.
  it('keeps a dead-token refusal as a 502 carrying TOKEN_EXPIRED', async () => {
    state.edgeError = edgeHttpError(502, {
      error: 'TikTok: reconnect needed — Access token is incorrect or has been revoked.',
      errorCode: 'TOKEN_EXPIRED',
      platform: 'tiktok',
    });

    const response = await POST(buildRequest());

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ errorCode: 'TOKEN_EXPIRED', platform: 'tiktok' });
  });

  it('passes an edge 404 for an account not linked to the brand through as a 404', async () => {
    state.edgeError = edgeHttpError(404, {
      error: 'Integration account is not linked to this brand',
      errorCode: 'INTEGRATION_NOT_LINKED',
    });

    const response = await POST(buildRequest());

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ errorCode: 'INTEGRATION_NOT_LINKED' });
  });

  // A revoked TikTok token used to come back as a code-less 500, so the dashboard showed a
  // generic failure instead of "reconnect needed". The edge's code must survive the route.
  it('keeps a dead-token refusal as a 502 carrying TOKEN_EXPIRED', async () => {
    state.edgeError = edgeHttpError(502, {
      error: 'TikTok: reconnect needed — Access token is incorrect or has been revoked.',
      errorCode: 'TOKEN_EXPIRED',
      platform: 'tiktok',
    });

    const response = await POST(buildRequest());

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ errorCode: 'TOKEN_EXPIRED', platform: 'tiktok' });
  });

  it('passes an edge 404 for an account not linked to the brand through as a 404', async () => {
    state.edgeError = edgeHttpError(404, {
      error: 'Integration account is not linked to this brand',
      errorCode: 'INTEGRATION_NOT_LINKED',
    });

    const response = await POST(buildRequest());

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ errorCode: 'INTEGRATION_NOT_LINKED' });
  });
});
