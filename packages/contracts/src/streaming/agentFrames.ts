import { z } from 'zod';

// The frame shapes every Continuum tool-loop agent emits, regardless of domain:
// the response lifecycle and the tool-call lifecycle. Domain unions (organic,
// ai-studio, …) compose these with their own `ui.*` frames rather than each
// re-declaring `tool.call` slightly differently — that drift is exactly what the
// shared-contracts rule exists to prevent.
//
// Note the deliberate SDK->wire rename on the tool frames: the AI SDK calls them
// `input`/`output`, the wire calls them `args`/`result`. Frontend interpreters key
// on the wire names.

export const responseCreatedSchema = z.object({
  type: z.literal('response.created'),
  data: z.object({ responseId: z.string().optional() }).loose(),
});

export const responseOutputTextDeltaSchema = z.object({
  type: z.literal('response.output_text.delta'),
  data: z.object({ delta: z.string() }).loose(),
});

export const responseOutputTextDoneSchema = z.object({
  type: z.literal('response.output_text.done'),
  data: z.record(z.string(), z.unknown()),
});

export const responseDoneSchema = z.object({
  type: z.literal('response.done'),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const responseErrorSchema = z.object({
  type: z.literal('response.error'),
  data: z.object({ message: z.string() }).loose(),
});

export const toolCallSchema = z.object({
  type: z.literal('tool.call'),
  data: z
    .object({
      toolCallId: z.string().min(1),
      toolName: z.string().min(1),
      args: z.unknown(),
    })
    .loose(),
});

export const toolResultSchema = z.object({
  type: z.literal('tool.result'),
  data: z
    .object({
      toolCallId: z.string().min(1),
      toolName: z.string().min(1),
      // `ok` is derived from the tool envelope status on the Backend — a tool that
      // returns an `error` envelope without throwing reports ok:false here rather
      // than a hardcoded success.
      ok: z.boolean(),
      status: z.enum(['success', 'warning', 'error']).optional(),
      code: z.string().optional(),
      reason: z.string().optional(),
      result: z.unknown().optional(),
      error: z.unknown().optional(),
    })
    .loose(),
});

export const toolErrorSchema = z.object({
  type: z.literal('tool.error'),
  data: z
    .object({
      toolCallId: z.string().min(1),
      toolName: z.string().min(1),
      error: z.string(),
    })
    .loose(),
});

export type AgentToolCallFrame = z.infer<typeof toolCallSchema>;
export type AgentToolResultFrame = z.infer<typeof toolResultSchema>;
export type AgentResponseErrorFrame = z.infer<typeof responseErrorSchema>;

// The canvas agent panel (plan 073, 3f). The plan and the run request travel as the
// `result` of their own tool's `tool.result` frame, so the composer union needs no new
// frame type and a Frontend that predates them simply ignores the result.

export const AGENT_PLAN_TOOL = 'plan_turn';
export const AGENT_RUN_TOOL = 'run_nodes';

export const agentPlanStepSchema = z.object({
  action: z.enum(['add', 'change', 'run']),
  label: z.string().trim().min(1).max(160),
  /** Existing nodes the step touches; a step that adds nodes has none yet. */
  nodeIds: z.array(z.string().min(1)).max(200).default([]),
});

export const agentTurnPlanSchema = z.object({
  steps: z.array(agentPlanStepSchema).min(1).max(12),
});

/** Nodes the agent asks to run. The browser quotes them; the person's mode decides who says yes. */
export const agentRunRequestSchema = z.object({
  nodeIds: z.array(z.string().min(1)).min(1).max(200),
});

export type AgentPlanStep = z.infer<typeof agentPlanStepSchema>;
export type AgentTurnPlan = z.infer<typeof agentTurnPlanSchema>;
export type AgentRunRequest = z.infer<typeof agentRunRequestSchema>;

/** Assist: every spend waits on the person. Auto: runs under the confirm threshold just go. */
export const agentSpendModeSchema = z.enum(['assist', 'auto']);
export type AgentSpendMode = z.infer<typeof agentSpendModeSchema>;

// Presence: an agent claims the nodes it is working on before it edits them. The claim
// lives on the server (canvas/presence.ts, read by the composer and MCP alike) and is
// broadcast on the room's presence topic so every open canvas draws it.

/** A claim lapses this long after the agent's last request. */
export const CANVAS_PRESENCE_TTL_MS = 5 * 60_000;
export const CANVAS_PRESENCE_EVENT = 'agent_presence';
export const canvasPresenceTopic = (brandId: string, roomId: string): string =>
  `canvas:presence:${brandId}:${roomId}`;

export const canvasPresenceClaimSchema = z.object({
  agentId: z.string().min(1),
  label: z.string().min(1).max(80),
  nodeIds: z.array(z.string().min(1)).max(500),
  expiresAt: z.string().datetime(),
  /** True on the final broadcast when the agent lets go before its claim lapses. */
  released: z.boolean().optional(),
});
export type CanvasPresenceClaim = z.infer<typeof canvasPresenceClaimSchema>;
