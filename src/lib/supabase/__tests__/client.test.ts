import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

const SUPABASE = 'https://ref.supabase.co';
const ENV = {
  NEXT_PUBLIC_SUPABASE_URL: SUPABASE,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY: 'sb_publishable_test',
};

// The client keeps the `fetch` it was created with, so the stub is in place before the import.
describe('createSupabaseBrowserClient', () => {
  const realFetch = globalThis.fetch;
  const realEnv = Object.fromEntries(Object.keys(ENV).map((key) => [key, process.env[key]]));
  const urls: string[] = [];

  beforeAll(() => {
    Object.assign(process.env, ENV);
    globalThis.fetch = ((input: RequestInfo | URL) => {
      urls.push(input instanceof Request ? input.url : String(input));
      return Promise.resolve(Response.json([]));
    }) as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = realFetch;
    for (const [key, value] of Object.entries(realEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('sends a listed edge function to the database region and nothing else', async () => {
    const { createSupabaseBrowserClient } = await import('../client');
    const client = createSupabaseBrowserClient();

    await client.functions.invoke('library-upload', { body: { action: 'sign_upload' } });
    await client.functions.invoke('billing-api/brands/b-1/overview?include=x', { method: 'GET' });
    await client.functions.invoke('paid-media-metrics?platform=google-ads', { body: {} });
    await client.storage.from('media').createSignedUrl('b-1/a.png', 60);

    expect(urls).toEqual([
      `${SUPABASE}/functions/v1/library-upload?forceFunctionRegion=us-west-1`,
      `${SUPABASE}/functions/v1/billing-api/brands/b-1/overview?include=x&forceFunctionRegion=us-west-1`,
      `${SUPABASE}/functions/v1/paid-media-metrics?platform=google-ads`,
      `${SUPABASE}/storage/v1/object/sign/media/b-1/a.png`,
    ]);
  });
});
