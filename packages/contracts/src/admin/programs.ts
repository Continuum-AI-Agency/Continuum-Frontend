import { z } from 'zod';
import { ADMIN_CREDIT_GRANT_MAX_USD } from '../billing';

/**
 * Staff programme administration: the monthly credit programme (billing.brand_credit_programs),
 * brand merges and trial set-up. The Backend MCP tool `admin_manage` and the admin console call
 * the SAME billing.admin_program_* / admin_brand_merge SQL functions, which return these shapes;
 * both sides parse them here so a renamed change kind fails a parse, not a render.
 */

/** The programme the city cohort is enrolled in; renewals grant under "<program>:<YYYY-MM>". */
export const ADMIN_DEFAULT_PROGRAM = 'program-grant';

export const ADMIN_PROGRAM_ACTIONS = [
  'program_enroll',
  'program_unenroll',
  'program_swap',
  'brand_merge',
  'program_undo',
] as const;
export const adminProgramActionSchema = z.enum(ADMIN_PROGRAM_ACTIONS);
export type AdminProgramAction = z.infer<typeof adminProgramActionSchema>;

export const ADMIN_PROGRAM_CHANGE_KINDS = [
  'program_enroll',
  'program_reactivate',
  'program_deactivate',
  'plan_move',
  'plan_drop',
  'product_activate',
  'product_deactivate',
  'product_keep',
  'addon_activate',
  'addon_deactivate',
  'period_copy',
  'period_close',
  'balance_move',
  'restore',
] as const;
export type AdminProgramChangeKind = (typeof ADMIN_PROGRAM_CHANGE_KINDS)[number];

const uuid = z.string().uuid();
const isoMonth = z.string().regex(/^\d{4}-\d{2}-01$/);

/** One line of a preview. Fields present depend on `kind`; ids are always brand ids. */
export const adminProgramChangeSchema = z.object({
  kind: z.enum(ADMIN_PROGRAM_CHANGE_KINDS),
  brand_id: uuid.optional(),
  from_brand_id: uuid.optional(),
  to_brand_id: uuid.optional(),
  program: z.string().optional(),
  monthly_grant_usd: z.number().optional(),
  starts_month: isoMonth.optional(),
  balance_usd: z.number().optional(),
  plan_code: z.string().optional(),
  billing_model: z.string().optional(),
  product: z.string().optional(),
  tier: z.string().nullable().optional(),
  source: z.string().optional(),
  addon: z.string().optional(),
  wallet: z.enum(['canvas', 'rollover', 'x']).optional(),
  amount_usd: z.number().optional(),
  /** restore: which part of the brand's billing goes back, and to what. */
  part: z.enum(['subscription', 'products', 'addons', 'program']).optional(),
  to: z.unknown().optional(),
});
export type AdminProgramChange = z.infer<typeof adminProgramChangeSchema>;

export const ADMIN_PROGRAM_WARNING_CODES = [
  'month_already_granted',
  'grants_within_the_hour',
  'hand_topup_this_month',
  'granted_credits_stay',
  'target_keeps_plan',
  'target_keeps_program',
  'brands_kept',
] as const;
export type AdminProgramWarningCode = (typeof ADMIN_PROGRAM_WARNING_CODES)[number];

export const adminProgramWarningSchema = z.object({
  code: z.enum(ADMIN_PROGRAM_WARNING_CODES),
  brand_id: uuid.optional(),
  month: z.string().optional(),
  amount_usd: z.number().optional(),
  plan_code: z.string().nullable().optional(),
  dropped_plan_code: z.string().optional(),
  program: z.string().optional(),
});
export type AdminProgramWarning = z.infer<typeof adminProgramWarningSchema>;

/** What a preview shows and an apply returns: the same change set, plus the audit row once applied. */
export const adminProgramPlanSchema = z.object({
  action: adminProgramActionSchema,
  applied: z.boolean(),
  /** Pass back as `expected` to apply; a changed state refuses with stale_preview. */
  fingerprint: z.string().min(1),
  brands: z.array(z.object({ id: uuid, name: z.string().nullable() })),
  changes: z.array(adminProgramChangeSchema),
  warnings: z.array(adminProgramWarningSchema),
  /** The admin_audit_log row the apply wrote; undo takes this id. */
  audit_id: uuid.nullable(),
  target_has_plan: z.boolean().optional(),
  ledger_ref: z.string().nullable().optional(),
  undo_of: uuid.optional(),
  undo_of_action: z.string().optional(),
});
export type AdminProgramPlan = z.infer<typeof adminProgramPlanSchema>;

export const adminProgramRosterEntrySchema = z.object({
  brand_id: uuid,
  brand_name: z.string().nullable(),
  program: z.string(),
  monthly_grant_usd: z.number(),
  active: z.boolean(),
  starts_month: z.string(),
  created_at: z.string(),
  granted_this_month: z.boolean(),
  balance_usd: z.number(),
});
export type AdminProgramRosterEntry = z.infer<typeof adminProgramRosterEntrySchema>;

export const adminProgramRosterSchema = z.object({
  month: z.string(),
  brands: z.array(adminProgramRosterEntrySchema),
});
export type AdminProgramRoster = z.infer<typeof adminProgramRosterSchema>;

/**
 * The SQLSTATE each refusal carries (its message is the code). A refusal is raised before
 * anything is written, so the fix is always: correct the cause, preview again.
 */
export const ADMIN_PROGRAM_REFUSALS = {
  PA001: 'stale_preview',
  PA002: 'brand_not_found',
  PA004: 'already_enrolled',
  PA005: 'not_enrolled',
  PA006: 'same_brand',
  PA007: 'owner_mismatch',
  PA008: 'stripe_managed',
  PA009: 'unsupported_grants',
  PA010: 'nothing_to_merge',
  PA011: 'not_undoable',
  PA012: 'changed_since',
  PA013: 'credits_spent',
  PA014: 'already_undone',
  PA015: 'invalid_argument',
  '42501': 'not_staff',
} as const;
export type AdminProgramRefusal =
  (typeof ADMIN_PROGRAM_REFUSALS)[keyof typeof ADMIN_PROGRAM_REFUSALS];

export function adminProgramRefusalOf(
  sqlState: string | null | undefined,
): AdminProgramRefusal | null {
  if (!sqlState) return null;
  return (ADMIN_PROGRAM_REFUSALS as Record<string, AdminProgramRefusal>)[sqlState] ?? null;
}

/** First of a month, YYYY-MM-01 (the column's own check). */
export const adminProgramMonthSchema = isoMonth;

/** A new person's trial: a client brand staff creates, an owner invite, and starter credits. */
export const adminTrialSetupRequestSchema = z
  .object({
    brand_name: z.string().trim().min(1).max(200),
    owner_email: z.string().trim().email(),
    credits_usd: z.number().positive().max(ADMIN_CREDIT_GRANT_MAX_USD),
    timezone: z.string().min(1).max(64).optional(),
  })
  .strict();
export type AdminTrialSetupRequest = z.infer<typeof adminTrialSetupRequestSchema>;
