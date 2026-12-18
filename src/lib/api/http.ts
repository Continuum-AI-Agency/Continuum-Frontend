import { getApiBaseUrl } from '@/lib/api/config';
import { assertOk, markFetchFailure } from '@/lib/api/errors';
import type { RequestOptions } from '@/lib/api/http.types';
import { reportApiReach } from '@/lib/api/reachability';
import { backendTimeoutPolicy, fetchWithTimeout, isRequestTimeout } from '@/lib/api/timeout';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';
import { liveLocaleHeaders } from '@/lib/live/requestLocale';

export async function request<TResponse = unknown>(
  options: RequestOptions<TResponse>,
): Promise<TResponse> {
  const {
    path,
    method = 'GET',
    body,
    headers = {},
    schema,
    cache,
    next,
    signal,
    timeoutMs,
  } = options;
  // Only the reads routed by next.config.ts. Keep the bearer, omit app cookies.
  const appOriginRead =
    typeof window !== 'undefined' &&
    method === 'GET' &&
    (/^\/api\/media\/client-render-jobs(?:\?|$)/.test(path) ||
      /^\/api\/organic\/(?:publish-accounts|calendar\/drafts\/[a-zA-Z0-9-]+\/publish-plan)(?:\?|$)/.test(path));
  const baseUrl = appOriginRead ? '' : getApiBaseUrl();
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const token = await getBrowserAccessToken();
  const finalHeaders: Record<string, string> = {
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    // Live answers in the brand's language, not the browser's (src/lib/live/requestLocale.ts).
    ...liveLocaleHeaders(path),
    ...headers,
  };

  console.log(`[http] ${method} ${url}`);

  // One bound per request (src/lib/api/timeout.ts): a hung Backend call ends as a
  // RequestTimeoutError the surface can name, never as a skeleton that stays.
  const bounded = fetchWithTimeout(
    timeoutMs === undefined ? backendTimeoutPolicy : () => timeoutMs,
  );
  const response = await bounded(url, {
    method,
    headers: finalHeaders,
    body: body ? JSON.stringify(body) : undefined,
    cache: appOriginRead ? 'no-store' : cache,
    credentials: appOriginRead ? 'omit' : undefined,
    next,
    signal,
  }).catch((error: unknown) => {
    // A caller that cancelled its own request (unmount, superseded search) says nothing about
    // whether the Backend is reachable, so it is not reported; a timeout is its own kind.
    if (!signal?.aborted) {
      reportApiReach({ path, outcome: isRequestTimeout(error) ? 'timeout' : 'network' });
    }
    throw markFetchFailure(error);
  });
  reportApiReach({
    path,
    outcome: 'response',
    status: response.status,
    contentType: response.headers.get('content-type'),
  });

  await assertOk(response);
  if (response.status === 204) {
    return undefined as unknown as TResponse;
  }
  const json = (await response.json()) as unknown;
  if (schema) {
    return schema.parse(json) as TResponse;
  }
  return json as TResponse;
}

export const http = {
  request,
};
