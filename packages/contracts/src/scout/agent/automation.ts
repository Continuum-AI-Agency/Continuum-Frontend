import { z } from 'zod';

const key = z.string().trim().min(1).max(200);
const id = z.string().uuid();
const revision = z.number().int().positive();
const timestamp = z.string().datetime({ offset: true });
const amount = z.number().int().min(0).max(100000);
const level = z.enum(['off', 'approve', 'auto']);
export const automationDraftSchema = z
  .object({
    name: key,
    detector: z.enum(['fatigue', 'cpl']),
    accountId: key,
    scope: z.enum(['account', 'adset', 'ad']),
    entityId: key,
    threshold: z.number().positive().finite().optional(),
    timezone: key,
    cron: z.string().trim().min(9).max(100),
    explain: z.boolean(),
    render: level,
    templateKey: key.optional(),
    variations: z.number().int().min(1).max(3),
    creditsPerCheck: amount,
    creditsPerMonth: amount,
    instruction: z.string().trim().max(1000).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    function issue(field: string, message: string) {
      ctx.addIssue({ code: 'custom', path: [field], message });
    }
    if (v.scope === 'account' && v.entityId !== v.accountId)
      issue('entityId', 'Account scope must match the selected account');
    if (v.detector === 'cpl' && !v.threshold)
      issue('threshold', 'Choose a positive cost per lead limit');
    if (
      v.render !== 'off' &&
      (v.detector !== 'fatigue' ||
        !v.templateKey ||
        !v.creditsPerCheck ||
        v.creditsPerMonth < v.creditsPerCheck)
    )
      issue('render', 'Choose fatigue, an approved template and positive check and monthly limits');
    try {
      new Intl.DateTimeFormat('en', { timeZone: v.timezone });
    } catch {
      issue('timezone', 'Choose a valid time zone');
    }
  });
export type AutomationDraft = z.infer<typeof automationDraftSchema>;
export const automationWatchSchema = z.object({
  id,
  revision,
  brandId: id,
  // Supabase auth IDs include imported and local users without RFC version bits.
  ownerId: z.guid(),
  draft: automationDraftSchema,
  state: z.enum(['draft', 'active', 'paused', 'revoked']),
  nextAt: timestamp.nullable(),
});
export type AutomationWatch = z.infer<typeof automationWatchSchema>;
export const automationFindingSchema = z
  .object({
    entityId: key,
    assetRevision: key,
    episode: key,
    kind: z.enum(['early', 'creative', 'audience', 'uncertain', 'cpl']),
    summary: z.string().min(1).max(2000),
    evidence: z.record(
      z.string(),
      z.union([z.string().max(500), z.number().finite(), z.boolean(), z.null()]),
    ),
    observedAt: timestamp,
  })
  .strict();
export type AutomationFinding = z.infer<typeof automationFindingSchema>;
export const automationScanSchema = z.object({
  checked: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  findings: z.array(automationFindingSchema),
  issues: z.array(z.string()),
});
export type AutomationScan = z.infer<typeof automationScanSchema>;
export const automationCatalogSchema = z.object({
  scopes: z.array(
    z.object({
      accountId: key,
      scope: z.enum(['account', 'adset', 'ad']),
      entityId: key,
      name: key,
    }),
  ),
  templates: z.array(z.object({ key, name: key })),
  issues: z.array(z.string()),
});
export type AutomationCatalog = z.infer<typeof automationCatalogSchema>;
export const automationCheckSchema = z.object({
  id,
  watchId: id,
  revision,
  at: timestamp,
  scan: automationScanSchema.nullable(),
  error: z.string().nullable(),
});
export type AutomationCheck = z.infer<typeof automationCheckSchema>;
export const automationReceiptSchema = z
  .object({
    status: z.enum(['completed', 'pending', 'failed', 'uncertain', 'blocked']),
    detail: z.string().max(4000),
    credits: amount,
    ref: key.optional(),
    assetIds: z.array(key).optional(),
  })
  .strict();
export type AutomationReceipt = z.infer<typeof automationReceiptSchema>;
export const automationDecisionSchema = z.object({
  id,
  watchId: id,
  revision,
  finding: automationFindingSchema,
  expiresAt: timestamp,
  state: z.enum(['waiting', 'approved', 'rejected', 'expired', 'running', 'settled']),
  receipt: automationReceiptSchema.nullable(),
});
export type AutomationDecision = z.infer<typeof automationDecisionSchema>;
export const automationCommandSchema = z
  .object({
    op: z.enum([
      'dashboard',
      'capabilities',
      'validate',
      'simulate',
      'save',
      'activate',
      'pause',
      'duplicate',
      'revoke',
      'check',
      'history',
      'approve',
      'reject',
    ]),
    watchId: id.optional(),
    revision: revision.optional(),
    draft: automationDraftSchema.optional(),
    decisionId: id.optional(),
  })
  .strict();
export type AutomationCommand = z.infer<typeof automationCommandSchema>;
export const automationResultSchema = z.object({
  watches: z.array(automationWatchSchema).optional(),
  checks: z.array(automationCheckSchema).optional(),
  decisions: z.array(automationDecisionSchema).optional(),
  catalog: automationCatalogSchema.optional(),
  preview: automationScanSchema.optional(),
  nextRuns: z.array(timestamp).optional(),
  issues: z.array(z.string()).optional(),
});
export type AutomationResult = z.infer<typeof automationResultSchema>;
