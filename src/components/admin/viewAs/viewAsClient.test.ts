import { describe, expect, it } from 'bun:test';
import {
  type EdgeInvoker,
  listViewAsBrands,
  loadViewAsWeek,
  requestImpersonationLink,
  shiftWeek,
} from './viewAsClient';

const BRAND = '11111111-2222-4333-8444-555555555555';

function edge(
  answer: (name: string, body: Record<string, unknown>) => { data: unknown; error: unknown },
) {
  const bodies: Array<{ name: string; body: Record<string, unknown> }> = [];
  const client: EdgeInvoker = {
    functions: {
      invoke: async (name, options) => {
        bodies.push({ name, body: options.body });
        return answer(name, options.body);
      },
    },
  };
  return { client, bodies };
}

describe('loadViewAsWeek', () => {
  it('omits weekStart when none is chosen and rejects a malformed answer', async () => {
    const { client, bodies } = edge(() => ({ data: { drafts: 'nope' }, error: null }));
    const result = await loadViewAsWeek(client, { brandId: BRAND, reason: 'r', weekStart: null });
    expect(bodies[0]).toEqual({ name: 'admin-view-as', body: { brandId: BRAND, reason: 'r' } });
    expect(result.ok).toBe(false);
  });

  it('passes an error message through', async () => {
    const { client } = edge(() => ({ data: null, error: new Error('Forbidden') }));
    expect(
      await loadViewAsWeek(client, { brandId: BRAND, reason: 'r', weekStart: '2026-12-14' }),
    ).toEqual({
      ok: false,
      message: 'Forbidden',
      status: null,
    });
  });
});

describe('listViewAsBrands', () => {
  it('pages until has_more is false and sorts by name', async () => {
    const { client, bodies } = edge((_name, body) =>
      body.offset === 0
        ? {
            data: {
              brands: [{ id: 'b2', brand_name: 'Zeta' }],
              pagination: { has_more: true, next_offset: 1 },
            },
            error: null,
          }
        : {
            data: { brands: [{ id: 'b1', brand_name: null }], pagination: { has_more: false } },
            error: null,
          },
    );
    expect(await listViewAsBrands(client)).toEqual([
      { id: 'b1', name: 'b1' },
      { id: 'b2', name: 'Zeta' },
    ]);
    expect(bodies.map((b) => b.body.offset)).toEqual([0, 1]);
  });

  it('refuses pagination that does not advance', async () => {
    const { client } = edge(() => ({
      data: { brands: [], pagination: { has_more: true, next_offset: 0 } },
      error: null,
    }));
    await expect(listViewAsBrands(client)).rejects.toThrow('did not advance');
  });
});

describe('requestImpersonationLink', () => {
  it('asks for a link with only the target, no reason', async () => {
    const { client, bodies } = edge(() => ({
      data: { tokenHash: 'hash+1', signInLink: 'https://auth.example.test/link' },
      error: null,
    }));
    expect(await requestImpersonationLink(client, { targetUserId: 'u1' })).toEqual({
      ok: true,
      // Opened on this app's own address: its server redeems the token, not the page.
      link: `${window.location.origin}/auth/impersonate?token_hash=hash%2B1`,
    });
    expect(bodies[0]).toEqual({ name: 'impersonate-user', body: { target_id: 'u1' } });
  });
});

it('shiftWeek moves whole weeks across a month boundary', () => {
  expect(shiftWeek('2026-12-28', 1)).toBe('2027-01-04');
  expect(shiftWeek('2026-12-14', -1)).toBe('2026-12-07');
});
