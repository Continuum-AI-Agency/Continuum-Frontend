import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Drives getActiveBrandContext against a fake Supabase client so each read can fail on its own.
mock.module('server-only', () => ({}));

const USER = { id: '22222222-2222-4222-8222-222222222222', email: 'a@example.com' };
const BRAND_A = '11111111-1111-4111-8111-111111111111';
const BRAND_B = '33333333-3333-4333-8333-333333333333';

type Result = { data: unknown; error: unknown };
let reads: Record<'permissions' | 'invites' | 'brand_profiles' | 'rpc', Result>;
let persisted: string[];

function query(table: keyof typeof reads) {
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'is', 'gt', 'in']) chain[method] = () => chain;
  chain.then = (resolve: (value: Result) => unknown) => resolve(reads[table]);
  return chain;
}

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
  schema: () => ({
    from: (table: keyof typeof reads) => query(table),
    rpc: async () => reads.rpc,
  }),
};

// Other modules import these too, so each mock keeps the real exports beside the stubbed one.
const [realServer, realClaims, realPreferences, realBrandAccess] = await Promise.all([
  import('@/lib/supabase/server'),
  import('@/lib/auth/claims'),
  import('@/lib/brands/preferences'),
  import('@/lib/billing/brandAccess.server'),
]);
mock.module('@/lib/supabase/server', () => ({
  ...realServer,
  createSupabaseServerClient: async () => supabase,
}));
mock.module('@/lib/auth/claims', () => ({
  ...realClaims,
  requireClaimsIdentity: async () => USER,
}));
mock.module('@/lib/brands/preferences', () => ({
  ...realPreferences,
  setActiveBrandPreference: async (id: string) => {
    persisted.push(id);
  },
}));
mock.module('@/lib/billing/brandAccess.server', () => ({
  ...realBrandAccess,
  readBrandAccess: async () => ({
    billingLive: false,
    products: [],
    entitlements: null,
    legacyTier: 0,
  }),
}));

const { getActiveBrandContext } = await import('./active-brand-context');

const brandRow = (id: string) => ({
  id,
  brand_name: id,
  logo_path: null,
  completed_at: '2026-01-01',
  updated_at: null,
});
const timeout = { message: 'canceling statement due to statement timeout', code: '57014' };

beforeEach(() => {
  persisted = [];
  signed.length = 0;
  reads = {
    permissions: {
      data: [
        { brand_profile_id: BRAND_A, role: 'owner' },
        { brand_profile_id: BRAND_B, role: 'owner' },
      ],
      error: null,
    },
    invites: { data: [], error: null },
    brand_profiles: { data: [brandRow(BRAND_A), brandRow(BRAND_B)], error: null },
    rpc: { data: BRAND_B, error: null },
  };
});

describe('getActiveBrandContext', () => {
  it('signs the active brand’s logo only, however many brands the person has', async () => {
    const ids = Array.from(
      { length: 130 },
      (_, n) => `55555555-5555-4555-8555-${String(n).padStart(12, '0')}`,
    );
    const active = ids[7] as string;
    const external = ids[8] as string;
    reads.permissions = {
      data: ids.map((id) => ({ brand_profile_id: id, role: 'owner' })),
      error: null,
    };
    reads.brand_profiles = {
      data: ids.map((id) => ({
        ...brandRow(id),
        logo_path: id === external ? 'https://brand.test/logo.png' : `${id}/logo.png`,
      })),
      error: null,
    };
    reads.rpc = { data: active, error: null };

    const { brandSummaries } = await getActiveBrandContext();

    expect(signed).toEqual([`${active}/logo.png`]);
    const urls = new Map(brandSummaries.map((brand) => [brand.id, brand.logoUrl]));
    expect(urls.get(active)).toBe(`https://signed.test/${active}/logo.png`);
    // A scraped logo is already a public URL, so it costs nothing to show.
    expect(urls.get(external)).toBe('https://brand.test/logo.png');
    expect(urls.get(ids[0] as string)).toBeNull();
    expect(brandSummaries).toHaveLength(130);
  });

  it('resolves the session brand and writes no preference when the reads succeed', async () => {
    const context = await getActiveBrandContext();

    expect(context.activeBrandId).toBe(BRAND_B);
    expect(context.brandSummaries.map((b) => b.id)).toEqual([BRAND_A, BRAND_B]);
    expect(persisted).toEqual([]);
  });

  it('returns no active brand for a user who genuinely has none', async () => {
    reads.permissions = { data: [], error: null };
    reads.brand_profiles = { data: [], error: null };

    const context = await getActiveBrandContext();

    expect(context.activeBrandId).toBeNull();
    expect(context.brandSummaries).toEqual([]);
    expect(persisted).toEqual([]);
  });

  it('throws when the permissions read fails instead of reporting no brands', async () => {
    reads.permissions = { data: null, error: timeout };

    await expect(getActiveBrandContext()).rejects.toThrow('statement timeout');
  });

  it('throws when the invites read fails', async () => {
    reads.invites = { data: null, error: timeout };

    await expect(getActiveBrandContext()).rejects.toThrow('statement timeout');
  });

  it('throws when the brand lookup fails instead of hiding every brand', async () => {
    reads.brand_profiles = { data: null, error: timeout };

    await expect(getActiveBrandContext()).rejects.toThrow('statement timeout');
  });

  it('falls back to the first brand for this request but does not persist it when the resolver errors', async () => {
    reads.rpc = { data: null, error: timeout };

    const context = await getActiveBrandContext();

    expect(context.activeBrandId).toBe(BRAND_A);
    expect(persisted).toEqual([]);
  });

  it('still persists the fallback when the resolver answered with a brand the user cannot see', async () => {
    reads.rpc = { data: '44444444-4444-4444-8444-444444444444', error: null };

    const context = await getActiveBrandContext();

    expect(context.activeBrandId).toBe(BRAND_A);
    expect(persisted).toEqual([BRAND_A]);
  });
});
