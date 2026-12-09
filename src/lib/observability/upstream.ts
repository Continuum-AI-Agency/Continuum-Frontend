import { log as defaultLog, type Log } from './logger';

export type UpstreamContext = { route: string; brandId: string };

/**
 * The status an upstream failure carried: an HTTP status, or a PostgREST/Postgres code. It is
 * read off the error or its `cause`, where the fetchers keep the original Supabase error.
 */
export function upstreamStatus(error: unknown): string | number | undefined {
  for (const candidate of [error, (error as { cause?: unknown } | null)?.cause]) {
    if (!candidate || typeof candidate !== 'object') continue;
    const { status, code } = candidate as { status?: unknown; code?: unknown };
    if (typeof status === 'number') return status;
    if (typeof code === 'string' && code) return code;
  }
  return undefined;
}

function logFailure(
  logger: Pick<Log, 'error'>,
  upstream: string,
  error: unknown,
  ctx: UpstreamContext,
) {
  logger.error('upstream fetch failed', error, {
    'http.route': ctx.route,
    'brand.id': ctx.brandId,
    upstream,
    'upstream.status': upstreamStatus(error),
  });
}

/** A fetch the page can render without: on failure it is logged with its context and replaced. */
export async function optionalUpstream<T>(
  upstream: string,
  work: Promise<T>,
  fallback: T,
  ctx: UpstreamContext,
  logger: Pick<Log, 'error'> = defaultLog,
): Promise<T> {
  try {
    return await work;
  } catch (error) {
    logFailure(logger, upstream, error, ctx);
    return fallback;
  }
}

/** A fetch the page cannot render without: logged with its context, then rethrown. */
export async function requiredUpstream<T>(
  upstream: string,
  work: Promise<T>,
  ctx: UpstreamContext,
  logger: Pick<Log, 'error'> = defaultLog,
): Promise<T> {
  try {
    return await work;
  } catch (error) {
    logFailure(logger, upstream, error, ctx);
    throw error;
  }
}
