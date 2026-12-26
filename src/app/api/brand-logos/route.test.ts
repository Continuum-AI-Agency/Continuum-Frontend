import { beforeEach, describe, expect, it, mock } from 'bun:test';

mock.module('server-only', () => ({}));

const USER = { id: '22222222-2222-4222-8222-222222222222', email: 'a@example.com' };
const brandId = (n: number) => `66666666-6666-4666-8666-${String(n).padStart(12, '0')}`;
const MINE = brandId(1);
const SCRAPED = brandId(2);
const DELETED = brandId(3);
const INVITED = brandId(4);
const NOT_MINE = brandId(9);

type Row = Record<string, unknown>;
type Call = { table: string; filters: Array<[string, unknown, unknown]> };
let user: typeof USER | null;
let tables: Record<string, Row[]>;
let failing: string | null;
let calls: Call[];
let signed: string[];

/** Applies the filters the route sends, so a filter it forgets shows up in the answer. */
function query(table: string) {
  const call: Call = { table, filters: [] };
  calls.push(call);
  const chain = {
    select: () => chain,
    eq: (column: string, value: unknown) => {
      call.filters.push(['eq', column, value]);
      return chain;
    },
    in: (column: string, values: unknown) => {
      call.filters.push(['in', column, values]);
      return chain;
    },
    // biome-ignore lint/suspicious/noThenProperty: a Supabase query is awaited, so its stub is too
    then: (resolve: (value: unknown) => unknown) =>
      resolve(
        failing === table
          ? { data: null, error: { message: 'canceling statement due to statement timeout' } }
          : {
              data: (tables[table] ?? []).filter((row) =>
                call.filters.every(([op, column, value]) =>
                  op === 'eq'
                    ? row[String(column)] === value
                    : (value as unknown[]).includes(row[String(column)]),
                ),
              ),
              error: null,
            },
      ),
  };
  return chain;
}
const supabase = {
  schema: () => ({ from: (table: string) => query(table) }),
  storage: {
    from: () => ({
      createSignedUrl: async (path: string) => {
        signed.push(path);
        return { data: { signedUrl: `https://signed.test/${path}` }, error: null };
      },
    }),
  },
};

const [realServer, realClaims] = await Promise.all([
  import('@/lib/supabase/server'),
  import('@/lib/auth/claims'),
]);
mock.module('@/lib/supabase/server', () => ({
  ...realServer,
  createSupabaseServerClient: async () => supabase,
}));
mock.module('@/lib/auth/claims', () => ({ ...realClaims, claimsIdentityOf: async () => user }));

const { POST } = await import('./route');

const ask = (body: unknown) =>
  POST(
    new Request('http://localhost/api/brand-logos', { method: 'POST', body: JSON.stringify(body) }),
  );

beforeEach(() => {
  user = USER;
  failing = null;
  calls = [];
  signed = [];
  const profile = (id: string, logo_path: string, active = true) => ({
    id,
    logo_path,
    active,
    updated_at: null,
  });
  tables = {
    permissions: [
      ...[MINE, SCRAPED, DELETED].map((id) => ({ user_id: USER.id, brand_profile_id: id })),
      { user_id: 'someone-else', brand_profile_id: NOT_MINE },
    ],
    brand_profiles: [
      profile(MINE, 'mine/logo.svg'),
      profile(SCRAPED, 'https://brand.test/logo.png'),
      profile(DELETED, 'deleted/logo.svg', false),
      // Readable rows all the same: the route must not lean on row security alone.
      profile(INVITED, 'invited/logo.svg'),
      profile(NOT_MINE, 'not-mine/logo.svg'),
    ],
  };
});

describe('POST /api/brand-logos', () => {
  it('answers for the brands the caller belongs to and leaves every other one out', async () => {
    const response = await ask({ brandIds: [MINE, SCRAPED, DELETED, INVITED, NOT_MINE] });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      logos: {
        [MINE]: 'https://signed.test/mine/logo.svg',
        [SCRAPED]: 'https://brand.test/logo.png',
      },
    });
    expect(signed).toEqual(['mine/logo.svg']);
    // A brand the caller does not belong to is dropped before its row is even read.
    const read = calls.find((call) => call.table === 'brand_profiles');
    expect(read?.filters).toContainEqual(['in', 'id', [MINE, SCRAPED, DELETED]]);
  });

  it('reads and signs nothing when the caller belongs to none of them', async () => {
    const response = await ask({ brandIds: [NOT_MINE] });

    expect(await response.json()).toEqual({ logos: {} });
    expect(calls.map((call) => call.table)).toEqual(['permissions']);
    expect(signed).toEqual([]);
  });

  it('refuses a caller who is not signed in', async () => {
    user = null;
    expect((await ask({ brandIds: [MINE] })).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('refuses a list that is empty, too long or not brand ids', async () => {
    const tooMany = Array.from({ length: 201 }, (_, n) => brandId(n));
    for (const brandIds of [[], tooMany, ['../other-brand'], undefined]) {
      expect((await ask({ brandIds })).status).toBe(400);
    }
    expect(calls).toEqual([]);
  });

  it('signs nothing when membership cannot be read', async () => {
    failing = 'permissions';
    expect((await ask({ brandIds: [MINE] })).status).toBe(500);
    expect(signed).toEqual([]);
  });
});
