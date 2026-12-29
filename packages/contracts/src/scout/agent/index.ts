import { z } from 'zod';
import { automationCommandSchema, automationResultSchema } from './automation';

export * from './automation';

import { SENTINEL_LIST_FILTERS } from './sentinel';

export * from './sentinel';

// Scout wire contracts (plans/074). A Scout is a database row; a wake is a
// short job. Continuum decides WHEN (schedules, inbox, triage, wake rows) and
// signs a WakeRequest to the runtime. The runtime decides HOW: it reads its
// context, runs the model over the Continuum MCP, and closes the wake with
// watchman_manage action=turn_complete. Everything durable is written through
// that one MCP tool, so the runtime keeps no state and these shapes are the whole seam.

export const SCOUT_KINDS = ['organic', 'paid'] as const;
export type ScoutKind = (typeof SCOUT_KINDS)[number];

/** worker = the cheap model every wake starts on; planner = reached only through escalate. */
export const SCOUT_TIERS = ['worker', 'planner'] as const;
export type ScoutTier = (typeof SCOUT_TIERS)[number];

export const SCOUT_MESSAGE_KINDS = ['brief', 'proposal', 'question', 'alert'] as const;

/**
 * What a Scout may do on its own, per class of spending action (plan 074 step 3). off: the
 * tools are not offered. approve: it proposes the exact call, a brand admin approves it, and only
 * that call runs. auto: it runs within its per-wake caps. Every class starts off.
 */
export const SCOUT_AUTONOMY_CLASSES = ['generate', 'render', 'publish'] as const;
export type ScoutAutonomyClass = (typeof SCOUT_AUTONOMY_CLASSES)[number];
export const SCOUT_AUTONOMY_LEVELS = ['off', 'approve', 'auto'] as const;
export type ScoutAutonomyLevel = (typeof SCOUT_AUTONOMY_LEVELS)[number];
export const scoutAutonomySchema = z
  .object({
    generate: z.enum(SCOUT_AUTONOMY_LEVELS).optional(),
    render: z.enum(SCOUT_AUTONOMY_LEVELS).optional(),
    publish: z.enum(SCOUT_AUTONOMY_LEVELS).optional(),
  })
  .strict();
export type ScoutAutonomy = z.infer<typeof scoutAutonomySchema>;

/** A Scout's proposal: the exact MCP call it wants to make, for a brand admin to decide. */
export const scoutProposalInputSchema = z.object({
  kind: z.enum(SCOUT_AUTONOMY_CLASSES),
  tool: z.string().min(1).max(80),
  input: z.record(z.string(), z.unknown()),
  /** What it does and why, in the brand's language: what the admin reads before deciding. */
  summary: z.string().min(1).max(1_000),
});
export type ScoutProposalInput = z.infer<typeof scoutProposalInputSchema>;

export const SCOUT_PROPOSAL_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'executed',
  'failed',
  'expired',
] as const;
export type ScoutProposalStatus = (typeof SCOUT_PROPOSAL_STATUSES)[number];

/** An approved proposal the next wake may carry out: exactly this tool with exactly this input. */
export const scoutApprovedProposalSchema = z
  .object({
    id: z.string(),
    kind: z.enum(SCOUT_AUTONOMY_CLASSES),
    tool: z.string(),
    input: z.record(z.string(), z.unknown()),
    summary: z.string(),
    note: z.string().nullable(),
  })
  .passthrough();
export type ScoutApprovedProposal = z.infer<typeof scoutApprovedProposalSchema>;

export const SCOUT_INBOX_SOURCES = [
  'event',
  'schedule',
  'message',
  'approval',
  'ask',
  'task',
  'feedback',
] as const;

/** Per-tier model choice. Empty = the runtime's Gemini defaults; a provider other than google is BYOK, later. */
export const scoutModelChoiceSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
});
export const scoutModelsSchema = z
  .object({
    worker: scoutModelChoiceSchema.optional(),
    planner: scoutModelChoiceSchema.optional(),
  })
  .passthrough();
export type ScoutModels = z.infer<typeof scoutModelsSchema>;

/** The signed body Continuum POSTs to the runtime's /wake. The token is the bot's, for MCP only — never model context. */
export const scoutWakeRequestSchema = z.object({
  wake_id: z.string().min(1),
  watchman_id: z.string().min(1),
  brand_id: z.string().min(1),
  mcp_url: z.string().url(),
  access_token: z.string().min(1),
  deadline_at: z.string().min(1),
});
export type ScoutWakeRequest = z.infer<typeof scoutWakeRequestSchema>;

export const scoutInboxItemSchema = z
  .object({
    id: z.string(),
    source: z.enum(SCOUT_INBOX_SOURCES),
    event_type: z.string(),
    payload: z.record(z.string(), z.unknown()),
    must_wake: z.boolean(),
    triage: z.enum(['wake', 'later', 'drop']).nullable(),
    triage_reason: z.string().nullable(),
    created_at: z.string(),
  })
  .passthrough();
export type ScoutInboxItem = z.infer<typeof scoutInboxItemSchema>;

export const scoutBudgetSchema = z.object({
  month_spend_usd: z.number(),
  budget_usd: z.number(),
  /** green < 70%, amber 70–100%, red > 100%. Continuum already enforced red when it opened the wake. */
  state: z.enum(['green', 'amber', 'red']),
});

// ── Tasks: standing jobs a person gives a Scout, each bound to one condition ──
// The catalog is closed: every condition type has an evaluator in Continuum's
// sweep (watchman_eval_tasks), so a new type is new code, never model-defined.

export const SCOUT_CONDITION_TYPES = [
  'schedule',
  'posts_scheduled_below',
  'no_post_published',
  'trends_ready',
] as const;
export type ScoutConditionType = (typeof SCOUT_CONDITION_TYPES)[number];

export const scoutConditionSchema = z.discriminatedUnion('type', [
  /** Fires at every occurrence of a 5-field cron, in the Scout's timezone. */
  z.object({ type: z.literal('schedule'), cron: z.string().min(9).max(100) }),
  /** Fewer than `count` approved or scheduled posts in the next `days`. */
  z.object({
    type: z.literal('posts_scheduled_below'),
    count: z.number().int().min(1).max(50),
    days: z.number().int().min(1).max(30),
  }),
  /** Nothing published in the last `days`. */
  z.object({ type: z.literal('no_post_published'), days: z.number().int().min(1).max(60) }),
  /** A trends generation finished since the task last fired. */
  z.object({ type: z.literal('trends_ready') }),
]);
export type ScoutCondition = z.infer<typeof scoutConditionSchema>;

/** Who a task's reports go to. Set by a person; the model can neither read the addresses nor change them. */
export const scoutDeliverSchema = z.object({
  emails: z.array(z.string().email()).max(10).default([]),
  member_user_ids: z.array(z.string().uuid()).max(20).default([]),
});

export const scoutTaskInputSchema = z.object({
  title: z.string().min(1).max(120),
  /** What to do when the condition fires, in plain words. */
  instruction: z.string().min(1).max(2_000),
  condition: scoutConditionSchema,
  deliver: scoutDeliverSchema.optional(),
  /** Default true: a report is held until a person releases it. */
  review: z.boolean().optional(),
  /** State conditions only: how often the sweep checks (default 60). */
  check_minutes: z.number().int().min(15).max(1_440).optional(),
  /** State conditions only: the least time between two fires (default 1440). */
  cooldown_minutes: z.number().int().min(60).max(43_200).optional(),
});
export type ScoutTaskInput = z.infer<typeof scoutTaskInputSchema>;

export const scoutTaskPatchSchema = scoutTaskInputSchema
  .partial()
  .extend({ active: z.boolean().optional() });

/** A task as the model sees it: no recipient addresses. */
export const scoutTaskViewSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    instruction: z.string(),
    condition: scoutConditionSchema,
    review: z.boolean(),
    has_recipients: z.boolean(),
    last_fired_at: z.string().nullable(),
  })
  .passthrough();

/** The bot's report for a task: emailed to the task's recipients, or held for review. */
export const scoutReportInputSchema = z.object({
  task_id: z.string().uuid(),
  subject: z.string().min(1).max(200),
  body_md: z.string().min(1).max(20_000),
});

/** An FDM's settings for one Scout. Every field optional; at least one must be given. */
export const scoutConfigureInputSchema = z
  .object({
    status: z.enum(['active', 'paused']).optional(),
    name: z.string().min(1).max(80).optional(),
    instructions: z.string().max(8_000).optional(),
    timezone: z.string().min(1).max(64).optional(),
    budget_usd_month: z.number().min(0).max(1_000).optional(),
    home_destination_id: z.string().uuid().nullable().optional(),
    models: scoutModelsSchema.optional(),
    /** Merged into the current levels: a class left out keeps its level. */
    autonomy: scoutAutonomySchema.optional(),
  })
  .strict();
export type ScoutConfigureInput = z.infer<typeof scoutConfigureInputSchema>;

export const SCOUT_REPORT_STATUSES = ['held', 'sending', 'sent', 'partial', 'failed'] as const;

/** A person's feedback. It never wakes the Scout; the next wake folds it into Lessons. */
export const scoutFeedbackInputSchema = z.object({
  text: z.string().min(1).max(2_000),
  rating: z.enum(['up', 'down']).optional(),
  report_id: z.string().uuid().optional(),
});

/** watchman_manage action=context result: everything one wake needs, in one call. */
export const scoutContextSchema = z
  .object({
    wake: z.object({
      id: z.string(),
      reason: z.string(),
      attempt: z.number(),
      deadline_at: z.string().nullable(),
    }),
    watchman: z.object({
      id: z.string(),
      brand_id: z.string(),
      name: z.string(),
      kind: z.enum(SCOUT_KINDS),
      instructions: z.string(),
      timezone: z.string(),
      models: scoutModelsSchema,
      autonomy: scoutAutonomySchema.default({}),
    }),
    memory: z.object({ text: z.string(), version: z.number().int() }),
    inbox: z.array(scoutInboxItemSchema),
    watch_rules: z.array(z.record(z.string(), z.unknown())),
    schedules: z.array(z.record(z.string(), z.unknown())),
    tasks: z.array(scoutTaskViewSchema).default([]),
    /** Approved, not yet carried out, not expired. */
    proposals: z.array(scoutApprovedProposalSchema).default([]),
    budget: scoutBudgetSchema,
    /** ISO time in the Scout's timezone, so the model never guesses the clock. */
    now_local: z.string(),
  })
  .passthrough();
export type ScoutContext = z.infer<typeof scoutContextSchema>;

/** One model call's usage. Token fields the provider did not report stay undefined, never 0. */
export const scoutModelUsageSchema = z.object({
  tier: z.enum(SCOUT_TIERS),
  provider: z.string(),
  model: z.string(),
  input_tokens: z.number().int().nonnegative().optional(),
  cached_input_tokens: z.number().int().nonnegative().optional(),
  output_tokens: z.number().int().nonnegative().optional(),
  reasoning_tokens: z.number().int().nonnegative().optional(),
});
export type ScoutModelUsage = z.infer<typeof scoutModelUsageSchema>;

/** watchman_manage action=turn_complete `turn`: acks the wake's inbox, writes memory (compare-and-set), records usage. */
export const scoutTurnCompleteInputSchema = z.object({
  wake_id: z.string().min(1),
  status: z.enum(['completed', 'failed']),
  /** Full replacement memory text; omit to leave memory unchanged. */
  memory: z
    .object({ text: z.string().max(16_000), base_version: z.number().int().nonnegative() })
    .optional(),
  note_to_self: z.string().max(4_000).optional(),
  escalated: z.boolean().optional(),
  escalation_reason: z.string().max(1_000).optional(),
  usage: z.array(scoutModelUsageSchema).max(200),
  error: z.string().max(4_000).optional(),
  /** Where the wake's time went: the whole run, and each model step. */
  timing: z
    .object({
      wall_ms: z.number().int().nonnegative(),
      step_ms: z.array(z.number().int().nonnegative()).max(200),
      prefetch_ms: z.number().int().nonnegative().optional(),
    })
    .optional(),
});
export type ScoutTurnCompleteInput = z.infer<typeof scoutTurnCompleteInputSchema>;

export const scoutMessageInputSchema = z.object({
  kind: z.enum(SCOUT_MESSAGE_KINDS),
  text: z.string().min(1).max(4_000),
  links: z
    .array(z.object({ label: z.string().min(1), url: z.string().url() }))
    .max(10)
    .optional(),
});

export const scoutWatchRuleInputSchema = z.object({
  event_type: z.string().min(1),
  match: z.record(z.string(), z.unknown()).optional(),
  path: z.string().min(1).optional(),
  op: z.enum(['gt', 'gte', 'lt', 'lte']).optional(),
  value: z.number().optional(),
  note: z.string().max(500).optional(),
  cooldown_minutes: z.number().int().min(5).max(10_080).optional(),
});

export const scoutAlarmInputSchema = z.object({
  run_at: z.string().min(1),
  note: z.string().min(1).max(500),
});

/** The bot actions a Scout's model may call. The runtime itself makes context and turn_complete. */
export const SCOUT_MODEL_ACTIONS = [
  'message',
  'report',
  'watch_list',
  'watch_add',
  'watch_remove',
  'alarm_list',
  'alarm_add',
  'alarm_cancel',
  'propose',
] as const;

/** A person's actions on the active brand's Scout, each needing brand admin. */
export const SCOUT_PERSON_ACTIONS = [
  'status',
  'configure',
  'report_list',
  'task_list',
  'task_add',
  'task_update',
  'task_remove',
  'report_release',
  'feedback',
  'wake',
  'proposal_list',
  'proposal_decide',
  'wake_list',
  'automation',
] as const;

/**
 * Continuum staff's actions (live `is_admin`, never a brand role): enroll a brand in a Scout,
 * and read or evaluate Sentinel's ops signals for the active brand. Internal ops data, so a
 * brand admin who is not staff is refused.
 */
export const SCOUT_STAFF_ACTIONS = ['enroll', 'sentinel_list', 'sentinel_evaluate'] as const;
export type ScoutStaffAction = (typeof SCOUT_STAFF_ACTIONS)[number];

/** enroll: a new Scout for the active brand. It starts paused; configure {status} runs it. */
export const scoutEnrollInputSchema = z
  .object({
    kind: z.enum(SCOUT_KINDS),
    name: z.string().trim().min(1).max(80),
    timezone: z.string().min(1).max(64),
    instructions: z.string().max(20_000).optional(),
    home_destination_id: z.string().uuid().optional(),
  })
  .strict();
export type ScoutEnrollInput = z.infer<typeof scoutEnrollInputSchema>;

/**
 * watchman_manage actions. A person's actions resolve the Scout from the active brand; the
 * bot's resolve it from the caller. task_list serves both (the model reads its tasks in its
 * prompt instead). context and turn_complete are the
 * runtime's own.
 */
export const SCOUT_ACTIONS = [
  ...SCOUT_PERSON_ACTIONS,
  ...SCOUT_STAFF_ACTIONS,
  'context',
  'turn_complete',
  'proposal_done',
  ...SCOUT_MODEL_ACTIONS,
] as const;
export type ScoutAction = (typeof SCOUT_ACTIONS)[number];

/** The model's view of watchman_manage: its own actions only. Each action reads only its own field. */
export const scoutModelManageInputSchema = z.object({
  action: z.enum(SCOUT_MODEL_ACTIONS),
  message: scoutMessageInputSchema.optional(),
  report: scoutReportInputSchema.optional(),
  rule: scoutWatchRuleInputSchema.optional(),
  rule_id: z.string().uuid().optional(),
  alarm: scoutAlarmInputSchema.optional(),
  schedule_id: z.string().uuid().optional(),
  proposal: scoutProposalInputSchema.optional(),
});

/** watchman_manage input: one tool, one action per call. */
export const scoutManageInputSchema = scoutModelManageInputSchema
  .extend({
    action: z.enum(SCOUT_ACTIONS),
    /** A person's actions: which of the brand's Scouts, when it has more than one. */
    scout_id: z.string().uuid().optional(),
    /** scout_id's old name, still sent by the deployed Frontend and saved automations. */
    watchman_id: z.string().uuid().optional(),
    wake_id: z.string().min(1).optional(),
    turn: scoutTurnCompleteInputSchema.optional(),
    task: scoutTaskInputSchema.optional(),
    task_id: z.string().uuid().optional(),
    patch: scoutTaskPatchSchema.optional(),
    report_id: z.string().uuid().optional(),
    feedback: scoutFeedbackInputSchema.optional(),
    reason: z.string().min(1).max(500).optional(),
    configure: scoutConfigureInputSchema.optional(),
    /** report_list: which reports (default held). */
    report_status: z.enum(SCOUT_REPORT_STATUSES).optional(),
    proposal_id: z.string().uuid().optional(),
    /** proposal_list: which proposals (default pending). */
    proposal_status: z.enum(SCOUT_PROPOSAL_STATUSES).optional(),
    /** proposal_decide: the admin's decision, and an optional note the Scout reads. */
    decision: z.enum(['approve', 'reject']).optional(),
    note: z.string().max(1_000).optional(),
    /** enroll (staff): the new Scout. */
    enroll: scoutEnrollInputSchema.optional(),
    /** sentinel_list (staff): which episodes (default open). */
    sentinel_filter: z.enum(SENTINEL_LIST_FILTERS).optional(),
    /** proposal_done (the runtime's): how the approved call went. */
    outcome: z
      .object({
        ok: z.boolean(),
        result: z.unknown().optional(),
        error: z.string().max(2_000).optional(),
      })
      .optional(),
    /** automation: a person's own watches (plans/079). Never the bot's. */
    automation: automationCommandSchema.optional(),
  })
  .strict();
export type ScoutManageInput = z.infer<typeof scoutManageInputSchema>;

// ── The app's operator page (plan 074 step 5) ───────────────────────────────

/** The Backend route the app calls for a person's watchman_manage actions (brand admin only). */
export const SCOUT_MANAGE_ROUTE = '/api/watchman/manage';

export const scoutAppManageRequestSchema = z.object({
  brandId: z.string().uuid(),
  input: scoutManageInputSchema.refine(
    (input) =>
      ([...SCOUT_PERSON_ACTIONS, ...SCOUT_STAFF_ACTIONS] as readonly string[]).includes(
        input.action,
      ),
    { message: "the app calls a person's or staff's actions only" },
  ),
});
export type ScoutAppManageRequest = z.infer<typeof scoutAppManageRequestSchema>;

/** POST SCOUT_MANAGE_ROUTE with input {action: 'automation', automation: AutomationCommand}. */
export const scoutAutomationResponseSchema = z.object({
  status: z.literal('ok'),
  action: z.literal('automation'),
  result: automationResultSchema,
});
export type ScoutAutomationResponse = z.infer<typeof scoutAutomationResponseSchema>;

/** A refusal: `needs_role` (not a brand admin) or a watchman_manage error code. */
export const scoutAppManageErrorSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
});

const budgetViewSchema = z.object({
  month_spend_usd: z.number(),
  budget_usd: z.number(),
  state: z.string(),
});

/** action=status: one of the brand's Scouts. */
export const scoutStatusViewSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    kind: z.enum(SCOUT_KINDS),
    status: z.enum(['active', 'paused']),
    timezone: z.string(),
    autonomy: scoutAutonomySchema,
    budget: budgetViewSchema,
    held_reports: z.number(),
    active_tasks: z.number(),
    failures_24h: z.number(),
    unacked_inbox: z.record(z.string(), z.number()),
  })
  .passthrough();
export type ScoutStatusView = z.infer<typeof scoutStatusViewSchema>;

/** action=task_list for a person: the task with the addresses its reports go to. */
export const scoutPersonTaskViewSchema = scoutTaskViewSchema.extend({
  recipients: z.array(z.string()),
});
export type ScoutPersonTaskView = z.infer<typeof scoutPersonTaskViewSchema>;

/** action=report_list. */
export const scoutReportViewSchema = z
  .object({
    id: z.string(),
    task_id: z.string().nullable(),
    task_title: z.string().nullable(),
    subject: z.string(),
    body_md: z.string(),
    status: z.enum(SCOUT_REPORT_STATUSES),
    created_at: z.string(),
    recipients: z.array(z.object({ email: z.string(), status: z.string() })),
  })
  .passthrough();
export type ScoutReportView = z.infer<typeof scoutReportViewSchema>;

/** action=proposal_list. */
export const scoutProposalViewSchema = z
  .object({
    id: z.string(),
    kind: z.enum(SCOUT_AUTONOMY_CLASSES),
    tool: z.string(),
    input: z.record(z.string(), z.unknown()),
    summary: z.string(),
    status: z.enum(SCOUT_PROPOSAL_STATUSES),
    note: z.string().nullable(),
    decided_at: z.string().nullable(),
    executed_at: z.string().nullable(),
    outcome: z.unknown().nullable(),
    created_at: z.string(),
    expires_at: z.string(),
  })
  .passthrough();
export type ScoutProposalView = z.infer<typeof scoutProposalViewSchema>;

/** One MCP call the Scout's bot made during a wake (umbrella tools log the umbrella name). */
export const scoutToolCallViewSchema = z.object({
  tool: z.string(),
  status: z.string(),
  duration_ms: z.number().nullable(),
  error_code: z.string().nullable(),
  at: z.string(),
});

/** action=wake_list: the newest wakes, with their cost and the calls each made. */
export const scoutWakeViewSchema = z.object({
  id: z.string(),
  reason: z.string(),
  status: z.string(),
  attempt: z.number(),
  cost_usd: z.number(),
  note_to_self: z.string().nullable(),
  error: z.string().nullable(),
  escalation_reason: z.string().nullable(),
  wall_ms: z.number().nullable(),
  created_at: z.string(),
  started_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  tool_calls: z.array(scoutToolCallViewSchema),
});
export type ScoutWakeView = z.infer<typeof scoutWakeViewSchema>;
