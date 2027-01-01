import { describe, expect, it } from 'bun:test';
import { Chat } from '@ai-sdk/react';
import { STREAM_CURSOR_NOTICE, STREAM_RESUME_HEADER } from '@continuum/contracts';
import { DefaultChatTransport, type UIMessage } from 'ai';
import {
  type ChatStreamStatus,
  createTurnResumeController,
  isConnectionDrop,
  RESUME_BACKOFF_MS,
  STALL_AFTER_MS,
  type TurnResumeEnv,
} from './turnResume';

const RUN = 'run_live';

const cursor = (seq: number, terminal = false) => ({
  type: STREAM_CURSOR_NOTICE,
  run_id: RUN,
  seq,
  terminal,
});

/** A clock and timers the test advances by hand. */
function fakeEnv(initial: Partial<{ online: boolean; visible: boolean }> = {}) {
  const state = { online: initial.online ?? true, visible: initial.visible ?? true, now: 0 };
  const timers: { run: () => void; ms: number }[] = [];
  const env: TurnResumeEnv = {
    isOnline: () => state.online,
    isVisible: () => state.visible,
    now: () => state.now,
    setTimer: (run, ms) => {
      const timer = { run, ms };
      timers.push(timer);
      return () => {
        const at = timers.indexOf(timer);
        if (at >= 0) timers.splice(at, 1);
      };
    },
  };
  const fire = async () => {
    const due = timers.splice(0);
    for (const timer of due) timer.run();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { env, state, timers, fire };
}

const drop = new TypeError('network error');

describe('isConnectionDrop', () => {
  it('tells a broken connection from an error the Backend sent', () => {
    expect(isConnectionDrop(new TypeError('Failed to fetch'))).toBe(true);
    expect(isConnectionDrop(new Error('BodyStreamBuffer was aborted'))).toBe(true);
    expect(isConnectionDrop(new Error('Run cancelled.'))).toBe(false);
    expect(isConnectionDrop(new Error('Jaina could not finish the run.'))).toBe(false);
    expect(isConnectionDrop(undefined)).toBe(false);
  });
});

describe('turn resume policy', () => {
  const setup = (env = fakeEnv()) => {
    const calls: Record<string, string>[] = [];
    let nothing = 0;
    let detached = 0;
    let onResume: (() => void) | null = null;
    const controller = createTurnResumeController({
      resume: async ({ headers }) => {
        calls.push(headers);
        onResume?.();
      },
      detach: () => {
        detached += 1;
      },
      onNothingToResume: () => {
        nothing += 1;
      },
      env: env.env,
    });
    return {
      controller,
      env,
      calls,
      nothing: () => nothing,
      detached: () => detached,
      whenResumed: (run: () => void) => {
        onResume = run;
      },
    };
  };

  it('reconnects a dropped answer from the last cursor it received', async () => {
    const t = setup();
    t.controller.onNotice(cursor(0));
    t.controller.onNotice(cursor(7));
    t.controller.onStatus('error', drop);
    expect(t.env.timers[0]?.ms).toBe(RESUME_BACKOFF_MS[0]);
    t.whenResumed(() => t.controller.onNotice(cursor(8, true)));
    await t.env.fire();
    expect(t.calls).toEqual([{ [STREAM_RESUME_HEADER]: `${RUN}:7` }]);
    expect(t.nothing()).toBe(0);
  });

  it('never resumes an error the Backend sent, nor a turn that already ended', async () => {
    const t = setup();
    t.controller.onNotice(cursor(3));
    t.controller.onStatus('error', new Error('Run cancelled.'));
    t.controller.onNotice(cursor(4, true));
    t.controller.onStatus('error', drop);
    await t.env.fire();
    expect(t.calls).toEqual([]);
  });

  it('waits while offline or hidden, and resumes the moment the page is back', async () => {
    const t = setup(fakeEnv({ online: false }));
    t.controller.onNotice(cursor(2));
    t.controller.onStatus('error', drop);
    await t.env.fire();
    expect(t.calls).toEqual([]);
    t.env.state.online = true;
    await t.controller.wake('error');
    expect(t.calls).toEqual([{ [STREAM_RESUME_HEADER]: `${RUN}:2` }]);
  });

  it('detaches and resumes a stream that went silent while the tab was away', async () => {
    const t = setup();
    t.controller.onNotice(cursor(5));
    t.env.state.now = STALL_AFTER_MS - 1;
    await t.controller.wake('streaming');
    expect(t.calls).toEqual([]);
    t.env.state.now = STALL_AFTER_MS + 1;
    t.whenResumed(() => t.controller.onNotice(cursor(6)));
    await t.controller.wake('streaming');
    expect(t.detached()).toBe(1);
    expect(t.calls).toEqual([{ [STREAM_RESUME_HEADER]: `${RUN}:5` }]);
  });

  it('re-reads the history when the reconnect brings nothing back', async () => {
    const t = setup();
    t.controller.onNotice(cursor(9));
    t.controller.onStatus('error', drop);
    await t.env.fire();
    expect(t.calls).toHaveLength(1);
    expect(t.nothing()).toBe(1);
  });

  it('gives up after its tries, and a resume that dropped again tries again', async () => {
    const t = setup();
    t.controller.onNotice(cursor(1));
    t.whenResumed(() => t.controller.onStatus('error', drop));
    for (const _ of RESUME_BACKOFF_MS) {
      t.controller.onStatus('error', drop);
      await t.env.fire();
    }
    await t.env.fire();
    expect(t.calls).toHaveLength(RESUME_BACKOFF_MS.length);
  });

  it('forgets the cursor when the reader asks something new or changes conversation', async () => {
    const t = setup();
    t.controller.onNotice(cursor(4));
    t.controller.onStatus('submitted' satisfies ChatStreamStatus, undefined);
    t.controller.onStatus('error', drop);
    t.controller.onNotice(cursor(2));
    t.controller.reset();
    t.controller.onStatus('error', drop);
    await t.env.fire();
    expect(t.calls).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// End to end on the real AI SDK chat: the answer streams, the connection drops mid-sentence, the
// controller reconnects with the cursor, and the reader ends with ONE answer reading in full.

const sse = (chunks: unknown[], dropAfter = false): Response => {
  const encoder = new TextEncoder();
  const pending = chunks.map((chunk) => encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
  // Pulled one event at a time, so every byte before the drop reaches the reader first.
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = pending.shift();
      if (next) controller.enqueue(next);
      else if (dropAfter) controller.error(new TypeError('network error'));
      else {
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      }
    },
  });
  return new Response(body, {
    headers: { 'content-type': 'text/event-stream', 'x-vercel-ai-ui-message-stream': 'v1' },
  });
};

const notice = (seq: number, terminal = false) => ({
  type: 'data-jaina-notice',
  data: cursor(seq, terminal),
  transient: true,
});

describe('Live chat resumes after a dropped connection', () => {
  it('rebuilds the answer once, from the cursor, with nothing lost or doubled', async () => {
    const messageId = `jaina:${RUN}:assistant`;
    const requests: { method: string; resumeFrom: string | null }[] = [];
    const fetchStub = async (_url: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      requests.push({
        method: init?.method ?? 'GET',
        resumeFrom: headers.get(STREAM_RESUME_HEADER),
      });
      if (init?.method === 'POST') {
        // Frames 0 and 1 arrive, then the connection breaks in the middle of the sentence.
        return sse(
          [
            { type: 'start', messageId },
            { type: 'text-start', id: 't' },
            { type: 'text-delta', id: 't', delta: 'Spend is ' },
            notice(0),
            { type: 'text-delta', id: 't', delta: 'up 12% ' },
            notice(1),
          ],
          true,
        );
      }
      // What the Backend's resume sends (Jaina core/turnResume.ts): the frames up to the cursor
      // as one snapshot the SDK rebuilds the message from, then the frames after it once each.
      const resumedFrom = Number(headers.get(STREAM_RESUME_HEADER)?.split(':')[1]);
      const after = [
        { type: 'text-delta', id: 't', delta: 'up 12% ' },
        notice(1),
        { type: 'text-delta', id: 't', delta: 'this week.' },
        notice(2),
        { type: 'text-end', id: 't' },
        { type: 'finish' },
        notice(3, true),
      ];
      const seen = resumedFrom >= 1 ? 'Spend is up 12% ' : 'Spend is ';
      return sse([
        { type: 'start', messageId },
        { type: 'text-start', id: 't' },
        { type: 'text-delta', id: 't', delta: seen },
        ...(resumedFrom >= 1 ? after.slice(2) : after),
      ]);
    };

    const env = fakeEnv();
    let chat!: Chat<UIMessage>;
    const controller = createTurnResumeController({
      resume: (options) => chat.resumeStream(options),
      detach: () => chat.stop(),
      onNothingToResume: () => undefined,
      env: env.env,
    });
    chat = new Chat<UIMessage>({
      id: 'session-live',
      transport: new DefaultChatTransport({
        api: 'http://backend.test/api/agents/jaina/chat/stream',
        fetch: fetchStub as typeof fetch,
        prepareReconnectToStreamRequest: ({ id }) => ({
          api: `http://backend.test/api/agents/jaina/chat/stream?session_id=${id}`,
        }),
      }),
      onData: (part) => {
        if (part.type === 'data-jaina-notice')
          controller.onNotice(part.data as Record<string, unknown>);
      },
    });

    await chat.sendMessage({ text: 'How is spend this week?' });
    expect(chat.status).toBe('error');
    // The AI SDK (v7) discards the chunk still in its pipeline when the body errors, so the last
    // cursor notice before a drop may never reach onData (cq B81). The resume asks from the last
    // cursor the reader DID get; the Backend's snapshot makes re-reading a frame safe.
    const atDrop = controller.cursor();
    expect(atDrop?.runId).toBe(RUN);
    expect([0, 1]).toContain(atDrop?.seq ?? -1);
    controller.onStatus(chat.status, chat.error);
    await env.fire();
    // The SDK's resume settles after the stream is consumed.
    for (let i = 0; i < 20 && chat.status !== 'ready'; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    expect(requests).toEqual([
      { method: 'POST', resumeFrom: null },
      { method: 'GET', resumeFrom: `${RUN}:${atDrop?.seq}` },
    ]);
    expect(chat.status).toBe('ready');
    const assistants = chat.messages.filter((message) => message.role === 'assistant');
    expect(assistants).toHaveLength(1);
    const text = assistants[0]?.parts
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join('');
    expect(text).toBe('Spend is up 12% this week.');
    expect(controller.cursor()).toEqual({ runId: RUN, seq: 3 });
  });
});
