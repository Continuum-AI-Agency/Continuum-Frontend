#!/usr/bin/env bun
/**
 * brand:settings:bench — the Brand Settings Server Actions against the hosted Supabase, as
 * the people who press Save.
 *
 * El Quinto Elemento (2026-11-27) found their brand on UTC with nowhere to change it. Brand
 * Settings now saves the zone and the content language through `updateBrandTimezoneAction` and
 * `updateBrandContentLanguageAction`. This runs those exact functions with real sessions, so
 * the row-level policy decides, and reads the stored row back:
 *
 *   1. An ADMIN saves 'America/Bogota': ok, and the row holds it.
 *   2. The admin saves 'UTC': ok, and the row holds 'Etc/UTC' (bare 'UTC' is the unset default
 *      the Backend refills from the next chat).
 *   3. An OPERATOR (a member who cannot edit the brand) saves a zone: refused as not_allowed,
 *      and the row is unchanged — no "Saved" for a write that did not land.
 *   4. An unknown zone is refused before any write.
 *   5. The admin saves a named content language: ok, and it reads back; junk ('123') is refused.
 *
 * Only `createSupabaseServerClient` is replaced: it reads the Next.js cookie store, which a
 * script does not have, so it hands back a client carrying the same user's access token.
 * The brand row is restored and the throwaway users and memberships deleted before exit.
 *
 *   bun run brand:settings:bench
 */
import { mock } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type Grade = 'PASS' | 'WARN' | 'SKIP' | 'FAIL';
const GLYPH: Record<Grade, string> = { PASS: '✓', WARN: '!', SKIP: '–', FAIL: '✗' };
const results: Array<{ step: string; grade: Grade; detail?: string }> = [];
const notes: string[] = [];
const startedAt = new Date().toISOString();
const startedMs = Date.now();

const record = (step: string, grade: Grade, detail?: string) => {
  results.push({ step, grade, detail });
  if (process.env.BENCH_JSON !== '1') {
    console.log(`${GLYPH[grade]} ${grade} ${step}${detail ? ` — ${detail}` : ''}`);
  }
};
const check = (step: string, ok: boolean, detail?: string) =>
  record(step, ok ? 'PASS' : 'FAIL', detail);
const note = (text: string) => {
  notes.push(text);
  if (process.env.BENCH_JSON !== '1') console.log(`· ${text}`);
};

function finish(): never {
  const counts = { pass: 0, warn: 0, skip: 0, fail: 0 };
  for (const r of results) counts[r.grade.toLowerCase() as keyof typeof counts] += 1;
  const exitCode = counts.fail > 0 ? 1 : 0;
  const durationMs = Date.now() - startedMs;
  if (process.env.BENCH_JSON === '1') {
    console.log(
      JSON.stringify({
        bench: 'brand:settings:bench',
        startedAt,
        durationMs,
        results,
        notes,
        counts,
        exitCode,
      }),
    );
  } else {
    console.log(
      `\n${exitCode === 0 ? 'PASS' : 'FAIL'} — brand:settings:bench: ${counts.pass} pass, ` +
        `${counts.warn} warn, ${counts.skip} skip, ${counts.fail} fail (${(durationMs / 1000).toFixed(1)}s)`,
    );
  }
  process.exit(exitCode);
}

const requireEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env: ${name}`);
  return value;
};

const BRAND_ID = process.env.CONTINUUM_TEST_BRAND_ID ?? 'b411bba9-d09c-4892-9b86-5ff340ce64e5';
const supabaseUrl = requireEnv('SUPABASE_URL');
const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
if (!anonKey) throw new Error('Missing env: SUPABASE_ANON_KEY');
const service = createClient(supabaseUrl, requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

let actingToken = '';
// Next's build resolves 'server-only' to a no-op for server code; a script has no build.
mock.module('server-only', () => ({}));
mock.module('next/cache', () => ({ revalidatePath: () => undefined, updateTag: () => undefined }));
mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () =>
    createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${actingToken}` } },
    }),
}));

const { updateBrandContentLanguageAction, updateBrandTimezoneAction } = await import(
  '@/app/[locale]/(post-auth)/settings/actions'
);

type BrandRow = { timezone: string | null; content_language: string | null };
const brandRow = async (): Promise<BrandRow | null> => {
  const { data } = await service
    .schema('brand_profiles')
    .from('brand_profiles')
    .select('timezone, content_language')
    .eq('id', BRAND_ID)
    .maybeSingle();
  return data as BrandRow | null;
};

const runTag = randomUUID().slice(0, 8);
const memberIds: string[] = [];

/** A throwaway user with `role` on the bench brand, signed in for real. */
async function signedInMember(role: 'admin' | 'operator'): Promise<string> {
  const email = `bench+brand-settings-${role}-${runTag}@trycontinuum.ai`;
  const password = `${randomUUID()}Aa1!`;
  const created = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Bench Brand ${role}` },
  });
  if (created.error || !created.data.user) {
    throw new Error(`${role} user creation failed: ${created.error?.message ?? 'no user'}`);
  }
  memberIds.push(created.data.user.id);
  const membership = await service
    .schema('brand_profiles')
    .from('permissions')
    .insert({ brand_profile_id: BRAND_ID, user_id: created.data.user.id, role, email });
  if (membership.error) throw new Error(`${role} membership failed: ${membership.error.message}`);
  const session = await (
    createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }) as SupabaseClient
  ).auth.signInWithPassword({ email, password });
  const token = session.data.session?.access_token;
  if (!token) throw new Error(`${role} sign-in failed: ${session.error?.message}`);
  return token;
}

async function main(): Promise<never> {
  const original = await brandRow();
  if (!original) throw new Error(`bench brand ${BRAND_ID} not found`);
  note(
    `brand ${BRAND_ID} before run: timezone ${original.timezone}, content_language ${original.content_language}`,
  );

  try {
    const adminToken = await signedInMember('admin');
    const operatorToken = await signedInMember('operator');

    // 1 — an admin saves a zone.
    actingToken = adminToken;
    const saved = await updateBrandTimezoneAction(BRAND_ID, 'America/Bogota');
    check('timezone — an admin’s save succeeds', saved.ok, JSON.stringify(saved));
    check(
      'timezone — the row holds the chosen zone',
      (await brandRow())?.timezone === 'America/Bogota',
      `timezone = ${(await brandRow())?.timezone}`,
    );

    // 2 — a deliberate UTC is stored apart from the unset default.
    const utc = await updateBrandTimezoneAction(BRAND_ID, 'UTC');
    check(
      'timezone — a chosen UTC is stored as Etc/UTC',
      utc.ok && (await brandRow())?.timezone === 'Etc/UTC',
      `${JSON.stringify(utc)}; timezone = ${(await brandRow())?.timezone}`,
    );

    // 3 — a member who cannot edit the brand is told so, and nothing changes.
    actingToken = operatorToken;
    const refused = await updateBrandTimezoneAction(BRAND_ID, 'Europe/Madrid');
    check(
      'timezone — an operator is refused as not_allowed',
      !refused.ok && refused.reason === 'not_allowed',
      JSON.stringify(refused),
    );
    check(
      'timezone — the refused save left the row alone',
      (await brandRow())?.timezone === 'Etc/UTC',
      `timezone = ${(await brandRow())?.timezone}`,
    );

    // 4 — an unknown zone never reaches the row.
    actingToken = adminToken;
    const unknown = await updateBrandTimezoneAction(BRAND_ID, 'America/Cali');
    check(
      'timezone — an unknown zone is refused as unknown_timezone',
      !unknown.ok &&
        unknown.reason === 'unknown_timezone' &&
        (await brandRow())?.timezone === 'Etc/UTC',
      JSON.stringify(unknown),
    );

    // 5 — content language: a named language lands, junk does not.
    const language = await updateBrandContentLanguageAction(BRAND_ID, 'Spanish (Colombia)');
    check(
      'language — a named language is saved and reads back',
      language.ok && (await brandRow())?.content_language === 'Spanish (Colombia)',
      `${JSON.stringify(language)}; content_language = ${(await brandRow())?.content_language}`,
    );
    const junk = await updateBrandContentLanguageAction(BRAND_ID, '123');
    check(
      'language — junk is refused as invalid_language and not stored',
      !junk.ok &&
        junk.reason === 'invalid_language' &&
        (await brandRow())?.content_language === 'Spanish (Colombia)',
      JSON.stringify(junk),
    );
  } finally {
    const restored = await service
      .schema('brand_profiles')
      .from('brand_profiles')
      .update({ timezone: original.timezone, content_language: original.content_language })
      .eq('id', BRAND_ID);
    note(
      restored.error
        ? `FAILED to restore the brand row — set timezone ${original.timezone}, content_language ${original.content_language}`
        : 'restored the brand row',
    );
    for (const id of memberIds) {
      await service
        .schema('brand_profiles')
        .from('permissions')
        .delete()
        .eq('brand_profile_id', BRAND_ID)
        .eq('user_id', id);
      await service.auth.admin.deleteUser(id);
    }
    note(`deleted ${memberIds.length} throwaway members`);
  }

  note(
    'Covered on real data: the real Server Actions, real sessions under the row-level policy, ' +
      'and the stored row. NOT covered: the Next.js cookie session (replaced by the same ' +
      'user’s bearer token) and the Settings page render.',
  );
  finish();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
