// Stop pressed before the turn has a run to stop. Stand-ins: the bearer lookup and global fetch.

import { afterAll, afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act } from '@testing-library/react';
import type { AgentChatInput } from '@/components/organic/agent/types';
import type { PanelAction } from '@/components/organic/agent/useOrganicAgentReducer';
import { renderHook } from '@/i18n/__tests__/render';

mock.module('@/lib/auth/getBrowserAccessToken', () => ({
  getBrowserAccessToken: async () => 'token-1',
  requireBrowserAccessToken: async () => 'token-1',
}));
const { useOrganicAgentStream } = await import('./useOrganicAgentStream');
const { useAgentRunStore } = await import('@/lib/agents/runStore');

const RUN = 'run_stop_1';
const input: AgentChatInput = {
  brandId: 'brand',
  sessionId: 'session',
  messages: [{ id: 'u1', role: 'user', content: 'hi' }],
  accountScope: { platformAccountIds: {}, postingAccountIds: {} },
};
const realFetch = globalThis.fetch;
const encoder = new TextEncoder();

let turn: ReadableStreamDefaultController<Uint8Array>;
let stops: string[];
let stopAnswer: () => Response;
const frame = (value: Record<string, unknown>) =>
  turn.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
const name = () =>
  frame({ type: 'agent.chat_started', seq: 0, data: { runId: RUN, sessionId: 'session' } });

beforeEach(() => {
  useAgentRunStore.getState().reset();
  stops = [];
  stopAnswer = () => Response.json({ runId: RUN, status: 'cancelled' });
  globalThis.fetch = (async (requested: RequestInfo | URL) => {
    const url = String(requested);
    if (url.endsWith('/cancel')) {
      stops.push(url);
      return stopAnswer();
    }
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          turn = controller;
        },
      }),
    );
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});
afterAll(() => mock.restore());

async function stoppedBeforeNamed() {
  const actions: PanelAction[] = [];
  const view = renderHook(() => useOrganicAgentStream((action) => actions.push(action)));
  let ended: Promise<unknown> = Promise.resolve();
  let stopped: ReturnType<typeof view.result.current.cancel>;
  await act(async () => {
    ended = view.result.current.start(input);
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopped = view.result.current.cancel();
  });
  expect(stops).toEqual([]);
  return { actions, view, ended, stopped: () => stopped };
}

describe('Stop before the turn has a name', () => {
  it('stops the run as soon as it is named', async () => {
    const { actions, stopped } = await stoppedBeforeNamed();
    await act(async () => {
      name();
      expect(await stopped()).toEqual({ ok: true });
    });
    expect(stops).toHaveLength(1);
    expect(stops[0]).toContain(`/runs/${RUN}/cancel`);
    expect(actions).toContainEqual({ type: 'STREAM_COMPLETE', cancelled: true });
  });

  it('says so when the run could not be stopped', async () => {
    const { stopped } = await stoppedBeforeNamed();
    stopAnswer = () => new Response('busy', { status: 503 });
    await act(async () => {
      name();
      expect(await stopped()).toMatchObject({ ok: false });
    });
  });

  it('is settled when the turn ends without ever being named', async () => {
    const { ended, stopped } = await stoppedBeforeNamed();
    await act(async () => {
      frame({ type: 'response.done', seq: 0, data: {} });
      turn.close();
      await ended;
      expect(await stopped()).toEqual({ ok: true });
    });
    expect(stops).toEqual([]);
  });
});
