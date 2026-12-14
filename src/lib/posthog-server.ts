import { type EventMessage, PostHog } from 'posthog-node';
import { log } from '@/lib/observability/logger';

export function getPostHogClient(): PostHog {
  return new PostHog(process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN!, {
    host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
    flushAt: 1,
    flushInterval: 0,
  });
}

/**
 * Records one event without holding the response for PostHog's flush: analytics must never slow
 * or fail the request it describes, so a failed flush is logged and the route goes on.
 */
export function captureServerEvent(event: EventMessage): void {
  const posthog = getPostHogClient();
  posthog.capture(event);
  posthog.shutdown().catch((error: unknown) => {
    log.warn('posthog flush failed', { event: event.event, error: String(error) });
  });
}
