import type { AssetPreview, AssetPreviewState, AssetRenditionRole } from '@continuum/contracts';
import { needsConvertedStill } from '@continuum/contracts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { MediaAssetRow } from './schema';
import type { SignablePath } from './signed-urls';
import { mediaSchema } from './supabase-media';

export type AssetRenditionRow = {
  id: string;
  brand_id: string;
  asset_id: string;
  asset_version_id: string;
  role: AssetRenditionRole;
  state: AssetPreviewState;
  bucket: string | null;
  storage_path: string | null;
  mime_type: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  error_code: string | null;
  created_at: string;
  updated_at: string;
};

const RENDITION_SELECT =
  'id, brand_id, asset_id, asset_version_id, role, state, bucket, storage_path, mime_type, width, height, duration_ms, error_code, created_at, updated_at';

// What the Library shows. A video's sampled frames (first/last/frame_N) exist only to feed
// its visual embedding; loading them would sign up to eight unused URLs per video card.
export const DISPLAYED_RENDITION_ROLES: AssetRenditionRole[] = [
  'thumbnail',
  'poster',
  // A 3D model's card image, rendered by the viewer on first open.
  'model_poster',
  'preview_image',
  'preview_video',
];

export async function loadAssetRenditions(
  client: SupabaseClient,
  versionIds: readonly string[],
): Promise<AssetRenditionRow[]> {
  if (versionIds.length === 0) return [];
  const { data, error } = await mediaSchema(client)
    .from('asset_renditions')
    .select(RENDITION_SELECT)
    .in('asset_version_id', [...new Set(versionIds)])
    .in('role', DISPLAYED_RENDITION_ROLES);
  if (error) throw new Error(`Library rendition hydration failed: ${error.message}`);
  return (data ?? []) as unknown as AssetRenditionRow[];
}

export function renditionSignablePaths(rows: readonly AssetRenditionRow[]): SignablePath[] {
  return rows.flatMap((row) =>
    row.state === 'ready' && row.bucket && row.storage_path
      ? [{ bucket: row.bucket, path: row.storage_path, version: row.updated_at }]
      : [],
  );
}

/** The stored still that stands in for a version no browser paints (needsConvertedStill), or null. */
export async function loadConvertedStill(
  client: SupabaseClient,
  versionId: string,
): Promise<{
  bucket: string;
  storagePath: string;
  mimeType: string;
  version: string;
} | null> {
  const still = (await loadAssetRenditions(client, [versionId])).find(
    (row) => row.role === 'preview_image' && row.state === 'ready',
  );
  return still?.bucket && still.storage_path
    ? {
        bucket: still.bucket,
        storagePath: still.storage_path,
        mimeType: still.mime_type ?? 'image/webp',
        version: still.updated_at,
      }
    : null;
}

const CARD_ROLES: AssetRenditionRole[] = ['thumbnail', 'poster', 'model_poster', 'preview_image'];

export function buildAssetPreview(
  asset: Pick<
    MediaAssetRow,
    'kind' | 'head_version_id' | 'storage_path' | 'mime_type' | 'width' | 'height' | 'duration_ms'
  >,
  renditions: readonly AssetRenditionRow[],
  signedUrls: ReadonlyMap<string, string>,
): AssetPreview | null {
  const versionId = asset.head_version_id;
  if (!versionId) return null;
  const exact = renditions.filter((row) => row.asset_version_id === versionId);
  const ready = CARD_ROLES.flatMap((role) => exact.filter((row) => row.role === role)).find(
    (row) => row.state === 'ready',
  );
  if (ready) {
    return {
      assetVersionId: versionId,
      state: 'ready',
      kind: ready.mime_type?.startsWith('video/') ? 'video' : 'image',
      renditionId: ready.id,
      role: ready.role,
      mimeType: ready.mime_type,
      width: ready.width,
      height: ready.height,
      durationMs: ready.duration_ms,
      signedUrl: ready.storage_path ? (signedUrls.get(ready.storage_path) ?? null) : null,
      errorCode: null,
    };
  }
  const explicit = exact[0];
  if (explicit) {
    return {
      assetVersionId: versionId,
      state: explicit.state,
      kind: null,
      renditionId: explicit.id,
      role: explicit.role,
      signedUrl: null,
      errorCode: explicit.error_code,
    };
  }
  // No browser but Safari paints an iPhone HEIC: until its still is stored there is nothing to show.
  if (needsConvertedStill({ fileName: asset.storage_path, mimeType: asset.mime_type })) {
    return { assetVersionId: versionId, state: 'pending', kind: null, signedUrl: null };
  }
  if (asset.kind === 'image' || asset.kind === 'video') {
    return {
      assetVersionId: versionId,
      state: signedUrls.has(asset.storage_path) ? 'ready' : 'failed',
      kind: asset.kind,
      role: null,
      mimeType: asset.mime_type,
      width: asset.width,
      height: asset.height,
      durationMs: asset.duration_ms,
      signedUrl: signedUrls.get(asset.storage_path) ?? null,
    };
  }
  return {
    assetVersionId: versionId,
    state: 'unsupported',
    kind: null,
    signedUrl: null,
    errorCode: 'no_preview_rendition',
  };
}
