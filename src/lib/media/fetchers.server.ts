import 'server-only';

import type { MediaCollection } from '@continuum/contracts';
import { collectionViewConfigSchema, collectionVisibilitySchema } from '@continuum/contracts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { MediaCollectionRow } from './schema';
import { mediaSchema } from './supabase-media';

export async function fetchMediaCollections(brandId: string): Promise<MediaCollection[]> {
  const client = await createSupabaseServerClient();
  await ensureLibrarySystemViews(client, brandId);

  const { data, error } = await mediaSchema(client)
    .from('collections')
    .select('*')
    .eq('brand_id', brandId)
    .order('created_at', { ascending: false })
    .returns<MediaCollectionRow[]>();

  if (error) {
    console.error('[media/fetchers] collections query failed', error);
    return [];
  }

  return (data ?? []).map((row): MediaCollection => {
    const visibility = collectionVisibilitySchema.safeParse(row.visibility);
    const viewConfig = collectionViewConfigSchema.safeParse(row.view_config);
    return {
      id: row.id,
      brandId: row.brand_id,
      name: row.name,
      kind: row.kind,
      smartQuery: row.smart_query,
      coverAssetId: row.cover_asset_id,
      itemCount: 0,
      parentId: row.parent_id ?? null,
      depth: row.depth ?? 0,
      systemKey: row.system_key ?? null,
      visibility: visibility.success ? visibility.data : 'team',
      access: row.access === 'restricted' ? 'restricted' : 'brand',
      viewConfig: viewConfig.success ? viewConfig.data : {},
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

/**
 * Seeds the brand's system views (Needs my review, Assigned to me, Approved, Forge
 * renders) the first time its collections are listed. Idempotent in SQL; a failure
 * only means the views appear on the next listing, so it never fails the read.
 */
export async function ensureLibrarySystemViews(
  client: SupabaseClient,
  brandId: string,
): Promise<void> {
  const { error } = await mediaSchema(client).rpc('ensure_library_system_views', {
    p_brand_id: brandId,
  });
  if (error) console.warn('[media/fetchers] system view seed failed', error.message);
}
