import { z } from 'zod';

// The Planner's drafts list, read through the app's own origin. The browser used to call the
// API host directly; when an edge block on that host stopped a customer's browser from
// reaching it, the list failed with no message and the Planner drew an empty calendar while
// published posts (already same-origin) kept rendering. Going through this route puts the
// drafts list on the same path as everything else the page loads.
//
// The core is free of Next and Supabase so the route test drives it with plain fakes.

const querySchema = z.object({ brandId: z.uuid() });

/** Why the proxy answered 502/504, so the Planner's failure log can say which hop broke. */
export type CalendarDraftsProxyReason =
  | 'upstream-unreachable'
  | 'upstream-timeout'
  | 'upstream-body-unreadable'
  | 'upstream-non-json';

export type CalendarDraftsProxyDeps = {
  /** The caller's own Supabase access token. Never a service-role key. */
  getAccessToken: () => Promise<string | null>;
  apiBaseUrl: string;
  fetchUpstream: (url: URL, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  log?: (message: string, detail: Record<string, unknown>) => void;
};

/** Long enough for the biggest brand's list (1.4 MB measured), short of the platform limit. */
const DEFAULT_TIMEOUT_MS = 30_000;

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/** 504 when the backend ran out of time (connecting or sending the list), else 502. */
function upstreamFailure(reason: CalendarDraftsProxyReason, upstreamStatus?: number): Response {
  return json(
    {
      error: 'The drafts service could not be reached.',
      reason,
      ...(upstreamStatus === undefined ? {} : { upstreamStatus }),
    },
    reason === 'upstream-timeout' ? 504 : 502,
  );
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
}

export async function proxyCalendarDrafts(
  searchParams: URLSearchParams,
  deps: CalendarDraftsProxyDeps,
): Promise<Response> {
  const parsed = querySchema.safeParse({ brandId: searchParams.get('brandId') ?? undefined });
  if (!parsed.success) {
    return json({ error: 'Invalid query parameters', issues: z.flattenError(parsed.error) }, 400);
  }

  const token = await deps.getAccessToken();
  if (!token) return json({ error: 'Unauthorized' }, 401);

  // The same query the browser sent, so the backend's own filters (start/end/status) still work.
  const url = new URL('/api/organic/calendar/drafts', deps.apiBaseUrl);
  url.search = searchParams.toString();

  const log = deps.log ?? ((message, detail) => console.warn(message, detail));
  let upstream: Response;
  try {
    upstream = await deps.fetchUpstream(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (error) {
    const reason = isTimeout(error) ? 'upstream-timeout' : 'upstream-unreachable';
    log('[organic/calendar/drafts] backend unreachable', { reason, cause: errorName(error) });
    return upstreamFailure(reason);
  }

  // Read as text and check it parses, then hand the original bytes on: the list can be over a
  // megabyte, and re-serializing it would cost the server a second full pass for nothing.
  // The timeout signal still runs while the body streams in: a list cut off mid-body (timeout
  // or reset) is that failure, never "not JSON".
  let body: string;
  try {
    body = await upstream.text();
  } catch (error) {
    const reason = isTimeout(error) ? 'upstream-timeout' : 'upstream-body-unreadable';
    log('[organic/calendar/drafts] backend body read failed', {
      reason,
      status: upstream.status,
      cause: errorName(error),
    });
    return upstreamFailure(reason, upstream.status);
  }
  try {
    JSON.parse(body);
  } catch {
    // An edge block page or a proxy error is HTML.
    log('[organic/calendar/drafts] backend answered non-JSON', { status: upstream.status });
    return upstreamFailure('upstream-non-json', upstream.status);
  }
  if (!upstream.ok) {
    log('[organic/calendar/drafts] backend answered an error', { status: upstream.status });
  }
  return new Response(body, {
    status: upstream.status,
    headers: { 'Content-Type': 'application/json', ...NO_STORE },
  });
}
