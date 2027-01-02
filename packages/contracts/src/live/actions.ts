// Continuum Live — actions contract (wave 2). Owned by its wave-2 lane; byte-identical in both contracts copies.
//
// F14 Bandeja de cambios pendientes + F15 Recibo. A LiveInboxAction is ONE proposed change to a brand's
// accounts, whatever proposed it — a chat (Jaina, the Organic agent, Claude over the MCP), the
// Optimizer, a Scout, an organic draft that is ready to publish, or an executable module's
// preview. The inbox lists them, a person approves or rejects each one (or many at once), and an
// executed Action keeps its receipt: the before and after, who approved it, when, and the call that
// reverses it. Reverting files a NEW proposed Action (the inverse), which goes through the inbox
// like any other.
//
// The inbox never invents a way to write: `confirm` names the source's EXISTING confirm/approve
// call (Live's execute confirm token, optimizer_manage set_recommendation_status, watchman_manage
// proposal_decide, content_create approve/publish, the Scout paid-rule service), and approving
// runs exactly that call, as the person, under the same role guards. `projectedImpact` is only ever
// the source's own projection (the Optimizer's estImpactPerDay) — never a figure the inbox made up.
//
// ONE action flow (Live 1.0 stages 3 + 5). Every change, whoever proposes it (Jaina, a person, an
// executable module, a source queue), is this shape and walks the same steps: propose → preview
// (LiveActionPreview: what changes before → after, the source's projected impact, the spend effect
// when known, whether it can be reverted) → an explicit approval → execute → an audit entry per
// step (who, when, what, result) → revert when the platform allows, and a stated reason when it
// does not. Nothing that writes to real ads runs without that approval. The pure helpers that
// derive the preview, and the adapter from an executable form's own preview, are in actionFlow.ts.
//
// Storage: public.live_actions (migration 20261202193000_live_actions.sql); the audit trail and the
// spend effect ride in its `body`, so no new table. Realtime: every change
// broadcasts on the brand's private `live:<brandId>` topic with `record._table = 'live_actions'`.

import { z } from 'zod';
import { liveSessionRefSchema } from './module';
import {
  prelaunchAcceptedExceptionSchema,
  prelaunchCheckKeySchema,
  prelaunchExceptionSchema,
  prelaunchTargetSchema,
} from './prelaunch';

const uuid = z.string().uuid();

/** Where the proposal came from. */
export const liveActionOriginSchema = z.enum([
  'chat',
  'optimizer',
  'watchman',
  'organic',
  'live_executable',
]);
export type LiveActionOrigin = z.infer<typeof liveActionOriginSchema>;

/** What kind of change it is (drives the icon and the wording; never the write path). */
export const liveActionKindSchema = z.enum([
  'budget',
  'pause',
  'enable',
  'create_campaign',
  'create_adset',
  'create_ad',
  'audience',
  'publish',
  'schedule',
  'optimizer_rec',
  'automation',
  'watch_rule',
  'settings',
  'other',
]);
export type LiveActionKind = z.infer<typeof liveActionKindSchema>;

export const liveActionStatusSchema = z.enum([
  'proposed',
  'approved',
  'rejected',
  'executed',
  'failed',
  'reverted',
]);
export type LiveActionStatus = z.infer<typeof liveActionStatusSchema>;

/** The statuses still waiting for a person. */
export const LIVE_ACTION_PENDING_STATUSES: readonly LiveActionStatus[] = ['proposed'];
/** The statuses that carry (or tried to carry) a receipt. */
export const LIVE_ACTION_HISTORY_STATUSES: readonly LiveActionStatus[] = [
  'approved',
  'rejected',
  'executed',
  'failed',
  'reverted',
];

/** The object the change lands on. `platform` is `continuum` for a Live-internal change. */
export const liveActionTargetSchema = z.object({
  platform: z.string().min(1),
  level: z.string().min(1),
  id: z.string().min(1),
  name: z.string().min(1),
});
export type LiveActionTarget = z.infer<typeof liveActionTargetSchema>;

/** One line of a before or after: a labelled value, as the source states it (null = none). */
export const liveActionFieldSchema = z.object({
  label: z.string().min(1),
  value: z.string().nullable(),
});
export type LiveActionField = z.infer<typeof liveActionFieldSchema>;

/** A figure from the SOURCE's own projection, with its unit — never computed by the inbox. */
export const liveActionFigureSchema = z.object({
  label: z.string().min(1),
  value: z.number(),
  unit: z.string().optional(),
  currency: z.string().length(3).optional(),
});
export type LiveActionFigure = z.infer<typeof liveActionFigureSchema>;

export const liveActionImpactSchema = z.object({
  /** The source's own sentence about the effect. */
  text: z.string().min(1),
  figures: z.array(liveActionFigureSchema),
  /** Which tool/field produced the projection (e.g. `optimizer.evidence.estImpactPerDay`). */
  source: z.string().min(1),
});
export type LiveActionImpact = z.infer<typeof liveActionImpactSchema>;

/** The source's existing confirm/approve call that approving runs. */
export const liveActionConfirmSchema = z.object({
  tool: z.string().min(1),
  action: z.string().min(1),
  /** The single-use token a preview minted, when the source's ceremony has one. */
  token: z.string().min(1).optional(),
  /** The call's input (ids, the decision); never a token, never anything the person did not see. */
  args: z.record(z.string(), z.unknown()),
});
export type LiveActionConfirm = z.infer<typeof liveActionConfirmSchema>;

/** Who proposed it. `userId` when a person did (or the chat ran as them). */
export const liveActionProposerSchema = z.object({
  agent: z.enum(['jaina', 'organic', 'mcp', 'optimizer', 'watchman', 'user']),
  userId: uuid.nullable(),
});
export type LiveActionProposer = z.infer<typeof liveActionProposerSchema>;

/** The reversing call a receipt keeps, when the source allows one. */
export const liveActionRevertSchema = z.object({
  tool: z.string().min(1),
  action: z.string().min(1),
  args: z.record(z.string(), z.unknown()),
  /** One line: what reverting restores. */
  label: z.string().min(1),
});
export type LiveActionRevert = z.infer<typeof liveActionRevertSchema>;

/** F15 — the receipt of an executed Action. */
export const liveActionReceiptSchema = z.object({
  before: z.array(liveActionFieldSchema),
  after: z.array(liveActionFieldSchema),
  executedAt: z.string(),
  /** The source's own receipt sentence. */
  summary: z.string().min(1),
  /** Null when the source offers no reversal; `revertUnavailableReason` says why. */
  revertPayload: liveActionRevertSchema.nullable(),
  revertUnavailableReason: z.string().optional(),
  /** The platform's (or the source's) id for the write: an operation id, a rule id, a job id. */
  platformRef: z.string().nullable(),
  /**
   * The source read the platform again and it holds the approved value: only then the receipt says
   * «Aplicado». Absent or false: the write was sent and taken, not confirmed («Enviado · sin
   * confirmar»; QE-03, 2026-12-31). Receipts stored before it carry none.
   */
  verified: z.boolean().optional(),
  /**
   * The change only SCHEDULED a draft (a Scout proposal to publish, a dated draft approved): the
   * time the planner, read again after the approval, holds it for. The receipt then says
   * «Programado», never «Aplicado»: nothing has reached a platform yet. Absent when the read did not
   * show it scheduled, which keeps «Enviado · sin confirmar» (RR2, 2027-01-01).
   */
  scheduledFor: z.string().optional(),
});
export type LiveActionReceipt = z.infer<typeof liveActionReceiptSchema>;

/**
 * The spend effect of a change, when it is known exactly (a budget field's before and after):
 * `delta` is after − before in the account currency's major units, per day for a daily budget,
 * over the whole flight for a lifetime one. Never an estimate: a change with no budget has none.
 */
export const liveActionSpendEffectSchema = z.object({
  label: z.string().min(1),
  before: z.number().nullable(),
  after: z.number(),
  delta: z.number(),
  currency: z.string().length(3).nullable(),
  cadence: z.enum(['per_day', 'total']),
});
export type LiveActionSpendEffect = z.infer<typeof liveActionSpendEffectSchema>;

/** One step of an Action's audit trail. */
export const liveActionAuditStepSchema = z.enum([
  'proposed',
  'approved',
  'rejected',
  'executed',
  'failed',
  'refused',
  'revert_proposed',
  'reverted',
]);
export type LiveActionAuditStep = z.infer<typeof liveActionAuditStepSchema>;

/** Who did a step, when, what it was, and what came of it. Appended, never rewritten. */
export const liveActionAuditEntrySchema = z.object({
  step: liveActionAuditStepSchema,
  /** The agent (or `user`) and the person behind it; userId null for a queue with no person. */
  actor: z.object({
    agent: z.enum(['jaina', 'organic', 'mcp', 'optimizer', 'watchman', 'user']),
    userId: uuid.nullable(),
  }),
  at: z.string(),
  /** One line: the call or the change ("paid_manage update · Daily budget 100 → 150"). */
  what: z.string().min(1),
  result: z.enum(['ok', 'refused', 'failed']),
  /** The refusal code, the failure message, the platform's id for the write. */
  detail: z.string().nullable(),
});
export type LiveActionAuditEntry = z.infer<typeof liveActionAuditEntrySchema>;

/** Where in the source the proposal lives (a recommendation, a proposal row, a draft, a module). */
export const liveActionSourceRefSchema = z.object({
  id: z.string().min(1),
  /** The container: the portfolio, the Scout, the canvas. */
  parentId: z.string().min(1).optional(),
});
export type LiveActionSourceRef = z.infer<typeof liveActionSourceRefSchema>;

export const liveInboxActionSchema = z.object({
  id: uuid,
  brandId: uuid,
  origin: liveActionOriginSchema,
  sourceRef: liveActionSourceRefSchema,
  kind: liveActionKindSchema,
  /** One line: what changes ("Pausar el ad set Mensajes DIC26"). */
  title: z.string().min(1),
  target: liveActionTargetSchema,
  before: z.array(liveActionFieldSchema),
  after: z.array(liveActionFieldSchema),
  projectedImpact: liveActionImpactSchema.nullable(),
  status: liveActionStatusSchema,
  confirm: liveActionConfirmSchema,
  /** Reaches Meta/Google/TikTok or a social network (published, scheduled, PAUSED creations). */
  writesPlatform: z.boolean(),
  /** An admin must approve: activation, a budget raise past the brand's limit, a Scout call. */
  requiresAdmin: z.boolean(),
  /** Why, one line each (the paid guards' own reasons). */
  adminReasons: z.array(z.string()),
  /** The conversation it came from; null for the Optimizer, Scout and organic queues. */
  sessionRef: liveSessionRefSchema.nullable(),
  proposedBy: liveActionProposerSchema,
  decidedBy: uuid.nullable(),
  /** The decider's name as the inbox shows it (filled on read; never stored). */
  decidedByName: z.string().optional(),
  decidedAt: z.string().nullable(),
  /** The person's note on a rejection (returned to the agent) or an approval. */
  note: z.string().nullable(),
  /** Why the last execution failed, in the source's words. */
  error: z.string().nullable(),
  receipt: liveActionReceiptSchema.nullable(),
  /** Set on an inverse Action: the Action it reverts. */
  revertOf: uuid.nullable(),
  /** Set on a reverted Action: the inverse Action that reverted it. */
  revertedBy: uuid.nullable(),
  /** When the proposal stops being valid (a preview token, a Scout proposal's expiry). */
  expiresAt: z.string().nullable(),
  /** The spend effect, when the change sets a budget (absent on Actions filed before it existed). */
  spendEffect: liveActionSpendEffectSchema.nullable().optional(),
  /** Every step so far, oldest first (absent on Actions filed before the trail existed). */
  audit: z.array(liveActionAuditEntrySchema).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  seq: z.number().int(),
});
export type LiveInboxAction = z.infer<typeof liveInboxActionSchema>;

// ── HTTP ─────────────────────────────────────────────────────────────────────────────────────

export const LIVE_ACTIONS_HTTP_PATHS = {
  /** GET ?brandId=&view=pending|history → LiveActionsListResponse (stored proposals only). */
  list: '/api/live/actions',
  sync: '/api/live/actions/sync',
  /** GET ?brandId= → LiveActionsCountResponse (the header counter; store only, no source reads). */
  count: '/api/live/actions/count',
  /** POST LiveActionFromExecuteRequest → LiveActionResponse (an executable preview → a proposal). */
  fromExecute: '/api/live/actions/from-execute',
  /** POST {brandId, proposal} → LiveActionResponse (an audience change → a proposal; never runs). */
  audience: '/api/live/actions/audience',
  /** POST LiveActionDecideRequest → LiveActionDecisionResponse. `:id` is the action id. */
  approve: '/api/live/actions/:id/approve',
  /** POST LiveActionDecideRequest (note optional) → LiveActionDecisionResponse. */
  reject: '/api/live/actions/:id/reject',
  /** POST LiveActionBulkRequest → LiveActionBulkResponse (each item runs on its own). */
  bulk: '/api/live/actions/bulk',
  /** POST {brandId} → LiveActionResponse: the new proposed inverse Action. */
  revert: '/api/live/actions/:id/revert',
} as const;
export type LiveActionsHttpPathName = keyof typeof LIVE_ACTIONS_HTTP_PATHS;

export function liveActionsHttpPath(name: LiveActionsHttpPathName, id?: string): string {
  const path: string = LIVE_ACTIONS_HTTP_PATHS[name];
  return id === undefined ? path : path.replace(':id', encodeURIComponent(id));
}

export const liveActionsViewSchema = z.enum(['pending', 'history']);
export type LiveActionsView = z.infer<typeof liveActionsViewSchema>;

/** The caller's standing in the inbox, from their brand role. */
export const liveActionsAccessSchema = z.object({
  role: z.enum(['owner', 'admin', 'operator', 'viewer']).nullable(),
  /** False → the inbox is read-only for this person. */
  canApprove: z.boolean(),
  /** True → this person may also approve Actions that need an admin. */
  canApproveAdmin: z.boolean(),
});
export type LiveActionsAccess = z.infer<typeof liveActionsAccessSchema>;

/** How one source answered the sync: what it holds for this brand, or why it is empty. */
export const liveActionSourceStateSchema = z.object({
  origin: liveActionOriginSchema,
  status: z.enum(['ok', 'empty', 'unavailable']),
  count: z.number().int().nonnegative(),
  reason: z.string().optional(),
});
export type LiveActionSourceState = z.infer<typeof liveActionSourceStateSchema>;

export const liveActionsSyncRequestSchema = z.object({ brandId: uuid });
export const liveActionsSyncResponseSchema = z.object({
  sources: z.array(liveActionSourceStateSchema),
  /** Proposals this sync filed, updated or dropped. 0 → what a client already read still holds. */
  changed: z.number().int().nonnegative().optional(),
});

export type LiveActionsSyncResponse = z.infer<typeof liveActionsSyncResponseSchema>;

export const liveActionsListResponseSchema = z.object({
  actions: z.array(liveInboxActionSchema),
  pending: z.number().int().nonnegative(),
  access: liveActionsAccessSchema,
  sources: z.array(liveActionSourceStateSchema),
});
export type LiveActionsListResponse = z.infer<typeof liveActionsListResponseSchema>;

/**
 * What waits for a person's approval, counted once for every surface that says a number (the
 * brief, the chat's summary, Recommended actions, the Ejecutar tab): the open proposals by where
 * they come from, plus the Executions waiting for approval in Ejecutar.
 */
export const liveApprovalsWaitingSchema = z.object({
  total: z.number().int().nonnegative(),
  posts: z.number().int().nonnegative(),
  optimizer: z.number().int().nonnegative(),
  executions: z.number().int().nonnegative(),
  other: z.number().int().nonnegative(),
});
export type LiveApprovalsWaiting = z.infer<typeof liveApprovalsWaitingSchema>;

export const liveActionsCountResponseSchema = z.object({
  /** The open proposals only (the inbox's own list). */
  pending: z.number().int().nonnegative(),
  waiting: liveApprovalsWaitingSchema.optional(),
});
export type LiveActionsCountResponse = z.infer<typeof liveActionsCountResponseSchema>;

/**
 * An executable preview filed as a proposal. `prelaunch` is the pre-launch review (F16) the form
 * ran: the target it derived and the note that lets the reds it showed through. The Backend runs
 * the review itself and never trusts a verdict the client states.
 */
export const liveActionFromExecuteRequestSchema = z.object({
  brandId: uuid,
  moduleId: uuid,
  prelaunch: z
    .object({
      target: prelaunchTargetSchema,
      exception: prelaunchExceptionSchema.optional(),
    })
    .optional(),
});
export type LiveActionFromExecuteRequest = z.infer<typeof liveActionFromExecuteRequestSchema>;

/**
 * What an Action keeps of its pre-launch review, in `confirm.args.prelaunch`: the target that was
 * reviewed (so the inbox and the approval can re-run it), the reds that stood when it was filed,
 * covered or not, and the exception note that let them through.
 */
export const liveActionPrelaunchSchema = z.object({
  target: prelaunchTargetSchema,
  targetHash: z.string().min(1),
  redKeys: z.array(prelaunchCheckKeySchema),
  exception: prelaunchAcceptedExceptionSchema.nullable(),
});
export type LiveActionPrelaunch = z.infer<typeof liveActionPrelaunchSchema>;

export const liveActionDecideRequestSchema = z.object({
  brandId: uuid,
  note: z.string().trim().max(1000).optional(),
});
export type LiveActionDecideRequest = z.infer<typeof liveActionDecideRequestSchema>;

export const liveActionResponseSchema = z.object({ action: liveInboxActionSchema });
export type LiveActionResponse = z.infer<typeof liveActionResponseSchema>;

/** One decision's outcome. `ok` false → `error` says why, in the source's words. */
export const liveActionOutcomeSchema = z.object({
  id: uuid,
  ok: z.boolean(),
  status: liveActionStatusSchema,
  error: z.string().optional(),
  /** The refusal's code (`needs_admin`, `read_only`, `preview_expired`, `tool_conflict`…). */
  code: z.string().optional(),
  /** Executed and read back (the receipt's `verified`): the count says «aplicadas» only for these. */
  verified: z.boolean().optional(),
  /** Executed as a schedule the planner confirmed (the receipt's `scheduledFor`): «programadas». */
  scheduledFor: z.string().optional(),
});
export type LiveActionOutcome = z.infer<typeof liveActionOutcomeSchema>;

export const liveActionDecisionResponseSchema = z.object({
  outcome: liveActionOutcomeSchema,
  action: liveInboxActionSchema,
});
export type LiveActionDecisionResponse = z.infer<typeof liveActionDecisionResponseSchema>;

export const liveActionBulkRequestSchema = z.object({
  brandId: uuid,
  ids: z.array(uuid).min(1).max(50),
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(1000).optional(),
});
export type LiveActionBulkRequest = z.infer<typeof liveActionBulkRequestSchema>;

export const liveActionBulkResponseSchema = z.object({
  results: z.array(liveActionOutcomeSchema),
  actions: z.array(liveInboxActionSchema),
});
export type LiveActionBulkResponse = z.infer<typeof liveActionBulkResponseSchema>;

export const liveActionRevertRequestSchema = z.object({ brandId: uuid });
export type LiveActionRevertRequest = z.infer<typeof liveActionRevertRequestSchema>;

// ── Rows + realtime ──────────────────────────────────────────────────────────────────────────

/** The table name on `record._table` of a `live:<brandId>` broadcast. */
export const LIVE_ACTIONS_REALTIME_TABLE = 'live_actions';

/** public.live_actions: queryable columns plus `body`, the rest of the Action. */
export const liveActionRowSchema = z.object({
  id: z.string(),
  brand_id: z.string(),
  origin: z.string(),
  kind: z.string(),
  status: z.string(),
  source_ref_id: z.string(),
  source_parent_id: z.string().nullable(),
  revert_of: z.string().nullable(),
  session_agent: z.string().nullable(),
  session_id: z.string().nullable(),
  decided_by: z.string().nullable(),
  decided_at: z.string().nullable(),
  expires_at: z.string().nullable(),
  body: z.unknown(),
  created_at: z.string(),
  updated_at: z.string(),
  seq: z.union([z.number(), z.string()]),
});
export type LiveActionRow = z.infer<typeof liveActionRowSchema>;

/** What `body` holds: every Action field the columns do not. */
export const liveActionBodySchema = liveInboxActionSchema.pick({
  title: true,
  target: true,
  before: true,
  after: true,
  projectedImpact: true,
  confirm: true,
  writesPlatform: true,
  requiresAdmin: true,
  adminReasons: true,
  proposedBy: true,
  note: true,
  error: true,
  receipt: true,
  revertedBy: true,
  spendEffect: true,
  audit: true,
});
export type LiveActionBody = z.infer<typeof liveActionBodySchema>;

export function liveActionToRow(action: LiveInboxAction): Omit<LiveActionRow, 'seq'> {
  const body: LiveActionBody = {
    title: action.title,
    target: action.target,
    before: action.before,
    after: action.after,
    projectedImpact: action.projectedImpact,
    confirm: action.confirm,
    writesPlatform: action.writesPlatform,
    requiresAdmin: action.requiresAdmin,
    adminReasons: action.adminReasons,
    proposedBy: action.proposedBy,
    note: action.note,
    error: action.error,
    receipt: action.receipt,
    revertedBy: action.revertedBy,
    ...(action.spendEffect !== undefined ? { spendEffect: action.spendEffect } : {}),
    ...(action.audit !== undefined ? { audit: action.audit } : {}),
  };
  return {
    id: action.id,
    brand_id: action.brandId,
    origin: action.origin,
    kind: action.kind,
    status: action.status,
    source_ref_id: action.sourceRef.id,
    source_parent_id: action.sourceRef.parentId ?? null,
    revert_of: action.revertOf,
    session_agent: action.sessionRef?.agent ?? null,
    session_id: action.sessionRef?.sessionId ?? null,
    decided_by: action.decidedBy,
    decided_at: action.decidedAt,
    expires_at: action.expiresAt,
    body,
    created_at: action.createdAt,
    updated_at: action.updatedAt,
  };
}

export function liveActionFromRow(
  raw: unknown,
): { ok: true; value: LiveInboxAction } | { ok: false; error: string } {
  const row = liveActionRowSchema.safeParse(raw);
  if (!row.success) return { ok: false, error: row.error.issues[0]?.message ?? 'invalid row' };
  const body = liveActionBodySchema.safeParse(row.data.body);
  if (!body.success) return { ok: false, error: body.error.issues[0]?.message ?? 'invalid body' };
  const r = row.data;
  const action = liveInboxActionSchema.safeParse({
    ...body.data,
    id: r.id,
    brandId: r.brand_id,
    origin: r.origin,
    kind: r.kind,
    status: r.status,
    sourceRef: {
      id: r.source_ref_id,
      ...(r.source_parent_id ? { parentId: r.source_parent_id } : {}),
    },
    revertOf: r.revert_of,
    sessionRef:
      r.session_agent && r.session_id ? { agent: r.session_agent, sessionId: r.session_id } : null,
    decidedBy: r.decided_by,
    decidedAt: r.decided_at,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    seq: Number(r.seq),
  });
  return action.success
    ? { ok: true, value: action.data }
    : { ok: false, error: action.error.issues[0]?.message ?? 'invalid action' };
}
