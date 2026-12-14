// The Library's media.assets row and its column projection live in contracts, shared with the
// Backend's Library routes; the collection and match rows below are read only here.
export type {
  LibraryAssetRow as MediaAssetRow,
  LibraryAssetTechnicalRow as MediaAssetTechnicalRow,
} from '@continuum/contracts';
export { LIBRARY_ASSET_SELECT as MEDIA_ASSET_SELECT } from '@continuum/contracts';

export type MediaCollectionRow = {
  id: string;
  brand_id: string;
  name: string;
  kind: 'manual' | 'smart';
  smart_query: Record<string, unknown> | null;
  cover_asset_id: string | null;
  parent_id?: string | null;
  depth?: number;
  system_key?: string | null;
  visibility?: string;
  access?: string;
  view_config?: unknown;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
