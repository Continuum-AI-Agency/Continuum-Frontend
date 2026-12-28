import { afterAll, afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import {
  CREATIVE_WORKSPACE_ROUTE,
  type CreativeProposal,
  type CreativeWorkspaceRequest,
  creativeWorkspaceError,
} from '@continuum/contracts';
import { act, cleanup, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ApiError, markFetchFailure } from '@/lib/api/errors';

type Answer = { roomId: string | null; proposal: CreativeProposal | null };
const sent: CreativeWorkspaceRequest[] = [];
let answer: (body: CreativeWorkspaceRequest) => Promise<Answer>;
const requestMock = mock(async ({ body }: { path: string; body: CreativeWorkspaceRequest }) => {
  sent.push(body);
  return answer(body);
});
mock.module('@/lib/api/http', () => ({ request: requestMock, http: { request: requestMock } }));
const show = mock((_options: { title: string; description?: string }) => {});
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));

const { CreativeWorkspaceProvider, useCreativeWorkspace, workspaceFailureOf } = await import(
  './CreativeWorkspaceContext'
);
const { renderHook } = await import('@/i18n/__tests__/render');
const { useProposalWindow } = await import('./workspace/useProposalWindow');
const { proposalFixture } = await import('./proposals/proposalFixture');

afterAll(() => mock.restore());
afterEach(cleanup);
beforeEach(() => {
  sent.length = 0;
  requestMock.mockClear();
  show.mockClear();
});

const ROOM = '33333333-3333-4333-8333-333333333333';
const SESSION = '44444444-4444-4444-8444-444444444444';
const OTHER = '55555555-5555-4555-8555-555555555555';
const BRAND = '66666666-6666-4666-8666-666666666666';
const refused = (status: number, body: unknown) =>
  new ApiError('refused', status, undefined, body as Record<string, unknown>);

async function mounted(
  first: CreativeProposal,
  popup: { current: Window | null } = { current: null },
) {
  let latest: CreativeProposal | null = first;
  const reads = (next: CreativeProposal | null) => {
    latest = next;
  };
  let decide: (body: CreativeWorkspaceRequest) => Promise<Answer> = async () => ({
    roomId: ROOM,
    proposal: latest,
  });
  answer = async (body) =>
    body.operation === 'read' || body.operation === 'bind'
      ? { roomId: ROOM, proposal: latest }
      : decide(body);
  const view = renderHook(
    () => {
      useProposalWindow(BRAND, 'pane', popup);
      return useCreativeWorkspace();
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <CreativeWorkspaceProvider brandId={BRAND}>{children}</CreativeWorkspaceProvider>
      ),
    },
  );
  act(() => view.result.current?.bindSession(SESSION));
  await waitFor(() => expect(view.result.current?.proposal?.id).toBe(first.id));
  return {
    view,
    reads,
    fails: (fn: typeof decide) => {
      decide = fn;
    },
    workspace: () => view.result.current!,
    decisions: () => sent.filter((body) => body.operation !== 'read' && body.operation !== 'bind'),
  };
}

describe('workspaceFailureOf', () => {
  it('keeps the typed reason, and never offers a lost approval as safe to resend', () => {
    expect(workspaceFailureOf(refused(409, creativeWorkspaceError('price_changed'))).error).toBe(
      'price_changed',
    );
    const lost = markFetchFailure(new TypeError('Failed to fetch'));
    expect(workspaceFailureOf(lost).error).toBe('network');
    expect(workspaceFailureOf(lost, true)).toEqual(creativeWorkspaceError('outcome_unknown'));
    // A gateway 502 with no typed body after an approval was sent: outcome unknown.
    expect(workspaceFailureOf(refused(502, '<html>'), true).retrySafe).toBe(false);
    expect(workspaceFailureOf(new Error('relation "x" does not exist')).message).not.toContain(
      'relation',
    );
  });
});

describe('taking a step', () => {
  const first = proposalFixture({ roomId: ROOM, sessionId: SESSION });
  // Holds the server's answer until the test gives it.
  const held = (ws: Awaited<ReturnType<typeof mounted>>) => {
    const { promise, resolve } = Promise.withResolvers<Answer>();
    ws.fails(() => promise);
    return resolve;
  };

  it('asks for the comparison with the revision before', async () => {
    const ws = await mounted(first);
    await act(() => ws.workspace().onRevise(first.input));
    expect(requestMock.mock.calls.at(-1)?.[0].path).toBe(
      `${CREATIVE_WORKSPACE_ROUTE}?comparison=1`,
    );
  });

  it('sends one step at a time, however often it is asked', async () => {
    const ws = await mounted(first);
    const reply = held(ws);
    let both: Promise<unknown> = Promise.resolve();
    act(() => {
      both = Promise.all([ws.workspace().onDecision('run'), ws.workspace().onDecision('run')]);
    });
    expect(ws.workspace().busy).toBe(true);
    await act(async () => {
      reply({ roomId: ROOM, proposal: { ...first, status: 'running' } });
      await both;
    });
    expect(ws.decisions()).toHaveLength(1);
    expect(ws.workspace().busy).toBe(false);
  });

  // The agent's turn ending refreshes the card. It used to drop the answer to a click that was
  // still on its way and leave the card busy for good.
  it('keeps the answer when a refresh arrives while the step is on its way, then reads once', async () => {
    const ws = await mounted(first);
    const reply = held(ws);
    let step: Promise<unknown> = Promise.resolve();
    act(() => {
      step = ws.workspace().onDecision('run');
    });
    const before = sent.filter((body) => body.operation === 'read').length;
    await act(async () => {
      await ws.workspace().refresh();
    });
    expect(sent.filter((body) => body.operation === 'read')).toHaveLength(before);
    const running = { ...first, status: 'running' as const };
    ws.reads(running);
    await act(async () => {
      reply({ roomId: ROOM, proposal: running });
      await step;
    });
    expect(ws.workspace().proposal?.status).toBe('running');
    expect(ws.workspace().busy).toBe(false);
    expect(sent.filter((body) => body.operation === 'read')).toHaveLength(before + 1);
  });

  it('is free for the next conversation when the person leaves mid-step', async () => {
    const ws = await mounted(first);
    held(ws);
    act(() => {
      void ws.workspace().onDecision('run');
    });
    expect(ws.workspace().busy).toBe(true);
    act(() => ws.workspace().bindSession(OTHER));
    expect(ws.workspace().busy).toBe(false);
  });
});

describe('CreativeWorkspaceProvider failures', () => {
  it('a price that went up offers the new one to run, and is not resent', async () => {
    const first = proposalFixture({ roomId: ROOM, sessionId: SESSION });
    const ws = await mounted(first);
    const latest = {
      ...first,
      revision: first.revision + 1,
      quote: { ...first.quote!, expected_minor: 80, worst_case_minor: 240 },
    };
    ws.fails(async () => {
      ws.reads(latest);
      throw refused(409, creativeWorkspaceError('price_changed'));
    });
    await act(() => ws.workspace().onDecision('run'));
    expect(ws.decisions()).toHaveLength(1);
    expect(ws.workspace().proposal).toEqual(latest);
    expect(ws.workspace().notice).toMatchObject({
      error: 'price_changed',
      recovery: 'review_latest',
      retrySafe: false,
      reloaded: true,
    });
    expect(ws.workspace().busy).toBe(false);
    expect(show).not.toHaveBeenCalled();
  });

  it('keeps a refused quote locked across readback and dismissal until a new revision', async () => {
    const first = proposalFixture({ roomId: ROOM, sessionId: SESSION });
    const ws = await mounted(first);
    ws.fails(async () => {
      throw refused(409, creativeWorkspaceError('canvas_changed'));
    });
    await act(() => ws.workspace().onDecision('run'));
    expect(ws.workspace().notice?.error).toBe('canvas_changed');
    expect(ws.workspace().proposal?.quote).toBeNull();
    act(() => ws.workspace().dismissNotice());
    await act(async () => {
      await ws.workspace().refresh();
    });
    expect(ws.workspace().proposal?.quote).toBeNull();
    const revised = { ...first, revision: first.revision + 1 };
    ws.fails(async () => ({ roomId: ROOM, proposal: revised }));
    await act(() => ws.workspace().onRevise(first.input));
    expect(ws.decisions().map((body) => body.operation)).toEqual(['decide', 'revise']);
    expect(ws.workspace().proposal).toEqual(revised);
  });

  it('unlocks an explicitly checked step even if the server kept its revision', async () => {
    const first = proposalFixture({ roomId: ROOM, sessionId: SESSION });
    const ws = await mounted(first);
    ws.fails(async () => {
      throw refused(409, creativeWorkspaceError('canvas_changed'));
    });
    await act(() => ws.workspace().onDecision('run'));
    expect(ws.workspace().proposal?.quote).toBeNull();
    ws.fails(async () => ({ roomId: ROOM, proposal: first }));
    await act(() => ws.workspace().onRevise(first.input));
    expect(ws.workspace().proposal?.quote).toEqual(first.quote);
    expect(ws.decisions().map((body) => body.operation)).toEqual(['decide', 'revise']);
  });

  it('handles a Planner review request once, scoped to the open proposal', async () => {
    const first = proposalFixture({ roomId: ROOM, sessionId: SESSION });
    const ws = await mounted(first);
    act(() => ws.workspace().onFocus('hero', true));
    const request = ws.workspace().target?.review;
    expect(request).toBeTruthy();
    act(() => ws.workspace().finishReviewRequest('unrelated'));
    expect(ws.workspace().target?.review).toBe(request);
    act(() => ws.workspace().finishReviewRequest(request!));
    expect(ws.workspace().target).toBeNull();
    expect(ws.decisions()).toHaveLength(0);
    act(() => ws.workspace().onFocus('hero', true));
    ws.fails(async () => ({ roomId: ROOM, proposal: { ...first, revision: first.revision + 1 } }));
    await act(() => ws.workspace().onRevise(first.input));
    expect(ws.workspace().target).toBeNull();
  });

  it('resends pending review to a ready popup and accepts only a matching acknowledgement', async () => {
    const first = proposalFixture({ roomId: ROOM, sessionId: SESSION });
    const postMessage = mock((_data: unknown, _origin: string) => {});
    const source = { postMessage, closed: false } as unknown as Window;
    const ws = await mounted(first, { current: source });
    const receive = (fields: Record<string, unknown>) => {
      const data = {
        channel: 'organic-preview',
        brandId: BRAND,
        sessionId: SESSION,
        roomId: ROOM,
        ...fields,
      };
      act(() => {
        window.dispatchEvent(
          Object.assign(new window.Event('message'), {
            source,
            origin: window.location.origin,
            data,
          }),
        );
      });
    };
    act(() => ws.workspace().onFocus('hero', true));
    const review = ws.workspace().target?.review;
    postMessage.mockClear();
    receive({ ready: true });
    expect(postMessage.mock.calls.at(-1)?.[0]).toMatchObject({ focus: 'hero', review });
    receive({ review, version: 'stale' });
    expect(ws.workspace().target?.review).toBe(review);
    receive({ review, version: first.id + '/' + first.revision });
    expect(ws.workspace().target).toBeNull();
  });

  it('an approval whose answer was lost is reported as unknown, never resubmitted', async () => {
    const ws = await mounted(proposalFixture({ roomId: ROOM, sessionId: SESSION }));
    ws.fails(async () => {
      throw markFetchFailure(new TypeError('Failed to fetch'));
    });
    await act(() => ws.workspace().onDecision('run'));
    expect(ws.decisions()).toHaveLength(1);
    expect(ws.workspace().notice).toMatchObject({ error: 'outcome_unknown', retrySafe: false });
  });

  it('a refused revision keeps the person’s unsaved input and the saved revision', async () => {
    const first = proposalFixture({ roomId: ROOM, sessionId: SESSION });
    const ws = await mounted(first);
    const edited = { ...first.input, title: 'Mi versión' };
    ws.fails(async () => {
      throw refused(422, creativeWorkspaceError('invalid_target'));
    });
    await act(() => ws.workspace().onRevise(edited));
    expect(ws.workspace().proposal).toEqual(first);
    expect(ws.workspace().notice).toMatchObject({
      error: 'invalid_target',
      reloaded: true,
      unsavedInput: edited,
    });
  });

  it('credits run out: the billing body keeps its own CTA and nothing else is toasted', async () => {
    const ws = await mounted(proposalFixture({ roomId: ROOM, sessionId: SESSION }));
    ws.fails(async () => {
      throw refused(402, { error: 'credits_exhausted', message: 'Add credits.' });
    });
    await act(() => ws.workspace().onDecision('run'));
    expect(ws.workspace().notice).toMatchObject({
      error: 'insufficient_credits',
      recovery: 'add_credits',
    });
    expect(show).not.toHaveBeenCalled();
  });

  it('an unsaved Canvas stops the approval before anything is sent', async () => {
    const ws = await mounted(proposalFixture({ roomId: ROOM, sessionId: SESSION }));
    act(() => {
      ws.workspace().registerFlush(async () => false);
    });
    await act(() => ws.workspace().onDecision('run'));
    expect(ws.decisions()).toHaveLength(0);
    expect(ws.workspace().notice).toMatchObject({ error: 'unsaved_canvas', retrySafe: true });
  });

  it('a session switched in another window drops the old failure instead of showing it', async () => {
    const ws = await mounted(proposalFixture({ roomId: ROOM, sessionId: SESSION }));
    let reject: (error: unknown) => void = () => {};
    ws.fails(
      () =>
        new Promise<Answer>((_, fail) => {
          reject = fail;
        }),
    );
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = ws.workspace().onDecision('reject');
    });
    act(() => ws.workspace().bindSession(OTHER));
    await act(async () => {
      reject(refused(409, creativeWorkspaceError('proposal_changed')));
      await pending;
    });
    expect(ws.workspace().sessionId).toBe(OTHER);
    expect(ws.workspace().notice).toBeNull();
  });

  it('a failed sync names the reason in the reader’s words, not the server’s', async () => {
    answer = async () => {
      throw refused(503, creativeWorkspaceError('temporarily_unavailable'));
    };
    const view = renderHook(() => useCreativeWorkspace(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <CreativeWorkspaceProvider brandId={BRAND}>{children}</CreativeWorkspaceProvider>
      ),
    });
    act(() => view.result.current?.bindSession(SESSION));
    await waitFor(() => expect(show).toHaveBeenCalledTimes(1));
    expect(show.mock.calls[0][0]).toMatchObject({
      title: 'The service is busy right now.',
      description: 'Try again in a moment.',
    });
  });
});
