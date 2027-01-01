import { test as base, expect, type Page, type Request, type Route } from '@playwright/test';
import { handleMock, type MockAnswer, type MockRequest } from './mock/backend';
import { type Scenario, scenario as scenarioByKey } from './mock/scenarios';
import { sessionCookiesFor } from './mock/session';

// The Live flows' harness: signs the page in as a scenario's user and answers the browser's
// requests from the same handler the Next server reaches (./mock). A test can put its own answer
// in front of one route (`live.answer`), to hold it or to change it between calls; every request
// that is neither the app nor the mock is aborted, so nothing reaches a real service.

const MOCK_ORIGIN = process.env.LIVE_FLOWS_MOCK_ORIGIN ?? 'http://127.0.0.1:3494';
const BASE_URL = process.env.LIVE_FLOWS_BASE_URL ?? 'http://localhost:3493';
const APP_ORIGIN = new URL(BASE_URL).origin;

export type Answer = MockAnswer | Record<string, unknown> | unknown[];
export type Override = {
  method?: string;
  path: string | RegExp;
  answer: (request: MockRequest, body: Record<string, unknown>) => Answer | Promise<Answer>;
};

const isAnswer = (value: unknown): value is MockAnswer =>
  !!value && typeof value === 'object' && 'status' in value && 'body' in value && 'mocked' in value;

function toMockRequest(request: Request): MockRequest {
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(request.headers())) headers[key.toLowerCase()] = value;
  return {
    method: request.method(),
    url: new URL(request.url()),
    headers,
    body: request.postData() ?? '',
    side: 'browser',
  };
}

function parseBody(request: MockRequest): Record<string, unknown> {
  try {
    const parsed = JSON.parse(request.body || '{}') as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const CORS = {
  'access-control-allow-origin': APP_ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
};

export class LiveFlow {
  readonly page: Page;
  scenario: Scenario | null = null;
  /** Browser requests the mock answered, in order (method + path + search). */
  readonly calls: Array<{ method: string; path: string; body: Record<string, unknown> }> = [];
  /** Browser requests nothing here knew: a test reads it to see what the page asked for. */
  readonly unmocked: string[] = [];
  private overrides: Override[] = [];

  constructor(page: Page) {
    this.page = page;
  }

  /** Puts an answer in front of a route (the newest first), for this test only. */
  answer(override: Override) {
    this.overrides.unshift(override);
  }

  callsTo(path: string, method?: string) {
    return this.calls.filter(
      (call) => call.path.split('?')[0] === path && (!method || call.method === method),
    );
  }

  private async fulfil(route: Route) {
    const request = toMockRequest(route.request());
    if (request.method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS, body: '' });
      return;
    }
    const body = parseBody(request);
    this.calls.push({
      method: request.method,
      path: request.url.pathname + request.url.search,
      body,
    });
    const override = this.overrides.find(
      (one) =>
        (!one.method || one.method === request.method) &&
        (typeof one.path === 'string'
          ? one.path === request.url.pathname
          : one.path.test(request.url.pathname + request.url.search)),
    );
    let answer: MockAnswer;
    try {
      if (override) {
        const value = await override.answer(request, body);
        answer = isAnswer(value)
          ? value
          : { status: 200, body: JSON.stringify(value), mocked: true };
      } else answer = handleMock(request);
    } catch (error) {
      // A broken answer is a 500 the test sees, never a request left hanging.
      answer = { status: 500, body: JSON.stringify({ error: String(error) }), mocked: false };
    }
    if (!answer.mocked) this.unmocked.push(`${request.method} ${request.url.pathname}`);
    try {
      await route.fulfill({
        status: answer.status,
        headers: {
          ...CORS,
          'content-type': answer.contentType ?? 'application/json',
          ...answer.headers,
        },
        body: answer.body,
      });
    } catch {
      // The page navigated away while an answer was held: nothing to fulfil.
    }
  }

  /** Routes the page's requests and signs it in as the scenario's user. */
  async signIn(key: string) {
    const scenario = scenarioByKey(key);
    this.scenario = scenario;
    await this.page
      .context()
      .addCookies(sessionCookiesFor(scenario.user, new URL(BASE_URL).hostname));
    await this.page.route(
      (url) => url.origin !== APP_ORIGIN,
      async (route) => {
        const url = new URL(route.request().url());
        if (url.origin === MOCK_ORIGIN) await this.fulfil(route);
        else await route.abort('blockedbyclient');
      },
    );
    // Supabase Realtime: an open socket that says nothing (the page's reads are the answers).
    await this.page.routeWebSocket(
      (url) => url.origin.replace(/^ws/, 'http') !== APP_ORIGIN,
      () => undefined,
    );
    if (scenario.clock) await this.page.clock.install({ time: new Date(scenario.clock) });
    return scenario;
  }

  /** Opens Live as the scenario's user. */
  async open(key: string, path = '/dashboard') {
    await this.signIn(key);
    await this.page.goto(path);
    await expect(this.page.getByTestId('live-tabs-bar').first()).toBeVisible({ timeout: 90_000 });
  }
}

export const test = base.extend<{ live: LiveFlow }>({
  live: async ({ page }, use, testInfo) => {
    const live = new LiveFlow(page);
    // What the page was still waiting for when a test failed, beside what the mock answered.
    const pending = new Map<Request, string>();
    page.on('request', (request) => pending.set(request, `${request.method()} ${request.url()}`));
    page.on('requestfinished', (request) => pending.delete(request));
    page.on('requestfailed', (request) => pending.delete(request));
    await use(live);
    if (testInfo.status === testInfo.expectedStatus) return;
    const calls = live.calls.map((call) => `${call.method} ${call.path}`);
    // The chat's composer as the DOM and React each hold it (a question React never saw).
    const composer = await page
      .evaluate(() =>
        [...document.querySelectorAll('[data-testid="live-chat-form"]')].map((form) => {
          const field = form.querySelector('textarea');
          const key = field ? Object.keys(field).find((k) => k.startsWith('__reactProps$')) : null;
          const props = key ? (field as unknown as Record<string, { value?: unknown }>)[key] : null;
          return {
            domValue: field?.value ?? null,
            reactValue: props ? (props.value ?? null) : 'not hydrated',
            buttons: [...form.querySelectorAll('button')].map(
              (button) => `${button.getAttribute('aria-label')}: ${button.disabled ? 'off' : 'on'}`,
            ),
          };
        }),
      )
      .catch(() => []);
    await testInfo.attach('live-flows-requests.json', {
      contentType: 'application/json',
      body: JSON.stringify(
        { calls, unmocked: live.unmocked, pending: [...pending.values()], composer },
        null,
        2,
      ),
    });
  },
});

export { expect };
