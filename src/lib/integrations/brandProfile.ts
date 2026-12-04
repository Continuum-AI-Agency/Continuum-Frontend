// INVARIANT: this module returns only accounts tied to the brand via
// `brand_profile_integration_accounts` (BPIA) and joined to an active
// `brand_integration_grants` row. It MUST NOT surface a user's full set of
// connected assets. Personal-asset reads live in `userIntegrations.ts`.
import 'server-only';

import { cache } from 'react';
import { PLATFORM_KEYS, type PlatformKey } from '@/components/onboarding/platforms';
import { getClaimsIdentity } from '@/lib/auth/claims';
import { appCacheKeys } from '@/lib/cache/keys';
import { cachedRead } from '@/lib/cache/redis.server';
import { brandMetaPublishIssue, type MetaPublishIssue } from '@/lib/integrations/metaPublishScopes';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type BrandIntegrationAccountSummary = {
  assignmentId: string;
  integrationAccountId: string;
  name: string;
  alias: string | null;
  externalAccountId: string | null;
  status: string | null;
  linkedAt: string | null;
  providerIntegrationId: string;
  type: string | null;
  settings: Record<string, unknown> | null;
  ownerUserId: string | null;
};

export type BrandIntegrationSummary = Record<
  PlatformKey,
  {
    accounts: BrandIntegrationAccountSummary[];
  }
> & {
  /** TikTok Marketing API advertisers. Kept apart from PLATFORM_KEYS, which drives the
   *  onboarding and organic pickers, where an advertiser has nothing to publish to. Absent when
   *  the brand has none. */
  tiktokAds?: { accounts: BrandIntegrationAccountSummary[] };
};

/** Paid-only platform keys the summary RPC resolves that no picker lists. */
const PAID_ONLY_KEY = 'tiktokAds';

function createEmptySummary(): BrandIntegrationSummary {
  return PLATFORM_KEYS.reduce((acc, key) => {
    acc[key] = { accounts: [] };
    return acc;
  }, {} as BrandIntegrationSummary);
}

async function loadBrandIntegrationSummaryFromDb(
  brandProfileId: string,
): Promise<BrandIntegrationSummary> {
  const supabase = await createSupabaseServerClient();

  const { data: rows, error: rpcError } = await supabase
    .schema('brand_profiles')
    .rpc('get_brand_integration_summary', {
      p_brand_profile_id: brandProfileId,
    });

  // Throw on a real RPC error so the cache wrapper never persists a degraded
  // (empty) result for the full TTL. A no-error/empty result is a valid empty
  // summary and is safe to cache.
  if (rpcError) {
    throw new Error(`get_brand_integration_summary failed: ${rpcError.message}`);
  }

  const summary = createEmptySummary();
  for (const row of (rows ?? []) as Record<string, unknown>[]) {
    const platformKey = row.platform_key as PlatformKey | typeof PAID_ONLY_KEY | null;
    if (!platformKey) continue;
    const bucket =
      platformKey === PAID_ONLY_KEY
        ? (summary.tiktokAds ??= { accounts: [] })
        : PLATFORM_KEYS.includes(platformKey)
          ? summary[platformKey]
          : null;
    if (!bucket) continue;

    bucket.accounts.push({
      assignmentId: row.assignment_id as string,
      integrationAccountId: row.integration_account_id as string,
      alias: (row.alias as string | null) ?? null,
      name: (row.account_name as string) ?? 'Account',
      externalAccountId: (row.external_account_id as string | null) ?? null,
      status: (row.account_status as string | null) ?? null,
      linkedAt: (row.linked_at as string | null) ?? null,
      providerIntegrationId: row.provider_integration_id as string,
      type: (row.account_type as string | null) ?? null,
      settings: (row.settings as Record<string, unknown> | null) ?? null,
      ownerUserId: (row.owner_user_id as string | null) ?? null,
    });
  }
  return summary;
}

// Two-tier cache: React cache() dedups within one request; cachedRead adds a
// cross-request Upstash tier keyed per (brand, user) so repeated navigations
// across dashboard/organic/settings reuse one RPC instead of re-querying. The
// per-user key means a member only ever gets their own RLS-scoped view — the
// route handler authenticates the user but does NOT re-check brand access, so a
// brand-keyed cache would leak. Invalidated by the integration server actions
// (revalidateBrandIntegrationConsumers → invalidateBrandIntegrationsCache), with
// the 1h TTL as the backstop.
export const fetchBrandIntegrationSummary = cache(
  async (brandProfileId: string): Promise<BrandIntegrationSummary> => {
    const identity = await getClaimsIdentity();
    try {
      if (!identity) {
        return await loadBrandIntegrationSummaryFromDb(brandProfileId);
      }
      return await cachedRead({
        key: appCacheKeys.brandIntegrations(brandProfileId, identity.id),
        load: () => loadBrandIntegrationSummaryFromDb(brandProfileId),
      });
    } catch (error) {
      console.error('[fetchBrandIntegrationSummary] failed', error);
      return createEmptySummary();
    }
  },
);

/**
 * Whether the brand's Instagram can publish, judged from the connection metadata the Backend
 * records on connect. The connections behind the brand's links can belong to teammates, whose
 * `user_integrations` rows RLS hides from the viewer, so this reads only the ids the RLS-scoped
 * summary already returned, with the service role, and hands back no more than the issue. A failed
 * read is unverified, never cleared.
 */
export async function fetchBrandMetaPublishIssue(
  summary: BrandIntegrationSummary,
): Promise<MetaPublishIssue | null> {
  const links = summary.instagram?.accounts ?? [];
  const ids = [...new Set(links.map((link) => link.providerIntegrationId))];
  if (ids.length === 0) return null;
  try {
    const { data, error } = await createSupabaseAdminClient()
      .schema('brand_profiles')
      .from('user_integrations')
      .select('id, metadata')
      .in('id', ids);
    if (error) throw error;
    return brandMetaPublishIssue(links, new Map((data ?? []).map((row) => [row.id, row.metadata])));
  } catch (error) {
    console.error('[fetchBrandMetaPublishIssue] failed', error);
    return { unverified: true };
  }
}
