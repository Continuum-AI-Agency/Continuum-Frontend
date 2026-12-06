import { beforeEach, describe, expect, it } from 'bun:test';
import { useCanvasRunStore } from '@/StudioCanvas/hooks/useWorkflowExecution';
import { useStudioStore } from '@/StudioCanvas/stores/useStudioStore';
import type { StudioNode } from '@/StudioCanvas/types';
import { applyServerRunRow } from './useCanvasRunRequests';

const node = (id: string): StudioNode =>
  ({ id, type: 'nanoGen', position: { x: 0, y: 0 }, data: { positivePrompt: id } }) as StudioNode;

const row = (overrides: Record<string, unknown> = {}) => ({
  brand_profile_id: 'brand',
  id: 'run-1',
  room_id: 'room-1',
  status: 'running',
  node_ids: ['a', 'b'],
  node_events: [
    {
      node_id: 'a',
      node_type: 'nanoGen',
      status: 'completed',
      started_at: '2026-12-06T10:00:00.000Z',
      finished_at: '2026-12-06T10:00:02.000Z',
      duration_ms: 2000,
    },
  ],
  produced_by: [],
  cost_so_far: null,
  error: null,
  attempt: 1,
  ...overrides,
});

const data = (id: string) => useStudioStore.getState().nodes.find((n) => n.id === id)?.data;

describe('applyServerRunRow', () => {
  beforeEach(() => {
    useStudioStore.setState({ nodes: [node('a'), node('b'), node('other')], edges: [] });
    useCanvasRunStore.setState({ run: null, runtime: null });
  });

  it('shows each node of the room run and marks the room as running', () => {
    applyServerRunRow(row(), 'room-1');
    expect(data('a')).toMatchObject({ isExecuting: false, isComplete: true });
    expect(data('b')).toMatchObject({ isExecuting: true });
    expect(data('other')?.isExecuting).toBeUndefined();
    expect(useCanvasRunStore.getState().run).toMatchObject({
      runRequestId: 'run-1',
      done: 1,
      total: 2,
    });
  });

  it('leaves an unchanged node alone, so a repeated broadcast re-renders nothing', () => {
    applyServerRunRow(row(), 'room-1');
    const before = useStudioStore.getState().nodes;
    applyServerRunRow(row(), 'room-1');
    expect(useStudioStore.getState().nodes).toBe(before);
  });

  it('ends the live run when its row settles', () => {
    applyServerRunRow(row(), 'room-1');
    applyServerRunRow(row({ status: 'error', error: 'Cancelled from the canvas.' }), 'room-1');
    expect(data('b')).toMatchObject({ isExecuting: false });
    expect(useCanvasRunStore.getState().run).toBeNull();
  });

  it("ignores another room's run", () => {
    applyServerRunRow(row({ room_id: 'room-2' }), 'room-1');
    expect(data('b')?.isExecuting).toBeUndefined();
    expect(useCanvasRunStore.getState().run).toBeNull();
  });
});
