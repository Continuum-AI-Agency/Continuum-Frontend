// Which language a brand's Live page speaks: brand_profiles.content_language, read with the
// server Supabase client (stood in for here), English only when it says so.

import { beforeAll, describe, expect, it, mock } from 'bun:test';

type Answer = { data: { content_language: string | null } | null; error: unknown } | 'throw';
let answer: Answer = { data: null, error: null };
const asked: Array<{ schema: string; table: string; columns: string; id: string }> = [];

mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    schema: (schema: string) => ({
      from: (table: string) => ({
        select: (columns: string) => ({
          eq: (_column: string, id: string) => ({
            maybeSingle: async () => {
              asked.push({ schema, table, columns, id });
              if (answer === 'throw') throw new Error('network');
              return answer;
            },
          }),
        }),
      }),
    }),
  }),
}));

let readBrandLiveLocale: typeof import('./brandLocale.server').readBrandLiveLocale;
beforeAll(async () => {
  ({ readBrandLiveLocale } = await import('./brandLocale.server'));
});

const BRAND = '00000000-0000-4000-8000-0000000000b1';
const localeFor = (value: Answer) => {
  answer = value;
  return readBrandLiveLocale(BRAND);
};

describe('readBrandLiveLocale', () => {
  it("reads the brand's content language from brand_profiles", async () => {
    asked.length = 0;
    await localeFor({ data: { content_language: 'Spanish' }, error: null });
    expect(asked).toEqual([
      { schema: 'brand_profiles', table: 'brand_profiles', columns: 'content_language', id: BRAND },
    ]);
  });

  it('speaks English only for a brand that writes in English', async () => {
    expect(await localeFor({ data: { content_language: 'English' }, error: null })).toBe('en');
    expect(await localeFor({ data: { content_language: 'inglés' }, error: null })).toBe('en');
    expect(await localeFor({ data: { content_language: 'Spanish (Colombia)' }, error: null })).toBe(
      'es',
    );
    expect(await localeFor({ data: { content_language: 'español' }, error: null })).toBe('es');
  });

  it('falls back to Spanish — never to the account language — when the column says nothing', async () => {
    expect(await localeFor({ data: { content_language: null }, error: null })).toBe('es');
    expect(await localeFor({ data: null, error: null })).toBe('es');
    expect(await localeFor({ data: null, error: { message: 'denied' } })).toBe('es');
    expect(await localeFor('throw')).toBe('es');
  });
});
