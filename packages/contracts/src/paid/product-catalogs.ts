// The Product Catalog manager's HTTP contract: /api/paid-media/product-catalogs on the Backend.
//
// The shapes are the ones the web manager already parses (its former Next handlers and
// lib/schemas/productCatalogs + productCatalogLinks), so the Backend answers in exactly the form
// the browser validates. Rows live in paid_media.paid_media_product_catalogs; links are
// paid_media.paid_media_product_ad_activity joined to its product and ad object, the table the
// catalog-sync-meta / reconcile / backfill edge functions write.

import { z } from 'zod';

export const productCatalogVerticalSchema = z.enum([
  'adoptable_pets',
  'commerce',
  'destinations',
  'flights',
  'generic',
  'home_listings',
  'hotels',
  'local_service_businesses',
  'offer_items',
  'offline_commerce',
  'transactable_items',
  'vehicles',
]);
export type ProductCatalogVertical = z.infer<typeof productCatalogVerticalSchema>;

export const productCatalogAdObjectLevelSchema = z.enum(['campaign', 'adset', 'ad']);
export type ProductCatalogAdObjectLevel = z.infer<typeof productCatalogAdObjectLevelSchema>;

export const productCatalogSyncStatusSchema = z.enum(['active', 'stale', 'error', 'draft']);
export type ProductCatalogSyncStatus = z.infer<typeof productCatalogSyncStatusSchema>;

const catalogIdSchema = z
  .string()
  .trim()
  .min(2, 'Catalog id is required')
  .max(64, 'Catalog id must be 64 characters or fewer');
const optionalUrlSchema = z.string().url('Use a valid URL').max(1024).optional().or(z.literal(''));
const optionalTextSchema = z.string().trim().max(4000).optional().or(z.literal(''));
const optionalExternalIdSchema = z.string().trim().max(64).optional().or(z.literal(''));
const requiredExternalIdSchema = (label: string, requiredMessage = `${label} is required`) =>
  z.string().trim().min(1, requiredMessage).max(64, `${label} id must be 64 characters or fewer`);
const optionalCountSchema = z.number().int().min(0).max(10_000_000).optional();
const linkedAdObjectIdSchema = z
  .string()
  .trim()
  .min(1, 'Ad object ids cannot contain empty values')
  .max(128, 'Ad object ids must be 128 characters or fewer');

/** POST body: creates the catalog on Meta (catalog-create-meta), then stores the row. */
export const productCatalogCreateSchema = z.object({
  brandId: z.string().uuid(),
  name: z.string().trim().min(2, 'Catalog name is required').max(120),
  businessId: requiredExternalIdSchema('Meta business'),
  catalogStoreId: requiredExternalIdSchema('Catalog store', 'Catalog store page is required'),
  metaAccountId: requiredExternalIdSchema('Meta account'),
  vertical: productCatalogVerticalSchema.default('commerce'),
  linkedAdObjectLevel: productCatalogAdObjectLevelSchema.default('adset'),
});
export type ProductCatalogCreateInput = z.infer<typeof productCatalogCreateSchema>;

/** PUT body. The brand is the catalog row's own; the caller must have access to it. */
export const productCatalogUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    externalCatalogId: catalogIdSchema.optional(),
    businessId: optionalExternalIdSchema,
    catalogStoreId: optionalExternalIdSchema,
    vertical: productCatalogVerticalSchema.optional(),
    feedUrl: optionalUrlSchema,
    defaultImageUrl: optionalUrlSchema,
    fallbackImageUrl: optionalUrlSchema,
    linkedAdObjectLevel: productCatalogAdObjectLevelSchema.optional(),
    linkedAdObjectIds: z.array(linkedAdObjectIdSchema).max(100).optional(),
    dataFeedEnabled: z.boolean().optional(),
    productTaggingEnabled: z.boolean().optional(),
    syncStatus: productCatalogSyncStatusSchema.optional(),
    productCount: optionalCountSchema,
    feedCount: optionalCountSchema,
    productSetCount: optionalCountSchema,
    lastSyncedAt: z.string().datetime({ offset: true }).optional().nullable(),
    notes: optionalTextSchema,
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided.',
  });
export type ProductCatalogUpdateInput = z.infer<typeof productCatalogUpdateSchema>;

export const productCatalogRecordSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  name: z.string(),
  externalCatalogId: z.string().nullable(),
  businessId: z.string().nullish(),
  catalogStoreId: z.string().nullish(),
  vertical: productCatalogVerticalSchema,
  feedUrl: z.string().nullish(),
  defaultImageUrl: z.string().nullish(),
  fallbackImageUrl: z.string().nullish(),
  linkedAdObjectLevel: productCatalogAdObjectLevelSchema,
  linkedAdObjectIds: z.array(z.string()).optional().default([]),
  dataFeedEnabled: z.boolean().optional().default(true),
  productTaggingEnabled: z.boolean().optional().default(false),
  syncStatus: productCatalogSyncStatusSchema,
  productCount: z.number().int().min(0).optional().default(0),
  feedCount: z.number().int().min(0).optional().default(0),
  productSetCount: z.number().int().min(0).optional().default(0),
  lastSyncedAt: z.string().datetime({ offset: true }).nullish(),
  notes: z.string().nullish(),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
});
export type ProductCatalogRecord = z.infer<typeof productCatalogRecordSchema>;

export const productCatalogListResponseSchema = z.object({
  catalogs: z.array(productCatalogRecordSchema),
});
export const productCatalogSingleResponseSchema = z.object({
  catalog: productCatalogRecordSchema,
});

// The three job routes forward their body plus the path's catalogId to an edge function and
// answer with that function's status and body unchanged.

/** POST /:catalogId/sync → catalog-sync-meta. */
export const productCatalogSyncRequestSchema = z.object({
  brandId: z.string().uuid(),
  adAccountId: z.string().min(1),
  pageSize: z.number().int().min(1).max(200).optional(),
  maxPages: z.number().int().min(1).max(20).optional(),
  maxActivityRows: z.number().int().min(1).max(50_000).optional(),
  source: z.string().trim().min(1).max(64).optional(),
});
export type ProductCatalogSyncRequest = z.infer<typeof productCatalogSyncRequestSchema>;

/** POST /:catalogId/reconcile → catalog-reconcile-activity. */
export const productCatalogReconcileRequestSchema = z.object({
  brandId: z.string().uuid(),
  staleAfterHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 90)
    .optional(),
  dryRun: z.boolean().optional(),
});
export type ProductCatalogReconcileRequest = z.infer<typeof productCatalogReconcileRequestSchema>;

/** POST /:catalogId/backfill → catalog-backfill-history. */
export const productCatalogBackfillRequestSchema = z.object({
  brandId: z.string().uuid(),
  since: z.string().datetime({ offset: true }).optional(),
  until: z.string().datetime({ offset: true }).optional(),
  limitRows: z.number().int().min(1).max(10_000).optional(),
  dryRun: z.boolean().optional(),
});
export type ProductCatalogBackfillRequest = z.infer<typeof productCatalogBackfillRequestSchema>;

// ── Links: product ↔ ad object activity inside one catalog ──────────────────

export const paidMediaPlatformSchema = z.enum(['meta']);
export const paidMediaObjectTypeSchema = z.enum(['campaign', 'adset', 'ad']);
export const catalogProductAvailabilitySchema = z.enum([
  'in_stock',
  'out_of_stock',
  'preorder',
  'unknown',
]);

export const catalogProductRecordSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  catalogId: z.string().uuid(),
  externalProductId: z.string().min(1),
  title: z.string().nullable(),
  availability: catalogProductAvailabilitySchema,
  imageUrl: z.string().nullable(),
  productUrl: z.string().nullable(),
  currency: z.string().nullable(),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
});
export type CatalogProductRecord = z.infer<typeof catalogProductRecordSchema>;

export const paidMediaAdObjectRecordSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  platform: paidMediaPlatformSchema,
  objectType: paidMediaObjectTypeSchema,
  externalObjectId: z.string().min(1),
  name: z.string().nullable(),
  status: z.string().nullable(),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
});
export type PaidMediaAdObjectRecord = z.infer<typeof paidMediaAdObjectRecordSchema>;

export const productAdActivityRecordSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  catalogId: z.string().uuid(),
  productId: z.string().uuid(),
  adObjectId: z.string().uuid(),
  isActive: z.boolean(),
  firstSeenAt: z.string().datetime({ offset: true }),
  lastSeenAt: z.string().datetime({ offset: true }),
  activeFrom: z.string().datetime({ offset: true }).nullable(),
  activeTo: z.string().datetime({ offset: true }).nullable(),
  source: z.string(),
  syncJobId: z.string().uuid().nullable(),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
});
export type ProductAdActivityRecord = z.infer<typeof productAdActivityRecordSchema>;

export const productCatalogLinkRecordSchema = z.object({
  activity: productAdActivityRecordSchema,
  product: catalogProductRecordSchema,
  adObject: paidMediaAdObjectRecordSchema,
});
export type ProductCatalogLinkRecord = z.infer<typeof productCatalogLinkRecordSchema>;

const optionalNullableStringSchema = z.string().trim().optional().or(z.literal(''));

/** POST /:catalogId/links body. */
export const upsertProductCatalogLinkSchema = z.object({
  brandId: z.string().uuid(),
  product: z.object({
    externalProductId: z.string().trim().min(1).max(150),
    title: optionalNullableStringSchema,
    availability: catalogProductAvailabilitySchema.default('unknown'),
    imageUrl: z.string().url().optional().or(z.literal('')),
    productUrl: z.string().url().optional().or(z.literal('')),
    currency: z.string().trim().length(3).optional().or(z.literal('')),
  }),
  adObject: z.object({
    platform: paidMediaPlatformSchema.default('meta'),
    objectType: paidMediaObjectTypeSchema,
    externalObjectId: z.string().trim().min(1).max(120),
    name: optionalNullableStringSchema,
    status: optionalNullableStringSchema,
  }),
  activity: z.object({
    isActive: z.boolean().default(true),
    seenAt: z.string().datetime({ offset: true }).optional(),
    activeFrom: z.string().datetime({ offset: true }).optional().nullable(),
    activeTo: z.string().datetime({ offset: true }).optional().nullable(),
    source: z.string().trim().min(1).max(64).default('sync'),
    syncJobId: z.string().uuid().optional().nullable(),
  }),
});
export type UpsertProductCatalogLinkInput = z.infer<typeof upsertProductCatalogLinkSchema>;

/** PATCH /:catalogId/links body: renames one product. */
export const renameCatalogProductSchema = z.object({
  brandId: z.string().uuid(),
  externalProductId: z.string().trim().min(1).max(150),
  title: optionalNullableStringSchema,
});
export type RenameCatalogProductInput = z.infer<typeof renameCatalogProductSchema>;

/** DELETE /:catalogId/links body: removes one product and its activity rows. */
export const removeCatalogProductSchema = z.object({
  brandId: z.string().uuid(),
  externalProductId: z.string().trim().min(1).max(150),
});
export type RemoveCatalogProductInput = z.infer<typeof removeCatalogProductSchema>;

export const productCatalogLinksListResponseSchema = z.object({
  links: z.array(productCatalogLinkRecordSchema),
});
export const productCatalogLinkSingleResponseSchema = z.object({
  link: productCatalogLinkRecordSchema,
});
