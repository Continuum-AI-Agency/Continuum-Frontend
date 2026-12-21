import { z } from 'zod';

export const creativeOperationErrorCodeSchema = z.enum([
  'unauthenticated',
  'brand_forbidden',
  // A brand member whose role (viewer) may not run this action.
  'insufficient_role',
  'asset_not_found',
  'version_not_found',
  'version_conflict',
  // The asset's review status moved under the caller (a concurrent approve/request).
  'review_status_conflict',
  'unsupported_file',
  'file_too_large',
  'share_forbidden',
  // A public share link refusing a passcode after too many wrong tries (429).
  'share_passcode_locked',
  'entitlement_required',
  'provider_unavailable',
  'rate_limited',
  'invalid_configuration',
  'invalid_request',
  // An AI fill named a field with no prompt, or a people field (which no model may fill).
  'field_not_fillable',
  // An AI fill asked for more model calls than the brand has left today.
  'fill_budget_exhausted',
  'operation_failed',
]);
export type CreativeOperationErrorCode = z.infer<typeof creativeOperationErrorCodeSchema>;

export const creativeOperationErrorSchema = z
  .object({
    ok: z.literal(false),
    code: creativeOperationErrorCodeSchema,
    message: z.string().min(1),
    retryable: z.boolean(),
    operationId: z.string().min(1).optional(),
  })
  .strict();
export type CreativeOperationError = z.infer<typeof creativeOperationErrorSchema>;

export const idempotentCommandSchema = z.object({
  idempotencyKey: z.string().min(1).max(200),
});

export const assetIntegrityStateSchema = z.enum(['verified', 'skipped_large_file', 'unknown']);
export type AssetIntegrityState = z.infer<typeof assetIntegrityStateSchema>;

// One atomic registration command for server-generated and register-in-place
// creatives. The bytes already exist; Creative Operations mints the asset head
// and every exact-version source edge in one transaction.
export const registerGeneratedAssetOperationSchema = z
  .object({
    action: z.literal('register_generated_asset'),
    brandId: z.string().uuid(),
    kind: z.enum(['image', 'video', 'file', 'audio']),
    bucket: z.string().min(1).max(100),
    storagePath: z.string().min(1).max(1024),
    fileName: z.string().min(1).max(255),
    mimeType: z.string().regex(/^[\w.+-]+\/[\w.+-]+$/),
    width: z.number().int().positive().nullable().optional(),
    height: z.number().int().positive().nullable().optional(),
    durationMs: z.number().int().nonnegative().nullable().optional(),
    sizeBytes: z.number().int().nonnegative().nullable().optional(),
    source: z.enum([
      'upload',
      'ai_generated',
      'backfill',
      'canvas',
      'inspiration',
      'hyperframe',
      'chat_upload',
      'clip',
      'reel',
      'meta_ad',
      'figma',
      'goal_artifact',
      'forge',
    ]),
    operation: z.string().regex(/^[a-z][a-z0-9_]{0,79}$/),
    originRef: z.record(z.string(), z.unknown()).default({}),
    sourceAssetIds: z.array(z.string().uuid()).max(50).default([]),
    checksum: z.string().min(1).nullable().optional(),
    tags: z.array(z.string().min(1).max(100)).max(100).default([]),
    title: z.string().max(500).nullable().optional(),
    description: z.string().max(10_000).nullable().optional(),
    integrityState: assetIntegrityStateSchema.default('unknown'),
    idempotencyKey: z.string().min(1).max(200),
  })
  .strict()
  .superRefine(({ kind, mimeType, source }, ctx) => {
    // MCP registers uploaded documents in place; generated `file` remains legacy audio.
    if (kind === 'file' && source === 'upload' && !/^(image|video)\//.test(mimeType)) return;
    const expected = kind === 'file' ? 'audio/' : `${kind}/`;
    if (!mimeType.startsWith(expected)) {
      ctx.addIssue({ code: 'custom', path: ['mimeType'], message: `expected ${expected} media` });
    }
  });
export type RegisterGeneratedAssetOperation = z.infer<typeof registerGeneratedAssetOperationSchema>;

export const registerGeneratedAssetResponseSchema = z
  .object({
    assetId: z.string().uuid(),
    versionId: z.string().uuid(),
    lineageCount: z.number().int().nonnegative(),
    status: z.enum(['created', 'exists']),
  })
  .strict();
export type RegisterGeneratedAssetResponse = z.infer<typeof registerGeneratedAssetResponseSchema>;
