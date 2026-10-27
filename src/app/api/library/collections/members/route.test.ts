import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { restrictedCollectionsDisabledResponseSchema } from '@continuum/contracts';

type RpcCall = { name: string; args: Record<string, unknown> };
type Hooks = { __testCreateSupabaseServerClient?: (...args: unknown[]) => unknown };
const hooks = globalThis as Hooks;

mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: (...args: unknown[]) =>
    hooks.__testCreateSupabaseServerClient?.(...args),
}));

import { PUT } from './route';

const COLLECTION_ID = '34ae8b54-dc13-49fa-bac7-053acfa108de';
const USER_ID = '469c7934-8955-4d84-8866-ee4adbde662b';

let rpcCalls: RpcCall[];
let rpcError: { code?: string; message: string } | null;
let signedIn: boolean;

function useClient() {
  const media = {
    rpc: (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      return Promise.resolve({ error: rpcError });
    },
  };
  const client = {
    auth: { getUser: () => Promise.resolve({ data: { user: signedIn ? { id: USER_ID } : null } }) },
    schema: (name: string) => {
      if (name !== 'media') throw new Error(`unexpected schema ${name}`);
      return media;
    },
  };
  hooks.__testCreateSupabaseServerClient = () => Promise.resolve(client);
}

function put(body: unknown) {
  return PUT(
    new Request('http://localhost/api/library/collections/members', {
      method: 'PUT',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  rpcCalls = [];
  rpcError = null;
  signedIn = true;
  useClient();
});

afterEach(() => {
  hooks.__testCreateSupabaseServerClient = undefined;
});

describe('PUT /api/library/collections/members', () => {
  it('answers 401 without a session and calls no RPC', async () => {
    signedIn = false;
    const response = await put({ collectionId: COLLECTION_ID, access: 'restricted' });
    expect(response.status).toBe(401);
    expect(rpcCalls).toEqual([]);
  });

  it('answers 422 to a malformed payload and calls no RPC', async () => {
    expect((await put('not json')).status).toBe(422);
    expect((await put({ collectionId: 'nope', access: 'brand' })).status).toBe(422);
    expect((await put({ collectionId: COLLECTION_ID })).status).toBe(422);
    expect(rpcCalls).toEqual([]);
  });

  it('refuses access restricted with the typed 422 before any RPC', async () => {
    const response = await put({ collectionId: COLLECTION_ID, access: 'restricted' });
    expect(response.status).toBe(422);
    const body = restrictedCollectionsDisabledResponseSchema.parse(await response.json());
    expect(body.code).toBe('restricted_collections_disabled');
    expect(rpcCalls).toEqual([]);
  });

  it('refuses a mixed restriction and membership request as a whole, calling neither RPC', async () => {
    const response = await put({
      collectionId: COLLECTION_ID,
      access: 'restricted',
      userId: USER_ID,
      role: 'viewer',
    });
    expect(response.status).toBe(422);
    expect((await response.json()).code).toBe('restricted_collections_disabled');
    expect(rpcCalls).toEqual([]);
  });

  it('still sends a brand access change to set_collection_access', async () => {
    const response = await put({ collectionId: COLLECTION_ID, access: 'brand' });
    expect(response.status).toBe(200);
    expect(rpcCalls).toEqual([
      { name: 'set_collection_access', args: { p_collection: COLLECTION_ID, p_access: 'brand' } },
    ]);
  });

  it('still sends a membership-only change to set_collection_member', async () => {
    const response = await put({ collectionId: COLLECTION_ID, userId: USER_ID, role: 'viewer' });
    expect(response.status).toBe(200);
    expect(rpcCalls).toEqual([
      {
        name: 'set_collection_member',
        args: { p_collection: COLLECTION_ID, p_user: USER_ID, p_role: 'viewer' },
      },
    ]);
  });

  it('still removes a member with role null', async () => {
    await put({ collectionId: COLLECTION_ID, userId: USER_ID, role: null });
    expect(rpcCalls[0]?.args).toEqual({
      p_collection: COLLECTION_ID,
      p_user: USER_ID,
      p_role: null,
    });
  });

  it('keeps mapping an RPC error through rpcFailure', async () => {
    rpcError = { code: '42501', message: 'denied' };
    const response = await put({ collectionId: COLLECTION_ID, access: 'brand' });
    expect(response.status).toBe(403);
  });
});
