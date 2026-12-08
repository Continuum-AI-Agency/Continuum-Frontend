// Tokened, view-only share links for external stakeholders (no account
// needed). Backed by media.share_links (deny-all RLS — only the server
// resolves tokens); the public route validates token + expiry + revocation
// server-side and mints short-lived signed URLs per request.

import { z } from 'zod';
import { mediaAssetSchema } from './asset';
import { commentAnnotationSchema, commentAttachmentsSchema } from './comments';
import {
  type CustomFieldType,
  customFieldOptionsSchema,
  customFieldTypeSchema,
  customFieldValueSchema,
} from './custom-fields';
import { libraryMasterSchema } from './library-playback';
import {
  SHARE_FEATURED_FIELD_TYPES,
  type ShareLinkScope,
  type ShareVersionMode,
  shareLinkBrandingSchema,
  shareLinkLayoutSchema,
  shareLinkSchema,
  shareLinkScopeSchema,
  shareLinkWatermarkSchema,
  sharePolicySchema,
  shareVersionModeSchema,
} from './share-core';

export * from './share-core';

// Every featurable type is a real custom-field type.
const featurableTypesAreFieldTypes: readonly CustomFieldType[] = SHARE_FEATURED_FIELD_TYPES;
void featurableTypesAreFieldTypes;

export const shareFeaturedFieldSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    type: customFieldTypeSchema,
    options: customFieldOptionsSchema,
  })
  .strict();
export type ShareFeaturedField = z.infer<typeof shareFeaturedFieldSchema>;

const createShareLinkFields = {
  brandId: z.string().min(1),
  scope: shareLinkScopeSchema,
  assetId: z.string().min(1).optional(),
  collectionId: z.string().min(1).optional(),
  assetIds: z.array(z.string().min(1)).min(1).max(250).optional(),
  expiresInDays: z.number().int().min(1).max(365).optional(),
  versionMode: shareVersionModeSchema.default('live'),
  pinnedVersionId: z.string().min(1).nullable().optional(),
  allowComments: z.boolean().default(true),
  allowApproval: z.boolean().default(false),
  allowDownload: z.boolean().default(true),
  showMetadata: z.boolean().default(true),
  showCustomFields: z.boolean().default(false),
  requireIdentity: z.boolean().default(false),
  // 8 for a new passcode; older 4-character ones still unlock (externalReviewerSessionRequestSchema).
  passcode: z.string().min(8).max(128).optional(),
  idempotencyKey: z.string().min(1).max(200).optional(),
} as const;

function validateShareTarget(
  value: {
    scope: ShareLinkScope;
    assetId?: string;
    collectionId?: string;
    assetIds?: string[];
    versionMode: ShareVersionMode;
    pinnedVersionId?: string | null;
  },
  context: z.RefinementCtx,
) {
  if (value.scope === 'asset' && !value.assetId) {
    context.addIssue({ code: 'custom', message: 'assetId is required for asset scope' });
  }
  if (value.scope === 'collection' && !value.collectionId) {
    context.addIssue({ code: 'custom', message: 'collectionId is required for collection scope' });
  }
  if (value.scope === 'selection' && !value.assetIds?.length) {
    context.addIssue({ code: 'custom', message: 'assetIds are required for selection scope' });
  }
  if (value.versionMode === 'pinned' && value.scope === 'asset' && !value.pinnedVersionId) {
    context.addIssue({
      code: 'custom',
      message: 'pinnedVersionId is required for pinned asset links',
    });
  }
}

export const createShareLinkRequestSchema = z
  .object(createShareLinkFields)
  .strict()
  .superRefine(validateShareTarget);
export type CreateShareLinkRequest = z.infer<typeof createShareLinkRequestSchema>;

export const createShareLinkOperationSchema = z
  .object({ action: z.literal('create_share_link'), ...createShareLinkFields })
  .strict()
  .superRefine(validateShareTarget);

export const listShareLinksOperationSchema = z
  .object({
    action: z.literal('list_share_links'),
    brandId: z.string().min(1),
    assetId: z.string().min(1),
  })
  .strict();

export const revokeShareLinkRequestSchema = z
  .object({
    brandId: z.string().min(1),
    shareLinkId: z.string().min(1),
    idempotencyKey: z.string().min(1).max(200).optional(),
  })
  .strict();
export type RevokeShareLinkRequest = z.infer<typeof revokeShareLinkRequestSchema>;
export const revokeShareLinkOperationSchema = z
  .object({
    action: z.literal('revoke_share_link'),
    brandId: z.string().min(1),
    shareLinkId: z.string().min(1),
    idempotencyKey: z.string().min(1).max(200).optional(),
  })
  .strict();

export const listShareLinksResponseSchema = z
  .object({
    links: z.array(shareLinkSchema),
  })
  .strict();
export type ListShareLinksResponse = z.infer<typeof listShareLinksResponseSchema>;

// A comment as an anonymous viewer may see it. Deliberately narrower than
// MediaComment: no createdBy, no resolvedBy, and never an email address — the
// share page is unauthenticated, so identity is a display name or nothing.
// What a guest needs to preview a comment's attachment in place. Signed for the
// share page like the shared assets themselves; only attachments of comments the
// brand chose to share ever get here.
export const publicShareAttachmentPreviewSchema = z
  .object({
    assetId: z.string().min(1),
    kind: z.enum(['image', 'video', 'audio', 'file']),
    name: z.string(),
    mimeType: z.string().nullable(),
    url: z.string().nullable(),
    thumbnailUrl: z.string().nullable(),
  })
  .strict();
export type PublicShareAttachmentPreview = z.infer<typeof publicShareAttachmentPreviewSchema>;

export const publicShareCommentSchema = z
  .object({
    id: z.string().min(1),
    assetId: z.string().min(1),
    versionId: z.string().nullable().optional(),
    parentCommentId: z.string().nullable().optional(),
    body: z.string(),
    annotation: commentAnnotationSchema.nullable().optional(),
    attachments: commentAttachmentsSchema.optional(),
    attachmentPreviews: z.array(publicShareAttachmentPreviewSchema).max(10).optional(),
    authorName: z.string().nullable().optional(),
    createdAt: z.string(),
  })
  .strict();
export type PublicShareComment = z.infer<typeof publicShareCommentSchema>;

export const publicShareAssetSchema = z
  .object({
    asset: mediaAssetSchema,
    versionId: z.string().min(1),
    versionNumber: z.number().int().positive(),
    isHead: z.boolean(),
    // Delivery masters of this version, on a link that downloads plain originals; each one
    // downloads through the share's download route, so it carries no URL here.
    masters: z.array(libraryMasterSchema.omit({ signedUrl: true })).optional(),
  })
  .strict();
export type PublicShareMaster = NonNullable<PublicShareAsset['masters']>[number];
export type PublicShareAsset = z.infer<typeof publicShareAssetSchema>;

// What the anonymous share page renders. Assets carry fresh signed URLs;
// nothing else about the brand is exposed. Comments are open threads only —
// resolved feedback is internal churn.
export const publicSharePayloadSchema = z
  .object({
    scope: shareLinkScopeSchema,
    brandName: z.string().nullable().optional(),
    collectionName: z.string().nullable().optional(),
    assets: z.array(publicShareAssetSchema),
    comments: z.array(publicShareCommentSchema),
    policy: sharePolicySchema,
    layout: shareLinkLayoutSchema.optional(),
    branding: shareLinkBrandingSchema.optional(),
    watermark: shareLinkWatermarkSchema.nullable().optional(),
    featuredFieldId: z.string().uuid().nullable().optional(),
    // Resolved presentation: brand kit defaults under the link's overrides.
    logoUrl: z.string().nullable().optional(),
    featuredField: shareFeaturedFieldSchema.nullable().optional(),
    featuredValues: z.record(z.string(), customFieldValueSchema).optional(),
    viewerIp: z.string().nullable().optional(),
    // The name a viewer gave on an open link (no email), which tags their events.
    viewerName: z.string().nullable().optional(),
    // Protected links: where each shown version's stored preview stands, keyed by version
    // id (library-share asked the Backend to make the missing ones, for that version).
    // Absent = nothing was missing.
    previewStates: z
      .record(z.string(), z.enum(['ready', 'pending', 'failed', 'unsupported', 'not_found']))
      .optional(),
    // Collection shares page instead of truncating; total counts every member.
    pagination: z
      .object({
        page: z.number().int().positive(),
        pageSize: z.number().int().positive(),
        total: z.number().int().nonnegative(),
      })
      .strict()
      .optional(),
    reviewer: z
      .object({
        displayName: z.string(),
        email: z.string().email(),
      })
      .strict()
      .nullable()
      .optional(),
  })
  .strict();
export type PublicSharePayload = z.infer<typeof publicSharePayloadSchema>;

export const externalReviewerSessionRequestSchema = z
  .object({
    token: z.string().min(16).max(128),
    passcode: z.string().min(4).max(128).optional(),
    displayName: z.string().trim().min(1).max(120).optional(),
    email: z.string().trim().email().max(320).optional(),
  })
  .strict();
export type ExternalReviewerSessionRequest = z.infer<typeof externalReviewerSessionRequestSchema>;

export const createExternalReviewerSessionOperationSchema =
  externalReviewerSessionRequestSchema.extend({
    action: z.literal('create_external_reviewer_session'),
  });

export const externalReviewerSessionResponseSchema = z
  .object({
    sessionToken: z.string().min(32),
    expiresAt: z.string(),
    displayName: z.string().nullable(),
    email: z.string().nullable(),
  })
  .strict();
export type ExternalReviewerSessionResponse = z.infer<typeof externalReviewerSessionResponseSchema>;

export const createExternalShareCommentRequestSchema = z
  .object({
    token: z.string().min(16).max(128),
    sessionToken: z.string().min(32).max(256),
    assetId: z.string().min(1),
    versionId: z.string().min(1),
    body: z.string().trim().min(1).max(5000),
    annotation: commentAnnotationSchema.optional(),
    parentCommentId: z.string().min(1).optional(),
    idempotencyKey: z.string().min(1).max(200).optional(),
  })
  .strict();
export type CreateExternalShareCommentRequest = z.infer<
  typeof createExternalShareCommentRequestSchema
>;

export const createExternalShareCommentOperationSchema =
  createExternalShareCommentRequestSchema.extend({
    action: z.literal('create_external_share_comment'),
  });

export const createExternalShareCommentResponseSchema = publicShareCommentSchema;

export const decideExternalShareReviewRequestSchema = z
  .object({
    token: z.string().min(16).max(128),
    sessionToken: z.string().min(32).max(256),
    assetId: z.string().min(1),
    versionId: z.string().min(1),
    decision: z.enum(['approved', 'needs_changes']),
    note: z.string().trim().min(1).max(2000).optional(),
    idempotencyKey: z.string().min(1).max(200).optional(),
  })
  .strict();
export type DecideExternalShareReviewRequest = z.infer<
  typeof decideExternalShareReviewRequestSchema
>;

export const decideExternalShareReviewOperationSchema =
  decideExternalShareReviewRequestSchema.extend({
    action: z.literal('decide_external_share_review'),
  });

export const externalShareReviewDecisionSchema = z
  .object({
    assetId: z.string().min(1),
    versionId: z.string().min(1),
    decision: z.enum(['approved', 'needs_changes']),
    decidedAt: z.string(),
  })
  .strict();
export type ExternalShareReviewDecision = z.infer<typeof externalShareReviewDecisionSchema>;
