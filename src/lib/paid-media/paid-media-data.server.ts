import 'server-only';

import type { AssignedAdAccount } from '@/lib/paid-media/accountId';
import type { CampaignIndexRecord } from '@/lib/paid-media/campaign-indexes';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Ad accounts ASSIGNED to this brand — plugin_mcp.list_brand_ad_accounts, the
 * exact set the optimizer's brand-access gate admits, run under the caller's own
 * identity. Retains platform so Meta-only surfaces cannot select Google accounts.
 * Empty on failure: the page then seeds no account and the picker auto-selects one.
 */
export async function fetchAssignedAdAccounts(brandId: string): Promise<AssignedAdAccount[]> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session?.access_token) return [];

    const { data, error } = await supabase
      .schema('plugin_mcp')
      .rpc('list_brand_ad_accounts', { p_brand_id: brandId });
    if (error) return [];

    return (Array.isArray(data) ? data : [])
      .map((row) => row as { account_id?: unknown; platform?: unknown })
      .filter(
        (row): row is { account_id: string; platform: string } =>
          typeof row.account_id === 'string' &&
          row.account_id.length > 0 &&
          typeof row.platform === 'string',
      )
      .map((row) => ({ accountId: row.account_id, platform: row.platform }));
  } catch {
    return [];
  }
}

const CAMPAIGN_INDEX_TABLE = 'paid_media_campaign_indexes' as never;

type CampaignIndexRow = {
  id: string;
  brand_id: string;
  meta_account_id: string;
  name: string;
  campaign_ids: string[];
  created_at: string;
  updated_at: string;
};

function normalizeCampaignIndexRow(input: unknown): CampaignIndexRecord | null {
  if (!input || typeof input !== 'object') return null;
  const row = input as Record<string, unknown>;

  if (
    typeof row.id !== 'string' ||
    typeof row.brand_id !== 'string' ||
    typeof row.meta_account_id !== 'string' ||
    typeof row.name !== 'string' ||
    !Array.isArray(row.campaign_ids) ||
    typeof row.created_at !== 'string' ||
    typeof row.updated_at !== 'string'
  ) {
    return null;
  }

  return {
    id: row.id,
    brandId: row.brand_id,
    metaAccountId: row.meta_account_id,
    name: row.name,
    campaignIds: row.campaign_ids.filter((v): v is string => typeof v === 'string'),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Fetch campaign indexes for a brand + ad account, server-side. */
export async function fetchCampaignIndexes(
  brandId: string,
  metaAccountId: string,
): Promise<CampaignIndexRecord[]> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session?.access_token) return [];

    const { data, error } = await supabase
      .schema('brand_profiles')
      .from(CAMPAIGN_INDEX_TABLE)
      .select('id, brand_id, meta_account_id, name, campaign_ids, created_at, updated_at')
      .eq('brand_id', brandId)
      .eq('meta_account_id', metaAccountId)
      .order('name', { ascending: true });

    if (error) return [];

    return (Array.isArray(data) ? data : [])
      .map((row) => normalizeCampaignIndexRow(row as CampaignIndexRow))
      .filter((v): v is CampaignIndexRecord => v !== null);
  } catch {
    return [];
  }
}
