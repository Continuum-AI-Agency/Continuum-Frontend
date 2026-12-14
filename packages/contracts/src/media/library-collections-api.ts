import { z } from 'zod';
import {
  collectionAccessSchema,
  collectionViewConfigSchema,
  collectionVisibilitySchema,
  type MediaCollection,
  type MediaCollectionKind,
  mediaCollectionSchema,
} from './asset';
import { collectionMemberSchema, collectionRoleSchema } from './collections';

// The Library's collection routes (LIBRARY_API.collections, collectionItems,
// collectionMembers). Writes relay the Library dispatcher's answer: `{ collection }` is
// libraryCollectionCommandResponseSchema.

/** GET collections?brandId: every collection the caller may see, newest first. */
export const libraryCollectionsResponseSchema = z
  .object({ collections: z.array(mediaCollectionSchema) })
  .strict();
export type LibraryCollectionsResponse = z.infer<typeof libraryCollectionsResponseSchema>;

/** POST collections: a new manual collection. */
export const createLibraryCollectionRequestSchema = z.object({
  brandId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
});
export type CreateLibraryCollectionRequest = z.infer<typeof createLibraryCollectionRequestSchema>;

/** POST (add) and DELETE (remove) collectionItems: one asset in or out of one collection. */
export const libraryCollectionItemRequestSchema = z.object({
  brandId: z.string().uuid(),
  collectionId: z.string().uuid(),
  assetId: z.string().uuid(),
});
export type LibraryCollectionItemRequest = z.infer<typeof libraryCollectionItemRequestSchema>;

/** A collection write that answers nothing but that it landed. */
export const libraryCollectionWriteResponseSchema = z.object({ ok: z.literal(true) }).strict();

/** GET collectionMembers?collectionId: the member list and the caller's own role on it. */
export const collectionMembersResponseSchema = z
  .object({
    access: collectionAccessSchema,
    myRole: collectionRoleSchema.nullable(),
    members: z.array(collectionMemberSchema),
  })
  .strict();
export type CollectionMembersResponse = z.infer<typeof collectionMembersResponseSchema>;

/** A media.collections row as PostgREST returns it. */
export type MediaCollectionRow = {
  id: string;
  brand_id: string;
  name: string;
  kind: MediaCollectionKind;
  smart_query: Record<string, unknown> | null;
  cover_asset_id: string | null;
  parent_id?: string | null;
  depth?: number | null;
  system_key?: string | null;
  visibility?: unknown;
  access?: unknown;
  view_config?: unknown;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// visibility, access and view_config are cast out of the DB, never parsed by it, so a value
// the contract does not know falls back to the default rather than failing the list.
export function mediaCollectionFromRow(row: MediaCollectionRow): MediaCollection {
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
}
