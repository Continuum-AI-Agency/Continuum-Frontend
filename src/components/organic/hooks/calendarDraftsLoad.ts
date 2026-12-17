import { LOCAL_DEV_SHA } from '@/lib/system/version';

// The Planner's drafts list, loaded through the app's own origin
// (src/app/api/organic/calendar/drafts/route.ts). A failure here is a typed value the Planner
// shows and logs; it used to be swallowed, and a blocked request drew an empty calendar.

export type CalendarDraftsLoadError = {
  /**
   * `network`: no answer reached the browser. `http`: an answer with a failing status (a 502
   * from the proxy means the app could not reach the backend). `invalid`: a 2xx that is not a
   * drafts list.
   */
  kind: 'network' | 'http' | 'invalid';
  status: number | null;
  /** The proxy's machine-readable reason, when it gave one. Never free text from the server. */
  reason: string | null;
};

export class CalendarDraftsLoadFailure extends Error {
  readonly detail: CalendarDraftsLoadError;

  constructor(detail: CalendarDraftsLoadError, options?: { cause?: unknown }) {
    super(
      `Planner drafts load failed: ${detail.kind}${detail.status === null ? '' : ` ${detail.status}`}`,
      options,
    );
    this.name = 'CalendarDraftsLoadFailure';
    this.detail = detail;
  }
}

const REASON_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;

async function readReason(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { reason?: unknown } | null;
    const reason = body?.reason;
    return typeof reason === 'string' && REASON_PATTERN.test(reason) ? reason : null;
  } catch {
    return null;
  }
}

export function calendarDraftsPath(brandId: string): string {
  return `/api/organic/calendar/drafts?${new URLSearchParams({ brandId })}`;
}

/** The rows as untrusted JSON: the caller maps each one on its own, so one bad row costs one row. */
export async function loadCalendarDraftRows(
  brandId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<unknown[]> {
  let response: Response;
  try {
    response = await fetchImpl(calendarDraftsPath(brandId), {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
  } catch (error) {
    throw new CalendarDraftsLoadFailure(
      { kind: 'network', status: null, reason: null },
      { cause: error },
    );
  }

  if (!response.ok) {
    throw new CalendarDraftsLoadFailure({
      kind: 'http',
      status: response.status,
      reason: await readReason(response),
    });
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    throw new CalendarDraftsLoadFailure(
      { kind: 'invalid', status: response.status, reason: 'non-json' },
      { cause: error },
    );
  }
  const drafts = (body as { drafts?: unknown } | null)?.drafts;
  if (!Array.isArray(drafts)) {
    throw new CalendarDraftsLoadFailure({
      kind: 'invalid',
      status: response.status,
      reason: 'missing-drafts',
    });
  }
  return drafts;
}

/** Anything the load threw, as the typed error the Planner shows. */
export function toCalendarDraftsLoadError(error: unknown): CalendarDraftsLoadError {
  if (error instanceof CalendarDraftsLoadFailure) return error.detail;
  return { kind: 'invalid', status: null, reason: 'unmapped' };
}

/**
 * One line per failure: what failed and on which build. No token, no brand, no user — the
 * line has to be safe to ship to any log sink.
 */
export function logCalendarDraftsLoadFailure(
  detail: CalendarDraftsLoadError,
  log: (message: string, fields: Record<string, unknown>) => void = (message, fields) =>
    console.warn(message, fields),
): void {
  log('[planner] drafts load failed', {
    status: detail.status,
    networkFailure: detail.kind === 'network',
    kind: detail.kind,
    reason: detail.reason,
    // Written out literally: Next inlines only a literal `process.env.NEXT_PUBLIC_*` read.
    build: process.env.NEXT_PUBLIC_COMMIT_SHA ?? LOCAL_DEV_SHA,
  });
}
