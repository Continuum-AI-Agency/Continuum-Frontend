import { z } from 'zod';
import { ADMIN_CREDIT_GRANT_MAX_USD, brandEntitlementsSchema } from '../billing';

export const adminCreditAdjustmentRequestSchema = z
  .object({
    brand_id: z.string().uuid(),
    operation_id: z.string().uuid(),
    delta_credits: z
      .number()
      .int()
      .min(-ADMIN_CREDIT_GRANT_MAX_USD * 100)
      .max(ADMIN_CREDIT_GRANT_MAX_USD * 100)
      .refine((value) => value !== 0),
    expected_balance_usd: z.number().finite().nonnegative(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export type AdminCreditAdjustmentRequest = z.infer<typeof adminCreditAdjustmentRequestSchema>;

export const adminCreditAdjustmentReceiptSchema = z
  .object({
    operation_id: z.string().uuid(),
    brand_id: z.string().uuid(),
    delta_credits: z.number().int(),
    before_balance_usd: z.number(),
    after_balance_usd: z.number().nonnegative(),
    replayed: z.boolean(),
  })
  .strict();

export const adminUsageCursorSchema = z
  .object({
    created_at: z.string().datetime({ offset: true }),
    id: z.string().regex(/^[1-9]\d*$/),
  })
  .strict();

export const adminUsageSummaryRowSchema = z.object({
  tool: z.string().nullable(),
  status: z.string(),
  transport: z.string(),
  event_count: z.coerce.number().int().nonnegative(),
  p50_duration_ms: z.number().nullable(),
  p95_duration_ms: z.number().nullable(),
  newest_at: z.string().nullable(),
});

export const adminUsageEventSchema = z.object({
  id: z.coerce.string().regex(/^[1-9]\d*$/),
  created_at: z.string(),
  tool: z.string().nullable(),
  action: z.string().nullable(),
  status: z.string(),
  result_status: z.string().nullable(),
  duration_ms: z.number().nullable(),
  error_code: z.string().nullable(),
  user_id: z.string().nullable(),
  brand_id: z.string().nullable(),
  client_profile: z.string().nullable(),
  transport: z.string(),
});

export const adminBrandDiagnosticSchema = z.object({
  status: z.enum(['ok', 'partial']),
  observed_at: z.string(),
  brand: z.object({
    id: z.string().uuid(),
    brand_name: z.string(),
    active: z.boolean(),
    completed_at: z.string().nullable(),
    content_language: z.string().nullable(),
    logo_present: z.boolean(),
    updated_at: z.string(),
  }),
  entitlements: brandEntitlementsSchema.nullable(),
  purchased_balance_usd: z.number().nullable(),
  onboarding: z
    .object({
      furthest_saved_step: z.number().nullable(),
      last_saved_at: z.string().nullable(),
      truncated: z.boolean(),
    })
    .nullable(),
  connections: z
    .array(
      z.object({
        provider: z.string(),
        status: z.string().nullable(),
        expires_at: z.string().nullable(),
        updated_at: z.string(),
      }),
    )
    .nullable(),
  warnings: z.array(z.string()),
  next_steps: z.array(
    z.object({
      code: z.string(),
      message: z.string(),
      tool: z.string().optional(),
      action: z.string().optional(),
    }),
  ),
});
export type AdminBrandDiagnostic = z.infer<typeof adminBrandDiagnosticSchema>;

export * from './programs';
