import { z } from 'zod';
import { databaseUuidSchema } from '../media/database-uuid';
import {
  paidCanvasCreativeTargetSchema,
  paidScaffoldCreativeTargetSchema,
} from '../paid-creative/ad-intent';
import type { AnalysisDataset } from './dataset';

/**
 * Jaina stream frame definitions — cross-side type contract.
 *
 * The full Zod schemas for Jaina event payloads currently live in
 * Continuum-Frontend/src/lib/jaina/schemas.ts (3000+ lines, tightly coupled
 * to FE report normalization). PR 6 moves the cross-side **type** surface
 * here so the Backend's event builders (App/agents-ts/Jaina/src/runtime/
 * events.ts) and the Frontend's parser (src/lib/jaina/stream.ts) share
 * the same shapes. The deeper Zod migration is tracked for PR 7+ (gated on
 * the Backend's zod 3 → zod 4 migration documented in the contracts README).
 *
 * Convention: each event-data type is the SHAPE of `event.data` for a given
 * `event.type`, not the wrapping `{ type, data }` envelope.
 */

export type JainaStreamEvent<TType extends string = string, TData = Record<string, unknown>> = {
  type: TType;
  data?: TData;
};

export const jainaExecutionObjectiveStatusSchema = z.enum([
  'pending',
  'in_progress',
  'blocked',
  'deferred',
  'partial',
  'completed',
  'failed',
  'cancelled',
]);

export type JainaExecutionObjectiveStatus = z.infer<typeof jainaExecutionObjectiveStatusSchema>;

export const jainaExecutionObjectiveSchema = z.object({
  id: z.string(),
  objective_key: z.string().nullable().default(null),
  title: z.string(),
  description: z.string().nullable().default(null),
  status: jainaExecutionObjectiveStatusSchema,
  scope: z.string().nullable().default(null),
  reason_code: z.string().nullable().default(null),
  details: z.string().nullable().default(null),
  attempt_count: z.number().int().nonnegative().default(0),
  version: z.number().int().nonnegative().default(0),
  not_before: z.string().nullable().default(null),
  last_attempt_at: z.string().nullable().default(null),
  created_at: z.string(),
  updated_at: z.string(),
});

export type JainaExecutionObjective = z.infer<typeof jainaExecutionObjectiveSchema>;

export const jainaExecutionAttemptStatusSchema = z.enum([
  'pending',
  'claimed',
  'running',
  'completed',
  'failed',
  'cancelled',
]);

export const jainaExecutionAttemptSchema = z.object({
  attempt_id: z.string(),
  objective_id: z.string(),
  attempt_number: z.number().int().positive(),
  status: jainaExecutionAttemptStatusSchema,
  runtime_id: z.string().nullable().default(null),
  started_at: z.string().nullable().default(null),
  heartbeat_at: z.string().nullable().default(null),
  completed_at: z.string().nullable().default(null),
  error_code: z.string().nullable().default(null),
});

export type JainaExecutionAttempt = z.infer<typeof jainaExecutionAttemptSchema>;

export const jainaObjectivesEventDataSchema = z.object({
  plan_id: z.string().nullable().default(null),
  objectives: z.array(jainaExecutionObjectiveSchema),
});

export type JainaObjectivesEventData = z.infer<typeof jainaObjectivesEventDataSchema>;

export const jainaObjectiveUpdatedEventDataSchema = z.object({
  objective: jainaExecutionObjectiveSchema,
  previous_status: jainaExecutionObjectiveStatusSchema.nullable().default(null),
  transition_id: z.string().nullable().default(null),
});

export type JainaObjectiveUpdatedEventData = z.infer<typeof jainaObjectiveUpdatedEventDataSchema>;

// ---------------------------------------------------------------------------
// Forwardable event types (whitelist enforced by Jaina BE server.ts)
// ---------------------------------------------------------------------------

export type JainaForwardableType =
  | 'response.analysis.progress'
  | 'state.delta'
  | 'response.plan.delta'
  | 'hitl.paused'
  | 'tool.call'
  | 'tool.result'
  | 'tool.batch'
  | 'handoff.start'
  | 'handoff.complete'
  | 'agent.envelope'
  | 'agent.spawn'
  | 'agent.complete'
  | 'agent.delegated'
  | 'agent.narration'
  | 'response.objectives'
  | 'response.objective.updated'
  | 'response.report_artifact_job.started'
  | 'response.block.delta'
  // The strategist's live prose. The Backend allowlist
  // (App/agents-ts/Jaina/src/runtime/server.ts, forwardableEventSchema) has
  // permitted this since the prose-first work; this union had drifted behind it,
  // so a parity spec between the two could not pass. Verified 2026-07-29.
  | 'response.output_text.delta'
  // Human-in-the-loop tool approval. 'tool.approval_required' deliberately reuses
  // the name Organic already emits (App/organic/agent/src/agents/agent.ts) so both
  // agents present ONE mental model to the Frontend.
  | 'tool.approval_required'
  | 'tool.approval_resolved'
  | 'tool.output_denied'
  // Paid campaign scaffolding lifecycle (proposal → per-step progress → receipt).
  | 'paid.scaffold_proposed'
  | 'paid.scaffold_progress'
  | 'paid.scaffold_receipt'
  // Generated creative media reaching the chat. The Frontend has had a reducer case
  // (lib/jaina/stream.ts), a schema, a renderer and message persistence for this
  // since the artifacts work; it was never FORWARDABLE, so an emitter would have
  // been dropped silently at both server.ts gates. It is listed here (and in
  // FORWARDABLE_EVENT_TYPES) so the paid-creative tool's media actually arrives.
  //
  // Note it also appears in JainaArtifactType below — that union is the full
  // frame-type catalog, not the forwarding allowlist. Both are required.
  | 'artifact.delta'
  // The render job a paid reel is waiting on, so the chat can join to the shared
  // client-render queue and show live stitch progress. Deliberately NOT folded into
  // 'artifact.delta': that frame means "here is finished media", and a job id is
  // not media.
  | 'paid.creative_render'
  | 'paid.campaign_structure'
  // The live campaign a pending edit touches, for the companion canvas (read-only).
  | 'paid.live_change_preview'
  // Continuum Live — Ejecutar: the execution plan Jaina proposes, drawn as a chat card with
  // "Aprobar y ejecutar" / "Mandar a Ejecutar" / "Editar" (live/executions.ts,
  // liveExecutionPlanFrameSchema).
  | 'live.execution_plan'
  // The scaffold planner's one question for the missing budget / objective / audience /
  // creatives (P5), asked from inside the propose tool, so it travels as a tool event.
  | 'response.clarification_request'
  | 'adk.event'
  | 'error';

// ---------------------------------------------------------------------------
// Categorical event-type unions (kept stable across the Zod migration)
// ---------------------------------------------------------------------------

export type JainaResponseType =
  | 'response.created'
  | 'response.output_item.added'
  | 'response.output_item.done'
  | 'response.content_part.added'
  | 'response.content_part.done'
  | 'response.output_text.delta'
  | 'response.output_json.delta'
  | 'response.done'
  | 'response.error'
  | 'response.plan_ready'
  | 'response.plan.requested'
  | 'response.plan.decision'
  | 'response.run.created'
  | 'response.heartbeat'
  | 'response.analysis.progress'
  | 'response.checkpoint_report'
  | 'response.checkpoint_report.delta'
  | 'response.checkpoint_report.error'
  | 'response.report_artifact_job.started'
  | 'response.objectives'
  | 'response.objective.updated'
  | 'response.progress'
  | 'response.clarification_request'
  | 'response.block.delta';

export type JainaCanvasType = 'canvas.actions.proposed' | 'canvas.context.loaded';

export type JainaAgentType =
  | 'agent.spawn'
  | 'agent.complete'
  | 'agent.envelope'
  | 'agent.delegated'
  | 'agent.narration';

export type JainaToolType = 'tool.call' | 'tool.result' | 'tool.batch';

export type JainaArtifactType =
  | 'artifact.delta'
  | 'paid.creative_render'
  | 'state.delta'
  | 'thought'
  | 'adk.event'
  | 'hitl.paused'
  | 'handoff.start'
  | 'handoff.complete';

export type JainaStreamFrameType =
  | JainaResponseType
  | JainaCanvasType
  | JainaAgentType
  | JainaToolType
  | JainaArtifactType
  | 'error';

export type JainaStreamFrame = JainaStreamEvent<JainaStreamFrameType, Record<string, unknown>>;

// ---------------------------------------------------------------------------
// Event-data record shapes — canonical source for BE event builders.
//
// Mirror the shape inferred from the FE Zod schemas in
// Continuum-Frontend/src/lib/jaina/schemas.ts. Keep these in sync until
// the full Zod migration moves the schemas themselves here.
// ---------------------------------------------------------------------------

/** data shape for type: "paid.creative_render". */
export const jainaPaidCreativeRenderPayloadSchema = z
  .object({
    render_job_id: databaseUuidSchema,
    brand_id: databaseUuidSchema,
    draft_id: z.string().min(1).max(200),
    clip_count: z.number().int().min(1).max(50),
    state: z.literal('awaiting_client_render'),
    scaffold_target: paidScaffoldCreativeTargetSchema.optional(),
    canvas_target: paidCanvasCreativeTargetSchema.optional(),
  })
  .strict();
export type JainaPaidCreativeRenderPayload = z.infer<typeof jainaPaidCreativeRenderPayloadSchema>;

/**
 * The AI-SDK tool call this frame was emitted underneath, when it was emitted from
 * inside a tool body rather than by the model's own stream.
 *
 * Its ABSENCE is the load-bearing part: a frame without it is an invocation the
 * MODEL made, which is what any "how many tools ran" count wants. A frame with it
 * is work done underneath one — a resolved Meta request, or one leg of a batch
 * tool's fan-out. Before this existed, both looked identical on the wire and every
 * consumer double-counted (the tool timeline in the UI, and the latency bench).
 *
 * Not collapsed into a single id on purpose: `get_top_ads_batch` legitimately runs
 * sixteen sub-requests under one model call, and they must stay individually visible.
 */
type JainaToolFrameParentage = {
  tool_call_id?: string;
};

/** data shape for type: "tool.call" (mirrors FE toolCallSchema). */
export type JainaToolCallEventData = JainaToolFrameParentage & {
  id: string;
  name: string;
  args: Record<string, unknown>;
  metadata: Record<string, unknown>;
  correlation_id?: string;
  parent_correlation_id?: string | null;
  agent_id?: string | null;
  parent_agent_id?: string | null;
  display_name?: string | null;
  agent_name?: string | null;
};

/**
 * The bounded record of what a tool READ, kept on the durable run event so a figure in the
 * answer can be traced to the read that produced it after the fact. The live stream never
 * carries it (the sanitizer strips it); the run-event row does, as `output` with
 * `output_durable: true`. It is the materialized datasets the result registered — the cells
 * and rows the answer's blocks rest on — rows and points capped; when the result materialized
 * none, the result itself with arrays and strings capped. Never a raw multi-MB body: the whole
 * record is held under `JAINA_DURABLE_TOOL_OUTPUT_MAX_BYTES`, dropping the raw result first and
 * then rows, and `truncated` says what was dropped.
 */
export type JainaDurableToolOutput = {
  record: 'durable_tool_output';
  tool: string;
  datasets: AnalysisDataset[];
  /** The tool's own result, bounded; absent when datasets carry the read or the cap dropped it. */
  result?: unknown;
  truncated: {
    rows_dropped: number;
    points_dropped: number;
    items_dropped: number;
    chars_dropped: number;
    /** True when the record had to shrink below its row/point caps to fit the byte cap. */
    over_byte_cap: boolean;
  };
  approx_bytes: number;
};

/** The record's byte cap, applied to its JSON serialization. */
export const JAINA_DURABLE_TOOL_OUTPUT_MAX_BYTES = 48_000;

/** data shape for type: "tool.result" (mirrors FE toolResultSchema). */
export type JainaToolResultEventData = JainaToolFrameParentage & {
  id: string;
  name: string;
  ok: boolean;
  cached: boolean;
  shared?: boolean;
  duration_ms?: number;
  output?: unknown;
  /** Emit-side only: the bounded read, moved to the durable row's `output` and never streamed. */
  durable_output?: JainaDurableToolOutput;
  /** Durable-row marker: `output` is a `JainaDurableToolOutput`, not a tool's streamed output. */
  output_durable?: true;
  error?: string;
  output_omitted?: true;
  output_summary?: {
    omitted: true;
    type: string;
    keys?: string[];
    item_count?: number;
    approx_bytes?: number;
    char_count?: number;
  } & Record<string, unknown>;
  correlation_id?: string;
  parent_correlation_id?: string | null;
  agent_id?: string | null;
  parent_agent_id?: string | null;
  display_name?: string | null;
  agent_name?: string | null;
  output_bytes?: number;
  output_tokens_est?: number;
};

/** data shape for type: "agent.spawn" (mirrors FE agentSpawnEventSchema). */
export type JainaAgentSpawnEventData = {
  agent_id: string;
  task_id: string;
  task_description: string;
  started_at: string;
  parent_agent_id?: string | null;
  display_name?: string | null;
  name?: string | null;
};

/** data shape for type: "agent.complete" (mirrors FE agentCompleteEventSchema). */
export type JainaAgentCompleteEventData = {
  agent_id: string;
  task_id: string;
  status: 'completed' | 'failed' | 'partial';
  duration_ms: number;
  error?: string;
  display_name?: string | null;
  name?: string | null;
  /** Digest-fidelity observability: what the worker actually returned. */
  evidence_count?: number;
  insight_count?: number;
  recommendation_count?: number;
  has_key_metrics?: boolean;
};

/**
 * data shape for type: "agent.narration" — a structured worker's findings as its
 * `Output.object` streams, so the client is not left silent while the worker runs.
 *
 * `lines` are INCREMENTS, never a cumulative snapshot: each frame carries only the
 * entries that became stable since the previous frame. Consumers append; they must
 * not replace prior lines for the same `agent_id`.
 */
export type JainaAgentNarrationEventData = {
  agent_id: string | null;
  parent_agent_id?: string | null;
  agent_name?: string | null;
  display_name?: string | null;
  lines: Array<{
    field: 'findings' | 'insights' | 'evidence' | 'recommendations';
    text: string;
  }>;
};

/** data shape for type: "state.delta". */
export type JainaStateDeltaEventData = {
  source: string;
  delta: Record<string, unknown>;
};

/** data shape for type: "response.progress" — stage-tagged free-form record. */
export type JainaProgressEventData = {
  stage: string;
} & Record<string, unknown>;

/**
 * data shape for type: "response.heartbeat" — idle keepalive frame.
 *
 * Emitted by the Backend during otherwise-silent stretches so the Frontend
 * stream stays active (the inactivity watchdog re-arms on any received line)
 * and the browser body buffer never looks idle. Carries no UI state; the
 * Frontend reducer treats it as a no-op.
 */
export type JainaHeartbeatEventData = {
  ts: number;
};

/** data shape for type: "response.plan_ready". */
export type JainaPlanReadyEventData = {
  plan_id: string;
  intent: string;
  date_preset: string;
  objectives: Array<{
    objective_id: string;
    scope: string;
    task: string;
    description: string;
    depends_on: string[];
    hints: Record<string, unknown>;
    success_criteria: string;
  }>;
};
