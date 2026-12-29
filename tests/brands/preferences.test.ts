import { beforeEach, describe, expect, it, mock } from 'bun:test';

const mockCreateSupabaseServerClient = mock(() => Promise.resolve({} as any));

mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: mockCreateSupabaseServerClient,
}));

mock.module('server-only', () => ({}));

import { setActiveBrandPreference } from '@/lib/brands/preferences';

describe('setActiveBrandPreference', () => {
  beforeEach(() => {
    mockCreateSupabaseServerClient.mockReset();
  });

  it('throws when brand id is missing', async () => {
    await expect(setActiveBrandPreference('')).rejects.toThrow('Brand id is required');
  });

  it('throws when user is unauthenticated', async () => {
    const supabase = {
      auth: {
        getSession: mock(() => Promise.resolve({ data: { session: null }, error: null })),
        getClaims: mock(() => Promise.resolve({ data: { claims: null }, error: null })),
      },
    };

    mockCreateSupabaseServerClient.mockResolvedValue(supabase as any);

    await expect(setActiveBrandPreference('brand-1')).rejects.toThrow('Not authenticated');
  });

  it('saves the brand with one write and leaves the auth account alone', async () => {
    const upsert = mock(() => Promise.resolve({ error: null }));
    const updateUser = mock(() =>
      Promise.resolve({ data: { user: { id: 'user-1' } }, error: null }),
    );

    const supabase = {
      auth: {
        getSession: mock(() => Promise.resolve({ data: { session: null }, error: null })),
        getClaims: mock(() =>
          Promise.resolve({
            data: { claims: { sub: 'user-1', email: 'user@example.com' } },
            error: null,
          }),
        ),
        updateUser,
      },
      schema: mock(() => ({
        from: mock(() => ({ upsert })),
      })),
    };

    mockCreateSupabaseServerClient.mockResolvedValue(supabase as any);

    await setActiveBrandPreference('brand-1');

    expect(upsert).toHaveBeenCalledTimes(1);
    const [payload, options] = upsert.mock.calls[0] as [
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(payload.user_id).toBe('user-1');
    expect(payload.active_brand_id).toBe('brand-1');
    expect(typeof payload.updated_at).toBe('string');
    expect(options).toEqual({ onConflict: 'user_id' });
    // A second copy in the auth account cost a call to the auth server on every switch.
    expect(updateUser).not.toHaveBeenCalled();
  });
});
