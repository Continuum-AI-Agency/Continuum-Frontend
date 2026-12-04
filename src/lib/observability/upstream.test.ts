import { describe, expect, it, mock } from 'bun:test';
import { optionalUpstream, requiredUpstream, upstreamStatus } from './upstream';

const ctx = { route: '/library', brandId: 'brand-1' };
const postgrestError = Object.assign(new Error('Library saved views failed: denied'), {
  cause: { code: '42501', message: 'permission denied' },
});

describe('upstreamStatus', () => {
  it('reads an HTTP status, or a PostgREST code off the cause', () => {
    expect(upstreamStatus(Object.assign(new Error('x'), { status: 503 }))).toBe(503);
    expect(upstreamStatus(postgrestError)).toBe('42501');
    expect(upstreamStatus(new Error('plain'))).toBeUndefined();
  });
});

describe('optionalUpstream', () => {
  it('replaces a failed read with its fallback and logs route, brand and status', async () => {
    const logger = { error: mock() };

    const result = await optionalUpstream(
      'library_saved_views',
      Promise.reject(postgrestError),
      [],
      ctx,
      logger,
    );

    expect(result).toEqual([]);
    expect(logger.error).toHaveBeenCalledWith('upstream fetch failed', postgrestError, {
      'http.route': '/library',
      'brand.id': 'brand-1',
      upstream: 'library_saved_views',
      'upstream.status': '42501',
    });
  });

  it('passes a successful read through without logging', async () => {
    const logger = { error: mock() };
    expect(await optionalUpstream('brand_style', Promise.resolve(1), 0, ctx, logger)).toBe(1);
    expect(logger.error).not.toHaveBeenCalled();
  });
});

describe('requiredUpstream', () => {
  it('logs the failure with its context, then rethrows it for the error boundary', async () => {
    const logger = { error: mock() };

    await expect(
      requiredUpstream('library_browse', Promise.reject(postgrestError), ctx, logger),
    ).rejects.toBe(postgrestError);
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
