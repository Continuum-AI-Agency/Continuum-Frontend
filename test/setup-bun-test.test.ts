import { afterEach, describe, expect, it } from 'bun:test';
import { createClient } from '@supabase/supabase-js';

// The preload (test/setup-bun-test.ts) answers Supabase calls that a spec did not stub. Without it
// postgrest-js retries a refused connection for 7 s, and bun stops the test at 5 s.
const stubFetch = globalThis.fetch;
const read = (url: string) => createClient(url, 'key').from('brands').select('id');

afterEach(() => {
  globalThis.fetch = stubFetch;
  delete process.env.ALLOW_TEST_NETWORK_SUPABASE;
});

describe('Supabase in unit tests', () => {
  it.each([
    process.env.SUPABASE_URL || 'http://127.0.0.1:54321',
    'http://localhost',
    'https://db.invalid',
  ])('fails an unstubbed read of %s at once and says why', async (url) => {
    const { data, error, status } = await read(url);
    expect(data).toBeNull();
    expect(status).toBe(500);
    expect(error?.message).toContain('stub this call');
  });

  it('answers writes, auth and storage too', async () => {
    const client = createClient('https://db.invalid', 'key');
    const answers = await Promise.all([
      client.rpc('spend', { amount: 1 }),
      client.auth.getUser('token'),
      client.storage.from('media').createSignedUrl('a.png', 60),
    ]);
    for (const { error } of answers) expect(error?.message).toContain('stub this call');
  });

  it('leaves a stubbed fetch alone', async () => {
    globalThis.fetch = (async () => Response.json([{ id: 'stubbed' }])) as unknown as typeof fetch;
    expect((await read('https://db.invalid')).data).toEqual([{ id: 'stubbed' }]);
  });

  it('lets a spec run its own server, and leaves other requests alone', async () => {
    const server = Bun.serve({
      port: 0,
      fetch: (req) => Response.json([{ id: new URL(req.url).pathname }]),
    });
    try {
      expect((await read(`http://127.0.0.1:${server.port}`)).data).toEqual([
        { id: '/rest/v1/brands' },
      ]);
      const other = await fetch(new Request(`http://localhost:${server.port}/health`));
      expect(await other.json()).toEqual([{ id: '/health' }]);
    } finally {
      server.stop(true);
    }
  });

  it('steps aside when the run opts in', async () => {
    process.env.ALLOW_TEST_NETWORK_SUPABASE = '1';
    await expect(fetch('https://db.invalid/rest/v1/brands')).rejects.toThrow();
  });
});
