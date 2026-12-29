// Runs database-heavy edge functions beside the database instead of beside the caller.
//
// Supabase runs an edge function in the region nearest the person, so each database call the
// function makes crosses the continent. The functions listed here make several per request, so
// they are pinned to the database's region: one longer trip for the person, short ones after it.
//
// The region travels as a query parameter, not the `x-region` header that
// `functions.invoke({ region })` also sends: the functions' CORS allow-lists do not name that
// header, so the browser's preflight would refuse it.
// https://supabase.com/docs/guides/functions/regional-invocation

const DATABASE_REGION = 'us-west-1';

/** Leave out a function that mostly waits on a model or an ad platform: the pin gains it nothing.
 *  Supabase does not reroute a pinned call while its region is down; removing a name unpins it. */
const DATABASE_HEAVY_EDGE_FUNCTIONS: ReadonlySet<string> = new Set([
  'admin-access-actions',
  'admin-audit-log',
  'admin-set-admin',
  'admin-update-access',
  'admin-update-tier',
  'admin-view-as',
  'admin-workflow-library',
  'impersonate-user',
  'library-creative-operations',
  'library-upload',
  'library-share',
  'billing-api',
]);

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** The URL with the region added, or null when the request is not one to pin. */
function pinnedUrl(input: RequestInfo | URL): string | null {
  // supabase-js always hands its fetch a URL, never a Request.
  if (input instanceof Request) return null;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  const name = /^\/functions\/v1\/([^/]+)/.exec(url.pathname)?.[1];
  if (!name || !DATABASE_HEAVY_EDGE_FUNCTIONS.has(name)) return null;
  if (url.searchParams.has('forceFunctionRegion')) return null;
  // Appended as text: `searchParams.set` would re-encode the query the caller wrote.
  const region = `forceFunctionRegion=${DATABASE_REGION}`;
  url.search = url.search ? `${url.search}&${region}` : region;
  return url.href;
}

/** `fetch` that sends the listed edge functions to the database's region and passes every other
 *  request through unchanged. */
export function fetchNearDatabase(base: FetchLike = fetch): FetchLike {
  return (input, init) => base(pinnedUrl(input) ?? input, init);
}
