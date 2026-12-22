// When each of the brand's accounts was last refreshed from its platform: the asset row's
// updated_at, which every connect and resync rewrites. RLS lets a person read only the assets of
// their own connections, so a teammate's account is simply absent here and the board shows when
// it was linked instead. A failed read is an empty map: the board then shows link dates.
import 'server-only';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { BrandIntegrationSummary } from './brandProfile';

export function accountIdsOf(summary: BrandIntegrationSummary): string[] {
  return [
    ...new Set(
      Object.values(summary).flatMap(
        (bucket) => bucket?.accounts.map((a) => a.integrationAccountId) ?? [],
      ),
    ),
  ];
}

export async function fetchAccountSyncTimes(
  summary: BrandIntegrationSummary,
): Promise<Record<string, string>> {
  const ids = accountIdsOf(summary);
  if (ids.length === 0) return {};
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .schema('brand_profiles')
    .from('integration_accounts_assets')
    .select('id, updated_at')
    .in('id', ids);
  if (error) {
    console.error('[fetchAccountSyncTimes] read failed', error);
    return {};
  }
  return Object.fromEntries((data ?? []).map((row) => [row.id, row.updated_at]));
}
