import { describe, expect, it } from 'bun:test';
import { downstreamOf, serverRunProgress } from './serverRunProgress';

const at = '2026-12-06T10:00:00.000Z';
const event = (node_id: string, status: 'running' | 'completed' | 'failed', error?: string) => ({
  node_id,
  node_type: 'nanoGen',
  status,
  started_at: at,
  finished_at: status === 'running' ? null : at,
  duration_ms: status === 'running' ? null : 1200,
  ...(error ? { error } : {}),
});

/** The columns the progress trigger broadcasts on a canvas_run_requests UPDATE. */
const row = (overrides: Record<string, unknown> = {}) => ({
  brand_profile_id: 'brand',
  id: 'run-1',
  room_id: 'room-1',
  status: 'running',
  node_ids: ['a', 'b', 'c'],
  node_events: [],
  produced_by: [],
  cost_so_far: null,
  error: null,
  attempt: 1,
  ...overrides,
});

describe('serverRunProgress', () => {
  it('shows the running node as running and the rest as queued while the run is live', () => {
    const progress = serverRunProgress(row({ node_events: [event('a', 'running')] }));
    expect(progress).toMatchObject({ runRequestId: 'run-1', roomId: 'room-1', live: true });
    expect(progress?.nodes).toEqual({
      a: { isExecuting: true, isComplete: false, error: undefined, runPhase: 'running' },
      b: { isExecuting: true, isComplete: false, error: undefined, runPhase: 'queued' },
      c: { isExecuting: true, isComplete: false, error: undefined, runPhase: 'queued' },
    });
    expect(progress).toMatchObject({ done: 0, total: 3 });
  });

  it('marks an output complete and a failure with its reason, node by node', () => {
    const progress = serverRunProgress(
      row({ node_events: [event('a', 'completed'), event('b', 'failed', 'no image returned')] }),
    );
    expect(progress?.nodes.a).toEqual({
      isExecuting: false,
      isComplete: true,
      error: undefined,
      runPhase: undefined,
      runCost: null,
    });
    expect(progress?.nodes.b).toEqual({
      isExecuting: false,
      isComplete: false,
      error: 'no image returned',
      runPhase: undefined,
      runCost: null,
    });
    expect(progress?.nodes.c?.isExecuting).toBe(true);
    expect(progress).toMatchObject({ done: 2, total: 3, live: true });
  });

  it('stops every unfinished node once the run settles (a cancel, a lost worker)', () => {
    const progress = serverRunProgress(
      row({
        status: 'error',
        error: 'Cancelled from the canvas.',
        node_events: [event('a', 'completed'), event('b', 'running')],
      }),
    );
    expect(progress?.live).toBe(false);
    expect(progress?.error).toBe('Cancelled from the canvas.');
    expect(progress?.nodes.a?.isComplete).toBe(true);
    expect(progress?.nodes.b).toEqual({ isExecuting: false, runPhase: undefined });
    expect(progress?.nodes.c).toEqual({ isExecuting: false, runPhase: undefined });
  });

  it("carries each settled node's own share of the run's cost", () => {
    const share = { credits: 8, billed_usd: 0.08, generations: 1 };
    const progress = serverRunProgress(
      row({
        node_events: [event('a', 'completed'), event('b', 'failed', 'blocked')],
        cost_so_far: {
          total: { credits: 11, billed_usd: 0.11, generations: 2 },
          by_node: { a: share, b: { credits: 3, billed_usd: 0.03, generations: 1 } },
        },
      }),
    );
    expect(progress?.nodes.a?.runCost).toEqual(share);
    expect(progress?.nodes.b?.runCost?.credits).toBe(3);
  });

  it('ignores a row it cannot read rather than guessing', () => {
    expect(serverRunProgress({ id: 'run-1' })).toBeNull();
    expect(serverRunProgress(null)).toBeNull();
  });
});

describe('downstreamOf', () => {
  it('walks every wire out of the node, once, through diamonds and cycles', () => {
    const edges = [
      { source: 'a', target: 'b' },
      { source: 'a', target: 'c' },
      { source: 'b', target: 'd' },
      { source: 'c', target: 'd' },
      { source: 'd', target: 'a' },
      { source: 'x', target: 'y' },
    ];
    expect(downstreamOf(['a'], edges)).toEqual(['a', 'b', 'c', 'd']);
    expect(downstreamOf(['y'], edges)).toEqual(['y']);
  });
});
