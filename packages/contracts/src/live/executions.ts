// Continuum Live — Ejecutar / Execute. Byte-identical in both contracts copies.
//
// A person asks (in the Live chat, or from Claude through live_manage) to implement something:
// "subí el presupuesto de Leads a $1.200", "pausá los anuncios cansados", "programá el carrusel el
// jueves". Jaina turns it into ONE Execution: a plan of steps, each with the exact before → after,
// the preflight checks (naming, budget, pixel/events, UTMs, dates), the credits it costs, the
// expected impact and who must approve. The chat card offers "Aprobar y ejecutar", "Mandar a
// Ejecutar" (kept in the tab for later review) and "Editar"; the tab lists every Execution.
//
// Every step runs through ONE executor per kind (platform change, Forge render, organic
// draft/schedule, human task). An executor never opens a new way to write: a platform change is
// paid_manage's own preview → confirm token, a Forge render is the Live Forge lane's inbox
// Action, an organic step is content_create's approve/publish. Adding a kind is adding one
// executor and one entry in EXECUTOR_KINDS.
//
// Statuses: draft (borrador) → pending_approval (pendiente de aprobación) → scheduled (programado)
// → running (ejecutando) → done (hecho) | failed (falló) | undone (deshecho); a done Execution is
// then measured at 7 and 14 days ("¿Funcionó?"). Executing is idempotent (a status moves by
// compare-and-set, so a double click executes once), every step is logged (who asked, who
// approved, what changed), a done step is undoable where its executor supports it, and a failed
// step says why and can be retried. Executing charges credits: estimated before, charged per step
// on success, never on a failed one.
//
// Optimizer automatic changes stay automatic (they never wait for an approval here); they appear
// in the tab as read-only executed items, like the Recommended actions already decided.
//
// Storage: public.live_executions, public.live_execution_steps, public.live_execution_events
// (migration 20261215130000_live_executions.sql). Backend-only tables: the Frontend reads them
// through /api/live/execute/executions.

import { z } from 'zod';
import { billedCreditsForBaseCost } from '../billing/usage';
import { metaCurrencyOffset } from '../optimization/currency';
import { OptimizationObjectiveSchema } from '../optimization/engine-contracts';
import { formatMoney } from '../optimization/money';
import { type LiveLocalized, liveLocalizedSchema } from './catalog';
import { liveSessionRefSchema } from './module';

const uuid = z.string().uuid();
/** A date-time any `Date.parse` reads (the person's own offset kept). */
const isoInstant = z
  .string()
  .min(1)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'not a date');

// ── Vocabularies ─────────────────────────────────────────────────────────────────────────────

export const EXECUTION_STATUSES = [
  'draft',
  'pending_approval',
  'scheduled',
  'running',
  'done',
  'failed',
  'undone',
] as const;
export const executionStatusSchema = z.enum(EXECUTION_STATUSES);
export type ExecutionStatus = z.infer<typeof executionStatusSchema>;

/** The tab's words for each status (the owner's names: borrador, pendiente de aprobación…). */
export const EXECUTION_STATUS_LABELS: Readonly<
  Record<ExecutionStatus, { es: string; en: string }>
> = {
  draft: { es: 'Borrador', en: 'Draft' },
  pending_approval: { es: 'Pendiente de aprobación', en: 'Pending approval' },
  scheduled: { es: 'Programado', en: 'Scheduled' },
  running: { es: 'Ejecutando', en: 'Running' },
  done: { es: 'Hecho', en: 'Done' },
  failed: { es: 'Falló', en: 'Failed' },
  undone: { es: 'Deshecho', en: 'Undone' },
};

/** The statuses the tab lists as still moving (everything else is history). */
export const EXECUTION_ACTIVE_STATUSES: readonly ExecutionStatus[] = [
  'draft',
  'pending_approval',
  'scheduled',
  'running',
];

/** Which status may follow which. Anything else is refused (409 invalid_transition). */
export const EXECUTION_TRANSITIONS: Readonly<Record<ExecutionStatus, readonly ExecutionStatus[]>> =
  {
    draft: ['pending_approval', 'draft'],
    pending_approval: ['scheduled', 'draft'],
    scheduled: ['running'],
    // A value that moved since the proposal stops the run: the plan goes back for a new approval.
    running: ['done', 'failed', 'running', 'pending_approval'],
    // A failed step can be retried: the Execution runs again.
    failed: ['running', 'undone'],
    done: ['undone'],
    undone: [],
  };

export function canMoveExecution(from: ExecutionStatus, to: ExecutionStatus): boolean {
  return EXECUTION_TRANSITIONS[from].includes(to);
}

export const EXECUTION_STEP_STATUSES = [
  'pending',
  'running',
  /** A human task handed to its owner, waiting for them to mark it done. */
  'waiting',
  'done',
  'failed',
  'skipped',
  'undone',
] as const;
export const executionStepStatusSchema = z.enum(EXECUTION_STEP_STATUSES);
export type ExecutionStepStatus = z.infer<typeof executionStepStatusSchema>;

export const EXECUTOR_KINDS = [
  'platform_change',
  'forge_render',
  'organic',
  'human_task',
  'optimizer_portfolio',
] as const;
export const executorKindSchema = z.enum(EXECUTOR_KINDS);
export type ExecutorKind = z.infer<typeof executorKindSchema>;

/**
 * Step kinds a reader draws only once it says so. A Frontend parses the whole Ejecutar list
 * against its own EXECUTOR_KINDS, so one plan of a kind it does not know would empty the brand's
 * list and hide the card in the chat. A reader names what it draws (`planKinds`: the list's query,
 * the chat's context); a plan holding another opt-in kind is left out for it, and Jaina proposes
 * such a plan only in a chat that named it.
 */
export const EXECUTION_OPT_IN_KINDS = [
  'optimizer_portfolio',
] as const satisfies readonly ExecutorKind[];
export const executionPlanKindSchema = z.enum(EXECUTION_OPT_IN_KINDS);
export type ExecutionPlanKind = z.infer<typeof executionPlanKindSchema>;
const OPT_IN_KINDS: ReadonlySet<string> = new Set(EXECUTION_OPT_IN_KINDS);

/** Whether a reader that draws `planKinds` can read this plan: every opt-in step kind is named. */
export function executionReadableWith(
  execution: { steps: readonly { kind: string }[] },
  planKinds: readonly string[],
): boolean {
  return execution.steps.every(
    (step) => !OPT_IN_KINDS.has(step.kind) || planKinds.includes(step.kind),
  );
}

/** The opt-in kinds a query names (`planKinds=optimizer_portfolio,…`); unknown words are dropped. */
export function executionPlanKindsOf(value: string | undefined): ExecutionPlanKind[] {
  if (!value) return [];
  return value
    .split(',')
    .map((word) => word.trim())
    .filter((word): word is ExecutionPlanKind => OPT_IN_KINDS.has(word));
}

/** Where an Execution came from. `optimizer` and `recommended_actions` items are read-only here. */
export const EXECUTION_SOURCES = [
  'live_chat',
  'mcp',
  'recommended_actions',
  'optimizer',
  'manual',
] as const;
export const executionSourceSchema = z.enum(EXECUTION_SOURCES);
export type ExecutionSource = z.infer<typeof executionSourceSchema>;

/**
 * What the Execution is for, so the tab can group it: a change, a launch (full preflight, every
 * red blocks), a task of the weekly plan, or something the client still owes ("qué falta del
 * cliente": a human task on the client's side, listed as a blocker until it is done).
 */
export const EXECUTION_CATEGORIES = ['change', 'launch', 'weekly_task', 'client_blocker'] as const;
export const executionCategorySchema = z.enum(EXECUTION_CATEGORIES);
export type ExecutionCategory = z.infer<typeof executionCategorySchema>;

// ── Credits ──────────────────────────────────────────────────────────────────────────────────

/**
 * What executing one step of each kind costs, in USD before the meter's markup: the price row
 * `live-execute:<kind>` in billing.model_pricing (provider_call), set by the same migration.
 * A Forge render's own renders and an organic image bill through their own tools as always; this
 * is the execution's fee only. A human task costs nothing.
 */
export const EXECUTION_STEP_BASE_USD: Readonly<Record<ExecutorKind, number>> = {
  platform_change: 0.04,
  forge_render: 0.02,
  organic: 0.02,
  human_task: 0,
  // A portfolio is created in Continuum and writes nothing to Meta: the Optimizer's own cycles
  // are billed as they are today (owner A1 a). Nothing is metered, so no price row is needed.
  optimizer_portfolio: 0,
};

/** The billing.model_pricing key a step of this kind is metered under. */
export const executionPricingModelId = (kind: ExecutorKind): string => `live-execute:${kind}`;

/** The whole credits one step of `kind` draws (1 credit = US$0.01, markup included). */
export function executionStepCredits(kind: ExecutorKind): number {
  const base = EXECUTION_STEP_BASE_USD[kind];
  return base > 0 ? billedCreditsForBaseCost(base) : 0;
}

export const executionCreditsSchema = z.object({
  perStep: z.array(
    z.object({ stepId: z.string().min(1), kind: executorKindSchema, credits: z.number().int() }),
  ),
  /** Credits the whole plan draws when every step succeeds. */
  total: z.number().int().nonnegative(),
  /** The brand's credits now; null when billing could not be read. */
  balance: z.number().nullable(),
  billingLive: z.boolean(),
  /** A brand on a contract is not metered: nothing is drawn. */
  unmetered: z.boolean(),
  /** False → executing is refused until credits are added; null when the balance is unknown. */
  affordable: z.boolean().nullable(),
  /** Credits actually charged so far (steps done). */
  charged: z.number().int().nonnegative(),
});
export type ExecutionCredits = z.infer<typeof executionCreditsSchema>;

// ── Diff, checks, approval, impact ───────────────────────────────────────────────────────────

const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);

/** One exact line of a step's change: the field, what it is now, what it becomes. */
export const executionDiffRowSchema = z.object({
  field: z.string().min(1),
  label: z.string().min(1),
  before: scalar,
  after: scalar,
});
export type ExecutionDiffRow = z.infer<typeof executionDiffRowSchema>;

/** The object a step lands on. `platform` is `continuum` for a Live-internal change. */
export const executionTargetSchema = z.object({
  platform: z.string().min(1),
  level: z.string().min(1),
  id: z.string().min(1),
  name: z.string().min(1),
  /** A Live module the step writes into, when it does (a locked module is never touched). */
  moduleId: uuid.optional(),
  /**
   * The ad account's currency (ISO 4217), read from the platform when the plan is built: a row's
   * money stays in the platform's own minor units (the read-back compares them) and is said in
   * this currency (executionDiffRowWords). Null or absent: not known, the figure goes bare.
   */
  currency: z.string().min(3).max(3).nullable().optional(),
  /**
   * The connected ad account's name (its alias in Continuum, else the platform's name), read when
   * the plan is built: the card says it before the object («Cuenta de prueba · Campaña A»).
   * Absent on plans built before it was kept: the card names the object alone.
   */
  accountName: z.string().min(1).max(200).nullable().optional(),
});
export type ExecutionTarget = z.infer<typeof executionTargetSchema>;

export const executionDiffSchema = z.object({
  target: executionTargetSchema.nullable(),
  rows: z.array(executionDiffRowSchema),
});
export type ExecutionDiff = z.infer<typeof executionDiffSchema>;

export const EXECUTION_CHECK_KEYS = [
  'naming',
  'budget',
  'pixel',
  'utm',
  'dates',
  'voice',
  'format',
  'module_lock',
  'access',
  'credits',
  /** A planner fix: the post still stands where the fix expects it (failed, not unconfirmed…). */
  'planner',
  /** An Optimizer portfolio: none of its ad sets is held by another portfolio (it would move). */
  'optimizer_claims',
] as const;
export const executionCheckKeySchema = z.enum(EXECUTION_CHECK_KEYS);
export type ExecutionCheckKey = z.infer<typeof executionCheckKeySchema>;

/** `skipped` = the check does not apply or could not run: never green. A red blocks approval. */
export const executionCheckSchema = z.object({
  key: executionCheckKeySchema,
  status: z.enum(['green', 'yellow', 'red', 'skipped']),
  reason: liveLocalizedSchema,
  /** The step it judged; null for a check of the whole plan (credits). */
  stepId: z.string().nullable(),
});
export type ExecutionCheck = z.infer<typeof executionCheckSchema>;

/** The roles of a brand's team (Settings → Miembros), as the server names them. */
export const EXECUTION_TEAM_ROLES = ['owner', 'admin', 'operator', 'viewer', 'client'] as const;
export const executionTeamRoleSchema = z.enum(EXECUTION_TEAM_ROLES);
export type ExecutionTeamRole = z.infer<typeof executionTeamRoleSchema>;

/**
 * How long a recommended plan waits for a decision (owner 2027-01-01): 48 h from when it was
 * proposed. After that it leaves the board as «Venció» — a discard with its reason, never a
 * deletion — and it may be proposed again with today's figures.
 */
export const EXECUTION_OPEN_HOURS = 48;

/**
 * Why a plan left the board with nobody's «Descartar» (owner 2027-01-01): it expired, a newer plan
 * on the same object replaced it, or it no longer applies. Only a person's «Descartar» is a
 * rejection; a plan settled for one of these reasons may be proposed again.
 */
export const EXECUTION_SETTLED_CODES = ['expired', 'replaced', 'no_longer_applies'] as const;
export type ExecutionSettledCode = (typeof EXECUTION_SETTLED_CODES)[number];

export const executionDiscardReasonSchema = z.object({
  code: z.enum(EXECUTION_SETTLED_CODES),
  /** no_longer_applies: what no longer applies («Ya no aplica: …»), in both languages. */
  detail: liveLocalizedSchema.optional(),
  /** replaced: the newer plan that replaced it. */
  replacedBy: z.object({ executionId: z.string().min(1), title: z.string().min(1) }).optional(),
  /** expired: it had been approved and was waiting for an admin (its figures were stale by then). */
  waitedFor: z.enum(['admin']).optional(),
});
export type ExecutionDiscardReason = z.infer<typeof executionDiscardReasonSchema>;

/** Who must approve. Today any member of the brand may (owner decision 2026-12-15). */
export const executionApprovalSchema = z.object({
  rule: z.literal('any_member'),
  /** Reasons the plan carries for a careful look (paid_manage's own admin reasons, reds). */
  reasons: z.array(z.string()),
  approvedBy: uuid.nullable(),
  approvedByName: z.string().nullable().optional(),
  /**
   * The approver's role on the brand's team, filled on a read as the name is: the approve card
   * says «Lo aprobó Ana (operador)». Null when the name is hidden (a hidden staff account) or the
   * approver is no longer on the team; absent from a server that does not send it. Never stored.
   */
  approvedByRole: executionTeamRoleSchema.nullable().optional(),
  /**
   * Whether the reader may withdraw the plan now («Descartar» while it waits for an admin): it
   * waits for an admin, no step has run (nothing reached the platform), and the reader approved it
   * or is an admin. Filled on a read, for that reader; absent from a server that does not take a
   * withdrawal, so a card shows no «Descartar» there. Never stored.
   */
  withdrawable: z.boolean().optional(),
  approvedAt: z.string().nullable(),
  note: z.string().nullable(),
  /** The note that let the reds through, when there were reds. */
  exceptionNote: z.string().nullable(),
  /**
   * Approved by a member, and a step needs an admin too (an activation, a raise past the brand's
   * limit, a brand with an approval chain): nothing runs until an admin approves it as well.
   */
  waitingFor: z.enum(['admin']).nullable().optional(),
  /** When it began to wait for an admin: its 48 h restart there (F9, 2027-01-02). */
  waitingSince: z.string().nullable().optional(),
  /**
   * When a draft was sent for a decision, when that came after it was proposed: what a newer plan
   * is measured against for a replacement. Absent = sent when proposed (`createdAt`).
   */
  submittedAt: z.string().nullable().optional(),
  /** paid_manage's own reasons the admin is asked for. */
  adminReasons: z.array(z.string()).optional(),
  /** The admin who approved it (the steps run as them). */
  adminApprovedBy: uuid.nullable().optional(),
  /** "Descartar": nobody runs it; the tab and the chat keep it as discarded. */
  discardedAt: z.string().nullable().optional(),
  discardedBy: uuid.nullable().optional(),
  /**
   * The display name of the person who discarded it («Descartado por Ana R.»), filled on a read
   * from `discardedBy` as `approvedByName` is. Never an email. Null when the name is hidden (a
   * hidden staff account) or unknown; absent for a plan set aside by itself. Never stored.
   */
  discardedByName: z.string().nullable().optional(),
  /** Set when nobody discarded it (expired, replaced, no longer applies); absent = a person did. */
  discardReason: executionDiscardReasonSchema.optional(),
});
export type ExecutionApproval = z.infer<typeof executionApprovalSchema>;

export const executionImpactSchema = z.object({
  /** The proposer's sentence about the expected effect (never a figure invented here). */
  text: z.string().min(1).max(600),
  /** The metric the 7/14-day measurement reads (cost_per_result, spend, results…). */
  metric: z.string().min(1).max(60).nullable(),
  /** Which way is better for that metric. */
  better: z.enum(['up', 'down']).nullable(),
});
export type ExecutionImpact = z.infer<typeof executionImpactSchema>;

// ── The class of a change (spec 2026-12-25 §2) ───────────────────────────────────────────────

/**
 * What approving a change does, decided by the server from what paid_manage accepts — never read
 * off the sentence:
 *   reversible    it applies (Meta: budgets up to the brand's limit, cuts, bids, targeting,
 *                 dates, pauses, copy, duplicates, paused creations; Google: budget, status)
 *   needs_admin   it waits for an admin (an activation, a raise past the limit, an approval chain)
 *   irreversible  it applies after a second warning (archive, sent conversions, a deleted
 *                 audience, a Google Ads creation — which the card then offers to pause)
 *   task          Continuum cannot do it: it goes to a person with an owner and a date
 */
export const CHANGE_CLASSES = ['reversible', 'needs_admin', 'irreversible', 'task'] as const;
export const changeClassSchema = z.enum(CHANGE_CLASSES);
export type ChangeClass = z.infer<typeof changeClassSchema>;

const GOOGLE_CREATES: ReadonlySet<string> = new Set([
  'create_campaign',
  'create_ad_group',
  'add_keywords',
]);
const NO_WAY_BACK_WRITES: ReadonlySet<string> = new Set(['send_conversions', 'delete_audience']);

/**
 * The class of one step, from its write and paid_manage's own admin reasons (its preview's
 * approval_reasons, which it lists whoever previews).
 */
export function changeClassOf(input: {
  kind: ExecutorKind;
  write?: string;
  params?: Record<string, unknown>;
  approvalReasons: readonly string[];
}): ChangeClass {
  if (input.kind === 'human_task') return 'task';
  if (input.approvalReasons.length > 0) return 'needs_admin';
  const params = input.params ?? {};
  const changes =
    params.changes && typeof params.changes === 'object'
      ? (params.changes as Record<string, unknown>)
      : {};
  if (input.write === 'update_entity' && changes.status === 'ARCHIVED') return 'irreversible';
  if (input.write && NO_WAY_BACK_WRITES.has(input.write)) return 'irreversible';
  if (input.write === 'google_ads' && GOOGLE_CREATES.has(String(params.op))) return 'irreversible';
  return 'reversible';
}

/**
 * A budget move (spec §5): every cut before every raise, so the brand never spends more than it
 * did, even for a moment. Within cuts and within raises (and everything else, last) the proposer's
 * order holds. `moveOf` reads one item's before → after budget, or null when it moves no budget.
 */
export function orderCutsFirst<T>(
  items: readonly T[],
  moveOf: (item: T) => { before: number | null; after: number | null } | null,
): T[] {
  const rank = (item: T): number => {
    const move = moveOf(item);
    if (!move || move.before === null || move.after === null || move.before === move.after)
      return 2;
    return move.after < move.before ? 0 : 1;
  };
  return items
    .map((item, index) => ({ item, index, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ item }) => item);
}

// ── Step params, one shape per executor kind ─────────────────────────────────────────────────

/** A paid write through paid_manage's own preview → confirm (never a new write path). */
export const platformChangeParamsSchema = z.object({
  kind: z.literal('platform_change'),
  /** The paid_manage write action (update_entity, duplicate, create_campaign, …). */
  write: z.string().min(1).max(60),
  /** That action's params WITHOUT mode / confirm_token (the executor sets them). */
  params: z.record(z.string(), z.unknown()),
  /**
   * create_ad: the running ad the new one takes over from. Creating pauses nothing; turning the
   * new ad on pauses this one, once the new one is read back active.
   */
  replacesAdId: z.string().min(1).optional(),
  /** The step runs only while the platform shows this ad active (a replaced ad's pause). */
  afterActiveAdId: z.string().min(1).optional(),
});

/** The Live Forge lane: the inbox Action forge_render_propose filed; executing approves it. */
export const forgeRenderParamsSchema = z.object({
  kind: z.literal('forge_render'),
  actionId: uuid,
});

/**
 * A planner fix on a post that did not go out, as Jaina proposes it and a person approves it
 * (owner, 28 Dec): `reschedule_failed` runs the planner's own chain to a new day and time;
 * `format_choice` publishes a video-only post as a Reel; `delivery_check` settles a send that
 * may have landed, on the person's own word (`answer`), after the platform is read. Each is read
 * back from the planner before the card says «Aplicado». Reconnecting is never a step.
 */
export const ORGANIC_STEP_OPS = [
  'approve',
  'reschedule_failed',
  'format_choice',
  'delivery_check',
] as const;
export type OrganicStepOp = (typeof ORGANIC_STEP_OPS)[number];

/** content_create on an existing draft: approve (a dated draft is scheduled by it) or publish. */
export const organicParamsSchema = z
  .object({
    kind: z.literal('organic'),
    draftId: uuid,
    publish: z.boolean().default(false),
    accountId: z.string().min(1).optional(),
    /** Absent = approve, as every step before the planner fixes. */
    op: z.enum(ORGANIC_STEP_OPS).optional(),
    /** `reschedule_failed`: the new day (YYYY-MM-DD) and 24-hour time, in the brand's zone. */
    dayId: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    timeOfDay: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .optional(),
    /** `delivery_check`: what the person said after looking at the account. */
    answer: z.enum(['published', 'not_published']).optional(),
    /**
     * A planner fix: the draft's `updated_at` the plan was read on, set by the plan (never by the
     * proposer). A run that finds another version (the post was sent again, edited, moved) writes
     * nothing and the plan goes back for approval on the version there now.
     */
    expectedUpdatedAt: z.string().min(1).max(64).optional(),
  })
  .superRefine((params, issue) => {
    if (params.op === 'reschedule_failed' && (!params.dayId || !params.timeOfDay))
      issue.addIssue({ code: 'custom', message: 'A reschedule needs dayId and timeOfDay.' });
    if (params.op === 'delivery_check' && !params.answer)
      issue.addIssue({ code: 'custom', message: "A delivery check needs the person's answer." });
  });

/** Whether an organic step is a planner fix, which the card calls applied only once read back. */
export const isPlannerFixStep = (params: { kind: string; op?: OrganicStepOp }): boolean =>
  params.kind === 'organic' && params.op !== undefined && params.op !== 'approve';

/**
 * Whether an organic step publishes a post: a write to the platform, which the card calls applied
 * only once the post is read back (Backend organic_draft_publish `read_back`, apply-reread-3).
 * An approve that only schedules writes nothing to a platform yet.
 */
export const isOrganicPublishStep = (params: {
  kind: string;
  op?: OrganicStepOp;
  publish?: boolean;
}): boolean => params.kind === 'organic' && !isPlannerFixStep(params) && params.publish === true;

/**
 * Whether a step's change was confirmed by reading it back: the platform for a platform change
 * (executionReadConfirms), the planner row for a planner fix — which production files under
 * `receipt` so an older Frontend keeps reading the list (Backend plannerFix.ts PLANNER_METHOD).
 */
export function executionStepConfirmed(step: Pick<ExecutionStep, 'params' | 'result'>): boolean {
  const verification = step.result?.verified;
  if (isPlannerFixStep(step.params)) return verification?.matched === true;
  return executionReadConfirms(verification);
}

/** A task for a person: done when its owner marks it done. */
export const humanTaskParamsSchema = z.object({
  kind: z.literal('human_task'),
  owner: z.object({
    userId: uuid.nullable(),
    name: z.string().min(1).max(120),
    /** `client` → listed under "qué falta del cliente". */
    side: z.enum(['team', 'client']),
  }),
  dueAt: z.string().min(1),
  instructions: z.string().min(1).max(2000),
});

/**
 * What an Optimizer portfolio may do once created: propose moves for a person to approve
 * (`recommend`), only measure (`observe`), or apply its moves in Meta by itself within the limits
 * it carries (`autopilot`, owner PC11 a: only an admin turns it on).
 */
export const OPTIMIZER_PORTFOLIO_APPLY_MODES = ['recommend', 'observe', 'autopilot'] as const;
export const OPTIMIZER_PORTFOLIO_MAX_ADSETS = 50;

/**
 * A portfolio for the Optimizer, created in Continuum from the chat («Arma un portafolio con…»):
 * the Meta account, its name, the objective it is scored on, and the ad sets it enrolls. Creating
 * it groups the ad sets in Continuum and does not touch Meta; it is «Aplicado» once the Optimizer
 * is read again and holds the portfolio with exactly these ad sets (`optimizer_read`).
 */
/** Why a running ad set stayed out of a proposed portfolio. */
export const OPTIMIZER_PORTFOLIO_LEFT_OUT_REASONS = [
  'campaign_budget',
  'in_portfolio',
  'other_result',
  /** Its own budget is a whole-flight total: the Optimizer moves daily budgets only, and the
   *  total would be counted as one day's in the card's «Total diario» and autopilot's daily cap. */
  'lifetime_budget',
] as const;

/** Where autopilot's largest change per cycle comes from (the card says it under the figure). */
export const OPTIMIZER_PORTFOLIO_MAX_CHANGE_SOURCES = ['brand_raise_limit', 'default'] as const;

export const optimizerPortfolioParamsSchema = z
  .object({
    kind: z.literal('optimizer_portfolio'),
    adAccountId: z.string().regex(/^act_\d+$/),
    name: z.string().trim().min(1).max(120),
    objective: OptimizationObjectiveSchema,
    applyMode: z.enum(OPTIMIZER_PORTFOLIO_APPLY_MODES),
    /** The sum of today's budgets of its ad sets, in the account's major units. */
    dailyTotal: z.number().nonnegative(),
    adsets: z
      .array(
        z.object({
          id: z.string().regex(/^\d+$/),
          name: z.string().trim().min(1).max(400),
          /** What it spent in the 7 days the proposal read, in the account's major units. */
          spend7d: z.number().nonnegative().nullable().optional(),
          /** Its cost per result over those days; null when it had no result. */
          costPerResult7d: z.number().nonnegative().nullable().optional(),
          /** Today's daily budget, in the account's major units; null when unread. */
          dailyBudget: z.number().nonnegative().nullable().optional(),
        }),
      )
      .min(1)
      .max(OPTIMIZER_PORTFOLIO_MAX_ADSETS)
      .refine((adsets) => new Set(adsets.map((adset) => adset.id)).size === adsets.length, {
        message: 'An ad set is listed twice.',
      }),
    /**
     * The running ad sets the proposal left out, and why (the card's «Quedan fuera»): its budget is
     * the campaign's, another portfolio holds it, it buys another result, or its budget is a
     * whole-flight total. Never enrolled.
     */
    leftOut: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(400),
          reason: z.enum(OPTIMIZER_PORTFOLIO_LEFT_OUT_REASONS),
          /** The portfolio that holds it (reason in_portfolio), when the reader may see its name. */
          portfolio: z.string().trim().min(1).max(120).nullable().optional(),
        }),
      )
      .max(OPTIMIZER_PORTFOLIO_MAX_ADSETS)
      .optional(),
    /**
     * The limits autopilot applies within (the Optimizer's own guardrails, both required to arm it):
     * the largest share one cycle moves an ad set's budget, over which a move waits for a person;
     * and the most the portfolio applies a day, in the account's major units. A card to recommend
     * or observe may carry them too, so «Ajustar» switches it to autopilot with the brand's own
     * limit; only an autopilot card asks an admin and sends them to the Optimizer.
     */
    autopilot: z
      .object({
        maxChangePct: z.number().gt(0).max(1),
        maxDailyApply: z.number().positive(),
        /**
         * Where the largest change per cycle comes from, said under it on the card: the brand's
         * raise limit (paid_manage's max_increase_pct, read when the card was filed), or the
         * default when that could not be read. Absent on cards filed before it was recorded.
         */
        maxChangeSource: z.enum(OPTIMIZER_PORTFOLIO_MAX_CHANGE_SOURCES).optional(),
      })
      .optional(),
  })
  .superRefine((params, ctx) => {
    if (params.applyMode === 'autopilot' && !params.autopilot)
      ctx.addIssue({
        code: 'custom',
        path: ['autopilot'],
        message: 'Autopilot needs the limits it applies within.',
      });
  });

/**
 * The daily total a portfolio is created with: the sum of its ad sets' own budgets when every one
 * carries it, so a card adjusted before approval («Ajustar» takes an ad set out) never keeps the
 * proposal's total; otherwise the total the proposal stated.
 */
export function optimizerPortfolioDailyTotalOf(params: OptimizerPortfolioParams): number {
  const budgets = params.adsets.map((adset) => adset.dailyBudget);
  if (budgets.some((budget) => budget === null || budget === undefined)) return params.dailyTotal;
  return Math.round(budgets.reduce<number>((sum, budget) => sum + (budget ?? 0), 0) * 100) / 100;
}

export const executionStepParamsSchema = z.discriminatedUnion('kind', [
  platformChangeParamsSchema,
  forgeRenderParamsSchema,
  organicParamsSchema,
  humanTaskParamsSchema,
  optimizerPortfolioParamsSchema,
]);
export type ExecutionStepParams = z.infer<typeof executionStepParamsSchema>;
export type PlatformChangeParams = z.infer<typeof platformChangeParamsSchema>;
export type ForgeRenderParams = z.infer<typeof forgeRenderParamsSchema>;
export type OrganicParams = z.infer<typeof organicParamsSchema>;
export type HumanTaskParams = z.infer<typeof humanTaskParamsSchema>;
export type OptimizerPortfolioParams = z.infer<typeof optimizerPortfolioParamsSchema>;

/** A step as the proposer states it, before the plan is checked. */
export const executionStepDraftSchema = z.object({
  title: z.string().trim().min(1).max(200),
  params: executionStepParamsSchema,
});
export type ExecutionStepDraft = z.infer<typeof executionStepDraftSchema>;

// ── Step, measurement, Execution ─────────────────────────────────────────────────────────────

/**
 * The platform read again after the write (spec §4): each changed field as approved and as read.
 * `receipt` = nothing read the value back (a write the platform offers no read for, a field a read
 * cannot compare): the platform only answered that it took the change. That is never "Aplicado"
 * (firm rule: «Aplicado» only after a confirming re-read) — the card says «Enviado · sin confirmar»
 * — and the executor stores it with `matched: false` (QE-02, 2026-12-31). Rows stored before that
 * carry `matched: true` on a receipt; executionReadConfirms ignores it either way.
 */
export const executionVerificationSchema = z.object({
  at: z.string(),
  /**
   * `planner_read` = the planner's own row read back after a planner fix (no platform write).
   * `optimizer_read` = the Optimizer's own rows read back after a portfolio step (no platform write).
   */
  method: z.enum(['platform_read', 'receipt', 'planner_read', 'optimizer_read']),
  matched: z.boolean(),
  rows: z.array(
    z.object({
      field: z.string().min(1),
      label: z.string().min(1),
      expected: scalar,
      actual: scalar,
    }),
  ),
});
export type ExecutionVerification = z.infer<typeof executionVerificationSchema>;

/**
 * Whether a read-back confirms the write: the platform (or, for a planner fix, the planner) was read
 * again and held the approved value. The platform's own answer (a receipt) never does.
 */
export function executionReadConfirms(
  verification: ExecutionVerification | null | undefined,
): boolean {
  return (
    verification?.matched === true &&
    (verification.method === 'platform_read' ||
      verification.method === 'planner_read' ||
      verification.method === 'optimizer_read')
  );
}

/**
 * Whether a read-back found another value than the one sent (a re-read mismatch, "No se aplicó"),
 * as opposed to a read that could not confirm it. A field the read did not return does not count.
 */
export function executionReadDiffers(
  verification: ExecutionVerification | null | undefined,
): boolean {
  return (verification?.rows ?? []).some(
    (row) => row.actual !== null && row.actual !== row.expected,
  );
}

export const executionStepResultSchema = z.object({
  summary: z.string().min(1),
  /** The platform's (or the source's) id for the write. */
  platformRef: z.string().nullable(),
  at: z.string(),
  /** A platform change is "Aplicado" only with this read-back, matched (executionReadConfirms). */
  verified: executionVerificationSchema.nullable().optional(),
  /** The platform read again after the step was undone: "Deshecho" only with it, matched. */
  undoVerified: executionVerificationSchema.nullable().optional(),
  /** create_ad: the ad it made, read back paused in the ad set that was asked. */
  createdAdId: z.string().min(1).optional(),
  /**
   * optimizer_portfolio: when the Optimizer runs its first cycle on the portfolio (its
   * next_realloc_at, read back with it; enrolling seeds it to now). The card's «Primer análisis» /
   * «Primer ciclo». Null when the read did not carry it.
   */
  nextCycleAt: z.string().min(1).nullable().optional(),
});
export type ExecutionStepResult = z.infer<typeof executionStepResultSchema>;

export const executionStepErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  at: z.string(),
  /** The card's "No se aplicó" reason, in both languages (the card shows the brand's). */
  reason: liveLocalizedSchema.optional(),
  /** create_ad: the platform made this ad but it could not be verified; a retry reads it again. */
  createdAdId: z.string().min(1).optional(),
  /**
   * The re-read that failed the step, when one did (optimizer_portfolio: fewer ad sets stayed in
   * than were asked, and what was created was given back): «6 pedidos · 4 quedaron dentro al
   * releer».
   */
  verified: executionVerificationSchema.optional(),
});
export type ExecutionStepError = z.infer<typeof executionStepErrorSchema>;

export const executionStepSchema = z.object({
  id: uuid,
  position: z.number().int().nonnegative(),
  kind: executorKindSchema,
  title: z.string().min(1),
  params: executionStepParamsSchema,
  status: executionStepStatusSchema,
  diff: executionDiffSchema,
  checks: z.array(executionCheckSchema),
  credits: z.number().int().nonnegative(),
  /**
   * Whether a done step can be undone, and why not when it cannot. `verb: 'pause'` = the way back
   * is to pause what the step created (a Google Ads creation): the card says "Pausar".
   */
  undo: z.object({
    available: z.boolean(),
    reason: z.string().nullable(),
    verb: z.enum(['undo', 'pause']).optional(),
  }),
  /** The server's class of the change (changeClassOf): its buttons and its second warning. */
  changeClass: changeClassSchema.optional(),
  result: executionStepResultSchema.nullable(),
  error: executionStepErrorSchema.nullable(),
  attempts: z.number().int().nonnegative(),
  /** Who marked a human task done. */
  completedBy: uuid.nullable(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
});
export type ExecutionStep = z.infer<typeof executionStepSchema>;

export const EXECUTION_MEASURE_HORIZONS = [7, 14] as const;

export const executionMeasurementSchema = z.object({
  horizonDays: z.union([z.literal(7), z.literal(14)]),
  dueAt: z.string(),
  measuredAt: z.string().nullable(),
  verdict: z.enum(['worked', 'did_not_work', 'inconclusive']).nullable(),
  metric: z.string().nullable(),
  before: z.number().nullable(),
  after: z.number().nullable(),
  /**
   * The ad account's currency (ISO 4217) the reading stated, so a money metric reads «$468 MXN»
   * (executionMoneyCurrency). Absent on measurements taken before it was recorded.
   */
  currency: z.string().min(3).max(3).nullable().optional(),
  note: z.string().nullable(),
});
export type ExecutionMeasurement = z.infer<typeof executionMeasurementSchema>;

export const executionActorSchema = z.object({
  agent: z.enum(['jaina', 'mcp', 'user', 'optimizer', 'system']),
  userId: uuid.nullable(),
});
export type ExecutionActor = z.infer<typeof executionActorSchema>;

/** The longest reason the card prints after «Por qué:» (executionWhyOf clips to it). */
export const EXECUTION_WHY_MAX = 400;

/**
 * The reason a plan gives, as the card prints it after «Por qué:»: one trimmed line, clipped to
 * EXECUTION_WHY_MAX with an ellipsis; undefined when there is none.
 */
export function executionWhyOf(text: string | null | undefined): string | undefined {
  const line = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!line) return undefined;
  return line.length > EXECUTION_WHY_MAX
    ? `${line.slice(0, EXECUTION_WHY_MAX - 1).trimEnd()}…`
    : line;
}

export const executionSchema = z.object({
  id: uuid,
  brandId: uuid,
  title: z.string().min(1),
  summary: z.string().nullable(),
  source: executionSourceSchema,
  category: executionCategorySchema,
  status: executionStatusSchema,
  steps: z.array(executionStepSchema),
  /** Every step's checks plus the plan's own (credits). */
  checks: z.array(executionCheckSchema),
  credits: executionCreditsSchema,
  approval: executionApprovalSchema,
  expectedImpact: executionImpactSchema.nullable(),
  /**
   * Why this change, in one line from the figures read (the recommendation's reason or the
   * agent's): the card prints it after «Por qué:». Absent on older plans: the card shows
   * «Impacto esperado» instead.
   */
  why: z.string().min(1).max(EXECUTION_WHY_MAX).optional(),
  requestedBy: executionActorSchema,
  sessionRef: liveSessionRefSchema.nullable(),
  /** When it runs; null = as soon as it is approved. */
  scheduledFor: z.string().nullable(),
  measurements: z.array(executionMeasurementSchema),
  /** An Optimizer change or a decided Recommended action: shown, never run from here. */
  readOnly: z.boolean(),
  /** The row a read-only item mirrors. */
  sourceRef: z
    .object({ kind: z.enum(['live_action', 'optimizer_action']), id: z.string().min(1) })
    .nullable(),
  executedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** The brand's language (brand_profiles.content_language): the card speaks it to every reader. */
  language: z.enum(['es', 'en']).optional(),
});
export type Execution = z.infer<typeof executionSchema>;

export const EXECUTION_EVENT_KINDS = [
  'proposed',
  'edited',
  'submitted',
  'approved',
  'scheduled',
  'started',
  'step_started',
  'step_done',
  'step_waiting',
  'step_completed',
  'step_failed',
  'step_retried',
  'dry_run',
  'charged',
  'finished',
  'undone',
  'undo_failed',
  'measured',
] as const;
export const executionEventKindSchema = z.enum(EXECUTION_EVENT_KINDS);
export type ExecutionEventKind = z.infer<typeof executionEventKindSchema>;

/** One line of the log: appended, never rewritten. */
export const executionEventSchema = z.object({
  id: uuid,
  executionId: uuid,
  stepId: uuid.nullable(),
  kind: executionEventKindSchema,
  actor: executionActorSchema,
  /** One line: what happened ("paid_manage update_entity · daily_budget 800 → 1200"). */
  detail: z.string().nullable(),
  data: z.record(z.string(), z.unknown()),
  at: z.string(),
});
export type ExecutionEvent = z.infer<typeof executionEventSchema>;

// ── Proposal (chat, MCP, manual) ─────────────────────────────────────────────────────────────

export const EXECUTION_MAX_STEPS = 12;

export const executionProposalSchema = z.object({
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().max(2000).optional(),
  source: executionSourceSchema.default('manual'),
  category: executionCategorySchema.default('change'),
  steps: z.array(executionStepDraftSchema).min(1).max(EXECUTION_MAX_STEPS),
  scheduledFor: isoInstant.optional(),
  expectedImpact: executionImpactSchema.optional(),
  /** Why, in one line from the figures read: the card's «Por qué:» (executionWhyOf clips it). */
  why: z.string().trim().max(2000).optional(),
  sessionRef: liveSessionRefSchema.optional(),
  /** The click's own key: the same key files the same Execution once. */
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});
export type ExecutionProposal = z.input<typeof executionProposalSchema>;
export type ExecutionProposalParsed = z.infer<typeof executionProposalSchema>;

// ── HTTP ─────────────────────────────────────────────────────────────────────────────────────

export const LIVE_EXECUTIONS_HTTP_PATHS = {
  /** GET ?brandId=&view=active|history|week|blockers → ExecutionListResponse. POST → create. */
  list: '/api/live/execute/executions',
  /** GET ?brandId= → ExecutionResponse (with its events). PATCH ExecutionEditRequest. */
  one: '/api/live/execute/executions/:id',
  /** POST {brandId} → ExecutionResponse: draft → pending_approval. */
  submit: '/api/live/execute/executions/:id/submit',
  /** POST ExecutionApproveRequest → ExecutionResponse ("Aprobar" or "Aprobar y ejecutar"). */
  approve: '/api/live/execute/executions/:id/approve',
  /** POST ExecutionRunRequest → ExecutionResponse (dryRun: previews only, writes nothing). */
  execute: '/api/live/execute/executions/:id/execute',
  /** POST ExecutionRunRequest → ExecutionResponse: runs one failed step again. */
  retry: '/api/live/execute/executions/:id/steps/:stepId/retry',
  /** POST {brandId, note?} → ExecutionResponse: a human task's owner marks it done. */
  complete: '/api/live/execute/executions/:id/steps/:stepId/complete',
  /** POST ExecutionUndoRequest → ExecutionResponse. */
  undo: '/api/live/execute/executions/:id/undo',
  /** POST {brandId} → ExecutionResponse: takes every measurement that is due now. */
  measure: '/api/live/execute/executions/:id/measure',
  /** POST {brandId} → ExecutionResponse: "Descartar" — nobody runs it. */
  discard: '/api/live/execute/executions/:id/discard',
  /** GET ?brandId= → ExecutionTeamResponse: who a task can go to ("Crear tarea"). */
  team: '/api/live/execute/executions/team',
} as const;
export type LiveExecutionsHttpPathName = keyof typeof LIVE_EXECUTIONS_HTTP_PATHS;

export function liveExecutionsHttpPath(
  name: LiveExecutionsHttpPathName,
  id?: string,
  stepId?: string,
): string {
  let path: string = LIVE_EXECUTIONS_HTTP_PATHS[name];
  if (id !== undefined) path = path.replace(':id', encodeURIComponent(id));
  if (stepId !== undefined) path = path.replace(':stepId', encodeURIComponent(stepId));
  return path;
}

export const executionListViewSchema = z.enum(['active', 'history', 'week', 'blockers']);
export type ExecutionListView = z.infer<typeof executionListViewSchema>;

/** The caller's standing: any member of the brand approves (one rule, App/live/execute). */
export const executionAccessSchema = z.object({
  canApprove: z.boolean(),
  canPropose: z.boolean(),
  /** An admin or owner: approves a change that waits for an admin. */
  canApproveAdmin: z.boolean().optional(),
});
export type ExecutionAccess = z.infer<typeof executionAccessSchema>;

export const executionListResponseSchema = z.object({
  view: executionListViewSchema,
  executions: z.array(executionSchema),
  access: executionAccessSchema,
  /** Counts per status over this brand's own Executions (read-only mirrors excluded). */
  counts: z.record(z.string(), z.number().int().nonnegative()),
  /** Mirrors that could not be read (the Optimizer's log, the inbox), and why. */
  unavailable: z.array(z.object({ source: executionSourceSchema, reason: z.string() })),
});
export type ExecutionListResponse = z.infer<typeof executionListResponseSchema>;

/**
 * Who a task can be handed to: the brand's members (a client member owes the client's tasks). A
 * task always has its person (spec 2026-12-25 §2): "Por asignar" is how tasks were lost.
 */
export const executionTeamMemberSchema = z.object({
  userId: uuid,
  name: z.string().min(1),
  side: z.enum(['team', 'client']),
  /** The person asking: the form offers them first ("Yo"). */
  you: z.boolean(),
});
export type ExecutionTeamMember = z.infer<typeof executionTeamMemberSchema>;

export const executionTeamResponseSchema = z.object({
  members: z.array(executionTeamMemberSchema),
});
export type ExecutionTeamResponse = z.infer<typeof executionTeamResponseSchema>;

export const executionCreateRequestSchema = z.object({
  brandId: uuid,
  proposal: executionProposalSchema,
  /** "Mandar a Ejecutar" → true (pending_approval); "Editar" keeps a draft → false. */
  submit: z.boolean().default(true),
});
export type ExecutionCreateRequest = z.input<typeof executionCreateRequestSchema>;

export const executionEditRequestSchema = z.object({
  brandId: uuid,
  title: z.string().trim().min(1).max(200).optional(),
  summary: z.string().trim().max(2000).optional(),
  steps: z.array(executionStepDraftSchema).min(1).max(EXECUTION_MAX_STEPS).optional(),
  scheduledFor: isoInstant.nullable().optional(),
  expectedImpact: executionImpactSchema.nullable().optional(),
});
export type ExecutionEditRequest = z.input<typeof executionEditRequestSchema>;

export const executionBrandRequestSchema = z.object({ brandId: uuid });
export type ExecutionBrandRequest = z.infer<typeof executionBrandRequestSchema>;

export const executionApproveRequestSchema = z.object({
  brandId: uuid,
  note: z.string().trim().max(1000).optional(),
  /** Required when the plan holds a red check: why it goes ahead anyway. */
  exceptionNote: z.string().trim().min(10).max(1000).optional(),
  /** "Aprobar y ejecutar": run it now (unless it is scheduled for later). */
  execute: z.boolean().default(false),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});
export type ExecutionApproveRequest = z.input<typeof executionApproveRequestSchema>;

export const executionRunRequestSchema = z.object({
  brandId: uuid,
  /** Previews every step and writes nothing (no confirm, no charge). */
  dryRun: z.boolean().default(false),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});
export type ExecutionRunRequest = z.input<typeof executionRunRequestSchema>;

export const executionCompleteRequestSchema = z.object({
  brandId: uuid,
  note: z.string().trim().max(1000).optional(),
});
export type ExecutionCompleteRequest = z.input<typeof executionCompleteRequestSchema>;

export const executionUndoRequestSchema = z.object({
  brandId: uuid,
  /** Undo only these done steps; absent = every undoable done step, last first. */
  stepIds: z.array(uuid).min(1).max(EXECUTION_MAX_STEPS).optional(),
});
export type ExecutionUndoRequest = z.input<typeof executionUndoRequestSchema>;

export const executionResponseSchema = z.object({
  execution: executionSchema,
  events: z.array(executionEventSchema),
  access: executionAccessSchema,
});
export type ExecutionResponse = z.infer<typeof executionResponseSchema>;

// ── The chat card (Jaina / Live stream frame) ────────────────────────────────────────────────

/** The frame Jaina emits when it proposes an Execution; the Live chat draws it as a card. */
export const LIVE_EXECUTION_PLAN_FRAME_TYPE = 'live.execution_plan' as const;

/**
 * The buttons a chat card may show. `approve_and_execute` is "Aplicar en Meta/Google" (or "Crear
 * tarea" for a task), `edit` is "Ajustar", `discard` is "Descartar". `send_to_execute` ("Mandar a
 * Ejecutar") is kept for older frames only: it said nothing about what would happen (spec §3).
 */
export const EXECUTION_CARD_ACTIONS = [
  'approve_and_execute',
  'send_to_execute',
  'edit',
  'discard',
] as const;

/** The buttons an agent's plan card shows today: "Aplicar en Meta/Google", "Ajustar", "Descartar". */
export const EXECUTION_PLAN_CARD_ACTIONS = ['approve_and_execute', 'edit', 'discard'] as const;
export const executionCardActionSchema = z.enum(EXECUTION_CARD_ACTIONS);
export type ExecutionCardAction = z.infer<typeof executionCardActionSchema>;

export const liveExecutionPlanFrameSchema = z.object({
  /** One part per Execution: a re-plan replaces the card it corrects. */
  partId: z.string().min(1),
  execution: executionSchema,
  actions: z.array(executionCardActionSchema),
  access: executionAccessSchema,
});
export type LiveExecutionPlanFrame = z.infer<typeof liveExecutionPlanFrameSchema>;

// ── Pure helpers ─────────────────────────────────────────────────────────────────────────────

// ── The card's state, in the brand's language (spec §6) ───────────────────────────────────────

export const EXECUTION_CARD_STATES = [
  'to_approve',
  'applying',
  'waiting_admin',
  'applied',
  /** Done on the platform's word, but nothing read it back: «Enviado · sin confirmar». */
  'sent_unconfirmed',
  'not_applied',
  'undone',
  /** The undo was sent and taken, but nothing read it back. */
  'undo_unconfirmed',
  'task_open',
  'task_done',
  'discarded',
] as const;
export type ExecutionCardState = (typeof EXECUTION_CARD_STATES)[number];

const isTaskOnly = (execution: Pick<Execution, 'steps'>) =>
  execution.steps.length > 0 && execution.steps.every((step) => step.kind === 'human_task');

/**
 * What the card says, from the Execution alone. "Aplicado" needs every platform change (a
 * published post included) read back and matched; one whose read found another value is "No se
 * aplicó"; one that ran on the platform's word alone is «Enviado · sin confirmar», never
 * "Aplicado" nor "No se aplicó" (it was sent). "Deshecho" likewise needs the undo read back. A
 * task is open until its owner marks it done — never "applying" or "in progress".
 */
export function executionCardStateOf(
  execution: Pick<Execution, 'status' | 'steps' | 'approval'>,
): ExecutionCardState {
  if (execution.approval.discardedAt) return 'discarded';
  if (isTaskOnly(execution)) return execution.status === 'done' ? 'task_done' : 'task_open';
  switch (execution.status) {
    case 'draft':
    case 'pending_approval':
      return 'to_approve';
    case 'scheduled':
      return execution.approval.waitingFor === 'admin' ? 'waiting_admin' : 'applying';
    case 'running':
      return 'applying';
    case 'failed':
      return 'not_applied';
    case 'undone': {
      const unconfirmed = execution.steps.some(
        (step) =>
          (step.kind === 'platform_change' || step.kind === 'optimizer_portfolio') &&
          step.status === 'undone' &&
          !executionReadConfirms(step.result?.undoVerified),
      );
      return unconfirmed ? 'undo_unconfirmed' : 'undone';
    }
    case 'done': {
      const written = execution.steps.filter(
        (step) =>
          (step.kind === 'platform_change' ||
            step.kind === 'optimizer_portfolio' ||
            isPlannerFixStep(step.params) ||
            isOrganicPublishStep(step.params)) &&
          step.status === 'done',
      );
      if (written.some((step) => executionReadDiffers(step.result?.verified))) return 'not_applied';
      return written.every(executionStepConfirmed) ? 'applied' : 'sent_unconfirmed';
    }
  }
}

/** Where the plan's changes land: Meta, Google, or neither (a task, a Forge render, a post). */
export function executionPlatformOf(
  execution: Pick<Execution, 'steps'>,
): 'meta' | 'google' | null {
  for (const step of execution.steps) {
    if (step.params.kind !== 'platform_change') continue;
    return step.params.write === 'google_ads' || step.diff.target?.platform === 'google_ads'
      ? 'google'
      : 'meta';
  }
  return null;
}

const PLATFORM_NAME = { meta: 'Meta', google: 'Google' } as const;

/** The spec's own words for each state (§6). */
export function executionCardLabel(
  state: ExecutionCardState,
  context: { language: 'es' | 'en'; platform: 'meta' | 'google' | null; owner: string | null },
): string {
  const where = context.platform ? PLATFORM_NAME[context.platform] : null;
  const owner = context.owner ?? (context.language === 'es' ? 'su responsable' : 'its owner');
  const words: Record<ExecutionCardState, { es: string; en: string }> = {
    to_approve: { es: 'Por aprobar', en: 'To approve' },
    applying: { es: 'Aplicando…', en: 'Applying…' },
    waiting_admin: { es: 'Espera a un administrador', en: 'Waiting for an admin' },
    // A plan with no paid change (a planner fix, a Forge render) lands in no ad platform.
    applied: where
      ? { es: `Aplicado en ${where}`, en: `Applied in ${where}` }
      : { es: 'Aplicado', en: 'Applied' },
    sent_unconfirmed: { es: 'Enviado · sin confirmar', en: 'Sent · not confirmed' },
    not_applied: { es: 'No se aplicó', en: 'Not applied' },
    undone: { es: 'Deshecho', en: 'Undone' },
    undo_unconfirmed: { es: 'Deshacer enviado · sin confirmar', en: 'Undo sent · not confirmed' },
    task_open: { es: `Pendiente de ${owner}`, en: `Waiting on ${owner}` },
    task_done: { es: 'Hecha', en: 'Done' },
    discarded: { es: 'Descartado', en: 'Discarded' },
  };
  return words[state][context.language];
}

/**
 * Where an open plan's 48 h count from: when it began to wait for an admin once a member approved
 * it (F9: the approver gets a full 48 h for the admin), otherwise when it was proposed.
 */
export function executionOpenSinceOf(
  execution: Pick<Execution, 'status' | 'approval' | 'createdAt'>,
): string {
  const { approval } = execution;
  return execution.status === 'scheduled' && approval.waitingFor === 'admin'
    ? (approval.waitingSince ?? approval.approvedAt ?? execution.createdAt)
    : execution.createdAt;
}

/**
 * «Vence en X h si nadie lo aprueba»: a recommended plan a member approved that waits for an admin,
 * with nothing run yet, says how long is left. Null for anything else, a person's own plan (it never
 * expires) or once past (the server sets it aside on its next read).
 */
export function executionWaitNoteOf(
  execution: Pick<Execution, 'status' | 'approval' | 'createdAt' | 'source' | 'readOnly' | 'steps'>,
  language: 'es' | 'en',
  now: Date,
): string | null {
  const { approval } = execution;
  if (execution.source === 'manual' || execution.readOnly || approval.discardedAt) return null;
  if (execution.status !== 'scheduled' || approval.waitingFor !== 'admin') return null;
  if (!execution.steps.every((step) => step.status === 'pending' && step.result === null))
    return null;
  const left =
    Date.parse(executionOpenSinceOf(execution)) + EXECUTION_OPEN_HOURS * 3_600_000 - now.getTime();
  if (!Number.isFinite(left) || left <= 0) return null;
  const hours = Math.ceil(left / 3_600_000);
  return language === 'es'
    ? `Vence en ${hours} h si nadie lo aprueba`
    : `Expires in ${hours} h unless someone approves it`;
}

/**
 * The line under «Descartado» when nobody discarded the plan (owner 2027-01-01): «Venció…»,
 * «Reemplazada por una más nueva: …» or «Ya no aplica: …». Null for a person's «Descartar» and for
 * a plan still open.
 */
export function executionSettledNoteOf(
  execution: Pick<Execution, 'approval'>,
  language: 'es' | 'en',
): string | null {
  const reason = execution.approval.discardedAt ? execution.approval.discardReason : undefined;
  if (!reason) return null;
  const es = language === 'es';
  switch (reason.code) {
    case 'expired':
      if (reason.waitedFor === 'admin')
        return es
          ? 'Venció mientras esperaba a un administrador: sus cifras ya no son las de hoy.'
          : "Expired while it waited for an admin: its figures are no longer today's.";
      return es
        ? `Venció: pasaron ${EXECUTION_OPEN_HOURS} h sin que nadie lo decidiera.`
        : `Expired: ${EXECUTION_OPEN_HOURS} h went by with no decision.`;
    case 'replaced': {
      const lead = es ? 'Reemplazada por una más nueva' : 'Replaced by a newer one';
      return reason.replacedBy ? `${lead}: ${reason.replacedBy.title}` : lead;
    }
    case 'no_longer_applies': {
      const what = reason.detail?.[language];
      if (what) return es ? `Ya no aplica: ${what}` : `No longer applies: ${what}`;
      return es ? 'Ya no aplica' : 'No longer applies';
    }
  }
}

/** The card's language: the brand's, Spanish when the plan predates it (brandLocale.ts). */
export const executionLanguageOf = (execution: Pick<Execution, 'language'>): 'es' | 'en' =>
  execution.language ?? 'es';

// ── A diff row as a person reads it ─────────────────────────────────────────────────────────────
// The row keeps what the platform holds (Meta's budgets in its minor units, as strings; Google
// Ads' micros; Meta's status enum), because the read-back and the stale check compare exactly
// that. The card, the Execute sheet, Claude's card and Jaina's digest say it in the brand's
// language: "Presupuesto diario: $1,00 USD → $1,20 USD", "Estado: Activa → Pausada". Money is
// spelled by the money rule (optimization/money.ts, M1) and scaled by Meta's own offset table
// (optimization/currency.ts: JPY, CLP, COP… have no sub-unit), never by a fixed /100.

/** Meta fields in the account's minor units. */
const META_MONEY_FIELDS: ReadonlySet<string> = new Set([
  'daily_budget',
  'lifetime_budget',
  'bid_amount',
  'spend_cap',
]);
/** Google Ads fields in micros (a millionth of the currency unit, whatever the currency). */
const GOOGLE_MICROS_FIELDS: ReadonlySet<string> = new Set([
  'amount_micros',
  'daily_budget_micros',
  'cpc_bid_micros',
]);

/** Whether a row's field is money on some platform: the Backend reads the account's currency
 *  for the plan only when one is. */
export const isExecutionMoneyField = (field: string): boolean =>
  META_MONEY_FIELDS.has(field) || GOOGLE_MICROS_FIELDS.has(field);

const FIELD_WORDS: Readonly<Record<string, { es: string; en: string }>> = {
  daily_budget: { es: 'Presupuesto diario', en: 'Daily budget' },
  amount_micros: { es: 'Presupuesto diario', en: 'Daily budget' },
  daily_budget_micros: { es: 'Presupuesto diario', en: 'Daily budget' },
  lifetime_budget: { es: 'Presupuesto total', en: 'Lifetime budget' },
  spend_cap: { es: 'Límite de gasto', en: 'Spend cap' },
  bid_amount: { es: 'Puja', en: 'Bid' },
  cpc_bid_micros: { es: 'Puja por clic', en: 'Bid per click' },
  bid_strategy: { es: 'Estrategia de puja', en: 'Bid strategy' },
  status: { es: 'Estado', en: 'Status' },
  name: { es: 'Nombre', en: 'Name' },
  start_time: { es: 'Inicio', en: 'Start' },
  end_time: { es: 'Fin', en: 'End' },
  targeting: { es: 'Segmentación', en: 'Targeting' },
  placements: { es: 'Ubicaciones', en: 'Placements' },
  owner: { es: 'Responsable', en: 'Owner' },
  // A task's date (human_task dueAt), said as a day: «Para cuándo: vie 8 ene».
  due: { es: 'Para cuándo', en: 'Due' },
  // A planner fix (contracts organic ops): the post's day and time, and its format.
  day: { es: 'Día', en: 'Day' },
  format: { es: 'Formato', en: 'Format' },
  // An Optimizer portfolio (optimizerPortfolioParamsSchema).
  portfolio_name: { es: 'Nombre', en: 'Name' },
  portfolio_objective: { es: 'Objetivo', en: 'Objective' },
  portfolio_mode: { es: 'Modo', en: 'Mode' },
  portfolio_daily_total: { es: 'Total diario', en: 'Daily total' },
  portfolio_adsets: { es: 'Conjuntos', en: 'Ad sets' },
  portfolio_max_change_pct: { es: 'Cambio máximo por ciclo', en: 'Largest change per cycle' },
  portfolio_max_daily_apply: { es: 'Tope diario', en: 'Daily cap' },
};

const PORTFOLIO_MODE_WORDS: Readonly<Record<string, { es: string; en: string }>> = {
  recommend: { es: 'Recomendar', en: 'Recommend' },
  observe: { es: 'Solo observar', en: 'Observe only' },
  autopilot: { es: 'Piloto automático', en: 'Autopilot' },
};

/**
 * What a portfolio's mode does in Meta, said the same way on the card and in Jaina's answer.
 * Creating the portfolio only groups the ad sets in Continuum; what reaches Meta is each move a
 * person approves afterwards, which the Optimizer applies and reads back.
 */
const PORTFOLIO_MODE_NOTES: Readonly<
  Record<(typeof OPTIMIZER_PORTFOLIO_APPLY_MODES)[number], LiveLocalized>
> = {
  recommend: {
    es: 'Crear el portafolio no toca Meta. Cada movimiento que apruebes después se aplica en Meta y se relee.',
    en: 'Creating the portfolio does not touch Meta. Every move you approve afterwards is applied in Meta and read back.',
  },
  observe: {
    es: 'Crear el portafolio no toca Meta. Solo observa: mide y no propone movimientos.',
    en: 'Creating the portfolio does not touch Meta. It only observes: it measures and proposes no moves.',
  },
  autopilot: {
    es: 'Crear el portafolio no toca Meta. En piloto automático, el Optimizador aplica los movimientos en Meta por sí solo, dentro de sus límites.',
    en: 'Creating the portfolio does not touch Meta. On autopilot, the Optimizer applies the moves in Meta by itself, within its limits.',
  },
};

/**
 * What the Optimizer holds to on autopilot whatever the caps: a cycle every 24 h (`cycle_interval`'s
 * default, migration 20260624090000) and at most an 8% cut on an ad set still learning
 * (`learningReductionCapPct`, packages/optimization-engine/src/config.ts). The card says it under
 * the two caps it carries.
 */
export const optimizerPortfolioAutopilotRules = (language: 'es' | 'en'): string =>
  language === 'es'
    ? 'Revisa cada 24 h y, en fase de aprendizaje, recorta como máximo 8%.'
    : 'It reviews every 24 h and, while an ad set is learning, cuts 8% at most.';

/** Autopilot applies moves in Meta by itself: only an admin turns it on (RR1 a, owner PC11 a). */
export const optimizerPortfolioNeedsAdmin = (params: Pick<OptimizerPortfolioParams, 'applyMode'>) =>
  params.applyMode === 'autopilot';

export const optimizerPortfolioModeNote = (
  mode: (typeof OPTIMIZER_PORTFOLIO_APPLY_MODES)[number],
): LiveLocalized => PORTFOLIO_MODE_NOTES[mode];

/** The objective a portfolio is scored on, as the Optimizer's own pages name it. */
const PORTFOLIO_OBJECTIVE_WORDS: Readonly<Record<string, { es: string; en: string }>> = {
  purchase: { es: 'Compras', en: 'Purchases' },
  lead: { es: 'Leads', en: 'Leads' },
  conversations: { es: 'Conversaciones', en: 'Conversations' },
  app_install: { es: 'Instalaciones', en: 'App installs' },
  signup: { es: 'Registros', en: 'Sign-ups' },
  traffic: { es: 'Tráfico', en: 'Traffic' },
  link_clicks: { es: 'Clics en el enlace', en: 'Link clicks' },
  clicks: { es: 'Clics', en: 'Clicks' },
  awareness: { es: 'Alcance', en: 'Awareness' },
  thruplays: { es: 'Reproducciones', en: 'ThruPlays' },
  post_engagement: { es: 'Interacción', en: 'Engagement' },
  custom: { es: 'Conversión propia', en: 'Custom conversion' },
};

/** Spanish agrees with the object: la campaña (feminine); el conjunto, el anuncio, el grupo. */
const STATUS_WORDS: Readonly<Record<string, { es: readonly [string, string]; en: string }>> = {
  ACTIVE: { es: ['Activa', 'Activo'], en: 'Active' },
  ENABLED: { es: ['Activa', 'Activo'], en: 'Active' },
  PAUSED: { es: ['Pausada', 'Pausado'], en: 'Paused' },
  ARCHIVED: { es: ['Archivada', 'Archivado'], en: 'Archived' },
  DELETED: { es: ['Eliminada', 'Eliminado'], en: 'Deleted' },
  REMOVED: { es: ['Eliminada', 'Eliminado'], en: 'Removed' },
  // A planner post's states, as the planner says them (la publicación).
  FAILED: { es: ['No salió', 'No salió'], en: 'Did not go out' },
  SCHEDULED: { es: ['Programada', 'Programado'], en: 'Scheduled' },
  APPROVED: { es: ['Aprobada', 'Aprobado'], en: 'Approved' },
  PUBLISHED: { es: ['Publicada', 'Publicado'], en: 'Published' },
  DRAFT: { es: ['Borrador', 'Borrador'], en: 'Draft' },
};
const FEMININE_LEVELS: ReadonlySet<string> = new Set(['campaign', 'task', 'draft']);
const FORMAT_WORDS: Readonly<Record<string, string>> = { reel: 'Reel' };

/** A planner day ("2026-12-31" or "2026-12-31 19:00") as a person reads it: "jue 31 dic · 19:00". */
function plannerDayWords(value: string, language: 'es' | 'en'): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})(?: ([01]\d|2[0-3]):([0-5]\d))?$/.exec(value);
  if (!match) return null;
  const date = new Date(`${match[1]}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC' })
      .format(date)
      .replace('.', '');
  const weekday = part({ weekday: 'short' });
  const month = part({ month: 'short' });
  const day = date.getUTCDate();
  const said = language === 'es' ? `${weekday} ${day} ${month}` : `${weekday}, ${month} ${day}`;
  return match[2] ? `${said} · ${match[2]}:${match[3]}` : said;
}

/** How an amount is spelled once it is in major units: the money rule, digits per locale. */
export type ExecutionMoneyWords = (major: number, currency: string | null) => string;

const numberOf = (value: ExecutionDiffRow['before']): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** A money field's value in major units, or null when the field is not money on this platform. */
function majorOf(
  field: string,
  value: ExecutionDiffRow['before'],
  target: ExecutionTarget | null,
): number | null {
  const platform = target?.platform ?? '';
  const amount = numberOf(value);
  if (amount === null) return null;
  if (GOOGLE_MICROS_FIELDS.has(field) && platform.startsWith('google')) return amount / 1_000_000;
  if (META_MONEY_FIELDS.has(field) && (platform === 'meta' || platform === 'meta_ads'))
    return amount / metaCurrencyOffset(target?.currency ?? null);
  // The Optimizer keeps a portfolio's daily total in major units already.
  if (
    (field === 'portfolio_daily_total' || field === 'portfolio_max_daily_apply') &&
    platform === 'optimizer'
  )
    return amount;
  return null;
}

function valueWords(
  row: ExecutionDiffRow,
  value: ExecutionDiffRow['before'],
  target: ExecutionTarget | null,
  language: 'es' | 'en',
  money: ExecutionMoneyWords,
): string {
  if (value === null) return '—';
  const major = majorOf(row.field, value, target);
  if (major !== null) return money(major, target?.currency ?? null);
  if (row.field === 'status' && typeof value === 'string') {
    const words = STATUS_WORDS[value.toUpperCase()];
    if (words)
      return language === 'en'
        ? words.en
        : words.es[FEMININE_LEVELS.has(target?.level ?? '') ? 0 : 1];
  }
  if (row.field === 'day' && typeof value === 'string') {
    const said = plannerDayWords(value, language);
    if (said) return said;
  }
  // A task's due instant ("2027-01-08T18:00:00.000Z") as its day: never the ISO instant.
  if (row.field === 'due' && typeof value === 'string') {
    const said = plannerDayWords(value.slice(0, 10), language);
    if (said) return said;
  }
  if (row.field === 'format' && typeof value === 'string' && FORMAT_WORDS[value])
    return FORMAT_WORDS[value] as string;
  if (row.field === 'portfolio_max_change_pct' && typeof value === 'number')
    return `${Math.round(value * 100)}%`;
  if (row.field === 'portfolio_mode' && typeof value === 'string' && PORTFOLIO_MODE_WORDS[value])
    return PORTFOLIO_MODE_WORDS[value][language];
  if (
    row.field === 'portfolio_objective' &&
    typeof value === 'string' &&
    PORTFOLIO_OBJECTIVE_WORDS[value]
  )
    return PORTFOLIO_OBJECTIVE_WORDS[value][language];
  if (typeof value === 'boolean') return value ? '✓' : '✗';
  return String(value);
}

/**
 * A diff row in the brand's language: its field's name and both values as a person reads them.
 * `money` spells an amount already in major units; the Frontend passes its screen formatter
 * (locale digits), the Backend the sentence one (formatMoney), which follow the same rule.
 */
export function executionDiffRowWords(
  row: ExecutionDiffRow,
  target: ExecutionTarget | null,
  language: 'es' | 'en',
  money: ExecutionMoneyWords = formatMoney,
): { label: string; before: string; after: string } {
  return {
    label: FIELD_WORDS[row.field]?.[language] ?? row.label,
    before: valueWords(row, row.before, target, language, money),
    after: valueWords(row, row.after, target, language, money),
  };
}

/** One row as one line, for a digest an agent reads: "Presupuesto diario: $1.00 USD → $1.20 USD". */
export function executionDiffRowLine(
  row: ExecutionDiffRow,
  target: ExecutionTarget | null,
  language: 'es' | 'en',
): string {
  const words = executionDiffRowWords(row, target, language);
  return `${words.label}: ${words.before} → ${words.after}`;
}

/** Whether the plan holds a red check (approval then needs an exception note). */
export function executionHasRed(execution: Pick<Execution, 'checks'>): boolean {
  return execution.checks.some((check) => check.status === 'red');
}

/** What the steps leave the Execution as once a run ends. */
export function executionStatusAfterRun(
  steps: readonly Pick<ExecutionStep, 'status'>[],
): 'done' | 'failed' | 'running' {
  if (steps.some((step) => step.status === 'failed')) return 'failed';
  if (steps.some((step) => step.status === 'waiting' || step.status === 'pending'))
    return 'running';
  return 'done';
}

/** The 7- and 14-day measurements an Execution finished at `executedAt` will take. */
export function executionMeasurementsFrom(executedAt: string): ExecutionMeasurement[] {
  const start = Date.parse(executedAt);
  return EXECUTION_MEASURE_HORIZONS.map((horizonDays) => ({
    horizonDays,
    dueAt: new Date(start + horizonDays * 86_400_000).toISOString(),
    measuredAt: null,
    verdict: null,
    metric: null,
    before: null,
    after: null,
    note: null,
  }));
}

/** The verdict of one measurement: a move under 5% either way is inconclusive. */
export function executionVerdictOf(input: {
  before: number | null;
  after: number | null;
  better: 'up' | 'down' | null;
}): ExecutionMeasurement['verdict'] {
  const { before, after, better } = input;
  if (before === null || after === null || better === null || before === 0) return 'inconclusive';
  const change = (after - before) / Math.abs(before);
  if (Math.abs(change) < 0.05) return 'inconclusive';
  const improved = better === 'up' ? change > 0 : change < 0;
  return improved ? 'worked' : 'did_not_work';
}

/**
 * The currency an Execution's measured money is in («$468 MXN»): the one a reading stated, else
 * the account's currency a step's diff carries. Null when neither says (the figure goes without
 * its code).
 */
export function executionMoneyCurrency(
  execution: Pick<Execution, 'measurements' | 'steps'>,
): string | null {
  const read = execution.measurements.find((m) => m.currency)?.currency;
  if (read) return read;
  return execution.steps.find((step) => step.diff.target?.currency)?.diff.target?.currency ?? null;
}

// ── Rows (public.live_executions / _steps / _events)─────────────────────────────────────────

export const liveExecutionRowSchema = z.object({
  id: z.string(),
  brand_id: z.string(),
  status: z.string(),
  source: z.string(),
  category: z.string(),
  title: z.string(),
  idempotency_key: z.string().nullable(),
  requested_by: z.string().nullable(),
  approved_by: z.string().nullable(),
  approved_at: z.string().nullable(),
  scheduled_for: z.string().nullable(),
  executed_at: z.string().nullable(),
  next_measure_at: z.string().nullable(),
  session_agent: z.string().nullable(),
  session_id: z.string().nullable(),
  body: z.unknown(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type LiveExecutionRow = z.infer<typeof liveExecutionRowSchema>;

/** What `body` holds: every Execution field the columns do not (steps live in their own rows). */
export const liveExecutionBodySchema = executionSchema.pick({
  summary: true,
  checks: true,
  credits: true,
  approval: true,
  expectedImpact: true,
  why: true,
  requestedBy: true,
  measurements: true,
  language: true,
});
export type LiveExecutionBody = z.infer<typeof liveExecutionBodySchema>;

export const liveExecutionStepRowSchema = z.object({
  id: z.string(),
  execution_id: z.string(),
  brand_id: z.string(),
  position: z.union([z.number(), z.string()]),
  kind: z.string(),
  status: z.string(),
  attempts: z.union([z.number(), z.string()]),
  body: z.unknown(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type LiveExecutionStepRow = z.infer<typeof liveExecutionStepRowSchema>;

export const liveExecutionStepBodySchema = executionStepSchema.pick({
  title: true,
  params: true,
  diff: true,
  checks: true,
  credits: true,
  undo: true,
  changeClass: true,
  result: true,
  error: true,
  completedBy: true,
  startedAt: true,
  finishedAt: true,
});
export type LiveExecutionStepBody = z.infer<typeof liveExecutionStepBodySchema>;

export const liveExecutionEventRowSchema = z.object({
  id: z.string(),
  execution_id: z.string(),
  brand_id: z.string(),
  step_id: z.string().nullable(),
  kind: z.string(),
  actor_agent: z.string(),
  actor_id: z.string().nullable(),
  detail: z.string().nullable(),
  data: z.unknown(),
  created_at: z.string(),
});
export type LiveExecutionEventRow = z.infer<typeof liveExecutionEventRowSchema>;

/** The next measurement still to take, as the column the ticker reads. */
export function nextMeasureAt(measurements: readonly ExecutionMeasurement[]): string | null {
  return measurements.find((m) => m.measuredAt === null)?.dueAt ?? null;
}

export function liveExecutionToRow(
  execution: Execution,
  idempotencyKey: string | null,
): LiveExecutionRow {
  const body: LiveExecutionBody = {
    summary: execution.summary,
    checks: execution.checks,
    credits: execution.credits,
    approval: execution.approval,
    expectedImpact: execution.expectedImpact,
    ...(execution.why ? { why: execution.why } : {}),
    requestedBy: execution.requestedBy,
    measurements: execution.measurements,
    ...(execution.language ? { language: execution.language } : {}),
  };
  return {
    id: execution.id,
    brand_id: execution.brandId,
    status: execution.status,
    source: execution.source,
    category: execution.category,
    title: execution.title,
    idempotency_key: idempotencyKey,
    requested_by: execution.requestedBy.userId,
    approved_by: execution.approval.approvedBy,
    approved_at: execution.approval.approvedAt,
    scheduled_for: execution.scheduledFor,
    executed_at: execution.executedAt,
    next_measure_at: nextMeasureAt(execution.measurements),
    session_agent: execution.sessionRef?.agent ?? null,
    session_id: execution.sessionRef?.sessionId ?? null,
    body,
    created_at: execution.createdAt,
    updated_at: execution.updatedAt,
  };
}

export function liveExecutionStepToRow(
  step: ExecutionStep,
  execution: Pick<Execution, 'id' | 'brandId'>,
  stamps: { createdAt: string; updatedAt: string },
): LiveExecutionStepRow {
  const body: LiveExecutionStepBody = {
    title: step.title,
    params: step.params,
    diff: step.diff,
    checks: step.checks,
    credits: step.credits,
    undo: step.undo,
    ...(step.changeClass ? { changeClass: step.changeClass } : {}),
    result: step.result,
    error: step.error,
    completedBy: step.completedBy,
    startedAt: step.startedAt,
    finishedAt: step.finishedAt,
  };
  return {
    id: step.id,
    execution_id: execution.id,
    brand_id: execution.brandId,
    position: step.position,
    kind: step.kind,
    status: step.status,
    attempts: step.attempts,
    body,
    created_at: stamps.createdAt,
    updated_at: stamps.updatedAt,
  };
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };
const firstIssue = (error: z.ZodError, fallback: string) => error.issues[0]?.message ?? fallback;

export function liveExecutionStepFromRow(raw: unknown): Parsed<ExecutionStep> {
  const row = liveExecutionStepRowSchema.safeParse(raw);
  if (!row.success) return { ok: false, error: firstIssue(row.error, 'invalid step row') };
  const body = liveExecutionStepBodySchema.safeParse(row.data.body);
  if (!body.success) return { ok: false, error: firstIssue(body.error, 'invalid step body') };
  const step = executionStepSchema.safeParse({
    ...body.data,
    id: row.data.id,
    position: Number(row.data.position),
    kind: row.data.kind,
    status: row.data.status,
    attempts: Number(row.data.attempts),
  });
  return step.success
    ? { ok: true, value: step.data }
    : { ok: false, error: firstIssue(step.error, 'invalid step') };
}

export function liveExecutionFromRows(
  raw: unknown,
  steps: readonly ExecutionStep[],
): Parsed<Execution> {
  const row = liveExecutionRowSchema.safeParse(raw);
  if (!row.success) return { ok: false, error: firstIssue(row.error, 'invalid execution row') };
  const body = liveExecutionBodySchema.safeParse(row.data.body);
  if (!body.success) return { ok: false, error: firstIssue(body.error, 'invalid execution body') };
  const r = row.data;
  const execution = executionSchema.safeParse({
    ...body.data,
    id: r.id,
    brandId: r.brand_id,
    title: r.title,
    source: r.source,
    category: r.category,
    status: r.status,
    steps: [...steps].sort((a, b) => a.position - b.position),
    sessionRef:
      r.session_agent && r.session_id ? { agent: r.session_agent, sessionId: r.session_id } : null,
    scheduledFor: r.scheduled_for,
    readOnly: false,
    sourceRef: null,
    executedAt: r.executed_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });
  return execution.success
    ? { ok: true, value: execution.data }
    : { ok: false, error: firstIssue(execution.error, 'invalid execution') };
}

export function liveExecutionEventToRow(
  event: ExecutionEvent,
  brandId: string,
): LiveExecutionEventRow {
  return {
    id: event.id,
    execution_id: event.executionId,
    brand_id: brandId,
    step_id: event.stepId,
    kind: event.kind,
    actor_agent: event.actor.agent,
    actor_id: event.actor.userId,
    detail: event.detail,
    data: event.data,
    created_at: event.at,
  };
}

export function liveExecutionEventFromRow(raw: unknown): Parsed<ExecutionEvent> {
  const row = liveExecutionEventRowSchema.safeParse(raw);
  if (!row.success) return { ok: false, error: firstIssue(row.error, 'invalid event row') };
  const r = row.data;
  const event = executionEventSchema.safeParse({
    id: r.id,
    executionId: r.execution_id,
    stepId: r.step_id,
    kind: r.kind,
    actor: { agent: r.actor_agent, userId: r.actor_id },
    detail: r.detail,
    data: r.data ?? {},
    at: r.created_at,
  });
  return event.success
    ? { ok: true, value: event.data }
    : { ok: false, error: firstIssue(event.error, 'invalid event') };
}
