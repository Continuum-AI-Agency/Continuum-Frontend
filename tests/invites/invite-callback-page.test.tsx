import { beforeEach, describe, expect, it, mock } from 'bun:test';

const BRAND = 'a90c3556-30a6-4d0d-9a04-1b5c058d05c5';
type Invoke = [string, { body: unknown; headers: Record<string, string> }];

let signedIn: boolean;
let refusal: string | null;
const invokes: Invoke[] = [];
const reads: string[] = [];

mock.module('server-only', () => ({}));
const realClaims = await import('@/lib/auth/claims');
mock.module('@/lib/auth/claims', () => ({
  ...realClaims,
  getClaimsIdentity: async () => (signedIn ? { id: 'user-1', email: 'a@example.com' } : null),
}));
mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: 'access-token' } } }) },
    functions: {
      invoke: async (...args: Invoke) => {
        invokes.push(args);
        return refusal
          ? { data: null, error: { message: 'non-2xx', context: { body: refusal } } }
          : { data: { brandId: BRAND }, error: null };
      },
    },
    schema: (name: string) => {
      reads.push(name);
      throw new Error('accepting needs no database read of its own');
    },
  }),
}));

const { finalizeInviteAcceptance } = await import('@/lib/invites/finalize');

describe('finalizeInviteAcceptance', () => {
  beforeEach(() => {
    signedIn = true;
    refusal = null;
    invokes.length = 0;
    reads.length = 0;
  });

  it('sends a signed-out visitor to sign in with the invite kept', async () => {
    signedIn = false;

    expect(await finalizeInviteAcceptance('invite-token', BRAND)).toEqual({
      status: 'redirect',
      path: `/login?token=invite-token&brand=${BRAND}`,
    });
    expect(invokes).toEqual([]);
  });

  it('accepts with one call and opens the dashboard on the brand', async () => {
    expect(await finalizeInviteAcceptance('invite-token', BRAND)).toEqual({
      status: 'accepted',
      path: `/dashboard?invite=accepted&welcome=brand:${BRAND}`,
    });
    expect(invokes).toEqual([
      [
        'brand_invite',
        {
          body: { action: 'accept', token: 'invite-token', brandId: BRAND },
          headers: { Authorization: 'Bearer access-token' },
        },
      ],
    ]);
    expect(reads).toEqual([]);
  });

  it('shows the reason an invite was refused', async () => {
    refusal = JSON.stringify({ error: 'Token expired' });

    expect(await finalizeInviteAcceptance('invite-token', BRAND)).toEqual({
      status: 'redirect',
      path: '/dashboard?invite=error&message=Token%20expired',
    });
  });
});
