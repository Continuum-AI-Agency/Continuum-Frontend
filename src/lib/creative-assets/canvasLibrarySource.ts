// What a Library asset is, as the canvas reads it. Every caller reads
// media.canvas_library_context with the CALLER's own client (the browser for a drop and
// the canvas's library context), so RLS decides what is visible — never a service key.
// Which version and file the canvas draws from it is pickCanvasLibrarySource in
// @continuum/contracts, shared with the Backend's Open in Canvas route.

import { type CanvasLibraryContext, canvasLibraryContextSchema } from '@continuum/contracts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { mediaSchema } from '@/lib/media/supabase-media';

export async function readCanvasLibraryContext(
  client: SupabaseClient,
  params: { brandId: string; assetIds: string[]; versionIds?: string[] },
): Promise<CanvasLibraryContext> {
  const { data, error } = await mediaSchema(client).rpc('canvas_library_context', {
    p_brand_id: params.brandId,
    p_asset_ids: params.assetIds,
    p_version_ids: params.versionIds ?? [],
  });
  if (error) throw new Error(`Could not read the Library asset: ${error.message}`);
  return canvasLibraryContextSchema.parse(data);
}
