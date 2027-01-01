import { beforeEach, describe, expect, it, mock } from 'bun:test';

const requestMock = mock((_options: { path: string; body?: Record<string, unknown> }) =>
  Promise.resolve({} as unknown),
);

mock.module('@/lib/api/http', () => ({ http: { request: requestMock } }));

import { ApiError } from '@/lib/api/errors';
import { promoteWinner } from './useOrganicWinners';

const input = { mediaId: 'm-1', adsetId: 'as-1' } as never;
const preview = (needsAdmin: boolean) => ({
  mode: 'preview',
  confirm_token: 'tok-9',
  needs_admin: needsAdmin,
  reasons: needsAdmin ? ['brand requires an approval chain'] : [],
});

describe('promoting an organic winner writes to Meta in two calls', () => {
  beforeEach(() => requestMock.mockReset());

  it('previews, then confirms the same promotion with the token', async () => {
    requestMock.mockResolvedValueOnce(preview(false)).mockResolvedValueOnce({});

    await promoteWinner('brand-1', input).catch(() => undefined);

    const calls = requestMock.mock.calls.map(([options]) => options);
    expect(calls.map((call) => call.path)).toEqual([
      '/api/organic/winners/promote',
      '/api/organic/winners/promote',
    ]);
    expect(calls[0]?.body).toEqual({
      mediaId: 'm-1',
      adsetId: 'as-1',
      brandId: 'brand-1',
      mode: 'preview',
    });
    expect(calls[1]?.body).toEqual({
      mediaId: 'm-1',
      adsetId: 'as-1',
      brandId: 'brand-1',
      confirmToken: 'tok-9',
    });
  });

  it('a member on a brand that needs an admin is refused after the preview, and nothing is sent', async () => {
    requestMock.mockResolvedValueOnce(preview(true));

    const failure = await promoteWinner('brand-1', input).catch((error: unknown) => error);

    expect(requestMock).toHaveBeenCalledTimes(1);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).payload?.error).toBe('needs_admin');
  });

  it('on a Backend that predates the preview (400 for the mode key) it promotes with the plain body', async () => {
    requestMock
      .mockRejectedValueOnce(
        new ApiError('Request failed', 400, undefined, {
          error: 'invalid_payload',
          details: [
            { code: 'unrecognized_keys', keys: ['mode'], path: [], message: 'Unrecognized key' },
          ],
        }),
      )
      .mockResolvedValueOnce({});

    await promoteWinner('brand-1', input).catch(() => undefined);

    const bodies = requestMock.mock.calls.map(([options]) => options.body);
    expect(bodies).toEqual([
      { mediaId: 'm-1', adsetId: 'as-1', brandId: 'brand-1', mode: 'preview' },
      { mediaId: 'm-1', adsetId: 'as-1', brandId: 'brand-1' },
    ]);
  });
});
