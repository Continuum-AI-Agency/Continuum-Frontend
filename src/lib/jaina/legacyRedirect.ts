// Jaina's old homes, sent to her one page.
//
// Before the merge Jaina was a tab of Performance + (`/scale?tab=jaina`) and the Organic agent a
// tab of Organic + (`/organic?tab=agent`). Both are /jaina now. The tab lives in the QUERY, which a
// path redirect (next.config `redirects`) cannot tell apart from the page's other tabs, so each
// page asks this before its product gate and redirects server-side: a brand with only the other
// plan still reaches Jaina instead of being sent to Billing for a page it no longer needs.
//
// What the link carried comes along: the thread (`sessionId`), and for a paid link the question
// (`prompt`), its platform, its account and `new=1`. Everything else belonged to the old page.

import { JAINA_PATH } from './deepLink';

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

const KEPT = ['sessionId', 'adAccountId', 'platform', 'new', 'prompt'] as const;

function read(params: Params, key: string): string | null {
  if (params instanceof URLSearchParams) return params.get(key);
  const value = params[key];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' ? first : null;
}

/**
 * Where an old Jaina link lands now, or null when the link is for the page itself.
 * `/scale`: `tab=jaina`, or no tab with a thread or a question (those always meant Jaina's tab).
 * `/organic`: `tab=agent` only (the studio's own chat pane keeps its `sessionId` links).
 */
export function legacyJainaHref(page: '/scale' | '/organic', params: Params): string | null {
  const tab = read(params, 'tab');
  const isJaina =
    page === '/scale'
      ? tab === 'jaina' || (!tab && Boolean(read(params, 'sessionId') || read(params, 'prompt')))
      : tab === 'agent';
  if (!isJaina) return null;
  const kept = new URLSearchParams();
  for (const key of KEPT) {
    const value = read(params, key)?.trim();
    if (value) kept.set(key, value);
  }
  const query = kept.toString();
  return query ? `${JAINA_PATH}?${query}` : JAINA_PATH;
}
