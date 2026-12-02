'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { getClaimsIdentity } from '@/lib/auth/claims';
import { isValidTimezone } from '@/lib/automations/schedule';
import { AD_NAMING_SCHEMAS_TABLE } from '@/lib/brands/adNaming';
import { isContentLanguage } from '@/lib/brands/contentLanguages';
import { normalizeBrandDocumentStoragePath } from '@/lib/brands/document-download';
import { tags } from '@/lib/cache/tags';
import type { BrandRole } from '@/lib/onboarding/state';
import { getPostHogClient } from '@/lib/posthog-server';
import { createBrandProfileRepository } from '@/lib/repositories/brandProfile';
import { getFunctionsInvokeErrorMessage } from '@/lib/supabase/functions-errors';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function switchActiveBrandAction(brandId: string): Promise<void> {
  if (!brandId) return;
  const repo = createBrandProfileRepository();
  await repo.switchActiveBrand(brandId);
  revalidatePath('/', 'layout');
}

export async function renameBrandProfileAction(brandId: string, name: string): Promise<void> {
  if (!name.trim()) {
    throw new Error('Brand name is required');
  }
  const repo = createBrandProfileRepository();
  await repo.renameBrand(brandId, name.trim());
}

/**
 * Pin the language every generated word for this brand is written in.
 *
 * Nothing persisted this before, so the pipeline inferred it per run from the language
 * the operator happened to be typing in chat — which is how an agency operator working
 * in Spanish produced Spanish captions for an English account. An empty value clears the
 * pin and hands the brand back to detection rather than freezing a wrong answer.
 */
export async function updateBrandContentLanguageAction(
  brandId: string,
  language: string | null,
): Promise<BrandSettingResult> {
  const trimmed = language?.trim() ?? '';
  // Only a listed language: the value reaches the copywriter as an instruction.
  if (trimmed && !isContentLanguage(trimmed)) return { ok: false, reason: 'invalid_language' };
  return writeBrandSetting(brandId, { content_language: trimmed.length > 0 ? trimmed : null });
}

/**
 * The zone a brand's posting times, reports and headless agent runs read their clock in.
 *
 * Nothing in the app wrote it: every brand started on the 'UTC' default and kept it until an
 * organic chat turn happened to teach it the browser's zone, so an owner who never chatted there
 * saw UTC with no way to change it.
 */
export async function updateBrandTimezoneAction(
  brandId: string,
  timezone: string,
): Promise<BrandSettingResult> {
  if (!isValidTimezone(timezone)) return { ok: false, reason: 'unknown_timezone' };
  // 'UTC' is the column default, which the Backend reads as "never set" and fills from the
  // next chat's browser zone. A deliberate UTC is stored as its alias so it stays chosen.
  return writeBrandSetting(brandId, { timezone: timezone === 'UTC' ? 'Etc/UTC' : timezone });
}

/**
 * Why a brand setting did not save, as a code the form words in the reader's language. A thrown
 * error would not do: production replaces a Server Action's error message with a generic one.
 */
export type BrandSettingFailure =
  | 'not_allowed'
  | 'unknown_timezone'
  | 'invalid_language'
  | 'failed';
export type BrandSettingResult = { ok: true } | { ok: false; reason: BrandSettingFailure };

async function writeBrandSetting(
  brandId: string,
  update: { timezone: string } | { content_language: string | null },
): Promise<BrandSettingResult> {
  if (!brandId) return { ok: false, reason: 'failed' };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .schema('brand_profiles')
    .from('brand_profiles')
    .update(update)
    .eq('id', brandId)
    .select('id')
    .maybeSingle();
  if (error) {
    console.error(`[settings] brand ${brandId} setting write failed`, error);
    return { ok: false, reason: 'failed' };
  }
  // RLS lets only owners and admins update: anyone else matches no row and changed nothing.
  if (!data) return { ok: false, reason: 'not_allowed' };
  revalidatePath('/settings', 'page');
  return { ok: true };
}

export async function createBrandProfileAction(name?: string): Promise<void> {
  const user = await getClaimsIdentity();
  const repo = createBrandProfileRepository();
  const result = await repo.createBrand(name?.trim());

  if (user?.id) {
    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: user.id,
      event: 'brand_profile_created',
      properties: { brand_id: result.brandId, brand_name: name?.trim() ?? null },
    });
    await posthog.shutdown();
  }

  revalidatePath('/', 'layout');
  redirect(`/onboarding?brand=${result.brandId}`);
}

export async function removeMemberAction(
  brandId: string,
  memberId: string,
  email?: string,
): Promise<void> {
  const repo = createBrandProfileRepository();
  await repo.removeMember(brandId, { userId: memberId, email });
}

export async function changeMemberRoleAction(
  brandId: string,
  userId: string,
  role: Exclude<BrandRole, 'owner'>,
): Promise<void> {
  if (!brandId) throw new Error('brandId is required');
  if (!userId) throw new Error('userId is required');

  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const { error } = await supabase.functions.invoke<{ ok: true } | { error: string }>(
    'brand_invite',
    {
      body: { action: 'change_role', brandId, userId, role },
      headers: session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : undefined,
    },
  );

  if (error) {
    const message = await getFunctionsInvokeErrorMessage(error);
    throw new Error(message ?? error.message ?? 'Unable to change role');
  }
}

// Master on/off for the Continuum Pulse email. brand_profiles UPDATE is gated by
// is_brand_admin under RLS, so a direct server-client update is safe here.
export async function updatePulseOptInAction(brandId: string, optIn: boolean): Promise<void> {
  if (!brandId) throw new Error('brandId is required');

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .schema('brand_profiles')
    .from('brand_profiles')
    .update({ email_report_opt_in: optIn, updated_at: new Date().toISOString() } as never)
    .eq('id', brandId);

  if (error) throw new Error(error.message);
  revalidatePath('/settings');
}

// Tag/untag an existing member as a Pulse recipient. permissions is self-only
// under RLS, so this routes through the brand_invite edge function (service-role
// write, owner/admin authz) — same path role changes use.
/**
 * Arm or disarm real Meta Graph writes for this brand.
 *
 * The permission the render-delivery plugin asks Continuum for on every publish
 * (it rides the meta-context response, beside the token it authorises). The
 * plugin holds no copy: turning this off here stops publishing everywhere,
 * within the resolver's short armed-cache window.
 *
 * Authorisation is the database's, not this function's: RLS on
 * brand_profiles UPDATE is `is_brand_admin(id)`, so a member who is not an
 * owner or admin writes nothing and gets an error to show. That is the whole
 * check — a hand-rolled one here would be a second, weaker copy.
 */
export async function updateBrandMetaWritesAllowedAction(
  brandId: string,
  allowed: boolean,
): Promise<void> {
  if (!brandId) throw new Error('brandId is required');

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .schema('brand_profiles')
    .from('brand_profiles')
    .update({ meta_writes_allowed: allowed, updated_at: new Date().toISOString() } as never)
    .eq('id', brandId);

  if (error) throw new Error(error.message);
  revalidatePath('/forge');
}

export async function setPulseRecipientAction(
  brandId: string,
  userId: string,
  receives: boolean,
): Promise<void> {
  if (!brandId) throw new Error('brandId is required');
  if (!userId) throw new Error('userId is required');

  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const { error } = await supabase.functions.invoke<{ ok: true } | { error: string }>(
    'brand_invite',
    {
      body: { action: 'set_report_recipient', brandId, userId, receives },
      headers: session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : undefined,
    },
  );

  if (error) {
    const message = await getFunctionsInvokeErrorMessage(error);
    throw new Error(message ?? error.message ?? 'Unable to update recipient');
  }
  revalidatePath('/settings');
}

// `forceResend` blanks the Resend idempotency key on the edge side, so it must
// only be set when a human explicitly asked to resend. It used to be hardcoded
// true here, which made every double-click of Invite a second real email.
export async function createMagicLinkAction(
  brandId: string,
  email: string,
  role: BrandRole,
  forceResend = false,
): Promise<{
  /** Null when the email already belongs to a member: nothing was created or sent. */
  link: string | null;
  inviteId: string | null;
  emailSent: boolean;
  alreadyMember?: boolean;
  warning?: string;
  info?: string;
  code?: string;
  existingUser?: boolean;
  resent?: boolean;
}> {
  if (!email.trim()) {
    throw new Error('Email is required');
  }

  const supabase = await createSupabaseServerClient();
  // forward user JWT so edge function can authorize owner/admin
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const { data, error } = await supabase.functions.invoke<{
    link: string | null;
    inviteId: string | null;
    emailSent: boolean;
    alreadyMember?: boolean;
    warning?: string;
    info?: string;
    code?: string;
    existingUser?: boolean;
    resent?: boolean;
  }>('brand_invite', {
    body: {
      action: 'create',
      brandId,
      email: email.trim(),
      role,
      forceResend,
    },
    headers: session?.access_token
      ? { Authorization: `Bearer ${session.access_token}` }
      : undefined,
  });

  // The edge function answers 200 for an email that is already a member: the caller's goal holds.
  if (!error && data?.alreadyMember) {
    return { link: null, inviteId: null, emailSent: false, alreadyMember: true };
  }

  if (error || !data?.link) {
    const message = await getFunctionsInvokeErrorMessage(error);
    throw new Error(message ?? error?.message ?? 'Unable to create invite');
  }

  const invitingUserId = session?.user?.id;
  if (invitingUserId) {
    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: invitingUserId,
      event: 'team_member_invited',
      properties: {
        brand_id: brandId,
        invited_email: email.trim(),
        role,
        email_sent: data.emailSent,
        existing_user: data.existingUser ?? false,
      },
    });
    await posthog.shutdown();
  }

  return data;
}

export async function revokeInviteAction(brandId: string, inviteId: string): Promise<void> {
  const repo = createBrandProfileRepository();
  await repo.revokeInvite(brandId, inviteId);
}

export async function deleteBrandProfileAction(
  brandId: string,
): Promise<{ nextBrandId: string | null }> {
  if (!brandId) {
    throw new Error('Brand id is required');
  }
  const user = await getClaimsIdentity();
  const repo = createBrandProfileRepository();
  const nextBrandId = await repo.deleteBrand(brandId);

  // Invalidate the layout-level brand list so the soft-deleted brand drops from
  // the switcher/settings on the server render, not just via client refresh.
  revalidatePath('/', 'layout');

  if (user?.id) {
    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: user.id,
      event: 'brand_profile_deleted',
      properties: { brand_id: brandId },
    });
    await posthog.shutdown();
  }

  return { nextBrandId };
}

export async function updateBrandAdNamingSchemaAction(input: {
  brandId: string;
  platform: 'meta' | 'google' | 'all';
  delimiter: string;
  fields: string[];
}): Promise<void> {
  if (!input.brandId) throw new Error('brandId is required');

  const delimiter = input.delimiter.trim();
  if (!delimiter) throw new Error('A delimiter is required');

  const fields = input.fields.map((field) => field.trim()).filter((field) => field.length > 0);
  if (fields.length === 0) throw new Error('Add at least one naming field');
  if (new Set(fields).size !== fields.length) throw new Error('Naming fields must be unique');

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: readError } = await supabase
    .schema('brand_profiles')
    .from(AD_NAMING_SCHEMAS_TABLE)
    .select('id, delimiter, fields, version')
    .eq('brand_id', input.brandId)
    .eq('platform', input.platform)
    .eq('is_active', true)
    .maybeSingle();

  if (readError) throw new Error(readError.message);

  if (!existing) {
    const { error: insertError } = await supabase
      .schema('brand_profiles')
      .from(AD_NAMING_SCHEMAS_TABLE)
      .insert({
        brand_id: input.brandId,
        platform: input.platform,
        delimiter,
        fields,
        version: 1,
        is_active: true,
      } as never);
    if (insertError) throw new Error(insertError.message);
    revalidatePath('/settings');
    return;
  }

  const row = existing as unknown as {
    id: string;
    delimiter: string;
    fields: unknown;
    version: number;
  };
  const currentFields = Array.isArray(row.fields) ? row.fields.map(String) : [];
  const unchanged =
    row.delimiter === delimiter &&
    currentFields.length === fields.length &&
    currentFields.every((field, index) => field === fields[index]);
  if (unchanged) return;

  const { error: updateError } = await supabase
    .schema('brand_profiles')
    .from(AD_NAMING_SCHEMAS_TABLE)
    .update({ delimiter, fields, version: row.version + 1 } as never)
    .eq('id', row.id);
  if (updateError) throw new Error(updateError.message);

  revalidatePath('/settings');
}

export async function createSignedDocumentUrlAction(storagePath: string): Promise<string> {
  const normalizedStoragePath = normalizeBrandDocumentStoragePath(storagePath);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.storage
    .from('brand-docs')
    .createSignedUrl(normalizedStoragePath, 60, { download: true });

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'Failed to generate signed URL');
  }

  return data.signedUrl;
}

// Inline disposition (no forced download) so the URL renders natively in a browser
// tab or an <img> tag. Used by the document preview card's "Open" action and thumbnails.
export async function createInlineDocumentUrlAction(storagePath: string): Promise<string> {
  const normalizedStoragePath = normalizeBrandDocumentStoragePath(storagePath);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.storage
    .from('brand-docs')
    .createSignedUrl(normalizedStoragePath, 120);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'Failed to generate signed URL');
  }

  return data.signedUrl;
}

export async function regenerateBrandGuidelineAction(
  brandId: string,
  purpose: string = 'general',
): Promise<{ guidelineId?: string; version?: number; skipped?: string }> {
  if (!brandId) throw new Error('brandId required');
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.functions.invoke<{
    guidelineId?: string;
    version?: number;
    skipped?: string;
  }>('generate_brand_guideline', {
    body: { brandId, trigger: 'manual', purpose },
  });
  if (error) {
    const message = await getFunctionsInvokeErrorMessage(error);
    throw new Error(message ?? 'Failed to regenerate brand guideline');
  }
  updateTag(tags.brandGuidelines(brandId));
  revalidatePath('/settings', 'page');
  return data ?? {};
}
