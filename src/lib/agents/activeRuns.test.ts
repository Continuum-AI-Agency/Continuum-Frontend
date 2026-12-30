// Which runs this person has going, told by the database. Stand-ins: the bearer lookup, the
// Realtime channel and global fetch.

import { afterAll, afterEach, beforeEach, describe, expect, it, jest, mock } from 'bun:test';

mock.module('@/lib/auth/getBrowserAccessToken', () => ({
  getBrowserAccessToken: async () => 'token-1',
  requireBrowserAccessToken: async () => 'token-1',
}));
type Subscription = {
  topic: string;
  bindings: { event: string; onRow: (row: Record<string, unknown>) => void }[];
  onSubscribed?: () => void | Promise<void>;
};
let channel: Subscription;
const unsubscribe = mock(() => {});
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: (subscription: Subscription) => {
    channel = subscription;
    return unsubscribe;
  },
}));
const { followAgentRuns, runFromRow } = await import('./activeRuns');
const { useAgentRunStore } = await import('./runStore');

const BRAND = '11111111-1111-4111-8111-111111111111';
const row = (over: Record<string, unknown> = {}) => ({
  run_id: 'run_1',
  session_id: 'sess_1',
  brand_id: BRAND,
  status: 'running',
  error_message: null,
  ...over,
});
const push = (over?: Record<string, unknown>) => channel.bindings[0]?.onRow(row(over));
const statusOf = (runId = 'run_1') => useAgentRunStore.getState().runs[runId]?.run.status;

const realFetch = globalThis.fetch;
let active: unknown[];
let stop: () => void;
beforeEach(() => {
  jest.useFakeTimers();
  useAgentRunStore.getState().reset();
  active = [];
  globalThis.fetch = (async () => Response.json({ runs: active })) as unknown as typeof fetch;
  stop = followAgentRuns({ brandId: BRAND, userId: 'user' });
});
afterEach(() => {
  stop();
  jest.useRealTimers();
  globalThis.fetch = realFetch;
});
afterAll(() => mock.restore());

describe('runFromRow', () => {
  it('refuses a row that does not name its run', () => {
    expect(runFromRow(row({ run_id: 7 }))).toBeNull();
    expect(runFromRow(row({ session_id: null }))).toBeNull();
    expect(runFromRow(row())).toMatchObject({
      runId: 'run_1',
      sessionId: 'sess_1',
      agent: 'organic',
    });
  });
});

describe('followAgentRuns', () => {
  it('listens on the person’s own topic', () => {
    expect(channel.topic).toBe('organic_agent_runs:user');
  });

  it('picks up a run no tab started', () => {
    push();
    expect(statusOf()).toBe('running');
  });

  it('leaves another brand’s run alone', () => {
    push({ brand_id: 'other' });
    expect(statusOf()).toBeUndefined();
  });

  it('keeps a session on the turn that is working when another one waits behind it', () => {
    push();
    push({ run_id: 'run_2', status: 'queued' });
    const bound = () => useAgentRunStore.getState().activeRunIdBySession.sess_1;
    expect(bound()).toBe('run_1');
    push({ run_id: 'run_2', status: 'running' });
    expect(bound()).toBe('run_2');
  });

  it('gives the last frame time to arrive before it believes the row', () => {
    push();
    push({ status: 'failed', error_message: 'lost' });
    expect(statusOf()).toBe('running');
    jest.advanceTimersByTime(5_000);
    expect(statusOf()).toBe('failed');
  });

  it('never reopens a run that ended', () => {
    push();
    push({ status: 'completed' });
    jest.advanceTimersByTime(5_000);
    push();
    expect(statusOf()).toBe('completed');
  });

  it('writes nothing once it was stopped', () => {
    push();
    push({ status: 'completed' });
    stop();
    jest.advanceTimersByTime(5_000);
    expect(statusOf()).toBe('running');
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('finds the turn that is working, not the one waiting behind it, after a reload', async () => {
    const listed = (runId: string, status: string) => ({
      runId,
      agent: 'organic',
      sessionId: 'sess_1',
      brandId: BRAND,
      status,
      createdAt: '2026-12-28T00:00:00.000Z',
    });
    active = [listed('run_b', 'queued'), listed('run_a', 'running')];
    await channel.onSubscribed?.();
    const bound = () => useAgentRunStore.getState().activeRunIdBySession.sess_1;
    expect(bound()).toBe('run_a');
    push({ run_id: 'run_b', status: 'running' });
    expect(bound()).toBe('run_b');
  });

  it('asks again what is running each time the channel comes back', async () => {
    active = [
      {
        runId: 'run_2',
        agent: 'organic',
        sessionId: 'sess_2',
        brandId: BRAND,
        status: 'running',
        createdAt: '2026-12-28T00:00:00.000Z',
      },
    ];
    await channel.onSubscribed?.();
    expect(statusOf('run_2')).toBe('running');
  });
});
