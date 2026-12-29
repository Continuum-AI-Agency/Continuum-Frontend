'use server';

import type { BrandInviteCreateResponse, BrandInviteRole } from '@continuum/contracts';
import { refresh, revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { getClaimsIdentity } from '@/lib/auth/claims';
import { isValidTimezone } from '@/lib/automations/schedule';
import { AD_NAMING_SCHEMAS_TABLE } from '@/lib/brands/adNaming';
import { isContentLanguage } from '@/lib/brands/contentLanguages';
import { normalizeBrandDocumentStoragePath } from '@/lib/brands/document-download';
import { tags } from '@/lib/cache/tags';
import { callBrandInvite } from '@/lib/invites/brandInvite.server';
import type { BrandRole } from '@/lib/onboarding/state';
import { captureServerEvent } from '@/lib/posthog-server';
import { createBrandProfileRepository } from '@/lib/repositories/brandProfile';
import { getFunctionsInvokeErrorMessage } from '@/lib/supabase/functions-errors';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function switchActiveBrandAction(brandId: string): Promise<void> {
  const repo = createBrandProfileRepository();
  await repo.switchActiveBrand(brandId);
  // The page for the new brand comes back in this same response. Nothing cached on the server
  // depends on which brand one person has open, so nothing there is dropped.
  refresh();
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
  revalidatePath('/settings', 'layout');
  return { ok: true };
}

export async function createBrandProfileAction(name?: string): Promise<void> {
  const user = await getClaimsIdentity();
  const repo = createBrandProfileRepository();
  const result = await repo.createBrand(name?.trim());

  if (user?.id) {
    captureServerEvent({
      distinctId: user.id,
      event: 'brand_profile_created',
      properties: { brand_id: result.brandId, brand_name: name?.trim() ?? null },
    });
  }

  refresh();
  redirect(`/onboarding?brand=${result.brandId}`);
}

export async function removeMemberAction(
  brandId: string,
  memberId: string,
  email?: string,
): Promise<void> {
  await callBrandInvite({ action: 'remove_member', brandId, userId: memberId, email });
  refresh();
}

export async function changeMemberRoleAction(
  brandId: string,
  userId: string,
  role: Exclude<BrandRole, 'owner'>,
): Promise<void> {
  if (!brandId) throw new Error('brandId is required');
  if (!userId) throw new Error('userId is required');
  await callBrandInvite({ action: 'change_role', brandId, userId, role });
  refresh();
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
  revalidatePath('/settings', 'layout');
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
  await callBrandInvite({ action: 'set_report_recipient', brandId, userId, receives });
  revalidatePath('/settings', 'layout');
}

/** Invites somebody, or sends their invite again. `forceResend` only marks it as a resend. */
export async function createMagicLinkAction(
  brandId: string,
  email: string,
  role: BrandInviteRole,
  forceResend = false,
): Promise<BrandInviteCreateResponse> {
  const invited = email.trim();
  if (!invited) {
    throw new Error('Email is required');
  }

  const result = await callBrandInvite<BrandInviteCreateResponse | { alreadyMember: true }>({
    action: 'create',
    brandId,
    email: invited,
    role,
    forceResend,
  });
  if ('alreadyMember' in result) {
    throw new Error('This person is already on the team.');
  }

  const user = await getClaimsIdentity();
  if (user) {
    captureServerEvent({
      distinctId: user.id,
      event: 'team_member_invited',
      properties: {
        brand_id: brandId,
        invited_email: invited,
        role,
        email_sent: result.emailSent,
        existing_user: result.existingUser ?? false,
      },
    });
  }
  return result;
}

export async function revokeInviteAction(brandId: string, inviteId: string): Promise<void> {
  await callBrandInvite({ action: 'revoke_invite', brandId, inviteId });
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

  // The switcher and settings re-render without the deleted brand.
  refresh();

  if (user?.id) {
    captureServerEvent({
      distinctId: user.id,
      event: 'brand_profile_deleted',
      properties: { brand_id: brandId },
    });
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
    revalidatePath('/settings', 'layout');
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

  revalidatePath('/settings', 'layout');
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
  revalidatePath('/settings', 'layout');
  return data ?? {};
}
