import { afterAll, afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import {
  CREATIVE_WORKSPACE_ROUTE,
  type CreativeProposal,
  type CreativeWorkspaceRequest,
  creativeWorkspaceError,
} from '@continuum/contracts';
import { act, cleanup, waitFor } from '@testing-library/react';
import { type ReactNode, useEffect } from 'react';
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

const { CreativeWorkspaceProvider, useBriefDelivery, useCreativeWorkspace, workspaceFailureOf } =
  await import('./CreativeWorkspaceContext');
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

// A plan handed to one chat locked Run on an unrelated images-only proposal in the next one.
describe('the posts a handoff asked for', () => {
  const TARGETS = [{ draftId: 'instagram', label: 'Instagram · Mon 4' }];

  /** The chat panel's two effects: bind the open chat, and put a brief in its composer. */
  function openPanel(session: string | null) {
    answer = async (body) => ({
      roomId: ROOM,
      proposal:
        body.operation === 'decide'
          ? proposalFixture({ roomId: ROOM, sessionId: OTHER, status: 'rejected' })
          : proposalFixture({ roomId: ROOM, sessionId: OTHER }),
    });
    const delivered: string[] = [];
    const deliver = (brief: string) => void delivered.push(brief);
    const view = renderHook(
      ({ chat }: { chat: string | null }) => {
        const workspace = useCreativeWorkspace();
        const bind = workspace?.bindSession;
        useEffect(() => {
          if (chat) bind?.(chat);
        }, [chat, bind]);
        useBriefDelivery(chat, deliver);
        return workspace;
      },
      {
        initialProps: { chat: session },
        wrapper: ({ children }: { children: ReactNode }) => (
          <CreativeWorkspaceProvider brandId={BRAND}>{children}</CreativeWorkspaceProvider>
        ),
      },
    );
    return {
      delivered,
      open: (chat: string) => view.rerender({ chat }),
      handOff: () => act(() => view.result.current?.requestCreative('Plan my week', TARGETS)),
      targets: () => view.result.current?.handoffTargets,
      workspace: () => view.result.current!,
    };
  }

  it('belong to the chat that got the brief, and are still owed when it is opened again', () => {
    const panel = openPanel(SESSION);
    panel.handOff();
    expect(panel.delivered).toEqual(['Plan my week']);
    expect(panel.targets()).toEqual(TARGETS);
    panel.open(OTHER);
    expect(panel.targets()).toEqual([]);
    panel.open(SESSION);
    expect(panel.targets()).toEqual(TARGETS);
  });

  it('wait for the first chat when the panel opens after the handoff', () => {
    const panel = openPanel(null);
    panel.handOff();
    expect(panel.delivered).toEqual([]);
    panel.open(SESSION);
    expect(panel.delivered).toEqual(['Plan my week']);
    expect(panel.targets()).toEqual(TARGETS);
    panel.open(OTHER);
    expect(panel.targets()).toEqual([]);
  });

  it('are not settled by a decision made in another chat', async () => {
    const panel = openPanel(SESSION);
    panel.handOff();
    panel.open(OTHER);
    await waitFor(() => expect(panel.workspace().proposal).not.toBeNull());
    await act(() => panel.workspace().onDecision('reject'));
    panel.open(SESSION);
    expect(panel.targets()).toEqual(TARGETS);
  });
});

describe('automatic proposal pricing', () => {
  const expired = proposalFixture({
    roomId: ROOM,
    sessionId: SESSION,
    quote: { ...proposalFixture().quote!, expires_at: '2020-01-01T00:00:00Z' },
  });

  it('revises the saved input once and never approves a changed price', async () => {
    const ws = await mounted(expired);
    const revised = {
      ...expired,
      revision: expired.revision + 1,
      quote: { ...proposalFixture().quote!, expected_minor: 80 },
    };
    ws.fails(async () => ({ roomId: ROOM, proposal: revised }));
    await act(async () => {
      await Promise.all([
        ws.workspace().onAutoReprice(expired),
        ws.workspace().onAutoReprice(expired),
      ]);
    });
    expect(ws.decisions()).toEqual([
      {
        operation: 'revise',
        context: { brandId: BRAND, sessionId: SESSION, roomId: ROOM, selection: [] },
        id: expired.id,
        revision: expired.revision,
        input: expired.input,
      },
    ]);
    expect(requestMock.mock.calls.at(-1)?.[0].path).toBe(
      `${CREATIVE_WORKSPACE_ROUTE}?comparison=1`,
    );
    expect(ws.workspace().proposal).toEqual(revised);
    await act(() => ws.workspace().onAutoReprice(expired));
    await act(() => ws.workspace().onAutoReprice(revised));
    expect(ws.decisions()).toHaveLength(1);
  });

  it('keeps manual recovery after a price lookup fails, without repeated requests', async () => {
    const ws = await mounted(expired);
    ws.fails(async () => {
      throw refused(409, creativeWorkspaceError('canvas_changed'));
    });
    await act(() => ws.workspace().onAutoReprice(expired));
    expect(ws.workspace().notice?.error).toBe('canvas_changed');
    expect(ws.workspace().notice?.unsavedInput).toBeUndefined();
    act(() => ws.workspace().dismissNotice());
    await act(() => ws.workspace().onAutoReprice(expired));
    expect(ws.decisions()).toHaveLength(1);
    await act(() => ws.workspace().onRevise(expired.input));
    expect(ws.decisions()).toHaveLength(2);
  });
});

describe('CreativeWorkspaceProvider failures', () => {
  it('a stale price reloads the latest revision, says so, and is not resent', async () => {
    const first = proposalFixture({ roomId: ROOM, sessionId: SESSION });
    const ws = await mounted(first);
    const latest = { ...first, revision: first.revision + 1 };
    ws.fails(async () => {
      ws.reads(latest);
      throw refused(409, creativeWorkspaceError('price_changed'));
    });
    await act(() => ws.workspace().onDecision('run'));
    expect(ws.decisions()).toHaveLength(1);
    expect(ws.workspace().proposal?.revision).toBe(latest.revision);
    expect(ws.workspace().notice).toMatchObject({
      error: 'price_changed',
      recovery: 'fix_and_save',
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

  it('unlocks an explicitly verified unchanged price even if the server kept its revision', async () => {
    const first = proposalFixture({ roomId: ROOM, sessionId: SESSION });
    const ws = await mounted(first);
    ws.fails(async () => {
      throw refused(409, creativeWorkspaceError('price_changed'));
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
