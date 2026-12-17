// POST /api/telemetry/api-reachability: a signed-in browser saying it cannot reach the Backend.
// Same origin, because the Backend host is what failed. See ./handler.ts for the contract.

import { claimsIdentityOf } from '@/lib/auth/claims';
import { log } from '@/lib/observability/logger';
import { getPostHogClient } from '@/lib/posthog-server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  type ApiReachabilityRecord,
  createApiReachabilityBeaconHandler,
  createFailureRecorder,
  createPerUserRateLimiter,
} from './handler';

async function authenticateFromSession(): Promise<string | null> {
  const identity = await claimsIdentityOf(await createSupabaseServerClient());
  return identity?.id ?? null;
}

// The same session-scoped resolution the app shell renders with, so the brand logged is the
// brand the customer was looking at.
async function resolveActiveBrand(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .schema('brand_profiles')
    .rpc('resolve_active_brand_for_session');
  if (error) {
    log.warn('[api-reach] active brand unresolved for beacon', { 'error.message': error.message });
    return null;
  }
  return typeof data === 'string' ? data : null;
}

async function captureInPostHog(record: ApiReachabilityRecord): Promise<void> {
  if (!process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN) return;
  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: record.userId,
    event: record.event,
    properties: {
      path: record.path,
      status: record.status,
      kind: record.kind,
      brand_id: record.brandId,
    },
  });
  // Awaited: the instance may be frozen as soon as the response is sent.
  await posthog.shutdown();
}

export const POST = createApiReachabilityBeaconHandler({
  authenticate: authenticateFromSession,
  resolveBrand: resolveActiveBrand,
  record: createFailureRecorder({ log, capture: captureInPostHog }),
  limiter: createPerUserRateLimiter(),
});
