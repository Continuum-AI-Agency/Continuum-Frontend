import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { z } from 'zod';

const requestMock = mock((_options: { body?: Record<string, unknown> }) =>
  Promise.resolve({} as unknown),
);

mock.module('@/lib/api/http', () => ({ http: { request: requestMock } }));

import { confirmedAdWrite } from './adWrite';
import { ApiError } from './errors';
import { setOpenAiEntityState, updateOpenAiCampaign } from './openaiAds';

const preview = (needsAdmin: boolean) => ({
  mode: 'preview',
  confirm_token: 'tok-1',
  expires_at: '2027-01-01T00:10:00.000Z',
  needs_admin: needsAdmin,
  reasons: needsAdmin ? ['activates a paused entity'] : [],
});

const bodies = () => requestMock.mock.calls.map(([options]) => options.body ?? {});

describe('confirmedAdWrite: every ad-platform write is a preview, then a confirm', () => {
  beforeEach(() => requestMock.mockReset());

  it('asks for a preview, then confirms with its token; the confirm carries no mode', async () => {
    requestMock
      .mockResolvedValueOnce(preview(false))
      .mockResolvedValueOnce({ ok: true, id: 'x-1' });

    const result = await confirmedAdWrite({
      path: '/api/some/write',
      body: { brandId: 'b-1', name: 'n' },
      schema: z.object({ ok: z.boolean(), id: z.string() }),
    });

    expect(result).toEqual({ ok: true, id: 'x-1' });
    expect(bodies()).toEqual([
      { brandId: 'b-1', name: 'n', mode: 'preview' },
      { brandId: 'b-1', name: 'n', confirmToken: 'tok-1' },
    ]);
  });

  it('stops at a preview that needs an admin: no confirm is sent, and the refusal says why', async () => {
    requestMock.mockResolvedValueOnce(preview(true));

    const failure = await confirmedAdWrite({ path: '/api/some/write', body: {} }).catch(
      (error: unknown) => error,
    );

    expect(requestMock).toHaveBeenCalledTimes(1);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).status).toBe(403);
    expect((failure as ApiError).payload?.error).toBe('needs_admin');
  });

  it('takes a first answer that is no preview as the write itself (a Backend without the rule)', async () => {
    requestMock.mockResolvedValueOnce({ ok: true, id: 'x-2' });

    const result = await confirmedAdWrite({
      path: '/api/some/write',
      body: {},
      schema: z.object({ ok: z.boolean(), id: z.string() }),
    });

    expect(result).toEqual({ ok: true, id: 'x-2' });
    expect(requestMock).toHaveBeenCalledTimes(1);
  });
});

describe('confirmedAdWrite on a Backend that predates the preview', () => {
  beforeEach(() => requestMock.mockReset());

  /** What an older Backend's strict request schema answers for the preview's extra key. */
  const unknownKey = (keys: string[]) =>
    new ApiError('Request failed', 400, undefined, {
      error: 'invalid_payload',
      details: [
        {
          code: 'unrecognized_keys',
          keys,
          path: [],
          message: `Unrecognized key(s) in object: ${keys.map((k) => `'${k}'`).join(', ')}`,
        },
      ],
    });

  it('sends the plain request once when the preview is refused for its mode key', async () => {
    requestMock
      .mockRejectedValueOnce(unknownKey(['mode']))
      .mockResolvedValueOnce({ ok: true, id: 'x-3' });

    const result = await confirmedAdWrite({
      path: '/api/some/write',
      body: { brandId: 'b-1' },
      schema: z.object({ ok: z.boolean(), id: z.string() }),
    });

    expect(result).toEqual({ ok: true, id: 'x-3' });
    expect(bodies()).toEqual([{ brandId: 'b-1', mode: 'preview' }, { brandId: 'b-1' }]);
  });

  it('does not resend for any other 400', async () => {
    requestMock.mockRejectedValueOnce(unknownKey(['colour']));

    await expect(confirmedAdWrite({ path: '/api/some/write', body: {} })).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(requestMock).toHaveBeenCalledTimes(1);
  });
});

describe('OpenAI Ads writes go through the two calls', () => {
  beforeEach(() => requestMock.mockReset());
  const scope = { brandId: 'b-1', adAccountId: 'acct-1' };

  it('activating a campaign previews, then confirms', async () => {
    requestMock.mockResolvedValueOnce(preview(false)).mockResolvedValueOnce({ ok: true });

    await setOpenAiEntityState(scope, 'campaign', 'c-1', 'activate');

    expect(bodies()).toEqual([
      { ...scope, mode: 'preview' },
      { ...scope, confirmToken: 'tok-1' },
    ]);
  });

  it('a member activating is refused before anything is written', async () => {
    requestMock.mockResolvedValueOnce(preview(true));

    await expect(setOpenAiEntityState(scope, 'campaign', 'c-1', 'activate')).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(requestMock).toHaveBeenCalledTimes(1);
  });

  it('a campaign update confirms the same body it previewed', async () => {
    requestMock.mockResolvedValueOnce(preview(false)).mockResolvedValueOnce({});

    await updateOpenAiCampaign(scope, 'c-1', { name: 'Nuevo' } as never).catch(() => undefined);

    expect(bodies()[0]).toEqual({ ...scope, name: 'Nuevo', mode: 'preview' });
    expect(bodies()[1]).toEqual({ ...scope, name: 'Nuevo', confirmToken: 'tok-1' });
  });
});
