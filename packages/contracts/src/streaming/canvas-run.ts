import { z } from 'zod';
import { type CanvasRunNodeEvent, canvasRunNodeEventSchema } from '../mcp/workflow';

/**
 * Canvas V2 server runs: the durable queue row, its per-node progress, and the frames an open
 * canvas follows.
 *
 * One row in brand_profiles.canvas_run_requests is one run, whatever started it. A server run
 * carries a `run_spec`; workers claim it with a lease (claim_canvas_run_requests). As it runs,
 * the worker writes `node_events` (the existing CanvasRunNodeEvent shape the browser writes),
 * a frozen `produced_by` record per output, and `cost_so_far`. Those column updates are
 * broadcast on `canvas_run_requests:<brand>`; `canvasRunFramesFromRow` turns one broadcast
 * row into the frames a canvas renders. The row is the store, the frames are a view of it, so
 * a canvas that joins late reads the same answer as one that watched from the start.
 */

/** Which surface issued a run, including the Pipeline runtime. */
export const canvasRunQueueOriginSchema = z.enum(['mcp', 'canvas', 'pipeline']);
export type CanvasRunQueueOrigin = z.infer<typeof canvasRunQueueOriginSchema>;

/** What a worker runs for a queued row. Null on the row = not a queued server run. */
export const canvasRunQueueSpecSchema = z.discriminatedUnion('kind', [
  z
    .object({
      /** Plan the row's `node_ids` against the room's live graph and run them. */
      kind: z.literal('canvas'),
      callback_destination_id: z.string().min(1).optional(),
    })
    .strict(),
  z
    .object({
      /** Execute the brand_profiles.pipeline_runs receipt in the row's (ephemeral) room. */
      kind: z.literal('pipeline'),
      pipeline_run_id: z.string().uuid(),
      callback_destination_id: z.string().min(1).optional(),
    })
    .strict(),
]);
export type CanvasRunQueueSpec = z.infer<typeof canvasRunQueueSpecSchema>;

/** Billed so far, the same figures `CanvasRunResult.charged` settles with. */
export const canvasRunCostSchema = z
  .object({
    credits: z.number().int().nonnegative(),
    billed_usd: z.number().nonnegative(),
    generations: z.number().int().nonnegative(),
    waived_generations: z.number().int().positive().optional(),
  })
  .strict();
export type CanvasRunCost = z.infer<typeof canvasRunCostSchema>;

/** The run's running total, and each settled node's own share of it. */
export const canvasRunCostSoFarSchema = z
  .object({
    total: canvasRunCostSchema,
    by_node: z.record(z.string(), canvasRunCostSchema),
  })
  .strict();
export type CanvasRunCostSoFar = z.infer<typeof canvasRunCostSoFarSchema>;

/** One node feeding an output, frozen as it was when the output was made. */
export const canvasRunProducedByInputSchema = z
  .object({
    node_id: z.string(),
    node_type: z.string().nullable(),
    asset_id: z.string().nullable(),
    version_id: z.string().nullable(),
  })
  .strict();
export type CanvasRunProducedByInput = z.infer<typeof canvasRunProducedByInputSchema>;

/**
 * Where an output version came from: the run, the node, and each input node's asset and
 * version at the moment it ran. Written once and never updated, so re-running a node later
 * cannot rewrite the history of a version that already exists.
 */
export const canvasRunProducedBySchema = z
  .object({
    run_request_id: z.string(),
    node_id: z.string(),
    node_type: z.string().nullable(),
    output: z
      .object({
        kind: z.enum(['image', 'video', 'text']),
        asset_id: z.string().nullable(),
        version_id: z.string().nullable(),
      })
      .strict(),
    inputs: z.array(canvasRunProducedByInputSchema),
    produced_at: z.string(),
  })
  .strict();
export type CanvasRunProducedBy = z.infer<typeof canvasRunProducedBySchema>;

/** The queue row as a worker claims it and a canvas receives it. */
export const canvasRunQueueRowSchema = z.object({
  id: z.string(),
  brand_profile_id: z.string(),
  room_id: z.string(),
  requested_by: z.string(),
  node_ids: z.array(z.string()).nullable(),
  status: z.enum(['pending', 'running', 'done', 'error']),
  origin: canvasRunQueueOriginSchema,
  run_spec: canvasRunQueueSpecSchema.nullable(),
  claimed_by: z.string().nullable(),
  lease_until: z.string().nullable(),
  attempt: z.number().int().nonnegative(),
  node_events: z.array(canvasRunNodeEventSchema),
  produced_by: z.array(canvasRunProducedBySchema),
  cost_so_far: canvasRunCostSoFarSchema.nullable(),
  error: z.string().nullable(),
});
export type CanvasRunQueueRow = z.infer<typeof canvasRunQueueRowSchema>;

/** The frames a canvas renders for one server run. */
export const canvasRunFrameSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('node.queued'),
      run_request_id: z.string(),
      node_id: z.string(),
    })
    .strict(),
  z
    .object({
      type: z.literal('node.running'),
      run_request_id: z.string(),
      node_id: z.string(),
      node_type: z.string().nullable(),
      started_at: z.string(),
    })
    .strict(),
  z
    .object({
      type: z.literal('node.output'),
      run_request_id: z.string(),
      node_id: z.string(),
      node_type: z.string().nullable(),
      duration_ms: z.number().nullable(),
      produced_by: z.array(canvasRunProducedBySchema),
      cost: canvasRunCostSchema.nullable(),
      cost_so_far: canvasRunCostSchema.nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal('node.error'),
      run_request_id: z.string(),
      node_id: z.string(),
      node_type: z.string().nullable(),
      error: z.string(),
      cost: canvasRunCostSchema.nullable(),
      cost_so_far: canvasRunCostSchema.nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal('run.settled'),
      run_request_id: z.string(),
      status: z.enum(['done', 'error']),
      error: z.string().nullable(),
      cost_so_far: canvasRunCostSchema.nullable(),
    })
    .strict(),
]);
export type CanvasRunFrame = z.infer<typeof canvasRunFrameSchema>;

type FramesRow = Pick<
  CanvasRunQueueRow,
  'id' | 'status' | 'node_ids' | 'node_events' | 'produced_by' | 'cost_so_far' | 'error'
>;

/**
 * The frames one row says, in node order: every planned node without an event is queued, an
 * event is running, output or error, and a settled row ends with `run.settled`.
 */
export function canvasRunFramesFromRow(row: FramesRow): CanvasRunFrame[] {
  const events = new Map<string, CanvasRunNodeEvent>(
    row.node_events.map((event) => [event.node_id, event]),
  );
  const order = [...new Set([...(row.node_ids ?? []), ...events.keys()])];
  const total = row.cost_so_far?.total ?? null;
  const frames: CanvasRunFrame[] = order.map((nodeId): CanvasRunFrame => {
    const event = events.get(nodeId);
    const run_request_id = row.id;
    if (!event || event.status === 'awaiting') {
      return { type: 'node.queued', run_request_id, node_id: nodeId };
    }
    const cost = row.cost_so_far?.by_node[nodeId] ?? null;
    if (event.status === 'running') {
      return {
        type: 'node.running',
        run_request_id,
        node_id: nodeId,
        node_type: event.node_type,
        started_at: event.started_at,
      };
    }
    if (event.status === 'failed') {
      return {
        type: 'node.error',
        run_request_id,
        node_id: nodeId,
        node_type: event.node_type,
        error: event.error ?? 'failed',
        cost,
        cost_so_far: total,
      };
    }
    return {
      type: 'node.output',
      run_request_id,
      node_id: nodeId,
      node_type: event.node_type,
      duration_ms: event.duration_ms,
      produced_by: row.produced_by.filter((record) => record.node_id === nodeId),
      cost,
      cost_so_far: total,
    };
  });
  if (row.status === 'done' || row.status === 'error') {
    frames.push({
      type: 'run.settled',
      run_request_id: row.id,
      status: row.status,
      error: row.error,
      cost_so_far: total,
    });
  }
  return frames;
}
