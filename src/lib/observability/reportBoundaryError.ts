type ExceptionSink = {
  captureException: (error: unknown, properties?: Record<string, unknown>) => unknown;
};

const loadPostHog = async (): Promise<ExceptionSink> => (await import('posthog-js')).default;

/**
 * A route error boundary handles the error, so PostHog's window-level `capture_exceptions` never
 * sees it. This reports it explicitly, with the digest that ties it to the server log.
 */
export async function reportBoundaryError(
  error: Error & { digest?: string },
  route: string,
  load: () => Promise<ExceptionSink> = loadPostHog,
): Promise<void> {
  try {
    const sink = await load();
    sink.captureException(error, {
      route,
      boundary: 'route',
      ...(error.digest ? { digest: error.digest } : {}),
    });
  } catch {
    // Reporting must never break the fallback the user is looking at.
  }
}
