import { describe, expect, it } from 'bun:test';
import type { AgentChatInput } from '@/components/organic/agent/types';
import {
  buildStudioJainaTurn,
  createStudioFrameReader,
  STUDIO_APPROVAL_QUERY,
  sseChunkOf,
} from './jainaStudioTurn';

const ROOM = '00000000-0000-4000-8000-0000000000c1';
const scope = {
  platformAccountIds: { instagram: 'ig-research' },
  postingAccountIds: { instagram: 'ig-post' },
  accountLabels: { 'ig-post': '@brand · Instagram' },
};
const typed = (overrides: Partial<AgentChatInput> = {}): AgentChatInput => ({
  brandId: 'brand-1',
  sessionId: 'thread-1',
  messages: [{ id: 'u1', role: 'user', content: '  three posts for Thursday  ' }],
  accountScope: scope,
  weekStart: '2026-12-28',
  timezone: 'America/Mexico_City',
  locale: 'es-MX',
  selectedDates: ['2026-12-31'],
  documentScopeKey: 'scope-1',
  ...overrides,
});

describe('buildStudioJainaTurn', () => {
  it('a typed turn carries the studio’s fields, the room on screen and follows the organic leg first', () => {
    const turn = buildStudioJainaTurn(
      typed({ canvasRoom: { roomId: ROOM, selection: ['node-1', 'node-2'] } }),
    );
    expect(turn.query).toBe('three posts for Thursday');
    expect(turn.leg).toBeUndefined();
    expect(turn.lastLeg).toBe('organic');
    expect(turn.context).toMatchObject({
      brandId: 'brand-1',
      sessionId: 'thread-1',
      timezone: 'America/Mexico_City',
      locale: 'es',
      weekStart: '2026-12-28',
      canvasRoom: { roomId: ROOM, selection: ['node-1', 'node-2'] },
      organic: {
        ...scope,
        selectedDates: ['2026-12-31'],
        documentScopeKey: 'scope-1',
      },
    });
  });

  it('a follow-up keeps the leg that answered the previous turn', () => {
    expect(buildStudioJainaTurn(typed(), { lastLeg: 'paid' }).lastLeg).toBe('paid');
  });

  it('no room is sent when none is open', () => {
    expect(buildStudioJainaTurn(typed()).context.canvasRoom).toBeUndefined();
  });

  it('an approval answers the organic leg’s card with no new words', () => {
    const turn = buildStudioJainaTurn(
      typed({ messages: [], approvals: [{ id: 'appr-1', approved: true }] }),
    );
    expect(turn.query).toBe(STUDIO_APPROVAL_QUERY);
    expect(turn.leg).toBe('organic');
    expect(turn.lastLeg).toBeUndefined();
    expect(turn.approvals).toEqual([{ id: 'appr-1', approved: true }]);
  });

  it('a plan verdict pins the organic leg and keeps the verdict whole', () => {
    const decision = { decision: 'approve' as const, planId: 'plan-1', itemIds: ['a', 'b'] };
    const turn = buildStudioJainaTurn(
      typed({
        messages: [
          {
            id: 'u2',
            role: 'user',
            content: 'Approve all',
            metadata: { references: [], planApproval: decision },
          },
        ],
      }),
    );
    expect(turn.leg).toBe('organic');
    expect(turn.planApproval).toEqual(decision);
    expect(turn.query).toBe('Approve all');
  });

  it('attachments ride on the question’s metadata so a reopened thread still shows them', () => {
    const attachments = [{ url: 'https://example.com/a.png', name: 'a.png', mediaType: 'image/png' }];
    const turn = buildStudioJainaTurn(
      typed({
        images: attachments,
        messages: [
          { id: 'u1', role: 'user', content: 'look', metadata: { references: [], attachments } },
        ],
      }),
    );
    expect(turn.context.images).toEqual(attachments);
    expect(turn.message_metadata).toEqual({ references: [], attachments });
  });

  it('a destination scope it cannot read fails in the browser, not as a placed post', () => {
    expect(() =>
      buildStudioJainaTurn(
        typed({ accountScope: { platformAccountIds: {} } as unknown as AgentChatInput['accountScope'] }),
      ),
    ).toThrow();
  });
});

describe('sseChunkOf', () => {
  it('reads data lines and skips the rest', () => {
    expect(sseChunkOf('data: {"type":"start"}')).toEqual({ type: 'start' });
    expect(sseChunkOf('data: [DONE]')).toBeNull();
    expect(sseChunkOf(': heartbeat')).toBeNull();
    expect(sseChunkOf('data: {torn')).toBeNull();
  });
});

describe('createStudioFrameReader', () => {
  const organic = (seq: number) => ({ providerMetadata: { organic: { seq } } });

  it('organic text keeps its seq; the paid side’s text is drawn without one', () => {
    const reader = createStudioFrameReader();
    expect(reader.frames({ type: 'text-delta', id: 't', delta: 'Hola', ...organic(3) })).toEqual([
      { type: 'response.output_text.delta', data: { delta: 'Hola' }, seq: 3 },
    ]);
    expect(reader.frames({ type: 'text-delta', id: 'p', delta: 'CPA 12' })).toEqual([
      { type: 'response.output_text.delta', data: { delta: 'CPA 12' } },
    ]);
    expect(reader.frames({ type: 'text-start', id: 't' })).toEqual([]);
    expect(reader.frames({ type: 'text-delta', id: 't', delta: '' })).toEqual([]);
  });

  it('organic tool steps become the studio’s tool frames, named; the paid side’s are left to /jaina', () => {
    const reader = createStudioFrameReader();
    expect(
      reader.frames({
        type: 'tool-input-available',
        toolCallId: 'c1',
        toolName: 'readCreativeRoom',
        input: { limit: 3 },
        ...organic(4),
      }),
    ).toEqual([
      {
        type: 'tool.call',
        data: { toolCallId: 'c1', toolName: 'readCreativeRoom', args: { limit: 3 } },
        seq: 4,
      },
    ]);
    expect(
      reader.frames({ type: 'tool-output-available', toolCallId: 'c1', output: { nodes: [] }, ...organic(5) }),
    ).toEqual([
      {
        type: 'tool.result',
        data: { toolCallId: 'c1', toolName: 'readCreativeRoom', ok: true, result: { nodes: [] } },
        seq: 5,
      },
    ]);
    expect(
      reader.frames({ type: 'tool-output-error', toolCallId: 'c1', errorText: 'room_required', ...organic(6) }),
    ).toEqual([
      {
        type: 'tool.result',
        data: { toolCallId: 'c1', toolName: 'readCreativeRoom', ok: false, result: null, reason: 'room_required' },
        seq: 6,
      },
    ]);
    expect(reader.frames({ type: 'tool-output-denied', toolCallId: 'c1' })).toEqual([
      { type: 'tool.output_denied', data: { toolCallId: 'c1', toolName: 'readCreativeRoom' } },
    ]);
    // The paid side's tool step carries no organic seq.
    expect(
      reader.frames({ type: 'tool-input-available', toolCallId: 'p1', toolName: 'get_key_metrics', input: {} }),
    ).toEqual([]);
    expect(reader.frames({ type: 'tool-output-available', toolCallId: 'p1', output: {} })).toEqual([]);
  });

  it('organic cards cross as the frames they were', () => {
    const reader = createStudioFrameReader();
    const proposal = {
      sessionId: 'thread-1',
      roomId: ROOM,
      proposalId: '00000000-0000-4000-8000-0000000000d1',
      revision: 1,
      status: 'proposed',
    };
    expect(
      reader.frames({
        type: 'data-jaina-organic',
        id: 'organic:evt_0',
        data: { type: 'agent.chat_started', data: { runId: 'run-1', userMessageId: '42' }, seq: 0 },
      }),
    ).toEqual([{ type: 'agent.chat_started', data: { runId: 'run-1', userMessageId: '42' }, seq: 0 }]);
    expect(
      reader.frames({
        type: 'data-jaina-organic',
        id: 'organic:evt_7',
        data: { type: 'ui.creative_proposal', data: proposal, seq: 7 },
      }),
    ).toEqual([{ type: 'ui.creative_proposal', data: proposal, seq: 7 }]);
    expect(reader.frames({ type: 'data-jaina-organic', data: { data: {} } })).toEqual([]);
  });

  it('only the organic side’s queue and retry notices reach the studio', () => {
    const reader = createStudioFrameReader();
    expect(
      reader.frames({
        type: 'data-jaina-notice',
        data: { type: 'agent.run_queued', aheadOf: 2, leg: 'organic' },
        transient: true,
      }),
    ).toEqual([{ type: 'agent.run_queued', data: { aheadOf: 2 } }]);
    expect(
      reader.frames({
        type: 'data-jaina-notice',
        data: { type: 'response.retrying', attempt: 2, reason: 'overloaded', leg: 'organic' },
      }),
    ).toEqual([{ type: 'response.retrying', data: { attempt: 2, reason: 'overloaded' } }]);
    expect(
      reader.frames({ type: 'data-jaina-notice', data: { type: 'response.retrying', leg: 'paid' } }),
    ).toEqual([]);
    expect(
      reader.frames({ type: 'data-jaina-notice', data: { type: 'response.heartbeat', leg: 'organic' } }),
    ).toEqual([]);
  });

  it('the turn ends with the facade’s finish: done, or cancelled', () => {
    const reader = createStudioFrameReader();
    expect(reader.frames({ type: 'finish', messageMetadata: { status: 'completed' } })).toEqual([
      { type: 'response.done', data: {} },
    ]);
    expect(reader.frames({ type: 'finish', messageMetadata: { status: 'cancelled' } })).toEqual([
      { type: 'response.cancelled', data: {} },
    ]);
    expect(reader.frames({ type: 'abort' })).toEqual([{ type: 'response.cancelled', data: {} }]);
  });

  it('an organic turn refused before its run started is a refusal, not an error row', () => {
    const reader = createStudioFrameReader();
    reader.frames({ type: 'data-jaina-route', data: { legs: ['organic'] } });
    expect(reader.frames({ type: 'error', errorText: 'There is no account connected.' })).toEqual([]);
    expect(reader.refusal()).toBe('There is no account connected.');
  });

  it('an error after the organic run started is the run’s own error', () => {
    const reader = createStudioFrameReader();
    reader.frames({ type: 'data-jaina-route', data: { legs: ['organic'] } });
    reader.frames({ type: 'data-jaina-leg', data: { leg: 'organic', status: 'running', runId: 'run-1' } });
    expect(reader.frames({ type: 'error', errorText: 'quota' })).toEqual([
      { type: 'response.error', data: { message: 'quota' } },
    ]);
    expect(reader.refusal()).toBeNull();
  });

  it('the next typed turn follows the one leg that answered; a mixed answer names none', () => {
    const paid = createStudioFrameReader();
    paid.frames({ type: 'data-jaina-route', data: { legs: ['paid'] } });
    expect(paid.lastLeg()).toBe('paid');
    const mixed = createStudioFrameReader();
    mixed.frames({ type: 'data-jaina-route', data: { legs: ['paid', 'organic'] } });
    expect(mixed.lastLeg()).toBeUndefined();
  });
});
