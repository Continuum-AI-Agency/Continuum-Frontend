// The Organic studio's turns through Jaina (`via: 'jaina'`): the request the facade gets, and
// the facade's SSE answer folded as the organic frames the panel already draws. Fetch is a
// stand-in that writes the facade's real wire; nothing reaches a server.

import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import {
  type CreativeProposalFrameData,
  JAINA_STUDIO_TURN_QUERY_MAX,
  JAINA_TURN_STREAM_PATH,
} from '@continuum/contracts';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { AGENT_NOTICE_TEXT } from '@/components/organic/agent/agentNotices';
import type { AgentChatInput } from '@/components/organic/agent/types';
import type { PanelAction } from '@/components/organic/agent/useOrganicAgentReducer';
import { useOrganicAgentStream } from '@/hooks/useOrganicAgentStream';
import { useAgentRunStore } from '@/lib/agents/runStore';

// posthog-js loads on demand from lib/organic/telemetry; this stands in for it.
const captured: Array<[string, Record<string, unknown>]> = [];
mock.module('posthog-js', () => ({
  default: {
    capture: (event: string, props: Record<string, unknown>) => {
      captured.push([event, props]);
    },
  },
}));

const encoder = new TextEncoder();
const sse = (chunk: Record<string, unknown>) => encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`);
const ndjson = (frame: Record<string, unknown>) => encoder.encode(`${JSON.stringify(frame)}\n`);
const organic = (seq: number) => ({ providerMetadata: { organic: { seq } } });

const ROOM = '00000000-0000-4000-8000-0000000000c1';
const PROPOSAL: CreativeProposalFrameData = {
  sessionId: 'sess_jaina',
  roomId: ROOM,
  proposalId: '00000000-0000-4000-8000-0000000000d1',
  revision: 1,
  status: 'proposed',
};

const route = (legs: string[]) => sse({ type: 'data-jaina-route', id: 'route', data: { legs } });
const started = () =>
  sse({
    type: 'data-jaina-organic',
    id: 'organic:evt_0',
    data: {
      type: 'agent.chat_started',
      data: { runId: 'run_jaina_1', sessionId: 'sess_jaina', userMessageId: '42' },
      seq: 0,
    },
  });
const text = (delta: string, seq?: number) =>
  sse({ type: 'text-delta', id: 'organic:text:1', delta, ...(seq === undefined ? {} : organic(seq)) });
const finish = () => sse({ type: 'finish', messageMetadata: { status: 'completed' } });

// Pull-based, so a failure lands after the frames before it (as a socket drop does).
const streamOf = (chunks: Uint8Array[], failAfter = false): ReadableStream<Uint8Array> => {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(chunks[index]);
        index += 1;
        return;
      }
      if (failAfter) controller.error(new Error('connection reset mid-stream'));
      else controller.close();
    },
  });
};
const okResponse = (body: ReadableStream<Uint8Array>): Response =>
  ({ ok: true, status: 200, body, text: async () => '' }) as unknown as Response;
const refusedResponse = (status: number, body: string): Response =>
  ({ ok: false, status, body: null, text: async () => body, clone() { return this; }, json: async () => JSON.parse(body) }) as unknown as Response;

const input = (overrides: Partial<AgentChatInput> = {}): AgentChatInput => ({
  brandId: 'brand_jaina',
  sessionId: 'sess_jaina',
  messages: [{ id: 'u1', role: 'user', content: 'three posts for Thursday' }],
  accountScope: { platformAccountIds: {}, postingAccountIds: { instagram: 'ig-post' } },
  canvasRoom: { roomId: ROOM, selection: ['node-1'] },
  ...overrides,
});

const renderStreamHook = (
  dispatch: (action: PanelAction) => void,
  onCreativeProposal?: (proposal: CreativeProposalFrameData) => void,
) => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const result: { current: ReturnType<typeof useOrganicAgentStream> | null } = { current: null };
  const Harness = () => {
    result.current = useOrganicAgentStream(dispatch, { via: 'jaina', onCreativeProposal });
    return null;
  };
  act(() => {
    root.render(createElement(Harness));
  });
  return {
    result: result as { current: ReturnType<typeof useOrganicAgentStream> },
    unmount: () => act(() => root.unmount()),
  };
};

const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const realActEnvironment = actEnvironment.IS_REACT_ACT_ENVIRONMENT;
const realFetch = globalThis.fetch;
const realSetTimeout = globalThis.setTimeout;

beforeEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  useAgentRunStore.getState().reset();
  // The reconnect backoff and the token retry only; never the 5-minute idle watchdog.
  globalThis.setTimeout = ((handler: Parameters<typeof setTimeout>[0], timeout?: number, ...args: unknown[]) =>
    realSetTimeout(
      handler,
      timeout !== undefined && timeout >= 21 && timeout <= 60_000 ? 1 : timeout,
      ...args,
    )) as unknown as typeof setTimeout;
});

afterEach(() => {
  captured.length = 0;
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = realActEnvironment;
  globalThis.fetch = realFetch;
  globalThis.setTimeout = realSetTimeout;
});

const deltas = (actions: PanelAction[]) =>
  actions.flatMap((a) => (a.type === 'STREAM_DELTA' ? [a.delta] : [])).join('');

describe('useOrganicAgentStream via Jaina', () => {
  it('sends the turn to Jaina with the room on screen, and folds the answer as the studio’s frames', async () => {
    const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
    globalThis.fetch = (async (requested: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(requested), body: JSON.parse(String(init?.body)) });
      return okResponse(
        streamOf([
          route(['organic']),
          started(),
          text('Tres posts', 1),
          sse({
            type: 'tool-input-available',
            toolCallId: 'c1',
            toolName: 'proposeCreative',
            input: {},
            dynamic: true,
            ...organic(2),
          }),
          sse({
            type: 'tool-output-available',
            toolCallId: 'c1',
            output: { code: 'awaiting_approval' },
            dynamic: true,
            ...organic(3),
          }),
          sse({
            type: 'data-jaina-organic',
            id: 'organic:evt_4',
            data: { type: 'ui.creative_proposal', data: PROPOSAL, seq: 4 },
          }),
          finish(),
          encoder.encode('data: [DONE]\n\n'),
        ]),
      );
    }) as typeof fetch;

    const actions: PanelAction[] = [];
    const proposals: CreativeProposalFrameData[] = [];
    const view = renderStreamHook((action) => actions.push(action), (p) => proposals.push(p));
    await act(async () => {
      const result = await view.result.current.start(input());
      expect(result.error).toBeUndefined();
    });
    view.unmount();

    expect(requests).toHaveLength(1);
    expect(requests[0]?.url.endsWith(JAINA_TURN_STREAM_PATH)).toBe(true);
    expect(requests[0]?.body).toMatchObject({
      query: 'three posts for Thursday',
      lastLeg: 'organic',
      context: {
        brandId: 'brand_jaina',
        sessionId: 'sess_jaina',
        canvasRoom: { roomId: ROOM, selection: ['node-1'] },
        organic: { postingAccountIds: { instagram: 'ig-post' } },
      },
    });
    expect(deltas(actions)).toBe('Tres posts');
    expect(actions).toContainEqual({ type: 'ADOPT_USER_MESSAGE_ID', clientId: 'u1', serverId: '42' });
    expect(actions.find((a) => a.type === 'STREAM_TOOL_RESULT')).toMatchObject({
      toolCallId: 'c1',
      ok: true,
      result: { code: 'awaiting_approval' },
    });
    expect(proposals).toEqual([PROPOSAL]);
    expect(actions.filter((a) => a.type === 'STREAM_COMPLETE').length).toBeGreaterThanOrEqual(1);
    // The run settles on Jaina's finish, with no wait on the run log's own terminal frame.
    expect(useAgentRunStore.getState().runs.run_jaina_1?.run.status).toBe('completed');
  });

  it('a paid answer in the studio is text; the next bare follow-up stays with the paid side', async () => {
    const bodies: Record<string, unknown>[] = [];
    globalThis.fetch = (async (_requested: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return okResponse(streamOf([route(['paid']), text('CPA de 12 MXN.'), finish()]));
    }) as typeof fetch;

    const actions: PanelAction[] = [];
    const view = renderStreamHook((action) => actions.push(action));
    await act(async () => {
      await view.result.current.start(input());
      await view.result.current.start(input());
    });
    view.unmount();

    expect(deltas(actions)).toBe('CPA de 12 MXN.CPA de 12 MXN.');
    expect(bodies.map((body) => body.lastLeg)).toEqual(['organic', 'paid']);
  });

  it('a decision the organic side refused before its run started comes back as the turn’s error', async () => {
    globalThis.fetch = (async () =>
      okResponse(
        streamOf([
          route(['organic']),
          sse({ type: 'error', errorText: 'There is no account connected for this part of the question.' }),
        ]),
      )) as typeof fetch;

    const view = renderStreamHook(() => {});
    let error: string | undefined;
    await act(async () => {
      ({ error } = await view.result.current.startControl(
        input({
          messages: [
            {
              id: 'u2',
              role: 'user',
              content: 'Approve all',
              metadata: { references: [], planApproval: { decision: 'approve', planId: 'plan-1' } },
            },
          ],
        }),
      ));
    });
    view.unmount();
    expect(error).toBe('There is no account connected for this part of the question.');
  });

  it('a dropped Jaina stream re-attaches to the organic run’s log after the last seq it folded', async () => {
    const resumed: string[] = [];
    globalThis.fetch = (async (requested: RequestInfo | URL) => {
      const url = String(requested);
      if (url.endsWith(JAINA_TURN_STREAM_PATH)) {
        return okResponse(streamOf([route(['organic']), started(), text('Hel', 1), text('lo', 2)], true));
      }
      resumed.push(url);
      return okResponse(
        streamOf([
          ndjson({ type: 'response.output_text.delta', seq: 3, data: { delta: ' world' } }),
          ndjson({ type: 'response.done', seq: 4, data: {} }),
        ]),
      );
    }) as typeof fetch;

    const actions: PanelAction[] = [];
    const view = renderStreamHook((action) => actions.push(action));
    await act(async () => {
      const result = await view.result.current.start(input());
      expect(result.error).toBeUndefined();
    });
    view.unmount();

    expect(resumed).toEqual(['/api/organic/agent/runs/run_jaina_1/events?after_seq=2']);
    expect(deltas(actions)).toBe('Hello world');
    expect(actions.filter((a) => a.type === 'STREAM_ERROR')).toHaveLength(0);
  });

  it('fires the studio’s PostHog event from the browser, with the name and properties the proxy sent', async () => {
    globalThis.fetch = (async () => okResponse(streamOf([route(['organic']), finish()]))) as typeof fetch;
    const view = renderStreamHook(() => {});
    await act(async () => {
      await view.result.current.start(input());
    });
    view.unmount();
    // The capture waits on posthog-js's dynamic import.
    for (let i = 0; i < 5 && captured.length === 0; i += 1) {
      await new Promise((resolve) => realSetTimeout(resolve, 0));
    }
    expect(captured).toEqual([
      ['organic_agent_chat_message_sent', { brand_id: 'brand_jaina', session_id: 'sess_jaina' }],
    ]);
  });

  it('a turn Jaina refuses reads as a notice of ours, never the facade’s body', async () => {
    const cases: Array<[number, string, string]> = [
      [429, '{"error":"rate_limited","message":"upstream pool exhausted on node-7"}', AGENT_NOTICE_TEXT.turn_busy],
      [401, '{"error":"Invalid or expired token"}', AGENT_NOTICE_TEXT.turn_signed_out],
      [403, '{"error":"Brand access denied"}', AGENT_NOTICE_TEXT.turn_no_access],
      [
        400,
        '{"error":"invalid_request","issues":[{"path":"query","message":"Too big"}]}',
        AGENT_NOTICE_TEXT.turn_too_long,
      ],
      [502, '<html>Bad gateway</html>', AGENT_NOTICE_TEXT.turn_refused],
    ];
    const realWarn = console.warn;
    console.warn = () => {};
    try {
      for (const [status, body, notice] of cases) {
        globalThis.fetch = (async () => refusedResponse(status, body)) as typeof fetch;
        const actions: PanelAction[] = [];
        const view = renderStreamHook((action) => actions.push(action));
        let error: string | undefined;
        await act(async () => {
          ({ error } = await view.result.current.start(input()));
        });
        view.unmount();
        expect(error).toBe(notice);
        expect(actions.find((a) => a.type === 'STREAM_ERROR')).toMatchObject({ error: notice });
      }
    } finally {
      console.warn = realWarn;
    }
  });

  it('a question longer than the studio’s cap is refused before anything is sent', async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return okResponse(streamOf([finish()]));
    }) as typeof fetch;
    const view = renderStreamHook(() => {});
    let error: string | undefined;
    await act(async () => {
      ({ error } = await view.result.current.start(
        input({
          messages: [{ id: 'u9', role: 'user', content: 'x'.repeat(JAINA_STUDIO_TURN_QUERY_MAX + 1) }],
        }),
      ));
    });
    view.unmount();
    expect(calls).toBe(0);
    expect(error).toBe(AGENT_NOTICE_TEXT.turn_too_long);
  });
});
