import { describe, expect, it } from 'bun:test';
import { type CalendarDraftsProxyDeps, proxyCalendarDrafts } from './proxy';

const BRAND = '00000000-0000-4000-8000-0000000000b2';
const API = 'https://api.example.test';

type Call = { url: string; authorization: string | null };

function deps(
  over: Partial<CalendarDraftsProxyDeps> & { upstream?: () => Promise<Response> } = {},
) {
  const calls: Call[] = [];
  const logs: Array<{ message: string; detail: Record<string, unknown> }> = [];
  const upstream = over.upstream ?? (async () => Response.json({ drafts: [] }));
  const resolved: CalendarDraftsProxyDeps = {
    apiBaseUrl: API,
    getAccessToken: async () => 'user-token',
    fetchUpstream: async (url, init) => {
      calls.push({
        url: url.toString(),
        authorization: new Headers(init.headers).get('Authorization'),
      });
      return upstream();
    },
    log: (message, detail) => logs.push({ message, detail }),
    ...over,
  };
  return { deps: resolved, calls, logs };
}

const query = (search: string) => new URLSearchParams(search);

describe('GET /api/organic/calendar/drafts proxy', () => {
  it('answers 401 without a session and never calls the backend', async () => {
    const { deps: d, calls } = deps({ getAccessToken: async () => null });
    const response = await proxyCalendarDrafts(query(`brandId=${BRAND}`), d);
    expect(response.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('refuses a missing or malformed brandId before reading the session', async () => {
    let asked = false;
    const { deps: d } = deps({
      getAccessToken: async () => {
        asked = true;
        return 'user-token';
      },
    });
    expect((await proxyCalendarDrafts(query(''), d)).status).toBe(400);
    expect((await proxyCalendarDrafts(query('brandId=not-a-uuid'), d)).status).toBe(400);
    expect(asked).toBe(false);
  });

  it("forwards the caller's own token and the same query to the backend", async () => {
    const { deps: d, calls } = deps();
    await proxyCalendarDrafts(query(`brandId=${BRAND}&status=draft`), d);
    expect(calls).toEqual([
      {
        url: `${API}/api/organic/calendar/drafts?brandId=${BRAND}&status=draft`,
        authorization: 'Bearer user-token',
      },
    ]);
  });

  it('passes the upstream status and JSON body through unchanged', async () => {
    const body = { drafts: [{ id: 'd1', status: 'draft' }] };
    const ok = await proxyCalendarDrafts(
      query(`brandId=${BRAND}`),
      deps({ upstream: async () => Response.json(body) }).deps,
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Cache-Control')).toBe('no-store');
    expect(await ok.json()).toEqual(body);

    const denied = await proxyCalendarDrafts(
      query(`brandId=${BRAND}`),
      deps({ upstream: async () => Response.json({ error: 'forbidden' }, { status: 403 }) }).deps,
    );
    expect(denied.status).toBe(403);
    expect(await denied.json()).toEqual({ error: 'forbidden' });
  });

  it('answers 502 with a reason when the backend cannot be reached', async () => {
    const { deps: d, logs } = deps({
      upstream: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const response = await proxyCalendarDrafts(query(`brandId=${BRAND}`), d);
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ reason: 'upstream-unreachable' });
    expect(JSON.stringify(logs)).not.toContain('user-token');
  });

  it('answers 504 upstream-timeout when the backend does not answer in time', async () => {
    const { deps: d } = deps({
      upstream: async () => {
        throw new DOMException('timed out', 'TimeoutError');
      },
    });
    const response = await proxyCalendarDrafts(query(`brandId=${BRAND}`), d);
    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({ reason: 'upstream-timeout' });
  });

  // A 200 whose body never finishes: the headers arrived, then the timeout fired mid-list.
  const bodyThatFails = (error: Error) =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"drafts":['));
          controller.error(error);
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  it('a list cut off by the timeout mid-body is 504 upstream-timeout, not "non-JSON"', async () => {
    const { deps: d, logs } = deps({
      upstream: async () => bodyThatFails(new DOMException('timed out', 'TimeoutError')),
    });
    const response = await proxyCalendarDrafts(query(`brandId=${BRAND}`), d);
    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({
      reason: 'upstream-timeout',
      upstreamStatus: 200,
    });
    const logged = JSON.stringify(logs);
    expect(logged).toContain('TimeoutError');
    expect(logged).not.toContain('drafts":[');
    expect(logged).not.toContain('user-token');
  });

  it('a connection reset mid-body is 502 upstream-body-unreadable, with the cause logged', async () => {
    const reset = Object.assign(new Error('socket hang up'), { name: 'ECONNRESET' });
    const { deps: d, logs } = deps({ upstream: async () => bodyThatFails(reset) });
    const response = await proxyCalendarDrafts(query(`brandId=${BRAND}`), d);
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      reason: 'upstream-body-unreadable',
      upstreamStatus: 200,
    });
    expect(JSON.stringify(logs)).toContain('ECONNRESET');
  });

  it('answers 502 when the backend answers something that is not JSON (an edge block page)', async () => {
    const response = await proxyCalendarDrafts(
      query(`brandId=${BRAND}`),
      deps({
        upstream: async () =>
          new Response('<html>Access denied</html>', {
            status: 403,
            headers: { 'Content-Type': 'text/html' },
          }),
      }).deps,
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      reason: 'upstream-non-json',
      upstreamStatus: 403,
    });
  });
});

describe('the route module', () => {
  // Next refuses a route segment `dynamic` export under cacheComponents, and the route then never
  // compiles: every drafts load 500s. Unit tests of the proxy cannot see that, so pin it here.
  it('declares no segment config Next rejects under cacheComponents', async () => {
    const source = await Bun.file(new URL('./route.ts', import.meta.url)).text();
    expect(source).not.toMatch(/export\s+const\s+(dynamic|revalidate|fetchCache)\b/);
  });
});
