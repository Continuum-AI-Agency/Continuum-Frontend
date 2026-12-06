import { canvasRunFramesFromRow, canvasRunQueueRowSchema } from '@continuum/contracts';
import type { BaseNodeData } from '../types';

/**
 * What one canvas_run_requests broadcast says about each node, as the node data the canvas
 * already renders (`isExecuting`, `isComplete`, `error` — runtime keys, never persisted).
 *
 * The server runs the nodes and files their outputs into the graph itself; the canvas only
 * shows status. Each broadcast carries the whole row, so the newest one is the whole answer:
 * there is nothing to accumulate between frames.
 */

const broadcastRowSchema = canvasRunQueueRowSchema.pick({
  id: true,
  room_id: true,
  status: true,
  node_ids: true,
  node_events: true,
  produced_by: true,
  cost_so_far: true,
  error: true,
});

export type NodeRunStatus = Pick<
  BaseNodeData,
  'isExecuting' | 'isComplete' | 'error' | 'runPhase' | 'runCost'
>;

export interface ServerRunProgress {
  runRequestId: string;
  roomId: string;
  /** Pending or running: the run can still change a node. */
  live: boolean;
  /** Why a settled run failed (a cancel says so here too). */
  error: string | null;
  /** Nodes that produced an output or failed. */
  done: number;
  total: number;
  nodes: Record<string, NodeRunStatus>;
}

const live = (runPhase: 'queued' | 'running'): NodeRunStatus => ({
  isExecuting: true,
  isComplete: false,
  error: undefined,
  runPhase,
});

/** Null for a row that is not a readable run: never guess a node's status. */
export function serverRunProgress(raw: unknown): ServerRunProgress | null {
  const parsed = broadcastRowSchema.safeParse(raw);
  if (!parsed.success) return null;
  const row = parsed.data;
  const isLive = row.status === 'pending' || row.status === 'running';
  const nodes: Record<string, NodeRunStatus> = {};
  let done = 0;
  for (const frame of canvasRunFramesFromRow(row)) {
    if (frame.type === 'run.settled') continue;
    if (frame.type === 'node.output') {
      nodes[frame.node_id] = {
        isExecuting: false,
        isComplete: true,
        error: undefined,
        runPhase: undefined,
        runCost: frame.cost,
      };
      done += 1;
    } else if (frame.type === 'node.error') {
      nodes[frame.node_id] = {
        isExecuting: false,
        isComplete: false,
        error: frame.error,
        runPhase: undefined,
        runCost: frame.cost,
      };
      done += 1;
    } else if (!isLive) {
      nodes[frame.node_id] = { isExecuting: false, runPhase: undefined };
    } else {
      nodes[frame.node_id] = live(frame.type === 'node.running' ? 'running' : 'queued');
    }
  }
  return {
    runRequestId: row.id,
    roomId: row.room_id,
    live: isLive,
    error: row.error,
    done,
    total: Object.keys(nodes).length,
    nodes,
  };
}

/** The nodes and everything wired downstream of them, each once (Shift+Enter's scope). */
export function downstreamOf(
  nodeIds: readonly string[],
  edges: readonly { source: string; target: string }[],
): string[] {
  const seen = new Set(nodeIds);
  const queue = [...nodeIds];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const edge of edges) {
      if (edge.source !== current || seen.has(edge.target)) continue;
      seen.add(edge.target);
      queue.push(edge.target);
    }
  }
  return [...seen];
}
