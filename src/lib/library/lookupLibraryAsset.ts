import { type MediaAsset, mediaAssetSchema } from '@continuum/contracts';

/** GET /api/library/assets by id; null when the brand has no such asset, throws when the lookup fails. */
export async function lookupLibraryAsset(
  brandId: string,
  assetId: string,
): Promise<MediaAsset | null> {
  const query = new URLSearchParams({ brandId, assetId, limit: '1' });
  const response = await fetch(`/api/library/assets?${query}`);
  if (!response.ok) throw new Error(`library_lookup_${response.status}`);
  const payload = (await response.json()) as { items?: unknown[] };
  const item = payload.items?.[0];
  return item === undefined ? null : mediaAssetSchema.parse(item);
}

/** lookupLibraryAsset with a failed request read as missing. */
export async function fetchLibraryAsset(
  brandId: string,
  assetId: string,
): Promise<MediaAsset | null> {
  return lookupLibraryAsset(brandId, assetId).catch(() => null);
}
