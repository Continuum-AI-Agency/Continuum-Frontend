// The public, read-only Live snapshot (F39): read from the Backend by token, with no session. The
// token is the only credential; the Backend answers only the frozen, client-safe payload, and the
// page is never cached or indexed. The visitor's address is forwarded so the Backend's per-address
// limit counts the visitor, not this server.

import 'server-only';

import {
  type LiveSnapshotPublicResponse,
  liveHttpPath,
  liveSnapshotPublicResponseSchema,
  liveSnapshotTokenSchema,
} from '@continuum/contracts';
import { headers } from 'next/headers';
import { cache } from 'react';
import type { SnapshotUnavailableReason } from '@/components/live/share';
import { getApiBaseUrl } from '@/lib/api/config';

export const LIVE_SNAPSHOT_READ_MS = 8_000;

export type SnapshotRead =
  | { ok: true; snapshot: LiveSnapshotPublicResponse }
  | { ok: false; reason: SnapshotUnavailableReason };

async function errorCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as unknown;
    if (!body || typeof body !== 'object') return null;
    const said = (body as Record<string, unknown>).error;
    return typeof said === 'string' ? said : null;
  } catch {
    return null;
  }
}

/** What a Backend answer means for the page. Exported for tests. */
export async function snapshotReadFrom(response: Response): Promise<SnapshotRead> {
  if (response.status === 404) return { ok: false, reason: 'missing' };
  if (response.status === 410) {
    return {
      ok: false,
      reason: (await errorCode(response)) === 'snapshot_expired' ? 'expired' : 'revoked',
    };
  }
  if (response.status === 429) return { ok: false, reason: 'busy' };
  if (!response.ok) return { ok: false, reason: 'unavailable' };
  const parsed = liveSnapshotPublicResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  return parsed.success
    ? { ok: true, snapshot: parsed.data }
    : { ok: false, reason: 'unavailable' };
}

async function visitorAddress(): Promise<string | null> {
  try {
    const list = await headers();
    return list.get('x-forwarded-for')?.split(',')[0]?.trim() || list.get('x-real-ip') || null;
  } catch {
    return null;
  }
}

// Once per request: generateMetadata and the page share one Backend read.
export const loadLiveSnapshot = cache(async function loadLiveSnapshot(
  token: string,
): Promise<SnapshotRead> {
  if (!liveSnapshotTokenSchema.safeParse(token).success) return { ok: false, reason: 'missing' };
  const address = await visitorAddress();
  try {
    const response = await fetch(`${getApiBaseUrl()}${liveHttpPath('snapshotPublic', token)}`, {
      cache: 'no-store',
      headers: address ? { 'x-forwarded-for': address } : {},
      signal: AbortSignal.timeout(LIVE_SNAPSHOT_READ_MS),
    });
    return await snapshotReadFrom(response);
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
});
