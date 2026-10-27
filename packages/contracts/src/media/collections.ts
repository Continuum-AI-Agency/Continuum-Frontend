import { z } from 'zod';
import {
  collectionAccessSchema,
  collectionViewConfigSchema,
  collectionVisibilitySchema,
  mediaCollectionSchema,
  mediaReviewStatusSchema,
} from './asset';
import { customFieldFilterSchema, customFieldValueSchema } from './custom-fields';
import { libraryBrowseQuerySchema } from './library-browse';

// What a smart collection stores in smart_query and media.asset_matches_smart_query
// evaluates: the browse filters, plus the custom-field filters the browse read model
// does not carry, plus the two viewer-relative system views ('me' = whoever opens it).
export const smartCollectionQuerySchema = libraryBrowseQuerySchema.omit({ cursor: true }).extend({
  fieldFilters: z.array(customFieldFilterSchema).max(20).optional(),
  assignedTo: z.literal('me').optional(),
  reviewAssignedTo: z.literal('me').optional(),
});
export type SmartCollectionQuery = z.infer<typeof smartCollectionQuerySchema>;

const collectionCommandBase = {
  brandId: z.string().uuid(),
  idempotencyKey: z.string().min(1).max(200).optional(),
} as const;

export const createLibraryCollectionOperationSchema = z
  .object({
    action: z.literal('create_library_collection'),
    ...collectionCommandBase,
    name: z.string().trim().min(1).max(120),
    kind: z.enum(['manual', 'smart']).default('manual'),
    parentId: z.string().uuid().nullable().optional(),
    smartQuery: smartCollectionQuerySchema.optional(),
    visibility: collectionVisibilitySchema.optional(),
    viewConfig: collectionViewConfigSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.kind === 'smart' && !value.smartQuery) {
      context.addIssue({ code: 'custom', message: 'smartQuery is required for smart collections' });
    }
    if (value.smartQuery && value.smartQuery.brandId !== value.brandId) {
      context.addIssue({ code: 'custom', message: 'smartQuery brandId must match brandId' });
    }
    if (value.kind === 'smart' && value.parentId) {
      context.addIssue({
        code: 'custom',
        path: ['parentId'],
        message: 'smart collections are root boards',
      });
    }
  });

export const updateLibraryCollectionOperationSchema = z
  .object({
    action: z.literal('update_library_collection'),
    ...collectionCommandBase,
    collectionId: z.string().uuid(),
    name: z.string().trim().min(1).max(120).optional(),
    parentId: z.string().uuid().nullable().optional(),
    smartQuery: smartCollectionQuerySchema.nullable().optional(),
    visibility: collectionVisibilitySchema.optional(),
    viewConfig: collectionViewConfigSchema.optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.name !== undefined ||
      value.smartQuery !== undefined ||
      value.parentId !== undefined ||
      value.visibility !== undefined ||
      value.viewConfig !== undefined,
    {
      message: 'name, smartQuery, parentId, visibility, or viewConfig is required',
    },
  );

export const deleteLibraryCollectionOperationSchema = z
  .object({
    action: z.literal('delete_library_collection'),
    ...collectionCommandBase,
    collectionId: z.string().uuid(),
  })
  .strict();

export const mutateCollectionMembershipOperationSchema = z
  .object({
    action: z.literal('mutate_collection_membership'),
    ...collectionCommandBase,
    collectionId: z.string().uuid(),
    assetIds: z.array(z.string().uuid()).min(1).max(250),
    mode: z.enum(['add', 'remove']),
  })
  .strict();

export const bulkUpdateAssetTagsOperationSchema = z
  .object({
    action: z.literal('bulk_update_asset_tags'),
    ...collectionCommandBase,
    assetIds: z.array(z.string().uuid()).min(1).max(250),
    addTags: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
    removeTags: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
  })
  .strict()
  .refine((value) => value.addTags.length > 0 || value.removeTags.length > 0, {
    message: 'addTags or removeTags is required',
  });

export const bulkTransitionAssetReviewOperationSchema = z
  .object({
    action: z.literal('bulk_transition_asset_review'),
    ...collectionCommandBase,
    assetIds: z.array(z.string().uuid()).min(1).max(250),
    toStatus: mediaReviewStatusSchema,
    note: z.string().trim().max(2000).optional(),
  })
  .strict();

export const bulkSetAssetFieldValueOperationSchema = z
  .object({
    action: z.literal('bulk_set_asset_field_value'),
    ...collectionCommandBase,
    assetIds: z.array(z.string().uuid()).min(1).max(250),
    fieldId: z.string().uuid(),
    value: customFieldValueSchema,
  })
  .strict();

// Deleting a Library asset is a soft delete: it sets media.assets.deleted_at, which every
// read path already filters on. A carousel is named by its cover row alone, and the server
// expands the cover to its slide rows — so the ids sent here are what the user selected,
// and the ids returned are everything that actually went away.
export const bulkDeleteAssetsOperationSchema = z
  .object({
    action: z.literal('bulk_delete_assets'),
    ...collectionCommandBase,
    assetIds: z.array(z.string().uuid()).min(1).max(250),
  })
  .strict();

const managedTagSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((tag) => !tag.startsWith('__'), 'System tags cannot be managed');

export const renameLibraryTagOperationSchema = z
  .object({
    action: z.literal('rename_library_tag'),
    ...collectionCommandBase,
    fromTag: managedTagSchema,
    toTag: managedTagSchema,
  })
  .strict()
  .refine((value) => value.fromTag.toLocaleLowerCase() !== value.toTag.toLocaleLowerCase(), {
    message: 'The new tag must be different',
  });

export const mergeLibraryTagsOperationSchema = z
  .object({
    action: z.literal('merge_library_tags'),
    ...collectionCommandBase,
    sourceTags: z.array(managedTagSchema).min(1).max(50),
    targetTag: managedTagSchema,
  })
  .strict()
  .refine(
    (value) =>
      !value.sourceTags.some(
        (sourceTag) => sourceTag.toLocaleLowerCase() === value.targetTag.toLocaleLowerCase(),
      ),
    { message: 'The target tag cannot also be a source tag' },
  );

export const libraryCollectionCommandResponseSchema = z
  .object({ collection: mediaCollectionSchema })
  .strict();

export const libraryBulkCommandResponseSchema = z
  .object({ updatedAssetIds: z.array(z.string().min(1)) })
  .strict();

export const libraryCollectionDeleteResponseSchema = z
  .object({ collectionId: z.string().min(1) })
  .strict();

export const libraryTagMutationResponseSchema = z
  .object({
    canonicalTag: z.string().min(1),
    mergedTags: z.array(z.string().min(1)).min(1),
    updatedAssetCount: z.number().int().nonnegative(),
  })
  .strict();

// Collection-scoped roles (media.collection_members), independent of the brand role.
export const collectionRoleSchema = z.enum(['manager', 'editor', 'commenter', 'viewer']);
export type CollectionRole = z.infer<typeof collectionRoleSchema>;

export const collectionMemberSchema = z
  .object({
    userId: z.string().uuid(),
    role: collectionRoleSchema,
    addedBy: z.string().uuid().nullable(),
    createdAt: z.string(),
  })
  .strict();
export type CollectionMember = z.infer<typeof collectionMemberSchema>;

// PUT /api/library/collections/members. role null removes; access alone flips the flag.
export const setCollectionMemberRequestSchema = z
  .object({
    collectionId: z.string().uuid(),
    userId: z.string().uuid().optional(),
    role: collectionRoleSchema.nullable().optional(),
    access: collectionAccessSchema.optional(),
  })
  .strict()
  .refine((value) => value.userId !== undefined || value.access !== undefined, {
    message: 'Send a userId or an access value',
  });
export type SetCollectionMemberRequest = z.infer<typeof setCollectionMemberRequestSchema>;

// 422 body of PUT /api/library/collections/members when a request asks for access 'restricted',
// which the database policy currently disables. The route refuses before any write.
export const restrictedCollectionsDisabledResponseSchema = z
  .object({ code: z.literal('restricted_collections_disabled'), error: z.string().min(1) })
  .strict();
export type RestrictedCollectionsDisabledResponse = z.infer<
  typeof restrictedCollectionsDisabledResponseSchema
>;
