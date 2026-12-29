import {
  type BrandInviteRecord,
  brandInviteSchema as contractsInviteSchema,
  deriveInviteStatus,
} from '@continuum/contracts';
import { describeSupabaseError } from '@/lib/billing/brandAccess.server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type BrandMemberRow = {
  id: string;
  email: string | null;
  /** As stored. A role this app has no name for still shows, rather than hiding the person. */
  role: string;
  isRecentlyAccepted: boolean;
};

const RECENTLY_ACCEPTED_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The brand's team. Throws when the read fails: an empty team would look like a brand nobody owns. */
export async function fetchBrandMembers(brandId: string): Promise<BrandMemberRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .schema('brand_profiles')
    .from('permissions')
    .select('user_id, role, email, created_at, acknowledged_at')
    .eq('brand_profile_id', brandId);

  if (error) {
    throw new Error(`Could not read the team: ${describeSupabaseError(error)}`, { cause: error });
  }

  const recently = Date.now() - RECENTLY_ACCEPTED_WINDOW_MS;
  return data.map((row) => ({
    id: row.user_id,
    email: row.email,
    role: row.role,
    isRecentlyAccepted: row.acknowledged_at === null && Date.parse(row.created_at) > recently,
  }));
}

/** Every invite for a brand, in every state, with what we know about its delivery. */
export async function fetchBrandInviteLedger(brandId: string): Promise<BrandInviteRecord[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .schema('brand_profiles')
    .from('invites')
    .select(
      'id, email, role, created_at, expires_at, accepted_at, revoked_at, last_emailed_at, last_email_message_id, last_email_error',
    )
    .eq('brand_profile_id', brandId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Could not read the invites: ${describeSupabaseError(error)}`, { cause: error });
  }

  const invites: BrandInviteRecord[] = [];
  for (const row of data) {
    const timestamps = {
      acceptedAt: row.accepted_at,
      revokedAt: row.revoked_at,
      expiresAt: row.expires_at,
    };
    const parsed = contractsInviteSchema.safeParse({
      id: row.id,
      email: row.email,
      role: row.role,
      status: deriveInviteStatus(timestamps),
      createdAt: row.created_at,
      ...timestamps,
      delivery: {
        lastEmailedAt: row.last_emailed_at,
        lastEmailMessageId: row.last_email_message_id,
        lastEmailError: row.last_email_error,
      },
    });

    if (!parsed.success) {
      console.error(`[members] Skipping malformed invite row for brand ${brandId}`, parsed.error);
      continue;
    }

    invites.push(parsed.data);
  }

  return invites;
}
