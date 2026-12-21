// The beacon's server half, kept out of route.ts so it can be driven with its collaborators
// injected (a Next.js route file may export only its handlers). route.ts wires the real session,
// logger and PostHog.
//
// What it records is built ONLY from the validated body and the resolved identity: no header,
// cookie or token is ever read into the record, so none can be logged by mistake.

import { NextResponse } from 'next/server';
import {
  API_REACH_BEACON_MIN_INTERVAL_MS,
  type ApiReachBeaconBody,
  apiReachBeaconBodySchema,
} from '@/lib/api/reachability/beacon';
import type { Log } from '@/lib/observability/logger';

export type BeaconIdentity = { userId: string; brandId: string | null };

export type ApiReachabilityRecord = {
  event: 'api_reachability_failure';
  path: string;
  status: number | null;
  kind: ApiReachBeaconBody['kind'];
  userId: string;
  brandId: string | null;
};

export type PerUserRateLimiter = {
  /** True when this user may record now; consumes the slot when it does. */
  take(userId: string): boolean;
};

/** One accepted beacon per user per window. PER SERVER INSTANCE: the map lives in this
 *  process's memory, so each serverless instance keeps its own and a user spread across N
 *  instances can land up to N a minute. The browser already sends at most one per episode and one
 *  a minute; this bounds a misbehaving or replayed client, it is not a global quota. */
export function createPerUserRateLimiter({
  windowMs = API_REACH_BEACON_MIN_INTERVAL_MS,
  now = Date.now,
  maxTracked = 5_000,
}: {
  windowMs?: number;
  now?: () => number;
  maxTracked?: number;
} = {}): PerUserRateLimiter {
  const lastAcceptedAt = new Map<string, number>();
  const prune = (at: number) => {
    for (const [userId, acceptedAt] of lastAcceptedAt) {
      if (at - acceptedAt >= windowMs) lastAcceptedAt.delete(userId);
    }
  };
  return {
    take(userId) {
      const at = now();
      const previous = lastAcceptedAt.get(userId);
      if (previous !== undefined && at - previous < windowMs) return false;
      if (lastAcceptedAt.size >= maxTracked) prune(at);
      lastAcceptedAt.set(userId, at);
      return true;
    },
  };
}

export type ApiReachabilityBeaconDeps = {
  /** The caller's user id from the session's verified claims: cheap, no database read. */
  authenticate: () => Promise<string | null>;
  /** The caller's active brand: a database read, so it runs only for an accepted beacon. */
  resolveBrand: () => Promise<string | null>;
  record: (record: ApiReachabilityRecord) => Promise<void>;
  limiter: PerUserRateLimiter;
};

export function toApiReachabilityRecord(
  body: ApiReachBeaconBody,
  identity: BeaconIdentity,
): ApiReachabilityRecord {
  return {
    event: 'api_reachability_failure',
    path: body.path,
    status: body.status,
    kind: body.kind,
    userId: identity.userId,
    brandId: identity.brandId,
  };
}

/** The record as a structured server log, plus an optional second sink (PostHog in route.ts),
 *  awaited so a serverless instance does not freeze before it flushes. A sink that fails is
 *  logged and dropped: the beacon has already been accepted. */
export function createFailureRecorder({
  log,
  capture,
}: {
  log: Pick<Log, 'warn'>;
  capture?: (record: ApiReachabilityRecord) => Promise<void>;
}): (record: ApiReachabilityRecord) => Promise<void> {
  return async (record) => {
    log.warn('[api-reach] browser could not reach the Backend', {
      'api_reach.path': record.path,
      'api_reach.status': record.status,
      'api_reach.kind': record.kind,
      'enduser.id': record.userId,
      'brand.id': record.brandId,
    });
    if (!capture) return;
    try {
      await capture(record);
    } catch (error) {
      log.warn('[api-reach] telemetry capture failed', { 'error.message': String(error) });
    }
  };
}

export function createApiReachabilityBeaconHandler(deps: ApiReachabilityBeaconDeps) {
  return async function POST(request: Request): Promise<Response> {
    const userId = await deps.authenticate();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let raw: unknown;
    try {
      raw = await request.json();
    } catch (error) {
      return NextResponse.json(
        { error: 'Body must be JSON', reason: error instanceof Error ? error.name : 'unknown' },
        { status: 400 },
      );
    }
    const parsed = apiReachBeaconBodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid beacon', issues: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Before the brand read: a signed-in client posting in a loop must not buy a database round
    // trip per request.
    if (!deps.limiter.take(userId)) {
      return NextResponse.json({ accepted: false, reason: 'rate_limited' }, { status: 429 });
    }

    const brandId = await deps.resolveBrand();
    await deps.record(toApiReachabilityRecord(parsed.data, { userId, brandId }));
    return NextResponse.json({ accepted: true }, { status: 202 });
  };
}
