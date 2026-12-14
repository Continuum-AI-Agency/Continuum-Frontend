// Exercises the webhook-destination and recipient-feed HTTP surface through the
// REAL http.request path. Only global.fetch and the Supabase-backed access-token
// reader are stubbed, so URL construction, Authorization attachment, ApiError
// mapping and the strict @continuum/contracts schema.parse all run for real. The
// parse step is the point: every contracts envelope is .strict(), so a backend
// that grows an unexpected field must throw here rather than render a blank screen.
//
// getBrowserAccessToken is stubbed (rather than the Supabase client beneath it)
// because it is the auth-token source, not part of the HTTP layer under test,
// and its session-hydration retry would add a 300ms delay to every case.

import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import {
  type AutomationWebhookDestination,
  createAutomationWebhookDestinationRequestSchema,
  type RecipientCandidate,
} from '@continuum/contracts';
import { ZodError } from 'zod';
import { ApiError } from '@/lib/api/errors';

const ACCESS_TOKEN = 'automations-access-token';
const API_BASE_URL = 'https://api.automations.test';
const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_URL;

process.env.NEXT_PUBLIC_API_URL = API_BASE_URL;

// Destructured before the stub is installed so afterAll can hand the real
// implementation back: mock.module is process-wide in Bun and rewrites an
// already-loaded module's exports in place, so only a captured reference
// survives the stub.
const { getBrowserAccessToken: actualGetBrowserAccessToken } = await import(
  '@/lib/auth/getBrowserAccessToken'
);

mock.module('@/lib/auth/getBrowserAccessToken', () => ({
  getBrowserAccessToken: async (): Promise<string> => ACCESS_TOKEN,
}));

const {
  createAutomationWebhookDestination,
  fetchAutomationWebhookResources,
  fetchRecipientCandidates,
} = await import('@/lib/automations/automations');

type RecordedRequest = {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
};

const recordedRequests: RecordedRequest[] = [];
const originalFetch = globalThis.fetch;

function stubFetchJson(payload: unknown, status = 200): void {
  const stub = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    recordedRequests.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
    });
    return new Response(JSON.stringify(payload), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  };
  globalThis.fetch = stub as unknown as typeof globalThis.fetch;
}

function lastRequest(): RecordedRequest {
  const request = recordedRequests.at(-1);
  if (!request) throw new Error('no fetch call was recorded');
  return request;
}

async function captureRejection(invoke: () => Promise<unknown>): Promise<unknown> {
  try {
    await invoke();
  } catch (error) {
    return error;
  }
  throw new Error('expected the request to reject, but it resolved');
}

beforeEach(() => {
  recordedRequests.length = 0;
  process.env.NEXT_PUBLIC_API_URL = API_BASE_URL;
});

// Bun shares one process across test files, so the global fetch stub, the API
// base URL and the access-token module are all handed back rather than left
// pointing at this file's fixtures.
afterAll(() => {
  globalThis.fetch = originalFetch;
  mock.module('@/lib/auth/getBrowserAccessToken', () => ({
    getBrowserAccessToken: actualGetBrowserAccessToken,
  }));
  if (originalApiBaseUrl === undefined) {
    delete process.env.NEXT_PUBLIC_API_URL;
  } else {
    process.env.NEXT_PUBLIC_API_URL = originalApiBaseUrl;
  }
});

const BRAND_ID = '22222222-2222-4222-8222-222222222222';
const SIGNING_SECRET = 'whsec_0123456789abcdef0123456789abcdef';

const recipientCandidateFixture: RecipientCandidate = {
  userId: 'user_1',
  email: 'ops@example.com',
  role: 'admin',
};

const webhookDestinationFixture: AutomationWebhookDestination = {
  id: '55555555-5555-4555-8555-555555555555',
  brandId: BRAND_ID,
  name: 'Ops Slack relay',
  url: 'https://hooks.example.com/automations',
  method: 'POST',
  enabled: true,
  createdAt: '2026-07-27T12:00:00.000Z',
};

describe('fetchRecipientCandidates', () => {
  it('GETs the brand recipient picker feed and unwraps the candidates array', async () => {
    stubFetchJson({ candidates: [recipientCandidateFixture] });

    const result = await fetchRecipientCandidates('brand 1/2');

    expect(lastRequest().url).toBe(
      `${API_BASE_URL}/api/automations/recipient-candidates?brandId=brand%201%2F2`,
    );
    expect(lastRequest().method).toBe('GET');
    expect(lastRequest().headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(result).toEqual([recipientCandidateFixture]);
  });
});

describe('fetchAutomationWebhookResources', () => {
  it('GETs the brand webhook destinations', async () => {
    stubFetchJson({ destinations: [webhookDestinationFixture] });

    const result = await fetchAutomationWebhookResources(BRAND_ID);

    expect(lastRequest().url).toBe(`${API_BASE_URL}/api/automations/webhooks?brandId=${BRAND_ID}`);
    expect(lastRequest().method).toBe('GET');
    expect(result).toEqual({ destinations: [webhookDestinationFixture] });
  });

  it('rejects a response that still carries the retired builder endpoints', async () => {
    stubFetchJson({ endpoints: [], destinations: [webhookDestinationFixture] });

    const error = await captureRejection(() => fetchAutomationWebhookResources(BRAND_ID));

    expect(error).toBeInstanceOf(ZodError);
    expect(
      (error as ZodError).issues.some(
        (issue) => issue.code === 'unrecognized_keys' && issue.keys.includes('endpoints'),
      ),
    ).toBe(true);
  });
});

describe('createAutomationWebhookDestination', () => {
  const input = {
    brandId: BRAND_ID,
    name: 'Ops Slack relay',
    url: 'https://hooks.example.com/automations',
    method: 'POST' as const,
  };

  it('POSTs the destination to the brand-scoped route and returns the signing secret', async () => {
    stubFetchJson({ destination: webhookDestinationFixture, signingSecret: SIGNING_SECRET });

    const result = await createAutomationWebhookDestination(input);

    expect(lastRequest().url).toBe(`${API_BASE_URL}/api/automations/webhook-destinations`);
    expect(lastRequest().method).toBe('POST');
    expect(lastRequest().body).toEqual(input);
    expect(() =>
      createAutomationWebhookDestinationRequestSchema.parse(lastRequest().body),
    ).not.toThrow();
    expect(result).toEqual({
      destination: webhookDestinationFixture,
      signingSecret: SIGNING_SECRET,
    });
  });

  it('throws when the response carries a destination url that is not a url', async () => {
    stubFetchJson({
      destination: { ...webhookDestinationFixture, url: 'hooks.example.com/automations' },
      signingSecret: SIGNING_SECRET,
    });

    expect(await captureRejection(() => createAutomationWebhookDestination(input))).toBeInstanceOf(
      ZodError,
    );
  });

  it('surfaces the upstream status and payload instead of parsing the body', async () => {
    const failurePayload = {
      error: 'unsafe_webhook_destination',
      code: 'unsafe_webhook_destination',
    };
    stubFetchJson(failurePayload, 400);

    const error = await captureRejection(() => createAutomationWebhookDestination(input));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).not.toBeInstanceOf(ZodError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).payload).toEqual(failurePayload);
  });
});
