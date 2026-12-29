import { after } from 'next/server';
import { PostHog } from 'posthog-node';

export function getPostHogClient(): PostHog {
  return new PostHog(process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN!, {
    host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
    flushAt: 1,
    flushInterval: 0,
  });
}

/**
 * Sends one event after the response, so nobody waits for analytics and the function stays alive
 * until it is delivered. Never throws.
 */
export function captureServerEvent(event: Parameters<PostHog['capture']>[0]): void {
  try {
    after(async () => {
      const client = getPostHogClient();
      client.capture(event);
      await client.shutdown();
    });
  } catch {
    // No request to follow (a script or a test), or analytics is not configured.
  }
}
