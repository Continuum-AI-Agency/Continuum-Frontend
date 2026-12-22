import { afterAll, afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import {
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
const requestMock = mock(async ({ body }: { body: CreativeWorkspaceRequest }) => {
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

async function mounted(first: CreativeProposal) {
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
  const view = renderHook(() => useCreativeWorkspace(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <CreativeWorkspaceProvider brandId={BRAND}>{children}</CreativeWorkspaceProvider>
    ),
  });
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
