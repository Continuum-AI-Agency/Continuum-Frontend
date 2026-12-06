import { z } from 'zod';

// Output contract for the MCP `studio_workflow` tool — the lean, token-disciplined
// view of an AI Studio canvas workflow the agent reasons over. Strict: signed URLs,
// buckets, and storage paths are deliberately excluded (they ride the display card /
// structuredContent, never the agent's reasoning payload). The Backend validates
// exactly what it emits against this schema.

/**
 * Longest an MCP status read holds for unsettled work before it answers. The lowest host limit
 * seen is ~60 s (MCP TypeScript SDK client default; ChatGPT and Claude Desktop reported at ~60 s),
 * and prod telemetry shows 40–60 s calls completing; 45 s leaves 15 s of network margin.
 */
export const MCP_STATUS_HOLD_MAX_SECONDS = 45;

export const mcpWorkflowTargetSchema = z.enum(['library', 'canvas']);
export type McpWorkflowTarget = z.infer<typeof mcpWorkflowTargetSchema>;

export const mcpWorkflowMediaKindSchema = z.enum(['image', 'video', 'audio', 'document']);

const projectedNodeSchema = z
  .object({
    id: z.string(),
    type: z.string(),
    label: z.string().optional(),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

const projectedAttachmentSchema = z
  .object({
    node_id: z.string(),
    handle: z.string(),
    media_kind: mcpWorkflowMediaKindSchema,
    file_name: z.string().optional(),
    asset_ref: z.string().optional(),
    version_ref: z.string().optional(),
  })
  .strict();

const graphIssueSchema = z
  .object({
    code: z.enum(['unknown_node_type', 'dangling_edge', 'invalid_connection', 'missing_prompt']),
    message: z.string(),
    nodeId: z.string().optional(),
    edgeId: z.string().optional(),
    severity: z.enum(['error', 'warning']).optional(),
    phase: z.enum(['edit', 'run']).optional(),
  })
  .strict();

export const mcpStudioWorkflowSchema = z
  .object({
    workflow_id: z.string().optional(),
    room_id: z.string().optional(),
    name: z.string(),
    target: mcpWorkflowTargetSchema,
    node_count: z.number(),
    edge_count: z.number(),
    node_types: z.record(z.string(), z.number()),
    nodes: z.array(projectedNodeSchema),
    wiring: z.array(z.string()),
    attachments: z.array(projectedAttachmentSchema),
    validation: z.object({ ok: z.boolean(), issues: z.array(graphIssueSchema) }).strict(),
    // Present only when the canvas exceeded the projection ceilings. node_count /
    // edge_count above still describe the whole graph.
    truncated: z
      .object({ nodes_omitted: z.number(), edges_omitted: z.number() })
      .strict()
      .optional(),
    change_summary: z.string().optional(),
    open_url: z.string().optional(),
  })
  .strict();

export type McpStudioWorkflow = z.infer<typeof mcpStudioWorkflowSchema>;

// Result of a collaborative `studio_workflow run`: the open canvas executes the
// requested nodes and writes this compact summary back to canvas_run_requests.result,
// which the agent reads via run_status. Deliberately media-free — node ids and output
// kinds only, never base64 or signed URLs (those stay on the canvas / display card).
export const canvasRunOutputKindSchema = z.enum(['image', 'video', 'text']);
export type CanvasRunOutputKind = z.infer<typeof canvasRunOutputKindSchema>;

export const canvasRunResultSchema = z
  .object({
    executed_node_ids: z.array(z.string()),
    outputs: z.array(
      z
        .object({
          node_id: z.string(),
          kind: canvasRunOutputKindSchema,
          /** The provider model that generated it, as billed. Server runs only. */
          model: z.string().optional(),
        })
        .strict(),
    ),
    failed: z
      .array(
        z
          .object({
            node_id: z.string(),
            error: z.string(),
            /** Whether the same node, run again unchanged, can succeed. Server runs only. */
            retryable: z.boolean().optional(),
          })
          .strict(),
      )
      .optional(),
    /** What this run was billed, from the usage rows its generations recorded. Server runs only. */
    charged: z
      .object({
        credits: z.number().int().nonnegative(),
        billed_usd: z.number().nonnegative(),
        generations: z.number().int().nonnegative(),
        /** Generations made for nodes that then failed: never billed. */
        waived_generations: z.number().int().positive().optional(),
      })
      .strict()
      .optional(),
    /**
     * Every node the run decided on: started (its outcome is in `outputs` or `failed`), or
     * skipped with the reason it never started — an upstream that failed, a spent budget, the
     * deadline. Server runs only.
     */
    nodes: z
      .array(
        z.discriminatedUnion('status', [
          z.object({ node_id: z.string(), status: z.literal('started') }).strict(),
          z
            .object({ node_id: z.string(), status: z.literal('skipped'), reason: z.string() })
            .strict(),
        ]),
      )
      .optional(),
  })
  .strict();

export type CanvasRunResult = z.infer<typeof canvasRunResultSchema>;

// ---------------------------------------------------------------------------
// Run telemetry — how long a canvas run took, and where the time went
// ---------------------------------------------------------------------------
//
// Lives here beside `canvasRunResultSchema` because it is written to the SAME row:
// brand_profiles.canvas_run_requests (see 20260917_canvas_run_timing.sql). Both sides
// of the FE/BE boundary touch that table — the Frontend executor writes these events,
// the Backend's rooms.ts reads and settles the row — so the shape is declared once.

/** Which surface issued a run. `canvas` = a human pressed Run Flow. */
export const canvasRunOriginSchema = z.enum(['mcp', 'canvas']);
export type CanvasRunOrigin = z.infer<typeof canvasRunOriginSchema>;

/**
 * One node's slice of a run. `running` means the executor recorded a start and never a
 * finish — a tab that closed mid-run, or a node still in flight at the last heartbeat.
 * Kept deliberately media-free, exactly like `canvasRunResultSchema`: ids and timings only.
 */
export const canvasRunNodeEventSchema = z
  .object({
    node_id: z.string(),
    node_type: z.string().nullable(),
    status: z.enum(['running', 'completed', 'failed', 'awaiting']),
    started_at: z.string(),
    finished_at: z.string().nullable(),
    duration_ms: z.number().nullable(),
    error: z.string().optional(),
  })
  .strict();

export type CanvasRunNodeEvent = z.infer<typeof canvasRunNodeEventSchema>;

export const canvasRunNodeEventsSchema = z.array(canvasRunNodeEventSchema);
