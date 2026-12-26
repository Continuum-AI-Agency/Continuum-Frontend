// The run's synthetic local fixture: a NEW bench owner (and a decoy owner), a NEW brand in
// Bogotá time with Organic + AI Studio, three connected accounts plus a decoy, one existing draft
// in the target week, and DB readback the spec grades against. Local stack only, every write keyed
// by ids derived from the run id, nothing ever deleted, no existing user or row touched.
//
// Fail-closed rules: every write first proves the target URL is loopback and the email is a bench
// address; a run id whose users already exist is refused (no reuse, no overwrite). The password is
// random per run, held in memory, never written or printed. The stored integration token is a fixed
// synthetic placeholder, never a credential.

import { randomBytes } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createDefaultOnboardingState } from '../../../src/lib/onboarding/state';
import {
  assertLoopback,
  BENCH,
  BENCH_TAG,
  type BenchAccount,
  BRAND_TIME_ZONE,
  isBenchEmail,
  type PlannedSlot,
  type RunIdentity,
  solidPng,
  uuidFrom,
} from './plan';

const SYNTHETIC_TOKEN = 'organic-v2-bench-placeholder-not-a-credential';
const DRAFT_BUCKET = 'brand-profile-assets';

type Schema = { from: SupabaseClient['from']; rpc: SupabaseClient['rpc'] };
const schemaOf = (db: SupabaseClient, schema: string) =>
  (db as unknown as { schema: (s: string) => Schema }).schema(schema);

export type LocalStack = { apiUrl: string; anonKey: string; serviceRoleKey: string };

export function serviceClient(stack: LocalStack): SupabaseClient {
  assertLoopback('API_URL', stack.apiUrl);
  return createClient(stack.apiUrl, stack.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type Seeded = {
  password: string;
  decoyUserId: string;
  existingDraft: { id: string; updatedAt: string; dayId: string; platform: string };
};

async function createBenchUser(db: SupabaseClient, email: string, id: string, password: string) {
  if (!isBenchEmail(email)) throw new Error(`[${BENCH}] refusing a non-bench email.`);
  const { data, error } = await db.auth.admin.createUser({
    id,
    email,
    password,
    email_confirm: true,
    user_metadata: { benchTag: BENCH_TAG },
  });
  if (error || !data.user) {
    // Most often: the run id was reused. Refuse rather than adopt or reset an existing user.
    throw new Error(`[${BENCH}] could not create the bench user (${error?.message ?? 'no user'}).`);
  }
  if (data.user.id !== id) throw new Error(`[${BENCH}] the stack ignored the requested user id.`);
  return data.user.id;
}

async function insertBrand(db: SupabaseClient, input: { id: string; name: string; owner: string }) {
  const bp = schemaOf(db, 'brand_profiles');
  await bp
    .from('brand_profiles')
    .insert({
      id: input.id,
      brand_name: input.name,
      created_by: input.owner,
      timezone: BRAND_TIME_ZONE,
      tier: 1,
    })
    .throwOnError();
  // `on_brand_created` makes the creator an owner; the upsert only pins role and email.
  await bp
    .from('permissions')
    .upsert(
      { brand_profile_id: input.id, user_id: input.owner, role: 'owner' },
      { onConflict: 'brand_profile_id,user_id' },
    )
    .throwOnError();
  await schemaOf(db, 'billing')
    .from('brand_credit_balance')
    .insert({ brand_id: input.id, balance_usd: 10 })
    .throwOnError();
  await schemaOf(db, 'billing')
    .from('brand_products')
    .insert(
      ['studio', 'organic_agent'].map((product) => ({
        brand_id: input.id,
        product,
        active: true,
        source: 'admin',
      })),
    )
    .throwOnError();
}

async function activateBrand(db: SupabaseClient, userId: string, email: string, brandId: string) {
  const bp = schemaOf(db, 'brand_profiles');
  const state = createDefaultOnboardingState({
    id: userId,
    email,
    role: 'owner',
  } as Parameters<typeof createDefaultOnboardingState>[0]);
  await bp
    .from('user_onboarding_states')
    .upsert(
      { user_id: userId, brand_id: brandId, state, is_active: true },
      { onConflict: 'user_id,brand_id' },
    )
    .throwOnError();
  await bp
    .from('user_brand_preferences')
    .upsert({ user_id: userId, active_brand_id: brandId }, { onConflict: 'user_id' })
    .throwOnError();
}

async function seedAccounts(db: SupabaseClient, identity: RunIdentity) {
  const bp = schemaOf(db, 'brand_profiles');
  const accounts = Object.values(identity.accounts);
  const integrations = new Map<string, BenchAccount>();
  for (const account of accounts) integrations.set(account.integrationId, account);
  const { data: token, error } = await bp.rpc('encrypt_token', { token: SYNTHETIC_TOKEN });
  if (error) throw new Error(`[${BENCH}] encrypt_token: ${error.message}`);
  for (const [integrationId, account] of integrations) {
    await bp
      .from('user_integrations')
      .insert({
        id: integrationId,
        user_id: identity.userId,
        provider: account.provider,
        platform_user_id: `bench-${account.provider}-${identity.runId}`,
        status: 'active',
        access_token_encrypted: token,
        refresh_token_encrypted: token,
        expires_at: new Date(Date.now() + 60 * 86_400_000).toISOString(),
        metadata: { benchTag: BENCH_TAG },
      })
      .throwOnError();
    await bp
      .from('brand_integration_grants')
      .insert({
        brand_profile_id: identity.brandId,
        integration_id: integrationId,
        granted_by: identity.userId,
      })
      .throwOnError();
  }
  const rawPayload = (a: BenchAccount) =>
    a.provider === 'tiktok'
      ? { username: a.handle.slice(1), display_name: a.name }
      : a.platform === 'facebook'
        ? {}
        : { username: a.handle.slice(1) };
  await bp
    .from('integration_accounts_assets')
    .insert(
      accounts.map((a) => ({
        id: a.id,
        integration_id: a.integrationId,
        external_account_id: a.externalId,
        type: a.type,
        name: a.name,
        status: 'active',
        raw_payload: rawPayload(a),
      })),
    )
    .throwOnError();
  await bp
    .from('brand_profile_integration_accounts')
    .insert(
      accounts.map((a) => ({
        brand_profile_id: identity.brandId,
        integration_account_id: a.id,
        integration_id: a.integrationId,
        external_id: a.externalId,
        type: a.type,
        name: a.name,
      })),
    )
    .throwOnError();
}

async function seedExistingDraft(db: SupabaseClient, identity: RunIdentity, dayId: string) {
  const { error: bucketError } = await db.storage.createBucket(DRAFT_BUCKET, { public: false });
  if (bucketError && !/already exists/i.test(bucketError.message)) {
    throw new Error(`[${BENCH}] bucket: ${bucketError.message}`);
  }
  const stillPath = `${identity.brandId}/organic-v2-bench/existing.png`;
  const { error } = await db.storage
    .from(DRAFT_BUCKET)
    .upload(stillPath, solidPng(1080, 1080, [30, 90, 60]), {
      contentType: 'image/png',
      upsert: false,
    });
  if (error) throw new Error(`[${BENCH}] existing draft still: ${error.message}`);
  const id = uuidFrom(`${BENCH}:${identity.runId}:existing-draft`);
  const account = identity.accounts.instagram;
  const { data } = await schemaOf(db, 'organic')
    .from('organic_calendar_drafts')
    .insert({
      id,
      brand_id: identity.brandId,
      user_id: identity.userId,
      platform: 'instagram',
      platform_account_id: account.id,
      status: 'draft',
      // A planner day at 08:00 Bogotá: shown in the target week, never due (status draft).
      scheduled_date: `${dayId}T08:00:00-05:00`,
      client_key: `organic-v2-bench-existing-${identity.runId}`,
      media_stage: 'realized',
      slot_data: {
        title: 'Borrador existente del bench',
        platform: 'instagram',
        dayId,
        timeZone: BRAND_TIME_ZONE,
        benchTag: BENCH_TAG,
      },
      content_json: {
        content: { format: 'POST', titleTopic: 'Borrador existente del bench' },
        copy: { caption: 'Borrador existente: no debe cambiar.' },
        publishingAssets: [
          {
            role: 'primary',
            kind: 'image',
            slideIndex: 0,
            bucket: DRAFT_BUCKET,
            storagePath: stillPath,
            storageUrl: '',
            mimeType: 'image/png',
            width: 1080,
            height: 1080,
          },
        ],
        creative: { mediaSuggestion: { mediaStatus: 'ready' } },
      },
    })
    .select('id, updated_at')
    .single()
    .throwOnError();
  const row = data as { id: string; updated_at: string };
  return { id: row.id, updatedAt: row.updated_at, dayId, platform: 'instagram' };
}

/** Everything the run needs, all new. Refuses (and writes nothing more) on the first conflict. */
export async function seedRun(
  db: SupabaseClient,
  identity: RunIdentity,
  week: { days: string[] },
): Promise<Seeded> {
  const password = randomBytes(24).toString('base64url');
  await createBenchUser(db, identity.email, identity.userId, password);
  const decoyEmail = identity.email.replace(/@/, '-decoy@');
  const decoyUserId = uuidFrom(`${BENCH}:${identity.runId}:decoy-user`);
  await createBenchUser(db, decoyEmail, decoyUserId, randomBytes(24).toString('base64url'));

  await insertBrand(db, { id: identity.brandId, name: identity.brandName, owner: identity.userId });
  await insertBrand(db, {
    id: identity.decoyBrandId,
    name: `${identity.brandName} (ajena)`,
    owner: decoyUserId,
  });
  await activateBrand(db, identity.userId, identity.email, identity.brandId);
  await seedAccounts(db, identity);
  const existingDraft = await seedExistingDraft(db, identity, week.days[2] ?? week.days[0] ?? '');
  return { password, decoyUserId, existingDraft };
}

// --- Readback (what the app reads, graded by the spec) --------------------------------------------

export type DraftRow = {
  id: string;
  status: string;
  platform: string;
  platform_account_id: string | null;
  scheduled_date: string | null;
  client_key: string | null;
  updated_at: string;
  deleted_at: string | null;
  slot_data: { dayId?: string } | null;
};

export async function readDrafts(db: SupabaseClient, brandId: string): Promise<DraftRow[]> {
  const { data } = await schemaOf(db, 'organic')
    .from('organic_calendar_drafts')
    .select(
      'id, status, platform, platform_account_id, scheduled_date, client_key, updated_at, deleted_at, slot_data',
    )
    .eq('brand_id', brandId)
    .throwOnError();
  return (data ?? []) as DraftRow[];
}

export async function countPublishAttempts(db: SupabaseClient, brandId: string): Promise<number> {
  const { count } = await schemaOf(db, 'organic')
    .from('organic_publish_attempts')
    .select('*', { count: 'exact', head: true })
    .eq('brand_id', brandId)
    .throwOnError();
  return count ?? 0;
}

export async function readProposal(db: SupabaseClient, brandId: string, id: string) {
  const { data } = await schemaOf(db, 'organic')
    .from('creative_proposals')
    .select('id, revision, status, proposal')
    .eq('brand_id', brandId)
    .eq('id', id)
    .maybeSingle()
    .throwOnError();
  return data as {
    id: string;
    revision: number;
    status: string;
    proposal: { roomId: string; receipts: { status: string; draftId?: string }[] };
  } | null;
}

export async function countRunRequests(db: SupabaseClient, brandId: string, roomId: string) {
  const { data } = await schemaOf(db, 'brand_profiles')
    .from('canvas_run_requests')
    .select('id, status')
    .eq('brand_profile_id', brandId)
    .eq('room_id', roomId)
    .throwOnError();
  return (data ?? []) as { id: string; status: string }[];
}

/** The placed drafts: the backend keys each one `canvas:<room>:<node>:<proposal>-place-<i>`. */
export function placedDrafts(rows: DraftRow[], roomId: string): DraftRow[] {
  return rows.filter((row) => row.client_key?.startsWith(`canvas:${roomId}:`) && !row.deleted_at);
}

/** Per-slot expectations the spec checks each placed draft against. */
export function slotExpectations(slots: PlannedSlot[]) {
  return slots.map((slot) => ({
    dayId: slot.dayId,
    platform: slot.platform,
    accountId: slot.accountId,
    index: slot.index,
  }));
}
