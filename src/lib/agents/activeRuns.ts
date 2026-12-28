import {
  type AgentRunDto,
  activeAgentRunsQuerySchema,
  activeAgentRunsResponseSchema,
  isTerminalAgentRunStatus,
  normalizeAgentRunStatus,
} from '@continuum/contracts';
import { getApiBaseUrl } from '@/lib/api/config';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';
import { isSessionStreaming, useAgentRunStore } from './runStore';

/** How long the run's own last frame may trail its row before the row's word is taken. */
const LAST_FRAME_GRACE_MS = 5_000;

async function fetchActiveRuns(brandId: string): Promise<AgentRunDto[]> {
  const token = await getBrowserAccessToken();
  if (!token) return [];

  const query = activeAgentRunsQuerySchema.parse({ brandId });
  const params = new URLSearchParams(query);
  const response = await fetch(`${getApiBaseUrl()}/api/agents/runs/active?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return [];

  const parsed = activeAgentRunsResponseSchema.safeParse(await response.json());
  return parsed.success ? parsed.data.runs : [];
}

/** A Realtime row is untrusted JSON; narrow it rather than casting. */
export function runFromRow(row: Record<string, unknown>): AgentRunDto | null {
  const { run_id: runId, session_id: sessionId, brand_id: brandId } = row;
  if (typeof runId !== 'string' || typeof sessionId !== 'string' || typeof brandId !== 'string')
    return null;
  return {
    runId,
    agent: 'organic',
    sessionId,
    brandId,
    status: normalizeAgentRunStatus(row.status),
    errorMessage: typeof row.error_message === 'string' ? row.error_message : null,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Keeps the store aware of every run this person has going in the brand, including the ones no
 * tab started: the agent picks a thread up again when its Canvas run finishes, and reads in a new
 * turn what was typed too late for the last one. The database pushes each run's row, so nothing
 * polls; the active list fills in what happened before the channel was live.
 */
export function followAgentRuns({
  brandId,
  userId,
}: {
  brandId: string;
  userId: string;
}): () => void {
  let stopped = false;
  const settling = new Set<ReturnType<typeof setTimeout>>();

  const adopt = (run: AgentRunDto) => {
    if (stopped || run.brandId !== brandId) return;
    const store = useAgentRunStore.getState();
    const known = store.runs[run.runId]?.run;
    // Its frames are already being followed, and a late row must not reopen a finished run.
    if (known?.sessionId || isTerminalAgentRunStatus(run.status)) return;
    // It waits behind the turn on screen, which Stop and new messages are meant for. Its row says
    // so again when it starts.
    if (run.status === 'queued' && isSessionStreaming(run.sessionId)(store)) return;
    store.upsertRun(run);
  };
  // The frame log ends a run. A run that died without a last frame would read as working forever.
  const settle = (ended: AgentRunDto) => {
    const timer = setTimeout(() => {
      settling.delete(timer);
      const store = useAgentRunStore.getState();
      const known = store.runs[ended.runId]?.run;
      if (!known || isTerminalAgentRunStatus(known.status)) return;
      store.upsertRun({ ...known, status: ended.status, errorMessage: ended.errorMessage });
    }, LAST_FRAME_GRACE_MS);
    settling.add(timer);
  };
  const discover = () =>
    fetchActiveRuns(brandId).then(
      // Oldest first: the one that is working takes the session before the one waiting behind it.
      (runs) => [...runs].reverse().forEach(adopt),
      // The next row or reconnect says the same thing.
      () => undefined,
    );
  const onRow = (row: Record<string, unknown>) => {
    const run = runFromRow(row);
    if (!run) return;
    if (isTerminalAgentRunStatus(run.status)) settle(run);
    else adopt(run);
  };

  void discover();
  const unsubscribe = subscribeToRowBroadcasts({
    topic: `organic_agent_runs:${userId}`,
    bindings: [
      { event: 'INSERT', onRow },
      { event: 'UPDATE', onRow },
    ],
    onSubscribed: discover,
  });
  return () => {
    stopped = true;
    unsubscribe();
    for (const timer of settling) clearTimeout(timer);
  };
}
