import { type Scenario, scenarioByUserId } from './scenarios';
import { authUserOf, userIdOfBearer } from './session';

// One handler for every request the Live flows answer: Supabase Auth and PostgREST, and the
// Backend's routes. The Next server reaches it over HTTP (./server.ts); the browser's requests are
// answered in the page from it (../fixtures.ts). Which brand is asking comes from the bearer token
// (the user a scenario signs in as), so parallel tests never share an answer.

export type MockRequest = {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body: string;
  side: 'server' | 'browser';
};

export type MockAnswer = {
  status: number;
  body: string;
  contentType?: string;
  headers?: Record<string, string>;
  /** False when nothing here knows the route: the caller logs it. */
  mocked: boolean;
};

const json = (
  status: number,
  value: unknown,
  headers: Record<string, string> = {},
): MockAnswer => ({
  status,
  body: JSON.stringify(value),
  headers,
  mocked: true,
});

const unmocked = (): MockAnswer => ({
  status: 404,
  body: JSON.stringify({
    error: 'not_found',
    message: 'live-flows mock: no answer for this route',
  }),
  mocked: false,
});

function bodyOf(request: MockRequest): Record<string, unknown> {
  try {
    const parsed = JSON.parse(request.body || '{}') as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function scenarioOf(request: MockRequest): Scenario | null {
  const id = userIdOfBearer(request.headers.authorization);
  return id ? scenarioByUserId(id) : null;
}

function supabase(request: MockRequest, scenario: Scenario | null): MockAnswer | null {
  const path = request.url.pathname;
  if (path === '/auth/v1/user') {
    return scenario
      ? json(200, authUserOf(scenario.user))
      : json(401, { code: 401, msg: 'no user' });
  }
  if (path.startsWith('/auth/v1/')) return json(200, {});
  if (path.startsWith('/realtime/')) return json(200, {});
  if (path.startsWith('/storage/v1/')) return json(404, { error: 'not_found' });
  if (path.startsWith('/functions/v1/')) return scenario?.edge?.(request) ?? null;
  if (!path.startsWith('/rest/v1/')) return null;
  if (!scenario) return json(401, { code: 'PGRST301', message: 'JWT required' });
  const rest = path.slice('/rest/v1/'.length);
  const profile =
    request.headers['content-profile'] ?? request.headers['accept-profile'] ?? 'public';
  const answer = scenario.rest(`${profile}.${rest}`, request);
  if (answer !== undefined) return json(200, answer);
  return null;
}

export function handleMock(request: MockRequest): MockAnswer {
  if (request.method === 'OPTIONS') return { status: 204, body: '', mocked: true };
  const scenario = scenarioOf(request);
  const fromSupabase = supabase(request, scenario);
  if (fromSupabase) return fromSupabase;
  if (!scenario)
    return request.url.pathname.startsWith('/api/')
      ? json(401, { error: 'unauthorized' })
      : unmocked();
  const answer = scenario.api(request, bodyOf(request));
  if (answer === undefined) return unmocked();
  if (answer && typeof answer === 'object' && 'status' in answer && 'body' in answer)
    return answer as MockAnswer;
  return json(200, answer);
}

export { json as mockJson };
