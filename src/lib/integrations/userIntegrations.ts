import 'server-only';

import { PLATFORM_KEYS, type PlatformKey } from '@/components/onboarding/platforms';
import { assetFallbackLabel } from '@/lib/integrations/assetLabel';
import { mapIntegrationTypeToPlatformKey } from '@/lib/integrations/platform';
import {
  type GoogleIntegrationMetadata,
  needsGoogleAnalyticsReconsent,
} from '@/lib/integrations/providerConnections';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type UserIntegrationAccount = {
  id: string;
  name: string;
  status: string | null;
  externalAccountId: string | null;
  provider: string;
  platformKey: PlatformKey | null;
  /** The asset type, e.g. `linkedin_ad_account`; Settings tabs split on it (integrationTabKey). */
  type: string | null;
  createdAt: string | null;
};

export type UserIntegrationSummary = Record<
  PlatformKey,
  {
    accounts: UserIntegrationAccount[];
  }
>;

export type ProviderReconnectPrompt = {
  provider: 'google';
  title: string;
  description: string;
};

// A Google connection authorized before analytics.readonly joined GOOGLE_SCOPES
// keeps its original grant forever: the GA4 enumeration 403s on every sync and
// the user gets zero Analytics properties with nothing telling them why. Only a
// fresh consent fixes it, so the connect surfaces have to ask for one.
export async function fetchProviderReconnectPrompts(
  userId: string,
  summary: UserIntegrationSummary,
): Promise<ProviderReconnectPrompt[]> {
  const supabase = await createSupabaseServerClient();
  const { data: rows, error } = await supabase
    .schema('brand_profiles')
    .from('user_integrations')
    .select('provider, metadata')
    .eq('user_id', userId)
    .eq('provider', 'google');

  if (error) {
    console.error('[fetchProviderReconnectPrompts] user_integrations query failed', error);
    return [];
  }
  if (!rows || rows.length === 0) return [];

  const syncedGa4PropertyCount = summary.googleAnalytics.accounts.length;
  const needsGoogleReconsent = rows.some((row) =>
    needsGoogleAnalyticsReconsent(
      (row.metadata ?? {}) as GoogleIntegrationMetadata,
      syncedGa4PropertyCount,
    ),
  );

  if (!needsGoogleReconsent) return [];
  return [
    {
      provider: 'google',
      title: 'Reconnect for Analytics',
      description:
        'This Google connection predates Analytics access. Reconnect to grant it and sync your GA4 properties.',
    },
  ];
}

/** Figma is a design source with no ad assets, so the summary never carries it. */
export async function fetchFigmaAccountNames(userId: string): Promise<string[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .schema('brand_profiles')
    .from('user_integrations')
    .select('platform_email, platform_user_id')
    .eq('user_id', userId)
    .eq('provider', 'figma')
    .eq('status', 'active');
  if (error) {
    console.error('[fetchFigmaAccountNames] user_integrations query failed', error);
    return [];
  }
  return (data ?? []).map((row) => row.platform_email ?? row.platform_user_id ?? 'Figma');
}

export function createEmptyUserIntegrationSummary(): UserIntegrationSummary {
  return PLATFORM_KEYS.reduce((acc, key) => {
    acc[key] = { accounts: [] };
    return acc;
  }, {} as UserIntegrationSummary);
}

export async function fetchUserIntegrationSummary(userId: string): Promise<UserIntegrationSummary> {
  const supabase = await createSupabaseServerClient();

  // Primary path: single RPC call (replaces 2 sequential queries)
  const { data: rows, error: rpcError } = await supabase
    .schema('brand_profiles')
    .rpc('get_user_integration_summary', { p_user_id: userId });

  if (!rpcError && rows) {
    const summary = createEmptyUserIntegrationSummary();
    for (const row of rows as Record<string, unknown>[]) {
      const platformKey = row.platform_key as PlatformKey | null;
      if (!platformKey || !PLATFORM_KEYS.includes(platformKey)) continue;

      summary[platformKey].accounts.push({
        id: row.asset_id as string,
        name:
          (row.asset_name as string | null)?.trim() ||
          assetFallbackLabel(
            row.asset_type as string | null,
            row.external_account_id as string | null,
          ),
        status: (row.asset_status as string | null) ?? null,
        externalAccountId: (row.external_account_id as string | null) ?? null,
        provider: row.provider as string,
        platformKey,
        type: (row.asset_type as string | null) ?? null,
        createdAt: (row.created_at as string | null) ?? null,
      });
    }
    return summary;
  }

  // Fallback: existing 2-query approach for graceful rollout
  console.warn(
    '[fetchUserIntegrationSummary] RPC failed, falling back to sequential queries',
    rpcError,
  );

  const { data: integrations, error: integrationsError } = await supabase
    .schema('brand_profiles')
    .from('user_integrations')
    .select('id, provider, status, user_id, platform_email, platform_user_id, created_at')
    .eq('user_id', userId);

  if (integrationsError || !integrations || integrations.length === 0) {
    if (integrationsError) {
      console.error('[fetchUserIntegrationSummary] fallback query failed', integrationsError);
    }
    return createEmptyUserIntegrationSummary();
  }

  const integrationIds = integrations.map((row) => row.id);

  const { data: assets, error: assetsError } = await supabase
    .schema('brand_profiles')
    .from('integration_accounts_assets')
    .select('id, integration_id, type, name, status, external_account_id, created_at, updated_at')
    .in('integration_id', integrationIds);

  if (assetsError) {
    console.error('[fetchUserIntegrationSummary] fallback assets query failed', assetsError);
    return createEmptyUserIntegrationSummary();
  }

  const assetsByIntegrationId = new Map<string, typeof assets>();
  for (const asset of assets ?? []) {
    const current = assetsByIntegrationId.get(asset.integration_id) ?? [];
    current.push(asset);
    assetsByIntegrationId.set(asset.integration_id, current);
  }

  const summary = createEmptyUserIntegrationSummary();

  for (const integration of integrations) {
    const relatedAssets = assetsByIntegrationId.get(integration.id) ?? [];
    for (const asset of relatedAssets) {
      const platformKey = mapIntegrationTypeToPlatformKey(asset.type ?? undefined);
      if (!platformKey) continue;

      summary[platformKey].accounts.push({
        id: asset.id,
        name: asset.name?.trim() || assetFallbackLabel(asset.type, asset.external_account_id),
        status: asset.status ?? integration.status ?? null,
        externalAccountId: asset.external_account_id ?? null,
        provider: integration.provider,
        platformKey,
        type: asset.type ?? null,
        createdAt: asset.created_at ?? integration.created_at ?? null,
      });
    }
  }

  PLATFORM_KEYS.forEach((key) => {
    summary[key].accounts.sort((a, b) => a.name.localeCompare(b.name));
  });

  return summary;
}
