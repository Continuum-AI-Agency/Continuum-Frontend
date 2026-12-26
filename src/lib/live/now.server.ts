import 'server-only';

// Live — the board reads made on the server (Now, and the saved-canvas list), so the client query
// starts from them instead of a request sent after hydration. On a first visit the page awaits the
// Now read: it paints the canvas from the HTML and answers the one question the page must settle
// before rendering, is Live on for this brand? The Backend keeps that answer (a DB-held beta
// allowlist) and says 403 `live_not_enabled`; a 404 means this Backend does not serve Live yet.
// Either way the page keeps the classic Home for that brand. When the browser keeps a canvas for
// the brand (canvasHint.ts) the page streams the shell without awaiting, and hands the reads to
// the client as promises (serverRead.ts).
//
// Bounded: past LIVE_SERVER_READ_MS the page renders Live and lets the client read Now itself.
// It names the reader's language (readerLocale.server.ts) for what the route answers itself; the
// board, a first visit's seeded Now and starter canvases included, is in the brand's language.

import {
  type LiveCanvasesResponse,
  type LiveNowResponse,
  liveCanvasesResponseSchema,
  liveHttpPath,
  liveNowResponseSchema,
} from '@continuum/contracts';
import { cache } from 'react';
import type { z } from 'zod';
import { getApiBaseUrl } from '@/lib/api/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { readLiveReaderLocale } from './readerLocale.server';
import type { LiveServerRead } from './serverRead';

export type { LiveServerRead } from './serverRead';

export const LIVE_SERVER_READ_MS = 6_000;

async function accessToken(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/** Reads `error`/`code` from a Backend error body without trusting its shape. */
async function errorCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as unknown;
    if (!body || typeof body !== 'object') return null;
    const record = body as Record<string, unknown>;
    const code = record.code ?? record.error;
    return typeof code === 'string' ? code : null;
  } catch {
    return null;
  }
}

/** One Live board read with the reader's session, bounded; never rejects. */
async function readLiveOnServer<T>(
  path: string,
  brandId: string,
  schema: z.ZodType<T>,
): Promise<LiveServerRead<T>> {
  const [token, locale] = await Promise.all([accessToken(), readLiveReaderLocale()]);
  if (!token) return { kind: 'deferred', reason: 'no session token' };
  const url = `${getApiBaseUrl()}${path}?brandId=${encodeURIComponent(brandId)}`;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, 'Accept-Language': locale },
      cache: 'no-store',
      signal: AbortSignal.timeout(LIVE_SERVER_READ_MS),
    });
  } catch (error) {
    return { kind: 'deferred', reason: error instanceof Error ? error.name : 'fetch failed' };
  }
  if (response.status === 404) return { kind: 'not_deployed' };
  if (response.status === 403) {
    const code = await errorCode(response);
    return code === 'live_not_enabled'
      ? { kind: 'not_enabled' }
      : { kind: 'deferred', reason: 'forbidden' };
  }
  if (!response.ok) return { kind: 'deferred', reason: `status ${response.status}` };
  const parsed = schema.safeParse(await response.json().catch(() => null));
  return parsed.success
    ? { kind: 'ready', now: parsed.data }
    : { kind: 'deferred', reason: 'shape' };
}

// Once per request: the post-auth layout reads the same answer to name the nav entry (`hasLiveOnServer`),
// so on /dashboard the layout and the page share one Backend call.
export const readLiveNowOnServer = cache(
  (brandId: string): Promise<LiveServerRead<LiveNowResponse>> =>
    readLiveOnServer(liveHttpPath('now'), brandId, liveNowResponseSchema),
);

/**
 * The brand's saved canvases (the panel tabs), started on the server beside the Now read when the
 * page streams the shell, so the tab row does not wait for hydration to ask for them.
 */
export const readLiveCanvasesOnServer = cache(
  (brandId: string): Promise<LiveServerRead<LiveCanvasesResponse>> =>
    readLiveOnServer(liveHttpPath('canvases'), brandId, liveCanvasesResponseSchema),
);

/**
 * Whether the nav names /dashboard Live for this brand. Only a settled `ready` read counts: a brand
 * the Backend has not confirmed (not enabled, not deployed, or a read that did not settle) keeps the
 * classic Home entry. Never rejects.
 */
export function hasLiveOnServer(brandId: string): Promise<boolean> {
  return readLiveNowOnServer(brandId).then(
    (read) => read.kind === 'ready',
    () => false,
  );
}
