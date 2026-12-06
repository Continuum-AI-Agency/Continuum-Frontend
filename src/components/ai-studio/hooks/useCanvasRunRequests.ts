'use client';

import { useEffect } from 'react';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';
import { useCanvasRuntime } from '@/StudioCanvas/contexts/CanvasRuntimeContext';
import { useCanvasRunStore } from '@/StudioCanvas/hooks/useCanvasRun';
import { useStudioStore } from '@/StudioCanvas/stores/useStudioStore';
import type { StudioNode } from '@/StudioCanvas/types';
import { type NodeRunStatus, serverRunProgress } from '@/StudioCanvas/utils/serverRunProgress';

// A broadcast repeats every node, and its cost shares are fresh objects each time: compared
// by content, or every node would re-render on every broadcast.
const sameValue = (a: unknown, b: unknown): boolean =>
  a === b || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));

const changes = (node: StudioNode | undefined, status: NodeRunStatus): boolean =>
  node !== undefined &&
  (Object.keys(status) as (keyof NodeRunStatus)[]).some(
    (key) => !sameValue(node.data[key], status[key]),
  );

/** Apply one broadcast row: each node's status, and whether the room has a live run. */
export function applyServerRunRow(row: Record<string, unknown>, roomId: string): void {
  const progress = serverRunProgress(row);
  if (!progress || progress.roomId !== roomId) return;
  const { nodes, updateNodeData } = useStudioStore.getState();
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const [nodeId, status] of Object.entries(progress.nodes)) {
    // A broadcast repeats every node; only what changed re-renders.
    if (changes(byId.get(nodeId), status)) updateNodeData(nodeId, status);
  }
  useCanvasRunStore.setState((state) => {
    if (progress.live) return { run: progress };
    return state.run?.runRequestId === progress.runRequestId ? { run: null } : state;
  });
}

/**
 * Follow the room's server runs, whoever started them (Run, an MCP agent, another tab).
 *
 * Every run executes on the server and files its outputs into the graph; this shows each
 * node's status from the canvas_run_requests row the run updates (the progress trigger in
 * supabase/migrations/20261206120000_canvas_run_queue.sql), and publishes the open room so
 * the run controls can save and post a run from anywhere on the page.
 */
export function useCanvasRunRequests(brandProfileId: string, roomId: string | undefined): void {
  const runtime = useCanvasRuntime();

  useEffect(() => {
    useCanvasRunStore.setState({ runtime });
    return () => useCanvasRunStore.setState({ runtime: null, run: null });
  }, [runtime]);

  useEffect(() => {
    if (!brandProfileId || !roomId) return;
    // The topic is the brand's; this room's runs are picked out by the row.
    return subscribeToRowBroadcasts({
      topic: `canvas_run_requests:${brandProfileId}`,
      bindings: [
        { event: 'INSERT', onRow: (row) => applyServerRunRow(row, roomId) },
        { event: 'UPDATE', onRow: (row) => applyServerRunRow(row, roomId) },
      ],
      onStatus: (status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('[Canvas Runs] DB channel status:', status);
        }
      },
    });
  }, [brandProfileId, roomId]);
}
