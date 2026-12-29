import { beforeEach, describe, expect, it, mock } from 'bun:test';

mock.module('server-only', () => ({}));

const USER = { id: '22222222-2222-4222-8222-222222222222', email: 'a@example.com' };
const BRAND_A = '11111111-1111-4111-8111-111111111111';
const BRAND_B = '33333333-3333-4333-8333-333333333333';

let answer: { data: unknown; error: unknown };
const databaseCalls: string[] = [];
const signed: string[] = [];
const supabase = {
  storage: {
    from: () => ({
      createSignedUrl: async (path: string) => {
        signed.push(path);
        return { data: { signedUrl: `https://signed.test/${path}` }, error: null };
      },
    }),
  },
  schema: (schema: string) => ({
    from: (table: string) => {
      throw new Error(`a second database call: ${schema}.${table}`);
    },
    rpc: async (name: string) => {
      databaseCalls.push(`${schema}.${name}`);
      return answer;
    },
  }),
};

// Other modules import these too, so each mock keeps the real exports beside the stubbed one.
const [realServer, realClaims] = await Promise.all([
  import('@/lib/supabase/server'),
  import('@/lib/auth/claims'),
]);
mock.module('@/lib/supabase/server', () => ({
  ...realServer,
  createSupabaseServerClient: async () => supabase,
}));
mock.module('@/lib/auth/claims', () => ({
  ...realClaims,
  requireClaimsIdentity: async () => USER,
}));

const { getActiveBrandContext } = await import('./active-brand-context');

const brand = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: id,
  logo_path: null,
  completed: true,
  updated_at: null,
  pending: false,
  ...over,
});
const shell = (over: Record<string, unknown> = {}) => ({
  permissions: [
    { brand_profile_id: BRAND_A, role: 'owner' },
    { brand_profile_id: BRAND_B, role: 'client' },
  ],
  brands: [brand(BRAND_A), brand(BRAND_B)],
  active_brand_id: BRAND_B,
  entitlements: null,
  billing_error: null,
  tier: 2,
  ...over,
});

beforeEach(() => {
  signed.length = 0;
  databaseCalls.length = 0;
  answer = { data: shell(), error: null };
});

describe('getActiveBrandContext', () => {
  // Every signed-in page waits for this. The fake refuses table reads, so a second call fails here.
  it('answers who, which brands and which one is active with one database call', async () => {
    const context = await getActiveBrandContext();

    expect(databaseCalls).toEqual(['brand_profiles.app_shell']);
    expect(context.user).toMatchObject(USER);
    expect(context.activeBrandId).toBe(BRAND_B);
    expect(context.brandSummaries.map((b) => b.id)).toEqual([BRAND_A, BRAND_B]);
    expect(context.permissions).toHaveLength(2);
    expect(context.brandAccess.legacyTier).toBe(2);
  });

  it('signs the active brand’s logo only, however many brands the person has', async () => {
    const ids = Array.from(
      { length: 130 },
      (_, n) => `55555555-5555-4555-8555-${String(n).padStart(12, '0')}`,
    );
    const active = ids[7] as string;
    const external = ids[8] as string;
    answer.data = shell({
      brands: ids.map((id) =>
        brand(id, {
          logo_path: id === external ? 'https://brand.test/logo.png' : `${id}/logo.png`,
        }),
      ),
      active_brand_id: active,
    });

    const { brandSummaries } = await getActiveBrandContext();

    expect(signed).toEqual([`${active}/logo.png`]);
    const urls = new Map(brandSummaries.map((b) => [b.id, b.logoUrl]));
    expect(urls.get(active)).toBe(`https://signed.test/${active}/logo.png`);
    // A scraped logo is already a public URL, so it costs nothing to show.
    expect(urls.get(external)).toBe('https://brand.test/logo.png');
    expect(urls.get(ids[0] as string)).toBeNull();
    expect(brandSummaries).toHaveLength(130);
  });

  it('returns no active brand for a user who genuinely has none', async () => {
    answer.data = shell({ permissions: [], brands: [], active_brand_id: null, tier: null });

    const context = await getActiveBrandContext();

    expect(context.activeBrandId).toBeNull();
    expect(context.brandSummaries).toEqual([]);
    expect(context.brandAccess).toMatchObject({ products: [], legacyTier: 0 });
  });

  it('lists a brand that waits for the person to confirm their email, without opening it', async () => {
    answer.data = shell({
      permissions: [],
      brands: [brand(BRAND_A, { pending: true })],
      active_brand_id: null,
    });

    const context = await getActiveBrandContext();

    expect(context.activeBrandId).toBeNull();
    expect(context.brandSummaries).toMatchObject([{ id: BRAND_A, isPending: true }]);
  });

  it('throws when the read fails instead of reporting no brands', async () => {
    answer = {
      data: null,
      error: { message: 'canceling statement due to statement timeout', code: '57014' },
    };

    await expect(getActiveBrandContext()).rejects.toThrow('statement timeout');
  });
});
