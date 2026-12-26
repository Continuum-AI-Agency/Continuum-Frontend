import { describe, expect, it } from 'bun:test';
import { fetchNearDatabase } from '../edgeRegion';

const SUPABASE = 'https://ref.supabase.co';

/** The URL and init the wrapped fetch hands to the network for one request. */
async function sent(input: RequestInfo | URL, init?: RequestInit) {
  const calls: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
  const wrapped = fetchNearDatabase((nextInput, nextInit) => {
    calls.push({ input: nextInput, init: nextInit });
    return Promise.resolve(new Response('ok'));
  });
  await wrapped(input, init);
  expect(calls).toHaveLength(1);
  return calls[0]!;
}

describe('fetchNearDatabase', () => {
  it('runs each database-heavy edge function in the database region', async () => {
    for (const name of [
      'library-creative-operations',
      'library-upload',
      'library-share',
      'billing-api',
    ]) {
      const { input } = await sent(`${SUPABASE}/functions/v1/${name}`, { method: 'POST' });
      expect(input).toBe(`${SUPABASE}/functions/v1/${name}?forceFunctionRegion=us-west-1`);
    }
  });

  it('keeps the sub-path and the existing query string exactly as written', async () => {
    const url = `${SUPABASE}/functions/v1/billing-api/brands/b-1/overview?include=x&note=a%20b`;
    expect((await sent(url)).input).toBe(`${url}&forceFunctionRegion=us-west-1`);
    expect((await sent(new URL(url))).input).toBe(`${url}&forceFunctionRegion=us-west-1`);
  });

  it('leaves a region the caller chose', async () => {
    const url = `${SUPABASE}/functions/v1/library-upload?forceFunctionRegion=us-east-1`;
    expect((await sent(url)).input).toBe(url);
  });

  it('passes the request options through untouched and adds no header', async () => {
    const init = { method: 'POST', body: '{}', headers: { apikey: 'k' } };
    expect((await sent(`${SUPABASE}/functions/v1/library-upload`, init)).init).toBe(init);
    expect(init.headers).toEqual({ apikey: 'k' });
  });

  it('changes no other request', async () => {
    for (const url of [
      `${SUPABASE}/functions/v1/paid-media-metrics?platform=google-ads`,
      `${SUPABASE}/functions/v1/optimizer-run`,
      `${SUPABASE}/functions/v1/library-upload-other`,
      `${SUPABASE}/storage/v1/upload/resumable`,
      `${SUPABASE}/storage/v1/object/media/functions/v1/library-upload`,
      `${SUPABASE}/rest/v1/links?url=eq.${SUPABASE}/functions/v1/library-upload`,
      `${SUPABASE}/auth/v1/token?grant_type=refresh_token`,
      '/api/library/sign',
    ]) {
      expect((await sent(url)).input).toBe(url);
    }
  });
});
